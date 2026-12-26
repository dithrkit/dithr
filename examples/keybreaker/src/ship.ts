// The player's ship and its shots. The ship aims by itself: the player only types.

import { addFizzle } from './effects';
import { hitX, land, SHIP_X, type Foe } from './foes';
import { drawAim, lock } from './lock';
import { run } from './run';
import { drawPiece, PIECES, RAMP } from './sheet';
import { view } from './view';

interface Shot {
    foe: Foe;
    /** Which letter of the word it is for. */
    letter: number;
    x: number;
    y: number;
}

const SHOT_SPEED = 780;
const NOSE = 32;

export const ship = { y: 100 };
let shots: Shot[] = [];
/** Seconds the light of the last shot is still there, and the shield's after a hit. */
let flash = 0;
let glow = 0;
let shieldBefore = 0;
let clock = 0;

export function resetShip(): void {
    ship.y = view.field / 2;
    shots = [];
    flash = 0;
    glow = 0;
    shieldBefore = run.shield;
}

export function shoot(foe: Foe, letter: number): void {
    shots.push({ foe, letter, x: SHIP_X + NOSE + 6, y: ship.y });
    flash = 0.06;
}

/** Take back the shots at an enemy, whose word is whole again. */
export function dropShots(foe: Foe): void {
    shots = shots.filter((shot) => shot.foe !== foe);
}

export function fizzle(): void {
    addFizzle(SHIP_X + NOSE, ship.y);
}

export function updateShip(dt: number): void {
    clock += dt;
    flash = math.max(flash - dt, 0);
    glow = math.max(glow - dt, 0);
    if (run.shield < shieldBefore) glow = 0.5;
    shieldBefore = run.shield;
    // It leans to the row of its target, but stays near the middle
    const middle = view.field / 2;
    const goal = middle + (lock.foe ? (lock.foe.y - middle) * 0.35 : 0);
    ship.y = math.lerp(ship.y, goal, 1 - math.pow(0.002, dt));
    for (const shot of shots) {
        const dx = hitX(shot.foe, shot.letter) - shot.x;
        const dy = shot.foe.y - shot.y;
        const far = math.sqrt(dx * dx + dy * dy);
        const step = SHOT_SPEED * dt;
        if (far <= step || dx <= 0) {
            land(shot.foe);
            shot.x = -1;
        } else {
            shot.x += (dx / far) * step;
            shot.y += (dy / far) * step;
        }
    }
    shots = shots.filter((shot) => shot.x >= 0);
}

/** Draw the line to the target, which is below the ships. */
export function drawShipAim(): void {
    // At a mothership there is nothing to find
    if (lock.foe && lock.foe.kind !== 'mothership') {
        drawAim(SHIP_X + NOSE + 6, ship.y, hitX(lock.foe, lock.foe.landed) - 14);
    }
}

export function drawShip(): void {
    const { flash: light, hero, heroFire, shot } = PIECES;
    const frame = math.flr(clock * 16) % heroFire.frames;
    drawPiece(heroFire, SHIP_X - 24, ship.y - 9, frame);
    drawPiece(heroFire, SHIP_X - 24, ship.y + 9, (frame + 1) % heroFire.frames);
    drawPiece(hero, SHIP_X, ship.y);
    for (const { x, y } of shots) drawPiece(shot, x, y);
    if (flash > 0) drawPiece(light, SHIP_X + NOSE, ship.y);
    if (glow > 0) {
        const colour = glow > 0.3 ? RAMP.cyan[2] : RAMP.cyan[1];
        gfx.circ(SHIP_X, math.flr(ship.y), 36, colour);
        if (glow > 0.2) gfx.circ(SHIP_X, math.flr(ship.y), 37, colour);
    }
}
