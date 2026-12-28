// What only shows what happened: the numbers over what was hit, and the motes that rise from the dead.

import { print } from './letters';
import { settings } from './save';
import {
    COL_BLACK,
    COL_CREAM,
    COL_CYAN,
    COL_FLAME,
    COL_GREEN,
    COL_ORANGE,
    COL_PALE,
    COL_RED,
    COL_RUNE,
    COL_RUNE_LIT,
    COL_STONE,
    COL_VIOLET,
} from './sheet';

/** Past these the oldest makes room, so that a crowd that dies at once costs no more to draw. */
const MOST_NUMBERS = 40;
const MOST_MOTES = 200;
const NUMBER_TIME = 0.5;
const MOTE_TIME = 0.8;

/** Whose number it is, for its colour: a monster's, the keeper's, or what the keeper gets back. */
const NUMBER_COLS = { monster: COL_CREAM, keeper: COL_RED, heal: COL_GREEN };
/** The colours of motes, young and old. */
const MOTE_COLS = {
    death: [COL_VIOLET, COL_RUNE],
    level: [COL_RUNE_LIT, COL_CYAN],
    chest: [COL_FLAME, COL_ORANGE],
    dust: [COL_PALE, COL_STONE],
};

interface Rising {
    x: number;
    y: number;
    clock: number;
}
/** A number over something. */
export interface Count extends Rising {
    value: number;
    col: number;
}
let numbers: Count[] = [];
let motes: (Rising & { sway: number; cols: number[] })[] = [];

export function resetEffects(): void {
    numbers = [];
    motes = [];
}

/**
 * Show a number over something that was hit or healed. Give the one it got last time as `last`:
 * while that is still seen, the new value is added to it, so that nothing has two.
 */
export function showNumber(
    x: number,
    y: number,
    value: number,
    whose: keyof typeof NUMBER_COLS,
    last?: Count,
): Count {
    if (last && last.clock < NUMBER_TIME) {
        last.x = x;
        last.y = y;
        last.value += value;
        last.clock = 0;
        return last;
    }
    if (numbers.length >= MOST_NUMBERS) {
        // Whoever still holds it gets a new one the next time
        const oldest = numbers.shift();
        if (oldest) oldest.clock = NUMBER_TIME;
    }
    const count = { x, y, clock: 0, value, col: NUMBER_COLS[whose] };
    numbers.push(count);
    return count;
}

/** Let motes rise from a place on the ground. */
export function rise(x: number, y: number, count: number, why: keyof typeof MOTE_COLS): void {
    for (let i = 0; i < count; i++) {
        if (motes.length >= MOST_MOTES) motes.shift();
        motes.push({
            x: x + math.rndRange(-6, 6),
            y: y - math.rndRange(3, 10),
            clock: -math.rnd(0.3),
            sway: math.rnd(7),
            cols: MOTE_COLS[why],
        });
    }
}

export function updateEffects(dt: number): void {
    for (const one of numbers) one.clock += dt;
    for (const one of motes) one.clock += dt;
    numbers = numbers.filter((one) => one.clock < NUMBER_TIME);
    // The motes are in the order of age, or nearly, so what is over is at the front
    while (motes.length > 0 && motes[0].clock >= MOTE_TIME) motes.shift();
}

export function drawEffects(): void {
    for (const { x, y, clock, sway, cols } of motes) {
        if (clock < 0 || clock >= MOTE_TIME) continue;
        const px = x + Math.sin(clock * 10 + sway) * 2;
        const py = y - clock * 26;
        gfx.pset(px, py, clock < MOTE_TIME / 2 ? cols[0] : cols[1]);
        if (clock < MOTE_TIME / 3) gfx.pset(px, py + 1, cols[1]);
    }
    if (!settings.numbers) return;
    for (const { x, y, clock, value, col } of numbers) {
        const text = String(value);
        const left = math.flr(x) - math.flr(gfx.textWidth(text) / 2);
        outlined(text, left, math.flr(y - math.min(6, clock * 20)), col);
    }
}

/** Text with a dark line round it, to be read on any ground. */
export function outlined(text: string, x: number, y: number, col: number, scale = 1): void {
    print(text, x - scale, y, COL_BLACK, scale);
    print(text, x + scale, y, COL_BLACK, scale);
    print(text, x, y - scale, COL_BLACK, scale);
    print(text, x, y + scale, COL_BLACK, scale);
    print(text, x, y, col, scale);
}
