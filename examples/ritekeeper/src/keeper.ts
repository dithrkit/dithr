// The keeper: walks where the player says, can't walk through what stands in the arena, and gets
// hurt by what comes at them.

import { drawLight, walkBy } from './arena';
import { walk } from './controls';
import { showNumber } from './effects';
import { COL_BLACK, COL_FLAME, COL_RED, KEEPER, lastFrame, loopFrame, type Frames } from './sheet';
import { healthMore, speedTimes } from './upgrades';
import { play } from './sound';

/** Pixels a second, before the boots. */
const SPEED = 60;
/** Half the width of the keeper's feet. */
const FEET = 5;
/** The most health there is, before the heartwood. */
const HEALTH = 100;
/** Seconds after a hit in which nothing else hurts, and how long the hit shows. */
const SAFE = 0.5;
const FLASH_TIME = 0.1;
const HURT_TIME = 0.2;

// Frames of the keeper. Each is there from all sides, side by side, and the first of a hit in red too.
const IDLE: Frames = { first: 0, count: 4, time: 0.22 };
const WALK: Frames = { first: 4, count: 6, time: 0.1 };
const HURT = 10;
const HURT_RED = 11;
/** The fall is seen from one side only. Its cells are a row of their own. */
const DEATH: Frames = { first: 0, count: 6, time: 0.14 };
const DEATH_RED = 6;
const DEATH_ROW = 3;

// The way the keeper faces goes round in 16 steps: 0 is down, 4 right, 8 up and 12 left. The odd ones
// are only seen on the way from one to another.
const { views: SIDES } = KEEPER;
/** Seconds a step of a turn takes. */
const TURN_TIME = 0.03;
/** How many steps a stick must be off the way it had, to count as another one of the eight. */
const TURN_FROM = 1.3;
/** Two keys are never let go at once: a turn this many seconds before the keeper stops was not meant. */
const LET_GO = 0.08;

/** The keeper. `x` and `y` are between the feet, in pixels of the arena. */
export const keeper = {
    x: 0,
    y: 0,
    /** The way they face now, and the one they turn to. */
    facing: 0,
    turnTo: 0,
    /** Whether they last walked left, and not right: the lantern swings to that side. */
    left: false,
    walking: false,
    /** Seconds since the keeper began to walk, to stand, or to fall. */
    clock: 0,
    health: HEALTH,
    /** Seconds since the last hit. */
    sinceHit: Infinity,
    /** Whether nothing can hurt them: while the force of a new level goes out. */
    safe: false,
};
/** The turn: seconds since its last step, since it was asked for, and what the keeper faced before. */
const turn = { clock: 0, asked: 0, before: 0 };

/** How fast the keeper walks, in pixels a second. */
export function walkSpeed(): number {
    return SPEED * speedTimes();
}

function mostHealth(): number {
    return HEALTH + healthMore();
}

export function placeKeeper(x: number, y: number): void {
    keeper.x = x;
    keeper.y = y;
    keeper.facing = 0;
    keeper.turnTo = 0;
    keeper.left = false;
    keeper.walking = false;
    keeper.safe = false;
    keeper.clock = 0;
    keeper.health = HEALTH;
    keeper.sinceHit = Infinity;
}

export function updateKeeper(dt: number): void {
    keeper.clock += dt;
    keeper.sinceHit += dt;
    if (keeper.health <= 0) return;

    const walking = walk.x !== 0 || walk.y !== 0;
    face(walking, dt);
    if (walking !== keeper.walking) keeper.clock = 0;
    keeper.walking = walking;
    if (!walking) return;

    const step = walkSpeed() * dt;
    walkBy(keeper, walk.x * step, walk.y * step, FEET);
    if (walk.x !== 0) keeper.left = walk.x < 0;
}

/** How many steps it is from one way to face to another, the shorter way round: -8 to 8. */
function stepsTo(from: number, to: number): number {
    const steps = (((to - from) % SIDES) + SIDES) % SIDES;
    return steps > SIDES / 2 ? steps - SIDES : steps;
}

/** Turn the keeper, a step at a time, to where they walk. */
function face(walking: boolean, dt: number): void {
    turn.asked += dt;
    if (walking) {
        const way = (Math.atan2(walk.x, walk.y) / Math.PI) * (SIDES / 2);
        if (math.abs(stepsTo(keeper.turnTo, way)) > TURN_FROM) {
            const to = (math.flr(way / 2 + 0.5) * 2 + SIDES) % SIDES;
            turn.before = keeper.walking ? keeper.turnTo : to;
            turn.asked = 0;
            keeper.turnTo = to;
        }
    } else if (keeper.walking && turn.asked < LET_GO) {
        keeper.turnTo = turn.before;
    }

    turn.clock += dt;
    if (keeper.facing === keeper.turnTo || turn.clock < TURN_TIME) return;
    // From a slant to the straight way beside it can be such a letting go, so that waits a moment
    const slanted = turn.before % 4 === 2 && math.abs(stepsTo(turn.before, keeper.turnTo)) === 2;
    if (slanted && turn.asked < LET_GO) return;
    turn.clock = 0;
    let steps = stepsTo(keeper.facing, keeper.turnTo);
    // Halfway round, they turn by the front, so that the face is seen
    if (steps === SIDES / 2 && keeper.facing < SIDES / 2) steps = -steps;
    keeper.facing = (keeper.facing + math.sign(steps) + SIDES) % SIDES;
}

