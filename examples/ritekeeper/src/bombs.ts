// What the hurlers throw: a glowing pod that bursts where it lands. A red ring on the ground shows
// where that will be, and fills up until it does.

import { fillEllipse, SLANT } from './arena';
import { rise } from './effects';
import { hurtKeeper, keeper } from './keeper';
import { COL_CREAM, COL_RED, COL_RUNE, COL_VIOLET, loopFrame, POD, SHADOW } from './sheet';
import { play } from './sound';

/** Seconds a pod flies, how high, and how high it is thrown from. */
const FLIES = 1.1;
const HIGH = 44;
const HAND = 13;
/** Half the width of the burst. */
const RADIUS = 24;
const DAMAGE = 20;
/** Seconds a burst is seen. */
const BURSTS = 0.35;

interface Bomb {
    fromX: number;
    fromY: number;
    x: number;
    y: number;
    clock: number;
}
let bombs: Bomb[] = [];

export function resetBombs(): void {
    bombs = [];
}

/** Throw a pod from one place on the ground to another. */
export function throwBomb(fromX: number, fromY: number, x: number, y: number): void {
    bombs.push({ fromX, fromY, x, y, clock: 0 });
}

export function updateBombs(dt: number): void {
    for (const bomb of bombs) {
        const flew = bomb.clock < FLIES;
        bomb.clock += dt;
        if (flew && bomb.clock >= FLIES) burst(bomb);
    }
    bombs = bombs.filter((bomb) => bomb.clock < FLIES + BURSTS);
}

/** Let the pods go out that would land in a circle on the ground. */
export function putOutBombs(x: number, y: number, reach: number): void {
    bombs = bombs.filter((bomb) => {
        const dx = bomb.x - x;
        const dy = (bomb.y - y) * SLANT;
        if (bomb.clock >= FLIES || dx * dx + dy * dy > reach * reach) return true;
        rise(bomb.x, bomb.y, 6, 'death');
        return false;
    });
}

function burst({ x, y }: Bomb): void {
    play('pod');
    rise(x, y, 8, 'death');
    const dx = keeper.x - x;
    const dy = (keeper.y - y) * SLANT;
    // A crowd that hurt the keeper a moment ago is no cover from it
    if (dx * dx + dy * dy < RADIUS * RADIUS) hurtKeeper(DAMAGE, true);
}

/** Draw where the pods will land, and the bursts, on the ground. */
export function drawBombMarks(): void {
    for (const { x, y, clock } of bombs) {
        if (clock < FLIES) {
            drawDanger(x, y, RADIUS, clock / FLIES);
            continue;
        }
        const age = (clock - FLIES) / BURSTS;
        const wide = RADIUS * math.min(1, 0.5 + age * 1.5);
        if (age > 0.5) gfx.fillp(0xa5a5);
        fillEllipse(x, y, wide, wide / SLANT, age < 0.5 ? COL_VIOLET : COL_RUNE);
        const hot = wide * (1 - age * 1.4);
        if (hot > 2) fillEllipse(x, y, hot, hot / SLANT, COL_CREAM);
        gfx.fillp(0);
        drawRing(x, y, wide, COL_VIOLET);
    }
}

/** Draw a red ring on the ground, which fills up until something comes down there: at 1 it does. */
export function drawDanger(x: number, y: number, radius: number, part: number): void {
    gfx.fillp(0xa0a0);
    fillEllipse(x, y, radius, radius / SLANT, COL_RED);
    gfx.fillp(0xa5a5);
    const full = radius * part;
    if (full > 2) fillEllipse(x, y, full, full / SLANT, COL_RED);
    gfx.fillp(0);
    drawRing(x, y, radius, COL_RED);
}

/**
 * Draw the lane of a charge on the ground, from where it begins. The way is 1 long, and `wide` half the
 * width. It fills up as `part` goes to 1, when the charge begins.
 */
export function drawLane(
    from: { x: number; y: number },
    way: { x: number; y: number },
    long: number,
    wide: number,
    part: number,
): void {
    for (const [to, dots] of [
        [long, 0xa0a0],
        [long * part, 0xa5a5],
    ]) {
        gfx.fillp(dots);
        for (let at = 0; at < to; at += 8) {
            fillEllipse(from.x + way.x * at, from.y + way.y * at, wide, wide / SLANT, COL_RED);
        }
    }
    gfx.fillp(0);
}

/** Points on a ring's line for each pixel of its radius: enough to leave no gap. */
const RING_POINTS = 6.5;

/** Draw the line of a circle on the ground. */
export function drawRing(x: number, y: number, radius: number, col: number): void {
    const count = math.ceil(radius * RING_POINTS);
    for (let i = 0; i < count; i++) {
        const at = (i / count) * 2 * Math.PI;
        gfx.pset(x + Math.cos(at) * radius, y + (Math.sin(at) * radius) / SLANT, col);
    }
}

/** Draw the pods in the air, over all that stands on the ground. */
export function drawBombs(): void {
    for (const { fromX, fromY, x, y, clock } of bombs) {
        if (clock >= FLIES) continue;
        const part = clock / FLIES;
        const groundX = math.flr(fromX + (x - fromX) * part);
        const groundY = math.flr(fromY + (y - fromY) * part);
        const high = HAND * (1 - part) + HIGH * 4 * part * (1 - part);
        gfx.spr(SHADOW, groundX - 8, groundY - 8);
        gfx.spr(loopFrame(POD, clock), groundX - 8, math.flr(groundY - high) - 8);
    }
}
