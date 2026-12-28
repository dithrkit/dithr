// The game's letters: dithr's own, with the accents of the game's languages. fonts/note.json has the
// small ones, also in bold, and is in use whenever no other is. fonts/head.json is for headings. Numbers
// alone, as on the cards, are in dithr's fonts, which have no accents.
//
// Both files have some rows on top for the accents of capitals. What is drawn here leaves those out,
// so that `y` is where the line would begin without them.

import * as uikit from '@dithrkit/sdk/uikit';

const NOTE = 'note';
const HEAD = 'head';
/** The rows for accents. */
const NOTE_TOP = 2;
const HEAD_TOP = 3;
/** The rows above a capital in the small letters, and how high it is. */
const CAPS = { top: 3, h: 6 };

/** From one line of the small letters to the next. */
export const LINE = 9;

/** Write in the small letters from now on, also in the menus. */
export function useNote(): void {
    gfx.font(NOTE);
    uikit.setCaps(CAPS);
}

/** Print a line in the small letters. */
export function print(text: string, x: number, y: number, colour: number): void {
    gfx.print(text, x, y - NOTE_TOP, colour);
}

/** Print with a side of the text at x: 0 its left, 0.5 its middle, 1 its right. */
export function printAt(text: string, x: number, y: number, colour: number, side = 0): void {
    print(text, math.flr(x - gfx.textWidth(text) * side), y, colour);
}

export function printBold(text: string, x: number, y: number, colour: number, side = 0): void {
    gfx.font(NOTE, 'bold');
    printAt(text, x, y, colour, side);
    gfx.font(NOTE);
}

export function boldWidth(text: string): number {
    gfx.font(NOTE, 'bold');
    const w = gfx.textWidth(text);
    gfx.font(NOTE);
    return w;
}

export function printHead(text: string, x: number, y: number, colour: number, side = 0): void {
    gfx.font(HEAD);
    gfx.print(text, math.flr(x - gfx.textWidth(text) * side), y - HEAD_TOP, colour);
    gfx.font(NOTE);
}

export function headWidth(text: string): number {
    gfx.font(HEAD);
    const w = gfx.textWidth(text);
    gfx.font(NOTE);
    return w;
}

/** The lines of a text no wider than `w`. A space that must not end a line is a \u00a0. */
export function wrap(text: string, w: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const longer = line === '' ? word : `${line} ${word}`;
        if (line !== '' && gfx.textWidth(longer) > w) {
            lines.push(line);
            line = word;
        } else {
            line = longer;
        }
    }
    lines.push(line);
    return lines;
}

/** Print a text in lines no wider than `w`. */
export function printWrapped(text: string, x: number, y: number, w: number, colour: number): void {
    wrap(text, w).forEach((line, i) => print(line, x, y + i * LINE, colour));
}
