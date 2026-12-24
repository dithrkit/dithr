// The game's own black letter, in two sizes: fonts/rite.json for the buttons and the names of the
// cards, fonts/rite-large.json for titles. What has to be read at a glance stays in dithr's font.

import * as uikit from '@dithrkit/sdk/uikit';

/** Rows above the capitals of a size, and how high they are. */
const SMALL = { top: 2, h: 11 };
export const LARGE = { top: 2, h: 17 };

/** Write in the small size, also in the controls, until `plainLetters`. */
export function riteLetters(): void {
    gfx.font('rite');
    uikit.setCaps(SMALL);
}

export function largeLetters(): void {
    gfx.font('rite large');
}

/** Go back to dithr's font. */
export function plainLetters(): void {
    gfx.font();
    uikit.setCaps(null);
}