/** Hurt the keeper. Unless it hits `always`, it does nothing when the last hit was a moment ago. */
export function hurtKeeper(damage: number, always = false): void {
    if (keeper.health <= 0 || keeper.safe || (keeper.sinceHit < SAFE && !always)) return;
    keeper.health = math.max(0, keeper.health - damage);
    keeper.sinceHit = 0;
    showNumber(keeper.x, keeper.y - 34, damage, 'keeper');
    if (keeper.health === 0) keeper.clock = 0;
    play(keeper.health === 0 ? 'keeper falls' : 'hurt');
}

export function heal(health: number): void {
    // A heart that comes in the step of the last hit is too late
    if (keeper.health <= 0) return;
    keeper.health = math.min(mostHealth(), keeper.health + health);
    showNumber(keeper.x, keeper.y - 34, health, 'heal');
}

/** Draw the light of the lantern on the ground. It goes out when the keeper falls. */
export function drawKeeperLight(flame: number): void {
    const size = keeper.health > 0 ? 1 : math.max(0, 1 - keeper.clock);
    // The lantern is in their right hand, a little before them, whichever way that is
    const way = (keeper.facing / SIDES) * 2 * Math.PI;
    const x = keeper.x + Math.sin(way) * 3 - Math.cos(way) * 5;
    const y = keeper.y - 2 + Math.cos(way) * 2 + Math.sin(way) * 3;
    drawLight(x, y, flame, size);
}

/** Where the keeper's cell is in the sheet now, and where its left edge is in the arena. */
function keeperCell(): { sx: number; sy: number; left: number } {
    let col: number;
    let row: number;
    let middle = 8;
    if (keeper.health <= 0) {
        col = keeper.sinceHit < FLASH_TIME ? DEATH_RED : lastFrame(DEATH, keeper.clock);
        row = DEATH_ROW;
    } else {
        let frame = loopFrame(keeper.walking ? WALK : IDLE, keeper.clock);
        if (keeper.sinceHit < HURT_TIME) frame = keeper.sinceHit < FLASH_TIME ? HURT_RED : HURT;
        const cell = frame * SIDES + keeper.facing;
        col = cell % KEEPER.cols;
        row = math.flr(cell / KEEPER.cols);
        // There is a pixel more room on the side of the lantern
        if (keeper.facing >= 2 && keeper.facing <= SIDES / 2) middle = 7;
    }
    return {
        sx: col * KEEPER.w,
        sy: KEEPER.top + row * KEEPER.h,
        left: math.flr(keeper.x) - middle,
    };
}

/** From the top of the keeper's cell to between the feet. */
const FOOT_Y = 30;

/** Queue the keeper between `gfx.dlBegin` and `gfx.dlEnd`, sorted by where the feet are. */
export function drawKeeper(): void {
    const y = math.flr(keeper.y);
    const { sx, sy, left } = keeperCell();
    gfx.dlSspr(y, sx, sy, KEEPER.w, KEEPER.h, left, y - FOOT_Y, KEEPER.w, KEEPER.h);
}

/** Draw the keeper at once, over what is there. */
export function drawKeeperOver(): void {
    const { sx, sy, left } = keeperCell();
    const top = math.flr(keeper.y) - FOOT_Y;
    gfx.sspr(sx, sy, KEEPER.w, KEEPER.h, left, top, KEEPER.w, KEEPER.h);
}

/** A pixel of the keeper's picture. */
interface Dot {
    x: number;
    y: number;
    col: number;
    /** The clear pixels beside it. Only one at the edge of the body has any. */
    rim: { x: number; y: number }[];
}
/** The pixels of each cell of the keeper that was seen through a crowd so far, by its place. */
const dotsOf = new Map<string, Dot[]>();

function readDots(sx: number, sy: number): Dot[] {
    const { w, h } = KEEPER;
    const at = (x: number, y: number): number =>
        x < 0 || y < 0 || x >= w || y >= h ? 0 : gfx.sget(sx + x, sy + y);
    const dots: Dot[] = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const col = at(x, y);
            if (col === 0) continue;
            const beside = [
                { x: x - 1, y },
                { x: x + 1, y },
                { x, y: y - 1 },
                { x, y: y + 1 },
            ];
            dots.push({ x, y, col, rim: beside.filter((one) => at(one.x, one.y) === 0) });
        }
    }
    return dots;
}

/**
 * Show the keeper through what hides them: a bright line round the body with a dark rim, and every
 * other pixel inside it. Call it when all that can hide them is drawn.
 */
export function drawKeeperThrough(): void {
    const { sx, sy, left } = keeperCell();
    const key = `${sx},${sy}`;
    let dots = dotsOf.get(key);
    if (!dots) {
        dots = readDots(sx, sy);
        dotsOf.set(key, dots);
    }
    const top = math.flr(keeper.y) - FOOT_Y;

    // Where the picture has the keeper's own colour, nothing hides them
    const hidden = dots.filter(({ x, y, col }) => gfx.pget(left + x, top + y) !== col);
    for (const { rim } of hidden) {
        for (const { x, y } of rim) gfx.pset(left + x, top + y, COL_BLACK);
    }
    for (const { x, y, col, rim } of hidden) {
        if (rim.length > 0) {
            gfx.pset(left + x, top + y, COL_FLAME);
        } else if ((x + y) % 2 === 0) {
            gfx.pset(left + x, top + y, col);
        }
    }
}

/** The bar under the keeper's feet. */
export function drawHealth(): void {
    if (keeper.health <= 0) return;
    // More health makes it longer
    const long = math.flr(mostHealth() * 0.16);
    const x = math.flr(keeper.x) - math.flr(long / 2) - 1;
    const y = math.flr(keeper.y) + 4;
    const full = math.ceil((keeper.health / mostHealth()) * long);
    gfx.rectfill(x, y, x + long + 1, y + 2, COL_BLACK);
    gfx.rectfill(x + 1, y + 1, x + full, y + 1, COL_RED);
}
