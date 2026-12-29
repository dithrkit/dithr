// The status strip along the top of the screen, and at the foot the line of help and
// the box of what is read or said. Upright, the strip has two rows, and the others are under the room.

import type { Grave } from './guide';
import { player } from './player';
import {
    COL_GLOW,
    COL_GLOW_DIM,
    COL_GREY_BLUE,
    COL_INK,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_SLATE,
    COL_STONE,
    COL_STONE_DARK,
    COL_STONE_EDGE,
    COL_STONE_LIGHT,
    COL_STONE_PALE,
    COL_WHITE,
    S_BIG_KEY,
    S_COMB,
    S_FANG,
    S_FLAME,
    S_FLAME_OUT,
    S_HAMMER,
    S_KEY,
    S_LANTERN,
    S_NAME_PLATE,
    S_RING,
    S_SPADE_V,
} from './sprites';
import { onStage, roomFoot, stage } from './screen';
import { swingSign } from './lang';
import { print } from './letters';

/** What shows on a headstone while its grave good is in hand, in the order of the graves. */
export const GOODS = [S_FANG, S_RING, S_COMB];

/** How many candles fit at their full spacing before the box of what is in hand. */
const CANDLES_AT_FULL_STEP = 8;
/** Where the strip's second row is upright: how far left and down from its place in the one row. */
const ROW_LEFT = 112;
const ROW_DOWN = 26;
/** The room for the pause button at the right of the clock, upright. */
const PAUSE_W = 28;

/** The most the text in the box of what is read or said is wide, and what is beside it upright. */
const SAY_W = 360;
const SAY_BESIDE = 32;
/** From the top of one line of it to the top of the next, in pixels. */
const SAY_LINE = 12;
/** From the room's foot to the box or the line of help under it, upright. */
const UNDER_ROOM = 12;

let hint = '';
let hintTime = 0;
/** What is being read or said, or '' for nothing. The game waits while it shows. */
let sayText = '';
/** Its lines, and the width they were broken at. */
let said: string[] = [];
let saidAt = 0;
let sayTime = 0;

/** Show a line at the foot of the screen for a few seconds. */
export function showHint(text: string, seconds = 3): void {
    hint = text;
    hintTime = seconds;
}

export function clearHint(): void {
    hintTime = 0;
}

/** Show a text in a box at the foot of the screen until it is closed. */
export function say(text: string): void {
    sayText = text;
    saidAt = 0;
    breakSaid();
    sayTime = 0;
    hintTime = 0;
}

/** How wide the text in the box is. */
function sayW(): number {
    return Math.min(SAY_W, stage.w - SAY_BESIDE);
}

/** Break what is said into lines, again when the screen has another width. */
function breakSaid(): void {
    if (saidAt === sayW()) return;
    saidAt = sayW();
    said = wrap(sayText, saidAt);
}

export function saying(): boolean {
    return sayText !== '';
}

export function closeSay(): void {
    sayText = '';
    said = [];
}

/** Break a text into lines no wider than a width, at its spaces. */
export function wrap(text: string, width: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const longer = line === '' ? word : `${line} ${word}`;
        if (line !== '' && gfx.textWidth(longer) > width) {
            lines.push(line);
            line = word;
        } else {
            line = longer;
        }
    }
    if (line !== '') lines.push(line);
    return lines;
}

/**
 * Break a text that is drawn in the middle. On the short lines of an upright screen they are made
 * about as long as each other, so that no word is left alone on the last.
 */
export function wrapCentred(text: string, width: number): string[] {
    let lines = wrap(text, width);
    if (!stage.upright || lines.length < 2) return lines;
    for (let less = width - 6; less > width / 2; less -= 6) {
        const shorter = wrap(text, less);
        if (shorter.length > lines.length) break;
        lines = shorter;
    }
    return lines;
}

export function updateHud(dt: number): void {
    if (hintTime > 0) hintTime -= dt;
    sayTime += dt;
}

