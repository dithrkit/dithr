// The game's letters. Its own lettering, cut like its name on the title, is for names, headings and
// numbers that matter: fonts/cinder.json and, twice as large, fonts/cinder-large.json. All else is
// in fonts/note.json, dithr's own small letters with the accents of the game's languages, which is
// in use whenever the others are not.
//
// Each font has some rows on top for the accents of capitals. What is drawn here leaves those out,
// so that `y` is the top of a capital without one, or a little over it in a heading.

import * as uikit from '@dithrkit/sdk/uikit';
import * as C from './colours';

const NOTE = 'note';
const SMALL = 'cinder';
const LARGE = 'cinder large';

/** The rows above a capital in the small letters, and how high it is. */
const CAPS = { top: 3, h: 6 };
/** The rows for accents in the game's own lettering; the large one has twice as many. */
const HEAD_TOP = 3;

/** From one line of the small letters to the next. */
export const LINE = 9;

/** Write in the small letters from now on, also in the menus. */
export function initLetters(): void {
    gfx.font(NOTE);
    uikit.setCaps(CAPS);
}

/** Print a line in the small letters. */
export function print(text: string, x: number, y: number, col: number): void {
    gfx.print(text, x, y - CAPS.top, col);
}

/** Texts already broken into lines, as the journal is drawn whole in every frame. */
const wrapped = new Map<string, string[]>();
const MOST_WRAPPED = 600;

/** The lines of a text no wider than `w`. A space that must not end a line is a \u00a0. */
export function wrap(text: string, w: number): string[] {
    const id = `${w}:${text}`;
    const before = wrapped.get(id);
    if (before !== undefined) return before;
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
    if (wrapped.size >= MOST_WRAPPED) wrapped.clear();
    wrapped.set(id, lines);
    return lines;
}

export function wrapHeight(text: string, w: number): number {
    return wrap(text, w).length * LINE;
}

/** Print a text in lines no wider than `w`. */
export function printWrapped(text: string, x: number, y: number, w: number, col: number): void {
    wrap(text, w).forEach((line, n) => print(line, x, y + n * LINE, col));
}

function inFont<T>(font: string, use: () => T): T {
    gfx.font(font);
    const result = use();
    gfx.font(NOTE);
    return result;
}

/** Draw a heading, with a line of shade under each letter. Its capitals are 9 pixels high. */
export function heading(text: string, x: number, y: number, col: number): void {
    inFont(SMALL, () => {
        gfx.print(text, x, y - HEAD_TOP + 1, C.BLACK);
        gfx.print(text, x, y - HEAD_TOP, col);
    });
}

export function headingWidth(text: string): number {
    return inFont(SMALL, () => gfx.textWidth(text));
}

export function largeHeadingWidth(text: string): number {
    return inFont(LARGE, () => gfx.textWidth(text));
}

/** Draw a line twice as large, with its middle at `x`. */
export function largeHeading(text: string, x: number, y: number, col: number): void {
    inFont(LARGE, () => {
        const left = math.flr(x - gfx.textWidth(text) / 2);
        gfx.print(text, left, y - 2 * HEAD_TOP + 2, C.BLACK);
        gfx.print(text, left, y - 2 * HEAD_TOP, col);
    });
}
