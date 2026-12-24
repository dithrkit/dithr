// The monsters: they come from outside the picture, walk at the keeper and push each other apart.

import { arena, fillEllipse, inForest, pushOut, SLANT, view, walkBy } from './arena';
import { drawDanger, drawLane, throwBomb } from './bombs';
import { walk } from './controls';
import { rise, showNumber, type Count } from './effects';
import { drawHole } from './hole';
import { hurtKeeper, keeper, walkSpeed } from './keeper';
import type { Charge, Kind, Slam } from './kinds';
import { leaveChest, leaveDrop } from './orbs';
import { run } from './run';
import {
    COL_BLACK,
    COL_FLAME,
    COL_SHADOW,
    FLASH,
    lastFrame,
    loopFrame,
    SHADOW,
    type Frames,
} from './sheet';
import { play } from './sound';

export interface Monster {
    kind: Kind;
    /** Where its feet are. */
    x: number;
    y: number;
    left: boolean;
    clock: number;
    health: number;
    /** The health it came with. */
    full: number;
    /** Pixels a second. */
    speed: number;
    /** Seconds it still shows that it was hit. */
    flash: number;
    /** How fast a hit still throws it back. */
    pushX: number;
    pushY: number;
    /** How far it is from the keeper. */
    far: number;
    /** Seconds until one that throws or slams does it again, and since it began to, or -1. */
    wait: number;
    swing: number;
    /** Where its slam will come down. */
    aimX: number;
    aimY: number;
    /**
     * The charge it is at: seconds since it began, its way, 1 long, how far it ran, whether it hit, and
     * seconds it still rests after it.
     */
    charge?: { clock: number; x: number; y: number; went: number; hit: boolean; rests: number };
    /** Seconds until it can charge again. */
    chargeIn: number;
    /** One that flies across the picture, and not at the keeper, has the way it flies, by its speed. */
    way?: { x: number; y: number };
    /** The number over it, from its last hit. */
    count?: Count;
    /** Seconds until it is out of the hole it climbs out of, or 0. Until then it does nothing. */
    climbs: number;
    /** The time of the run from which a wisp can burn it again. */
    wispAfter: number;
}

/** Those that walk, and those that fall and are over when their animation is. */
export let crowd: Monster[] = [];
let fallen: Monster[] = [];

/** How near a hurler goes, how near is too near for it, and seconds from one throw to the next. */
const THROW_FROM = 125;
const TOO_NEAR = 70;
const THROW_EVERY = 2.6;
/** How near one that slams goes, and how far before it the slam comes down. */
const SLAM_FROM = 30;
const SLAM_AHEAD = 16;
/** Seconds after it began to raise its arms: they are up, they come down, and it is over. */
const ARMS_UP = 0.18;
const ARMS_DOWN = 0.85;
const SLAM_OVER = 1.35;
/** Seconds it then only walks. */
const SLAM_EVERY = 1.2;
/**
 * Seconds one that charges shows its lane, and for how many of them it still turns with the keeper. Then
 * half the width of the lane, how near it hits, seconds it is out of breath after it, and seconds from
 * then to the next charge.
 */
const CHARGE_AIMS = 0.95;
const CHARGE_TURNS = 0.55;
const LANE = 17;
const CHARGE_HITS = 22;
const CHARGE_RESTS = 1.1;
const CHARGE_EVERY = 2.6;
/** How much of their first health they gain each minute, and how much more of it each minute than the last. */
const STRONGER = 0.2;
const STRONGER_STILL = 0.13;
/** From this minute on they gain so much more, as the keeper has nearly all there is by then. */
const LATE = 6;
const STRONGER_LATE = 1;
/** How much faster they get each minute, as a share of their first speed. */
const FASTER = 0.05;
/** None gets faster than this, a little slower than the keeper without boots. */
const MOST_SPEED = 54;

/** How far outside the picture they come in, and how far from it they are fetched back. */
const OUTSIDE = 20;
const TOO_FAR = 140;

