// Old paper to write on: the pages of the upgrades, and the scroll at the end of a run.

import { lineHeight, print } from './letters';
import {
    COL_CREAM,
    COL_EMBER,
    COL_FLAME,
    COL_INK,
    COL_ORANGE,
    PAGE,
    PAPER,
    PAPERS,
    ROLL,
} from './sheet';

/** The colours of gold for those of paper. */
const GOLD = [COL_EMBER, COL_ORANGE, COL_FLAME, COL_CREAM];

/**
 * Draw a page of a spell book. Its circle is in the ink `col`, and a `lit` page has a bright line
 * round its edge. A `golden` one is of gold in place of paper.
 */
export function drawPage(x: number, y: number, col: number, lit: boolean, golden: boolean): void {
    const { sx, sy, w, h } = PAGE;
    if (lit) {
        // The page in one colour, a pixel to each side and below it
        for (const paper of PAPERS) gfx.pal(paper, golden ? COL_CREAM : COL_FLAME);
        for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
        ]) {
            gfx.sspr(sx, sy, w, h, x + dx, y + dy, w, h);
        }
        gfx.pal();
    }
    if (golden) PAPERS.forEach((paper, i) => gfx.pal(paper, GOLD[i]));
    gfx.pal(COL_EMBER, col);
    gfx.sspr(sx, sy, w, h, x, y, w, h);
    gfx.pal();
}

/** The scroll's size when it is all open, and where the paper is in it. */
export const SCROLL_W = ROLL.w;
export const SCROLL_H = PAPER.h + 2 * ROLL.h - 6;

/**
 * Draw the scroll with its top left corner at a place, `open` from 0 to 1. Gives the rectangle of
 * the paper that shows, for what is written on it.
 */
export function drawScroll(x: number, y: number, open: number): DithrRect {
    const left = x + (ROLL.w - PAPER.w) / 2;
    const top = y + ROLL.h - 3;
    const h = math.flr(PAPER.h * open);
    if (h > 0) gfx.sspr(PAPER.sx, PAPER.sy, PAPER.w, h, left, top, PAPER.w, h);
    for (const rollY of [y, top + h - 3]) {
        gfx.sspr(ROLL.sx, ROLL.sy, ROLL.w, ROLL.h, x, rollY, ROLL.w, ROLL.h);
    }
    return { x: left, y: top, w: PAPER.w, h };
}

/** Write a line in ink, in the font in use, with its middle at `midX`. */
export function write(text: string, midX: number, y: number, col = COL_INK): void {
    print(text, math.flr(midX - gfx.textWidth(text) / 2), y, col);
}

/** Write a text in lines of at most `width` pixels, each with its middle at `midX`. */
export function writeLines(text: string, midX: number, y: number, width: number): void {
    let line = '';
    let top = y;
    for (const word of text.split(' ')) {
        const longer = line === '' ? word : `${line} ${word}`;
        if (line !== '' && gfx.textWidth(longer) > width) {
            write(line, midX, top);
            top += lineHeight();
            line = word;
        } else {
            line = longer;
        }
    }
    write(line, midX, top);
}
