// The picture of the keyboard, at the bottom of every screen where something is typed. The flight colours
// the keys by finger, and the ship's log by how well they go.

import { fingerOf, keyOf, layout } from './layout';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, view } from './view';

const { fire, lamp, sea, steel } = RAMP;

const KEY_W = 15;
const KEY_H = 13;
/** How far each row of keys is to the right. */
const INDENT = [0, 4, 11];
export const BOARD_W = KEY_W * 10 + 28;
/** The room that the words beside the keyboard need. */
const SIDE_W = 124;

/** The colours of a key: its face, its upper edge and its letter. */
export type KeyLook = readonly [number, number, number];

/** The colours of the fingers, the same for both hands. */
const TINTS: readonly KeyLook[] = [
    [lamp[1], lamp[3], WHITE],
    [fire[2], fire[4], WHITE],
    [sea[2], sea[4], WHITE],
    [steel[2], steel[4], WHITE],
];
const UNKNOWN: KeyLook = [steel[1], steel[1], steel[3]];

/** How plainly the next key is shown: lit, with a line round it, or not at all. */
export type Hint = 'full' | 'faint' | 'none';

/** Keys that were just typed, with the seconds they stay lit. */
const pressed = new Map<string, { left: number; right: boolean }>();

export function lightKey(char: string, right: boolean): void {
    pressed.set(keyOf(char).key, { left: 0.16, right });
}

export function updateKeyboard(dt: number): void {
    for (const [char, light] of pressed) {
        light.left -= dt;
        if (light.left <= 0) pressed.delete(char);
    }
}

/** The look of a key by its finger, or a dark one if it is not among those that are known. */
export function fingerLook(char: string, known: string): KeyLook {
    const finger = fingerOf(char);
    return known.includes(char) ? TINTS[math.min(finger, 7 - finger)] : UNKNOWN;
}

/**
 * Draw the panel with the keyboard in its middle. Gives where the words on its left and its right go,
 * or nothing if the picture is too narrow for them.
 */
export function drawBoard(
    lookOf: (char: string) => KeyLook,
    next?: string,
    hint: Hint = 'none',
): { left: number; right: number } | undefined {
    const top = view.field;
    box(0, top, view.w, view.h - top, steel[0]);
    box(0, top, view.w, 1, steel[3]);
    box(0, top + 1, view.w, 1, steel[1]);
    for (const x of [6, view.w - 9]) {
        for (const y of [top + 6, view.h - 8]) {
            box(x, y, 3, 3, steel[2]);
            gfx.pset(x, y, steel[4]);
        }
    }
    const left = math.flr((view.w - BOARD_W) / 2);
    const x = left + 8;
    const y = top - 2;
    box(left, y - 4, BOARD_W, view.h - y + 5, steel[2], 1);
    box(left + 1, y - 3, BOARD_W - 2, view.h - y + 4, INK, 1);
    const wanted = next === undefined ? undefined : keyOf(next);
    gfx.font('sm', 'mavee mono', 'bold');
    layout.rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
            const shown = row[i] === wanted?.key ? hint : 'none';
            drawKey(row[i], x + i * KEY_W + INDENT[j], y + j * KEY_H, lookOf(row[i]), shown);
        }
    });
    drawBar(x + 40, y + 3 * KEY_H, 86, ' ', next === ' ' && hint !== 'none');
    // Shift is for the other hand than the one that types the letter
    const isShift = wanted?.shift === true && hint !== 'none';
    const isLeft = next !== undefined && fingerOf(next) < 4;
    drawBar(x + 2, y + 3 * KEY_H, 34, 'Shift', isShift && !isLeft);
    drawBar(x + 130, y + 3 * KEY_H, 34, 'Shift', isShift && isLeft);

    const side = math.flr((left - SIDE_W) / 2);
    return side >= 3 ? { left: side, right: left + BOARD_W + side } : undefined;
}

/** Draw a key of the lowest row: the space bar, or a Shift key with its name. */
function drawBar(x: number, y: number, w: number, name: string, isNext: boolean): void {
    const light = pressed.get(name);
    let [face, edge, ink]: number[] = [steel[1], steel[3], steel[3]];
    if (isNext) [face, edge, ink] = [NEXT, WHITE, INK];
    if (light) [face, edge] = light.right ? [WHITE, WHITE] : [lamp[2], lamp[3]];
    box(x, y, w, 10, face, 1);
    box(x + 1, y, w - 2, 1, edge);
    if (name === ' ') return;
    gfx.font('sm');
    gfx.print(name, x + math.flr((w - gfx.textWidth(name)) / 2), y, ink);
}

function drawKey(char: string, x: number, y: number, look: KeyLook, hint: Hint): void {
    const light = pressed.get(char);
    let [face, edge, ink]: readonly number[] = look;
    if (hint === 'full') [face, edge, ink] = [NEXT, WHITE, INK];
    if (light) [face, edge, ink] = light.right ? [WHITE, WHITE, INK] : [lamp[2], lamp[3], INK];
    const down = light ? 1 : 0;
    if (hint !== 'none') box(x - 2, y - 2, KEY_W + 3, KEY_H + 3, hint === 'full' ? WHITE : NEXT, 1);
    if (hint === 'faint') box(x - 1, y - 1, KEY_W + 1, KEY_H + 1, INK, 1);
    box(x, y + down, KEY_W - 1, KEY_H - 1, face, 1);
    box(x + 1, y + down, KEY_W - 3, 1, edge);
    gfx.print(char.toUpperCase(), x + 4, y + 2 + down, ink);
    const bump = hint === 'full' ? INK : RAMP.cream[2];
    if (layout.bumps.includes(char)) box(x + 5, y + KEY_H - 3, 4, 1, bump);
}