/** How near they come to the keeper, and how near they hurt. */
const STOP = 9;
const TOUCH = 12;
/** The size of most of them. A larger one touches from further away. */
const SMALL = 12;
/** How much of the way two that overlap are pushed apart each step, and the outer one's share of it. */
const PUSH = 0.35;
const OUTER = 0.85;
/** The share of a large one that meets a small one. */
const YIELDS = 0.05;

/** Seconds one takes to climb out of the ground, and half the width of its hole. */
const CLIMB = 1.1;
const HOLE = 17;

const FLASH_TIME = 0.08;
/** How high those that fly are drawn over the ground, and how long the bar over an elder is. */
const FLIES_AT = 9;
const ELDER_BAR = 26;
/** How long after the last frame of its death one is still seen, flickering. */
const FADE = 0.3;

export function resetCrowd(): void {
    crowd = [];
    fallen = [];
}

export function updateCrowd(dt: number): void {
    sortIntoCells();
    for (let i = 0; i < crowd.length; i++) {
        const one = crowd[i];
        if (one.kind.boss) {
            // boss.ts moved it
            measure(one, dt);
            pushApart(one, i);
            continue;
        }
        step(one, dt);
        pushApart(one, i);
        // A large one is as wide as a small one here, or it would get stuck between two stones
        if (!one.kind.flies && !inForest(one.x, one.y)) pushOut(one, SMALL / 2);
        if (tooFar(one)) {
            one.way = undefined;
            placeOutside(one);
        }
    }
    updateFallen(dt);
}

/** The monsters after the end of a run: they stand still, and what fell is soon gone. */
export function updateResting(dt: number): void {
    for (const one of crowd) one.flash -= dt;
    updateFallen(dt);
}

function updateFallen(dt: number): void {
    for (let i = fallen.length - 1; i >= 0; i--) {
        const { death } = fallen[i].kind;
        fallen[i].clock += dt;
        if (fallen[i].clock < death.count * death.time + FADE) continue;
        fallen[i] = fallen[fallen.length - 1];
        fallen.pop();
    }
}

/** Let one more monster come from outside the picture. */
export function addMonster(kind: Kind): Monster {
    const one = makeMonster(kind);
    placeOutside(one);
    crowd.push(one);
    return one;
}

/** Let one more monster climb out of the ground at a place, or as near to it as it can stand. */
export function addClimber(kind: Kind, x: number, y: number): void {
    const one = makeMonster(kind);
    one.x = x;
    one.y = y;
    walkBy(one, 0, 0, SMALL / 2);
    one.climbs = CLIMB;
    crowd.push(one);
}

/** A monster as strong as they are by now, that isn't in the crowd yet. */
export function makeMonster(kind: Kind): Monster {
    const minute = run.time / 60;
    const late = math.max(0, minute - LATE) * STRONGER_LATE;
    const tougher = 1 + minute * (STRONGER + minute * STRONGER_STILL) + late;
    const health = kind.boss ? kind.health : math.flr(kind.health * tougher);
    return {
        kind,
        x: 0,
        y: 0,
        left: false,
        // Not all in step
        clock: math.rnd(1),
        health,
        full: health,
        speed: math.min(kind.speed * (1 + FASTER * minute), MOST_SPEED),
        flash: 0,
        pushX: 0,
        pushY: 0,
        far: 0,
        climbs: 0,
        wispAfter: 0,
        wait: kind.throws ? math.rnd(THROW_EVERY / 2) : 0,
        swing: -1,
        chargeIn: CHARGE_EVERY / 2,
        aimX: 0,
        aimY: 0,
    };
}

/** Put a monster just outside the picture, rather where the keeper walks to than behind them. */
export function placeOutside(one: Monster): void {
    const w = view.w + OUTSIDE * 2;
    const h = view.h + OUTSIDE * 2;
    let best = -Infinity;
    for (let found = 0, goes = 0; found < 2 && goes < 30; goes++) {
        // A place on the line round the picture, by how far along it is
        let along = math.rnd(2 * (w + h));
        let x = -OUTSIDE;
        let y = -OUTSIDE;
        if (along < 2 * w) {
            if (along >= w) y += h;
            x += along % w;
        } else {
            along -= 2 * w;
            if (along >= h) x += w;
            y += along % h;
        }
        x += view.x;
        y += view.y;
        if (x < 0 || y < 0 || x >= arena.w || y >= arena.h) continue;
        found++;
        const ahead = (x - keeper.x) * walk.x + (y - keeper.y) * walk.y;
        if (ahead <= best) continue;
        best = ahead;
        one.x = x;
        one.y = y;
    }
}

