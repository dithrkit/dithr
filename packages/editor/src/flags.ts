// ─── Sprite flags ────────────────────────────────────────────────────────────
//
// Each sprite has 16 flags, each a yes or a no that the game reads by its
// number. cart.json may give them names (`sprites.flagNames`), which are for
// the person who draws: the engine and the game know only the numbers.

import { files } from './project.js';

/** The flags a sprite has. */
export const FLAGS = 16;

/** A flag as it is shown: its number, and its name when it has one. */
export function flagLabel(flag: number): string {
    const name = files.flagNames[flag];
    return name ? `${flag} ${name}` : `${flag}`;
}

/** The flags that are set in a mask, as a line of text, or `none` when none is. */
export function flagList(mask: number, none: string): string {
    const list: string[] = [];
    for (let flag = 0; flag < FLAGS; flag++) {
        if ((mask >> flag) & 1) list.push(flagLabel(flag));
    }
    return list.length > 0 ? list.join(', ') : none;
}
