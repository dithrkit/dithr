// ─── What sounds and patterns are called ─────────────────────────────────────
//
// The names are the editor's (sfx_data.ts, music_data.ts), and a cart plays a
// sound or a song by them: sfx.play("jump"). The engine has them too, for the
// game that plays.

import { musNames } from './music_data.js';
import { sfxNames } from './sfx_data.js';

/** The names as last given to the engine, to send them only when one changed. */
const given: Partial<Record<'sfx' | 'music', string>> = {};

function give(kind: 'sfx' | 'music', names: readonly string[]): void {
    const key = names.join('\n');

    if (given[kind] === key) return;
    given[kind] = key;
    dev.setNames(kind, names);
}

/**
 * Give the engine, and the game that plays, the names that changed. Call every
 * frame: typing, undo, a pattern put in and a file loaded all change them.
 */
export function syncNames(): void {
    give('sfx', sfxNames);
    give('music', musNames);
}