function tooFar({ x, y }: Monster): boolean {
    return (
        x < view.x - TOO_FAR ||
        y < view.y - TOO_FAR ||
        x > view.x + view.w + TOO_FAR ||
        y > view.y + view.h + TOO_FAR
    );
}

/** Count its time, and measure how far from the keeper it is. */
function measure(one: Monster, dt: number): void {
    one.clock += dt;
    if (one.flash > 0) one.flash -= dt;
    const dx = keeper.x - one.x;
    const dy = (keeper.y - one.y) * SLANT;
    one.far = Math.sqrt(dx * dx + dy * dy);
}

function step(one: Monster, dt: number): void {
    const { kind } = one;
    measure(one, dt);
    const { far } = one;
    const dx = keeper.x - one.x;
    const dy = keeper.y - one.y;
    // One right above or below the keeper would turn all the time
    if (math.abs(dx) > 2) one.left = dx < 0;
    if (one.climbs > 0) {
        one.climbs = math.max(0, one.climbs - dt);
        if (math.rnd() < 0.3) rise(one.x + math.rndRange(-8, 8), one.y + 6, 1, 'death');
        return;
    }
    if (one.way) {
        one.x += one.way.x * one.speed * dt;
        one.y += one.way.y * one.speed * dt;
        one.left = one.way.x < 0;
    } else if (kind.throws) {
        const len = Math.sqrt(dx * dx + dy * dy);
        const way = hurl(one, kind.throws, dt);
        // One that waits only sways
        if (way === 0) one.clock -= dt * 0.7;
        one.x += (dx / len) * way * one.speed * dt;
        one.y += (dy / len) * way * one.speed * dt;
    } else if (kind.charges && charge(one, kind.charges, dt)) {
        // It runs, or stands before that
    } else if (kind.slams && slam(one, kind.slams, dt)) {
        // It stands while it does that
        one.clock -= dt;
    } else if (far > STOP) {
        const len = Math.sqrt(dx * dx + dy * dy);
        one.x += (dx / len) * one.speed * dt;
        one.y += (dy / len) * one.speed * dt;
    }
    if (far < TOUCH + (kind.size - SMALL) / 2) hurtKeeper(kind.damage);

    one.x += one.pushX * dt;
    one.y += one.pushY * dt;
    const less = math.max(0, 1 - 10 * dt);
    one.pushX *= less;
    one.pushY *= less;
}

/** Let a hurler throw. Gives which way it walks: 1 to the keeper, -1 away from them, 0 for neither. */
function hurl(one: Monster, frames: Frames, dt: number): number {
    if (one.swing >= 0) {
        const held = one.swing < frames.time;
        one.swing += dt;
        if (held && one.swing >= frames.time) {
            // Some of them throw at where the keeper is going
            const ahead = math.rnd(1) * walkSpeed();
            throwBomb(one.x, one.y, keeper.x + walk.x * ahead, keeper.y + walk.y * ahead);
        }
        if (one.swing >= frames.time * frames.count) one.swing = -1;
        return 0;
    }

    one.wait -= dt;
    // It has to be seen, to be fair: not from outside the picture, nor from under the trees
    const seen = inView(one) && !inForest(one.x, one.y);
    if (one.far > THROW_FROM || !seen) return 1;
    if (one.wait <= 0) {
        one.swing = 0;
        one.wait = THROW_EVERY * math.rndRange(0.8, 1.3);
    }
    return one.far < TOO_NEAR ? -1 : 0;
}

