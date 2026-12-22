// What stands behind the title, the pages before the game and the dawn, and the text
// that is set in the middle of a screen.

import { COL_DEEP_NAVY, COL_NAVY, COL_NIGHT, COL_RED, COL_WHITE } from './sprites';

const SCREEN_W = 320;
const SCREEN_H = 180;

/** The night sky, with a red moon in it. */
export function drawNight(): void {
    gfx.rectfill(0, 0, SCREEN_W - 1, SCREEN_H - 1, COL_DEEP_NAVY);
    gfx.circfill(272, 40, 22, COL_RED);
    gfx.circfill(263, 35, 20, COL_DEEP_NAVY);
}

/** The graveyard wall and its headstones, dark against the sky. */
export function drawWall(): void {
    gfx.rectfill(0, 132, SCREEN_W - 1, SCREEN_H - 1, COL_NIGHT);
    for (let x = 6; x < SCREEN_W; x += 22) {
        gfx.rectfill(x, 122, x + 9, 132, COL_NIGHT);
        gfx.rectfill(x + 2, 119, x + 7, 121, COL_NIGHT);
    }
    gfx.line(0, 132, SCREEN_W - 1, 132, COL_NAVY);
}

/** White text with a dark edge under it, to be read on a bright sky. */
export function printShadowed(text: string, y: number, scale: number): void {
    printCentred(text, y + scale, COL_NIGHT, scale);
    printCentred(text, y, COL_WHITE, scale);
}

/** Text with its middle at `mid`, which is the middle of the screen unless given. */
export function printCentred(
    text: string,
    y: number,
    colour: number,
    scale: number,
    mid = SCREEN_W / 2,
): void {
    const w = gfx.textWidth(text) * scale;
    gfx.print(text, math.flr(mid - w / 2), y, colour, scale);
}