export function formatTime(seconds: number): string {
    const whole = math.flr(seconds);
    const m = math.flr(whole / 60);
    const s = whole % 60;
    const tenths = math.flr((seconds - whole) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}

/** The frame of something in hand: a sunken square with its corners off and its foot lit. */
function drawSlot(x: number): void {
    gfx.rectfill(x + 1, 5, x + 20, 24, COL_INK);
    gfx.line(x + 1, 4, x + 20, 4, COL_STONE_DARK);
    gfx.line(x, 5, x, 24, COL_STONE_DARK);
    gfx.line(x + 21, 5, x + 21, 24, COL_STONE_DARK);
    gfx.line(x + 1, 25, x + 20, 25, COL_STONE_LIGHT);
}

/** A headstone, 15 wide: in shade while its grave is open, and pale once it is filled, its cross alight. */
function drawStone(x: number, filled: boolean): void {
    const face = filled ? COL_STONE_PALE : COL_STONE_DARK;
    const lit = filled ? COL_STONE_EDGE : COL_STONE;
    const shade = filled ? COL_STONE_LIGHT : COL_INK;
    gfx.rectfill(x + 1, 9, x + 13, 23, face);
    gfx.rectfill(x + 2, 7, x + 12, 8, face);
    gfx.rectfill(x + 4, 6, x + 10, 6, lit);
    gfx.rectfill(x + 11, 9, x + 13, 23, shade);
    gfx.line(x + 1, 9, x + 1, 23, lit);
    gfx.line(x + 2, 7, x + 2, 8, lit);
    gfx.line(x, 24, x + 14, 24, lit);
    if (!filled) return;
    // Its cross glows, as what is carved on the stone itself does
    gfx.line(x + 7, 11, x + 7, 19, COL_GLOW_DIM);
    gfx.line(x + 5, 14, x + 9, 14, COL_GLOW_DIM);
    gfx.line(x + 6, 10, x + 6, 18, COL_GLOW);
    gfx.line(x + 4, 13, x + 8, 13, COL_GLOW);
}

export function drawHud(
    runTime: number,
    graves: Grave[],
    names: number,
    namesInAll: number,
    keys: number,
    bigKey: boolean,
    paused: boolean,
): void {
    gfx.rectfill(0, 0, stage.w - 1, stage.hud - 1, COL_NIGHT);
    gfx.line(0, stage.hud - 1, stage.w - 1, stage.hud - 1, COL_STONE_DARK);

    // Health: a candle for each, lit or burnt out
    // A candle every 13 pixels, closer when there are more than 8 of them, to keep clear of the hands
    const step = player.healthMax > CANDLES_AT_FULL_STEP ? 11 : 13;
    for (let i = 0; i < player.healthMax; i++) {
        gfx.spr(i < player.health ? S_FLAME : S_FLAME_OUT, 7 + i * step, 9);
    }

    const time = formatTime(runTime);
    const right = stage.w - 5 - (stage.upright ? PAUSE_W : 0);
    print(time, right - gfx.textWidth(time), 11, COL_LIGHT_SLATE);
    if (stage.upright) onStage(ROW_LEFT, -ROW_DOWN);

    // What is in each hand, and the lantern, which is carried lit and has no button
    drawSlot(118);
    if (player.hasSpade) gfx.spr(S_SPADE_V, 123, 9);
    print(swingSign(), 143, 11, COL_GREY_BLUE);
    drawSlot(154);
    if (player.hasHammer) gfx.spr(S_HAMMER, 159, 9);
    print('X', 179, 11, COL_GREY_BLUE);
    drawSlot(190);
    if (player.hasLantern) gfx.spr(S_LANTERN, 195, 9);

    // The three graves: a headstone for each, pale once it is filled. A grave good in
    // hand shows on the stone of the grave it is for
    for (let i = 0; i < graves.length; i++) {
        const x = 226 + i * 19;
        drawStone(x, graves[i] === 'filled');
        if (graves[i] === 'held') gfx.spr(GOODS[i], x + 1, 10);
    }

    // The lost names found, of all there are
    gfx.spr(S_NAME_PLATE, 291, 9);
    print(`${names}/${namesInAll}`, 306, 11, names > 0 ? COL_PALE : COL_GREY_BLUE);

    // The keys in hand, which are of the map they were found on
    if (keys > 0) {
        gfx.spr(S_KEY, 340, 9);
        print(`${keys}`, 354, 11, COL_PALE);
    }
    if (bigKey) gfx.spr(S_BIG_KEY, 364, 9);

    onStage();

    if (saying()) drawSaid();
    // Upright the pause box is where the line of help is
    else if (hintTime > 0 && hint !== '' && !(paused && stage.upright)) drawHint();
}

/** What is read or said, at the foot of the screen, or under the room upright. */
function drawSaid(): void {
    breakSaid();
    const w = sayW();
    const h = said.length * SAY_LINE + 13;
    const left = math.flr(stage.w / 2 - w / 2);
    const top = (stage.upright ? roomFoot() + UNDER_ROOM : stage.h - h - 1) + 5;
    const foot = top + h - 8;
    gfx.rectfill(left - 6, top - 5, left + w + 5, foot, COL_NIGHT);
    gfx.rect(left - 6, top - 5, left + w + 5, foot, COL_SLATE);
    said.forEach((line, i) => print(line, left, top + i * SAY_LINE, COL_WHITE));
    // A mark that blinks: Z closes the box
    if (math.flr(sayTime * 3) % 2 === 0) {
        gfx.rectfill(left + w, foot - 5, left + w + 2, foot - 3, COL_PALE);
    }
}

function drawHint(): void {
    const lines = wrapCentred(hint, stage.w - SAY_BESIDE);
    const w = Math.max(...lines.map((line) => gfx.textWidth(line)));
    const h = lines.length * SAY_LINE;
    const left = math.flr(stage.w / 2 - w / 2);
    const top = stage.upright ? roomFoot() + UNDER_ROOM : stage.h - h - 3;
    gfx.rectfill(left - 4, top, left + w + 3, top + h - 1, COL_NIGHT);
    gfx.rect(left - 4, top, left + w + 3, top + h - 1, COL_NAVY);
    lines.forEach((line, i) => print(line, left, top + 3 + i * SAY_LINE, COL_WHITE));
}