/** Let a brute slam the ground when the keeper is near. Gives whether it is at it. */
function slam(one: Monster, { radius, damage }: Slam, dt: number): boolean {
    if (one.swing >= 0) {
        const up = one.swing < ARMS_DOWN;
        one.swing += dt;
        if (up && one.swing >= ARMS_DOWN) {
            rise(one.aimX, one.aimY, 8, 'dust');
            play('slam');
            const dx = keeper.x - one.aimX;
            const dy = (keeper.y - one.aimY) * SLANT;
            if (dx * dx + dy * dy < radius * radius) hurtKeeper(damage, true);
        }
        if (one.swing >= SLAM_OVER) {
            one.swing = -1;
            one.wait = SLAM_EVERY;
        }
        return true;
    }

    one.wait -= dt;
    if (one.wait > 0 || one.far > SLAM_FROM) return false;
    one.swing = 0;
    const dx = keeper.x - one.x;
    const dy = keeper.y - one.y;
    const part = SLAM_AHEAD / math.max(Math.sqrt(dx * dx + dy * dy), 1);
    one.aimX = one.x + dx * math.min(part, 1);
    one.aimY = one.y + dy * math.min(part, 1);
    return true;
}

/** Let an elder charge when the keeper is not near. Gives whether it is at it. */
function charge(one: Monster, { from, to, long, speed, damage }: Charge, dt: number): boolean {
    const dx = keeper.x - one.x;
    const dy = keeper.y - one.y;
    if (!one.charge) {
        one.chargeIn -= dt;
        if (one.chargeIn > 0 || one.swing >= 0 || one.far < from || one.far > to) return false;
        // Not from outside the picture, nor from under the trees
        if (!inView(one) || inForest(one.x, one.y)) return false;
        one.charge = { clock: 0, x: 1, y: 0, went: 0, hit: false, rests: 0 };
        play('warning');
    }

    const now = one.charge;
    if (now.rests > 0) {
        now.rests -= dt;
        one.clock -= dt;
        if (now.rests > 0) return true;
        one.charge = undefined;
        one.chargeIn = CHARGE_EVERY;
        return false;
    }
    const stood = now.clock < CHARGE_AIMS;
    now.clock += dt;
    if (now.clock < CHARGE_TURNS) {
        // It runs to where the keeper will be, so whoever only walks on is hit
        const wait = CHARGE_AIMS - now.clock + Math.sqrt(dx * dx + dy * dy) / speed;
        const ahead = wait * walkSpeed();
        const toX = dx + walk.x * ahead;
        const toY = dy + walk.y * ahead;
        const len = math.max(1, Math.sqrt(toX * toX + toY * toY));
        now.x = toX / len;
        now.y = toY / len;
    }
    if (now.clock < CHARGE_AIMS) {
        one.clock -= dt;
        return true;
    }
    if (stood) play('charge');

    const step = speed * dt;
    const free = !inForest(one.x + now.x * step, one.y + now.y * step);
    if (free) {
        one.x += now.x * step;
        one.y += now.y * step;
    }
    now.went += step;
    one.left = now.x < 0;
    // Its legs go faster too
    one.clock += dt * 1.5;
    if (math.rnd() < 0.5) rise(one.x, one.y + 4, 1, 'dust');
    if (!now.hit && one.far < CHARGE_HITS) {
        now.hit = true;
        hurtKeeper(math.flr((damage * run.time) / 60), true);
    }
    if (!free || now.went >= long) now.rests = CHARGE_RESTS;
    return true;
}

// To find who stands near whom without asking every pair, the arena is cut into cells. `first` has
// the number of one monster of each cell, and `after` for each monster the next one of its cell.
const CELL = 16;
let first = new Int16Array(0);
let after = new Int16Array(0);
let cols = 0;

function sortIntoCells(): void {
    if (first.length === 0) {
        // A cell more on each side, so that every cell has neighbours
        cols = math.ceil(arena.w / CELL) + 2;
        first = new Int16Array(cols * (math.ceil(arena.h / CELL) + 2));
    }
    if (after.length < crowd.length) after = new Int16Array(crowd.length + 64);
    first.fill(-1);
    for (let i = 0; i < crowd.length; i++) {
        const one = crowd[i];
        // Thrown back or pushed, it stays in the arena
        one.x = math.clamp(one.x, 0, arena.w - 1);
        one.y = math.clamp(one.y, 0, arena.h - 1);
        const cell = cellOf(one);
        after[i] = first[cell];
        first[cell] = i;
    }
}

