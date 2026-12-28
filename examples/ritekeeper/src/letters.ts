// The game's letters. Its own black letter has two sizes: fonts/rite.json for the buttons and the
// names of the cards, fonts/rite-large.json for titles. What has to be read at a glance is in dithr's
// letters: fonts/note.json, fonts/page.json for longer sentences, and dithr's own for numbers.
//
// The four files have the accented letters of the game's languages, and some rows on top for the
// accents of capitals. `print` leaves those out, so that a text stands where it would without them.

import * as uikit from '@dithrkit/sdk/uikit';

/** The rows for accents, then the rows above the capitals of a font, and how high they are. */
interface Face {
    name: string;
    accents: number;
    top: number;
    h: number;
}
const NOTE = { name: 'note', accents: 2, top: 1, h: 6 };
const PAGE = { name: 'page', accents: 1, top: 2, h: 9 };
const RITE = { name: 'rite', accents: 2, top: 2, h: 11 };
export const LARGE = { name: 'rite large', accents: 3, top: 2, h: 17 };

/** The rows for accents of the font in use. */
let accents = 0;

/** Write in a font, also in the controls, until the next. */
function use(face: Face): void {
    gfx.font(face.name);
    uikit.setCaps({ top: face.accents + face.top, h: face.h });
    accents = face.accents;
}

export function noteLetters(): void {
    use(NOTE);
}

export function pageLetters(): void {
    use(PAGE);
}

export function riteLetters(): void {
    use(RITE);
}

export function largeLetters(): void {
    use(LARGE);
}

/** Go back to dithr's font, for small numbers. It has no accented letters. */
export function plainLetters(): void {
    gfx.font();
    uikit.setCaps(null);
    accents = 0;
}

/** Write in dithr's bold letters, for numbers. They have no accents either. */
export function boldNumbers(): void {
    plainLetters();
    gfx.font('md', 'mavee', 'bold');
}

/** Print a line with the rows for its accents above `y`. */
export function print(text: string, x: number, y: number, col: number, scale = 1): void {
    gfx.print(text, x, y - accents * scale, col, scale);
}

/** From one line to the next, in the font in use. */
export function lineHeight(): number {
    return gfx.textHeight('0') - accents;
}
