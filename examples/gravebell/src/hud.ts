// The status strip along the top of the screen, and the line of help at the foot.

import { player } from './player';
import {
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_SLATE,
    COL_WHITE,
    S_FLAME,
    S_FLAME_OUT,
    S_SPADE_V,
} from './sprites';

/** The strip's height: the room is drawn under it. */
export const HUD_H = 20;

const SCREEN_W = 320;
const SCREEN_H = 180;
/** How many grave goods there are to bury. */
const GRAVES = 3;

let hint = '';
let hintTime = 0;

/** Show a line at the foot of the screen for a few seconds. */
export function showHint(text: string, seconds = 3): void {
    hint = text;
    hintTime = seconds;
}

export function clearHint(): void {
    hintTime = 0;
}

export function updateHud(dt: number): void {
    if (hintTime > 0) hintTime -= dt;
}

export function formatTime(seconds: number): string {
    const whole = math.flr(seconds);
    const m = math.flr(whole / 60);
    const s = whole % 60;
    const tenths = math.flr((seconds - whole) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}

export function drawHud(runTime: number, buried: number): void {
    gfx.rectfill(0, 0, SCREEN_W - 1, HUD_H - 1, COL_NIGHT);
    gfx.line(0, HUD_H - 1, SCREEN_W - 1, HUD_H - 1, COL_NAVY);

    // Health: a candle for each, lit or burnt out
    for (let i = 0; i < player.healthMax; i++) {
        gfx.spr(i < player.health ? S_FLAME : S_FLAME_OUT, 4 + i * 10, 6);
    }

    // What is in hand
    gfx.rect(96, 3, 109, 16, COL_SLATE);
    if (player.hasSpade) gfx.spr(S_SPADE_V, 99, 6);
    gfx.print('Z', 113, 7, COL_GREY_BLUE);

    // The three graves: a headstone for each, pale once it is filled
    for (let i = 0; i < GRAVES; i++) {
        const x = 150 + i * 14;
        const colour = i < buried ? COL_PALE : COL_SLATE;
        gfx.rectfill(x + 1, 6, x + 8, 15, colour);
        gfx.rectfill(x + 2, 4, x + 7, 5, colour);
        gfx.line(x, 16, x + 9, 16, colour);
    }

    const time = formatTime(runTime);
    gfx.print(time, SCREEN_W - 5 - gfx.textWidth(time), 7, COL_LIGHT_SLATE);

    if (hintTime > 0 && hint !== '') {
        const w = gfx.textWidth(hint);
        const left = math.flr(SCREEN_W / 2 - w / 2);
        gfx.rectfill(left - 4, SCREEN_H - 15, left + w + 3, SCREEN_H - 4, COL_NIGHT);
        gfx.rect(left - 4, SCREEN_H - 15, left + w + 3, SCREEN_H - 4, COL_NAVY);
        gfx.print(hint, left, SCREEN_H - 12, COL_WHITE);
    }
}