function cellOf({ x, y }: Monster): number {
    return (math.flr(y / CELL) + 1) * cols + math.flr(x / CELL) + 1;
}

/**
 * Push a monster and those near it apart. Each pair is looked at once: two small ones by the first of
 * them, and all others by the larger one, which looks further. The one further from the keeper gives
 * way more, or those behind would press the ones in front into a heap, and a small one gives way to a
 * large one.
 */
function pushApart(one: Monster, i: number): void {
    const large = one.kind.size > CELL;
    const reach = large ? 2 : 1;
    const cell = cellOf(one);
    for (let row = -reach; row <= reach; row++) {
        for (let col = -reach; col <= reach; col++) {
            for (let j = first[cell + row * cols + col] ?? -1; j >= 0; j = after[j]) {
                const other = crowd[j];
                const otherLarge = other.kind.size > CELL;
                if (large === otherLarge ? j <= i : otherLarge) continue;
                // What flies is over those that walk
                if (one.kind.flies !== other.kind.flies) continue;
                const dx = one.x - other.x;
                const dy = (one.y - other.y) * SLANT;
                const size = (one.kind.size + other.kind.size) / 2;
                const square = dx * dx + dy * dy;
                if (square >= size * size) continue;
                const far = Math.sqrt(square);
                // Two at the same place go left and right
                const push = far > 0.1 ? ((size - far) / far) * PUSH : 0;
                const x = push > 0 ? dx * push : 0.5;
                const y = (dy * push) / SLANT;
                let share = one.far > other.far ? OUTER : 1 - OUTER;
                if (large !== otherLarge) share = YIELDS;
                one.x += x * share;
                one.y += y * share;
                other.x -= x * (1 - share);
                other.y -= y * (1 - share);
            }
        }
    }
}

/** The size of the largest monster, for how far away one can stand and still be touched. */
const MOST_SIZE = 48;

/**
 * Do something with each monster that a circle on the ground touches. `x` and `y` are its middle
 * and `reach` its radius. Call it after `updateCrowd`, which sorts them into their cells.
 */
export function forNear(x: number, y: number, reach: number, act: (one: Monster) => void): void {
    // A few pixels more, as they were pushed since they were sorted
    const far = reach + MOST_SIZE / 2 + 4;
    const left = math.max(0, math.flr((x - far) / CELL) + 1);
    const right = math.min(cols - 1, math.flr((x + far) / CELL) + 1);
    const top = math.max(0, math.flr((y - far / SLANT) / CELL) + 1);
    const bottom = math.min(first.length / cols - 1, math.flr((y + far / SLANT) / CELL) + 1);
    for (let cy = top; cy <= bottom; cy++) {
        for (let cx = left; cx <= right; cx++) {
            for (let i = first[cy * cols + cx]; i >= 0; i = after[i]) {
                const one = crowd[i];
                const dx = one.x - x;
                const dy = (one.y - y) * SLANT;
                const touch = reach + one.kind.size / 2;
                if (one.health > 0 && dx * dx + dy * dy < touch * touch) act(one);
            }
        }
    }
}

/**
 * Do something with each monster that a ring on the ground came to as it grew from one radius to
 * another. `act` also gets the way from the middle to the monster, 1 long, and how far it is.
 */
export function forRing(
    x: number,
    y: number,
    from: number,
    to: number,
    act: (one: Monster, wayX: number, wayY: number, far: number) => void,
): void {
    forNear(x, y, to, (one) => {
        const dx = one.x - x;
        const dy = one.y - y;
        const far = Math.sqrt(dx * dx + dy * dy * SLANT * SLANT);
        if (far <= from || far > to) return;
        const len = math.max(far, 1);
        act(one, dx / len, dy / len, far);
    });
}

