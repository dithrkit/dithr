// The lock on the enemy whose word is being typed. It has to be plain at a glance which one that is, as
// it is often not the nearest: brackets close round it, a line of dots leads to it from the ship, and
// all other words go dim. A wrong key turns the brackets red and shakes the word, so that the eye
// goes back to the letter that was meant.

import type { Foe } from './foes';
import { NEXT, RAMP } from './sheet';
import { printMiddle } from './view';

/** Seconds the brackets take to close, and seconds a wrong key shows. */
const CLOSING = 0.16;
const MISS_TIME = 0.3;
/** After this many wrong keys in a row the way out is shown. */
const HELP_AFTER = 3;
/** Pixels between two dots of the line. */
const DOTS = 9;

export const lock = {
    foe: undefined as Foe | undefined,
    /** Seconds since it was locked, and seconds the last wrong key still shows. */
    age: 0,
    miss: 0,
    /** Wrong keys in a row. */
    misses: 0,
};

export function setLock(foe: Foe | undefined): void {
    if (foe !== lock.foe) lock.age = 0;
    lock.foe = foe;
    lock.miss = 0;
    lock.misses = 0;
}

/** A wrong key while a word is locked. */
export function missLock(): void {
    lock.miss = MISS_TIME;
    lock.misses++;
}

export function updateLock(dt: number): void {
    lock.age += dt;
    lock.miss = math.max(lock.miss - dt, 0);
}

/** How far the word is to the side, while it shakes. */
export function lockShake(): number {
    return lock.miss > 0 ? math.round(math.sin(lock.miss * 70) * 2) : 0;
}

/** The colour of all that marks the target. */
export function lockColour(): number {
    return lock.miss > 0 ? RAMP.lamp[2] : NEXT;
}

/** Draw the dots from the ship's nose to the target's own. They run towards it. */
export function drawAim(x: number, y: number, toX: number): void {
    const { foe } = lock;
    if (!foe) return;
    const dx = toX - x;
    const dy = foe.y - y;
    const far = math.sqrt(dx * dx + dy * dy);
    if (dx <= 0) return;
    for (let at = (lock.age * 40) % DOTS; at < far; at += DOTS) {
        const left = math.flr(x + (dx * at) / far);
        const top = math.flr(y + (dy * at) / far);
        gfx.rectfill(left, top, left + 1, top, lockColour());
    }
}

/** Draw the brackets round the target: its middle, half its width, and how far it goes up and down. */
export function drawBrackets(x: number, y: number, half: number, up: number, down: number): void {
    const open = math.max(1 - lock.age / CLOSING, 0);
    const by = math.round(open * open * 26);
    const left = math.flr(x) - half - by;
    const right = math.flr(x) + half + by;
    const top = math.max(math.flr(y) - up, 1) - by;
    const bottom = math.flr(y) + down + by;
    // Dark below, so that they show on the planet too
    drawCorners(left + 1, top + 1, right + 1, bottom + 1, RAMP.space[0]);
    drawCorners(left, top, right, bottom, lockColour());
    if (lock.misses < HELP_AFTER) return;
    gfx.font('sm', 'mavee', 'bold');
    // Below the brackets in the top row, where there is no room above
    printMiddle('Backspace: let go', x, top > 12 ? top - 11 : bottom + 4, RAMP.cream[4]);
}

function drawCorners(left: number, top: number, right: number, bottom: number, c: number): void {
    for (const [x, way] of [
        [left, 1],
        [right, -1],
    ]) {
        for (const [y, turn] of [
            [top, 1],
            [bottom, -1],
        ]) {
            gfx.line(x, y, x + way * 7, y, c);
            gfx.line(x, y + turn, x + way * 7, y + turn, c);
            gfx.line(x, y, x, y + turn * 7, c);
            gfx.line(x + way, y, x + way, y + turn * 7, c);
        }
    }
}
