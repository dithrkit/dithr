// The night: which monsters come, how many, and when.
//
// The crowd is kept at a size that grows with the minutes, so whoever kills faster meets more. On top
// of that, some things happen at their own times.

import { arena, view } from './arena';
import { addMonster, crowd } from './crowd';
import { BRUTES, ELDERS, FLYERS, HURLERS, WALKERS, type Kind } from './kinds';
import { run } from './run';
import { play } from './sound';

/** How many there are to be at the start of each minute. Between two it goes evenly from one to the other. */
const CROWD = [12, 30, 50, 66, 80, 92, 106, 122, 145, 180, 230];
/** A crowd that was cut down is back after this many seconds. */
const REFILL = 9;

/** How many hurlers and brutes there are to be at the start of each minute. */
const HURLER_CROWD = [0, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9];
const BRUTE_CROWD = [0, 0, 0, 0, 1, 2, 3, 4, 8, 8, 8];
/** Seconds until another one comes, so that whoever kills them has some peace. */
const HURLER_REFILL = 4;
const BRUTE_REFILL = 7;
/** From this second on brutes come four at a time. */
const BRUTE_GROUPS = 480;
const BRUTE_GROUP = 4;

/** From this second on flocks come, one after so many seconds, each of so many. */
const FLOCKS = 120;
const FLOCK_EVERY = 16;
const FLOCK = 10;
/** From this second on every other flock sweeps across the picture in a line instead. */
const SWEEPS = 360;
/** How much faster it is then, and how far apart they fly: the keeper can pass between two. */
const SWEEP_FASTER = 1.7;
const SWEEP_GAP = 38;

/** The seconds at which an elder comes, and at which a ring of walkers closes in. */
const ELDER_TIMES = [180, 300, 420];
const RING_TIMES = [350, 510];
const RING = 44;

/**
 * So many seconds before an elder comes the crowd begins to thin out, to this share of its size, and it
 * stays thin until the elder is dead, or for so long at most.
 */
const CALM_BEFORE = 10;
const CALM_SHARE = 0.5;
const CALM_MOST = 45;

/** Walkers that are due, seconds until the next of the others can come, and flocks so far. */
let toCome = 0;
let hurlerIn = 0;
let bruteIn = 0;
let flockIn = 0;
let flocks = 0;
/** How many of the times above are past. */
let elders = 0;
let rings = 0;

export function resetNight(): void {
    toCome = 0;
    hurlerIn = 0;
    bruteIn = 0;
    flockIn = 0;
    flocks = 0;
    elders = 0;
    rings = 0;
}

/** Let come who is due. Call it before `updateCrowd`. */
export function updateNight(dt: number): void {
    let hurlers = 0;
    let brutes = 0;
    let elderLives = false;
    for (const { kind } of crowd) {
        if (kind === HURLERS) hurlers++;
        if (kind === BRUTES) brutes++;
        if (kind === ELDERS) elderLives = true;
    }

    const calm = isCalm(elderLives);
    const wanted = wantedNow(CROWD) * (calm ? CALM_SHARE : 1);
    if (crowd.length - hurlers < wanted) toCome += (wanted / REFILL) * dt;
    for (; toCome >= 1; toCome--) addMonster(WALKERS);

    hurlerIn -= dt;
    if (hurlerIn <= 0 && hurlers < math.flr(wantedNow(HURLER_CROWD))) {
        hurlerIn = HURLER_REFILL;
        addMonster(HURLERS);
    }

    bruteIn -= dt;
    const group = run.time >= BRUTE_GROUPS ? BRUTE_GROUP : 1;
    if (!calm && bruteIn <= 0 && brutes + group <= math.flr(wantedNow(BRUTE_CROWD))) {
        bruteIn = BRUTE_REFILL;
        addGroup(BRUTES, group, 20);
    }

    flockIn -= dt;
    if (!calm && run.time >= FLOCKS && flockIn <= 0) {
        flockIn = FLOCK_EVERY;
        flocks++;
        if (run.time >= SWEEPS && flocks % 2 === 0) {
            sweep();
        } else {
            addGroup(FLYERS, FLOCK, 16);
        }
    }

    if (elders < ELDER_TIMES.length && run.time >= ELDER_TIMES[elders]) {
        elders++;
        addMonster(ELDERS);
        play('elder');
    }
    if (rings < RING_TIMES.length && run.time >= RING_TIMES[rings]) {
        rings++;
        closeIn();
    }
}

/** Whether the others leave the keeper to an elder now. */
function isCalm(elderLives: boolean): boolean {
    if (elders < ELDER_TIMES.length && run.time > ELDER_TIMES[elders] - CALM_BEFORE) return true;
    return elderLives && run.time < ELDER_TIMES[elders - 1] + CALM_MOST;
}

/** How many a table of minutes wants now. */
function wantedNow(table: number[]): number {
    const minute = math.min(run.time / 60, table.length - 1);
    const from = math.flr(minute);
    const next = table[math.min(from + 1, table.length - 1)];
    return table[from] + (next - table[from]) * (minute - from);
}

/** Let some come together, `apart` pixels round the first of them at most. */
function addGroup(kind: Kind, count: number, apart: number): void {
    const { x, y } = addMonster(kind);
    for (let i = 1; i < count; i++) {
        const one = addMonster(kind);
        one.x = x + math.rndRange(-apart, apart);
        one.y = y + math.rndRange(-apart, apart);
    }
}

/** Let flyers cross the picture side by side, from the left or from the right. */
function sweep(): void {
    const way = math.rnd() < 0.5 ? 1 : -1;
    const from = way > 0 ? view.x - 20 : view.x + view.w + 20;
    const count = math.flr(view.h / SWEEP_GAP);
    const shift = math.rnd(view.h - (count - 1) * SWEEP_GAP);
    for (let i = 0; i < count; i++) {
        const one = addMonster(FLYERS);
        // A little like an arrow, with the middle one ahead
        one.x = from - way * math.abs(i - (count - 1) / 2) * 9;
        one.y = view.y + shift + i * SWEEP_GAP;
        one.way = { x: way * SWEEP_FASTER, y: 0 };
    }
}

/** Let walkers come from all sides at once, just outside the picture. */
function closeIn(): void {
    // At the edge of the arena the keeper is not in the middle of the picture
    const midX = view.x + view.w / 2;
    const midY = view.y + view.h / 2;
    for (let i = 0; i < RING; i++) {
        const at = (i / RING) * 2 * Math.PI;
        const x = midX + Math.cos(at) * (view.w * 0.72 + 10);
        const y = midY + Math.sin(at) * (view.h * 0.72 + 20);
        // Where the arena ends, that part of the ring is missing
        if (x < 0 || y < 0 || x >= arena.w || y >= arena.h) continue;
        const one = addMonster(WALKERS);
        one.x = x;
        one.y = y;
    }
}