/** The monsters in the picture that are nearest to the keeper, the nearest first. */
export function nearest(count: number): Monster[] {
    const found: Monster[] = [];
    for (const one of crowd) {
        if (one.health <= 0 || !inView(one)) continue;
        let at = found.length;
        while (at > 0 && found[at - 1].far > one.far) at--;
        if (at >= count) continue;
        found.splice(at, 0, one);
        if (found.length > count) found.pop();
    }
    return found;
}

/** Any of the monsters in the picture that are so far from the keeper, or undefined with none there. */
export function anyBetween(from: number, to: number): Monster | undefined {
    let found: Monster | undefined;
    let count = 0;
    for (const one of crowd) {
        if (one.health <= 0 || one.far < from || one.far > to || !inView(one)) continue;
        // Each of them is as likely to stay the one
        count++;
        if (math.rndInt(count) === 0) found = one;
    }
    return found;
}

/**
 * Hit a monster, and throw it back unless both pushes are left out. One that has no health left stays
 * until `clearDead`.
 */
export function strike(one: Monster, damage: number, pushX?: number, pushY?: number): void {
    one.health -= damage;
    play('hit');
    shove(one, pushX ?? one.pushX / one.kind.light, pushY ?? one.pushY / one.kind.light);
    const high = one.kind.high + (one.kind.flies ? FLIES_AT : 0);
    one.count = showNumber(one.x, one.y - high, damage, 'monster', one.count);
}

/** Throw a monster back, at so many pixels a second. In all it goes a tenth of that, and a heavy one less. */
export function shove(one: Monster, pushX: number, pushY: number): void {
    one.flash = FLASH_TIME;
    one.pushX = pushX * one.kind.light;
    one.pushY = pushY * one.kind.light;
    // A hit in time stops its throw
    if (one.swing >= 0 && one.kind.throws && one.swing < one.kind.throws.time) one.swing = -1;
}

/** Let those that were killed fall, once all weapons had their turn. */
export function clearDead(): void {
    for (let i = crowd.length - 1; i >= 0; i--) {
        const one = crowd[i];
        if (one.health > 0) continue;
        crowd[i] = crowd[crowd.length - 1];
        crowd.pop();
        run.kills++;
        play('kill');
        // It has an end of its own
        if (one.kind.boss) continue;
        fall(one);
        if (one.kind.elder) leaveChest(one.x, one.y);
        leaveDrop(one.x, one.y, one.kind.worth);
    }
}

/** Send all of them back where they came from. */
export function banish(): void {
    for (const one of crowd) fall(one);
    crowd = [];
}

/** Send back all that are so near a place, on the ground. Returns how many it were. */
export function banishNear(x: number, y: number, radius: number): number {
    const before = crowd.length;
    crowd = crowd.filter((one) => {
        const dx = one.x - x;
        const dy = (one.y - y) * SLANT;
        if (dx * dx + dy * dy > radius * radius) return true;
        fall(one);
        return false;
    });
    return before - crowd.length;
}

function fall(one: Monster): void {
    one.clock = 0;
    fallen.push(one);
    if (inView(one)) rise(one.x, one.y, 4, 'death');
}

function inView({ x, y }: Monster): boolean {
    return x > view.x - 16 && y > view.y && x < view.x + view.w + 16 && y < view.y + view.h + 32;
}

/** Draw the health of the elder ones over them. */
export function drawElders(): void {
    for (const one of crowd) {
        if (!one.kind.elder || !inView(one)) continue;
        const x = math.flr(one.x) - ELDER_BAR / 2;
        const y = math.flr(one.y) - one.kind.high - 6;
        const full = math.ceil((one.health / one.full) * ELDER_BAR);
        gfx.rectfill(x - 1, y - 1, x + ELDER_BAR, y + 2, COL_BLACK);
        gfx.rectfill(x, y, x + full - 1, y + 1, COL_FLAME);
    }
}

/** Whether a monster stands so near in front of a place that it can hide who stands there. */
export function isCovered(x: number, y: number): boolean {
    return crowd.some((one) => {
        const below = one.y - y;
        const { boss, high } = one.kind;
        return (
            below >= 0 && below < (boss ? high : 32) && math.abs(one.x - x) < (boss ? high / 2 : 16)
        );
    });
}

