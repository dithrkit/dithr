// ─── What sounds and patterns are called ─────────────────────────────────────
//
// The names are the editor's (sfx_data.ts, music_data.ts), and a cart plays a
// sound or a song by them: sfx.play("jump"). The engine has them too, for the
// game that plays.

import { status } from './helpers.js';
import { musNames } from './music_data.js';
import { sfxNames, sfxNumber } from './sfx_data.js';
import { st } from './state.js';

export type NameKind = 'sfx' | 'music';

/** The names as last given to the engine, to send them only when one changed. */
const given: Partial<Record<NameKind, string>> = {};

function give(kind: NameKind, names: readonly string[]): void {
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

// ─── Two with the same name ──────────────────────────────────────────────────
//
// The engine plays the one with the lowest number. That is allowed, as a name
// is typed letter by letter and a file can hold anything, but it is told.

/** What is wrong with a name: the other that has it, and what a cart then plays. */
export interface NameClash {
    /** The one that plays, or when that is this one, the next with the name. */
    other: number;
    /** A cart that asks for the name does not get this one. */
    hidden: boolean;
    text: string;
}

/** Whether a sound or a pattern shares its name with another, and which of them plays. */
export function nameClash(kind: NameKind, at: number): NameClash | null {
    const names = kind === 'sfx' ? sfxNames : musNames;
    const name = names[at];
    if (!name) return null;

    const first = names.indexOf(name);
    const hidden = first < at;
    const other = hidden ? first : names.indexOf(name, at + 1);
    if (other < 0) return null;
    const call = `${kind === 'sfx' ? 'sfx' : 'mus'}.play("${name}")`;
    const number = sfxNumber(other);
    const text = hidden
        ? `${call} plays ${number}, not this one`
        : `${call} plays this, not ${number}`;
    return { other, hidden, text };
}

/** What the status bar last said of a name. */
let told = '';

/** Say in the status bar what is wrong with a name just typed, and take it back once it is not. */
export function tellClash(kind: NameKind, at: number): void {
    const text = nameClash(kind, at)?.text ?? '';

    if (text) status(text, 6);
    else if (told && st.msg === told) status('');
    told = text;
}
