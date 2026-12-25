// The panel below the field: the keyboard with the next key lit, the shield, the streak, the
// hyperdrive and the finger that the next key is for.

import { FINGERS, fingerOf, layout } from './layout';
import { DRIVE_MOST, run, SHIELD_MOST } from './run';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, view } from './view';

const KEY_W = 15;
const KEY_H = 13;
/** How far each row of keys is to the right. */
const INDENT = [0, 4, 11];
const BOARD_W = KEY_W * 10 + 28;

/** The colours of the fingers, the same for both hands: the key, and its lit upper edge. */
const { fire, lamp, sea, steel } = RAMP;
const TINTS = [
    [lamp[1], lamp[3]],
    [fire[2], fire[4]],
    [sea[2], sea[4]],
    [steel[2], steel[4]],
];

/** Keys that were just typed, with the seconds they stay lit. */
const pressed = new Map<string, { left: number; right: boolean }>();

export function lightKey(char: string, right: boolean): void {
    pressed.set(char, { left: 0.16, right });
}

export function updatePanel(dt: number): void {
    for (const [char, light] of pressed) {
        light.left -= dt;
        if (light.left <= 0) pressed.delete(char);
    }
}

/** Draw the panel, with a key lit as the next one, or none. */
export function drawPanel(next: string | undefined): void {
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
    drawKeyboard(left + 8, top - 2, next);

    // A picture too narrow for both sides has the shield above the field
    if (left < 130) {
        drawShield(math.flr(view.w / 2) - 60, 6);
        return;
    }
    const side = math.flr((left - 124) / 2);
    gfx.font('md');
    gfx.print('Shield', side, top + 6, RAMP.cream[3]);
    drawShield(side, top + 21);
    gfx.font('md', 'mavee', 'bold');
    gfx.print(`Streak ${run.streak}`, side, top + 33, NEXT);

    const right = left + BOARD_W + side;
    const isFull = run.drive >= DRIVE_MOST;
    gfx.font('md');
    gfx.print('Hyperdrive', right, top + 6, RAMP.cream[3]);
    drawMeter(right, top + 21, run.drive, DRIVE_MOST, RAMP.cyan[1], RAMP.cyan[2]);
    const finger = next === undefined ? -1 : fingerOf(next);
    gfx.font('md', 'mavee', 'bold');
    // The finger stays: a full drive says so in the field
    if (finger >= 0) gfx.print(FINGERS[finger], right, top + 33, WHITE);
    if (isFull) drawMeter(right, top + 21, DRIVE_MOST, DRIVE_MOST, blink(), WHITE);
}

function blink(): number {
    return math.flr(run.time * 4) % 2 === 0 ? RAMP.cyan[1] : RAMP.cyan[2];
}

function drawShield(x: number, y: number): void {
    const [colour, edge] = run.shield > 4 ? [sea[3], sea[5]] : [lamp[2], lamp[3]];
    drawMeter(x, y, run.shield, SHIELD_MOST, colour, edge);
}

function drawMeter(
    x: number,
    y: number,
    value: number,
    most: number,
    colour: number,
    edge: number,
): void {
    for (let i = 0; i < most; i++) {
        const isLit = i < value;
        box(x + i * 10, y, 8, 6, isLit ? colour : steel[1]);
        if (isLit) box(x + i * 10, y, 8, 1, edge);
    }
}

function drawKeyboard(x: number, y: number, next: string | undefined): void {
    box(x - 8, y - 4, BOARD_W, view.h - y + 5, steel[2], 1);
    box(x - 7, y - 3, BOARD_W - 2, view.h - y + 4, INK, 1);
    gfx.font('sm', 'mavee mono', 'bold');
    layout.rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
            drawKey(row[i], x + i * KEY_W + INDENT[j], y + j * KEY_H, row[i] === next);
        }
    });
    box(x + 40, y + 3 * KEY_H, 86, 10, steel[1], 1);
    box(x + 41, y + 3 * KEY_H, 84, 1, steel[3]);
}

function drawKey(char: string, x: number, y: number, isNext: boolean): void {
    const finger = fingerOf(char);
    const tint = TINTS[math.min(finger, 7 - finger)];
    const known = run.keys.includes(char);
    const light = pressed.get(char);
    let [colour, edge, ink]: number[] = known
        ? [tint[0], tint[1], WHITE]
        : [steel[1], steel[1], steel[3]];
    if (isNext) [colour, edge, ink] = [NEXT, WHITE, INK];
    if (light) [colour, edge, ink] = light.right ? [WHITE, WHITE, INK] : [lamp[2], lamp[3], INK];
    const down = light ? 1 : 0;
    if (isNext) box(x - 2, y - 2, KEY_W + 3, KEY_H + 3, WHITE, 1);
    box(x, y + down, KEY_W - 1, KEY_H - 1, colour, 1);
    box(x + 1, y + down, KEY_W - 3, 1, edge);
    gfx.print(char.toUpperCase(), x + 4, y + 2 + down, ink);
    if (layout.bumps.includes(char)) box(x + 5, y + KEY_H - 3, 4, 1, isNext ? INK : RAMP.cream[2]);
}