/** Draw on the ground where the slams will come down, and the lanes of the charges. */
export function drawBlowMarks(): void {
    for (const one of crowd) {
        const { kind, charge: now, swing, aimX, aimY } = one;
        if (kind.charges && now && now.clock < CHARGE_AIMS) {
            drawLane(one, now, kind.charges.long, LANE, now.clock / CHARGE_AIMS);
        }
        if (!kind.slams || swing < 0 || swing >= ARMS_DOWN) continue;
        drawDanger(aimX, aimY, kind.slams.radius, swing / ARMS_DOWN);
    }
}

export function drawCrowdShadows(): void {
    for (const one of crowd) {
        if (one.kind.boss || !inView(one)) continue;
        if (one.climbs > 0) {
            drawClimber(one);
        } else if (one.kind.size > CELL) {
            fillEllipse(math.flr(one.x), math.flr(one.y), 12, 3.5, COL_SHADOW);
        } else {
            gfx.spr(SHADOW, math.flr(one.x) - 8, math.flr(one.y) - 8);
        }
    }
}

/** Draw one that climbs out of the ground, as far as it is out, and its hole. */
function drawClimber(one: Monster): void {
    const { x, y, left, kind, climbs } = one;
    const gone = CLIMB - climbs;
    // The hole opens first, and shuts under the one that is out
    drawHole(x, y, HOLE * math.clamp(math.min(gone / 0.25, climbs / 0.15), 0, 1), gone);
    const wide = kind.walk.wide ?? 1;
    const out = math.clamp((gone - 0.25) / (CLIMB - 0.4), 0, 1);
    const high = math.flr(wide * CELL * out);
    if (high < 1) return;
    const across = math.flr(x) - (wide * CELL) / 2 + (left ? 1 : 0);
    const top = math.flr(y) + wide - high;
    gfx.clip(across - view.x, top - view.y, wide * CELL, high);
    gfx.spr(kind.walk.first + (one.flash > 0 ? FLASH : 0), across, top, wide, wide, left);
    gfx.clip();
}

/** Queue the monsters between `gfx.dlBegin` and `gfx.dlEnd`, sorted by where their feet are. */
export function drawCrowd(): void {
    for (const one of crowd) {
        if (one.kind.boss || one.climbs > 0 || !inView(one)) continue;
        drawMonster(one, spriteOf(one), one.flash > 0);
    }
    for (const one of fallen) {
        const { death } = one.kind;
        const over = one.clock > death.count * death.time;
        if (!inView(one) || (over && math.flr(one.clock * 20) % 2 === 0)) continue;
        // The first moment of its fall still shows the hit
        drawMonster(one, lastFrame(death, one.clock), one.clock < FLASH_TIME);
    }
}

function spriteOf({ kind, swing, clock, charge: now }: Monster): number {
    // It bends before it charges, and to get its breath after it
    if (now && kind.slams && (now.clock < CHARGE_AIMS || now.rests > 0))
        return kind.slams.frames.first;
    if (swing >= 0 && kind.throws) return lastFrame(kind.throws, swing);
    if (swing >= 0 && kind.slams) {
        // It bends, raises its arms, brings them down and gets up
        const { first, wide } = kind.slams.frames;
        const at = [ARMS_UP, ARMS_DOWN, ARMS_DOWN + 0.22].filter((time) => swing >= time).length;
        return first + at * (wide ?? 1);
    }
    return loopFrame(kind.walk, clock);
}

function drawMonster({ kind, x, y, left, clock }: Monster, sprite: number, lit: boolean): void {
    const wide = kind.walk.wide ?? 1;
    const foot = math.flr(y);
    // One that flies goes up and down a little
    const up = kind.flies ? FLIES_AT + math.flr(Math.sin(clock * 5) * 2) : 0;
    const top = foot - wide * CELL + wide - up;
    const across = math.flr(x) - (wide * CELL) / 2 + (left ? 1 : 0);
    gfx.dlSpr(foot, sprite + (lit ? FLASH : 0), across, top, wide, wide, left);
}
