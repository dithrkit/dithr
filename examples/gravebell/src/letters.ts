// The game's letters: dithr's own small ones with the accents of the game's languages, in
// fonts/note.json. It has some rows on top for the accents of capitals. `print` leaves those out,
// so that `y` is the top of a capital without one.

import * as uikit from '@dithrkit/sdk/uikit';

/** The rows above a capital in the font, and how high it is. */
const CAPS = { top: 3, h: 6 };

/** Write in the game's letters from now on, also in the menus. */
export function initLetters(): void {
    gfx.font('note');
    uikit.setCaps(CAPS);
}

/** Print a line with the top of its capitals at `y`. */
export function print(text: string, x: number, y: number, colour: number, scale = 1): void {
    gfx.print(text, x, y - CAPS.top * scale, colour, scale);
}
