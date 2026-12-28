// ─── The letters a game uses ─────────────────────────────────────────────────
//
// The characters past ASCII in the texts of the game's code, as it was last
// saved, so that the FONT tab can say which of them a font does not have. What
// a comment says is not shown by the game.

import { textsIn } from './code_text.js';
import { readText } from './fileio.js';
import { projectFiles } from './files_pane.js';
import { inOrder, lettersIn, pastAscii, showsCapital } from './fonts.js';
import type { Font } from './fonts.js';
import { isGameCode, textStamp } from './project_text.js';

/** The files of code, with their text and the letters in it, as they were last read. */
let read = new Map<string, { text: string; letters: readonly string[] }>();
let readAt = -1;

/** The letters of them all: another list once one of the files has others. */
let used: readonly string[] = [];

/** The letters past ASCII in the texts of the game's code, in the order of their codes. */
export function usedLetters(): readonly string[] {
    const stamp = textStamp();
    if (stamp === readAt) return used;
    const now: typeof read = new Map();

    readAt = stamp;
    for (const file of projectFiles()) {
        const text = isGameCode(file) ? readText(file) : undefined;
        if (text === undefined) continue;
        const had = read.get(file);
        const same = had?.text === text;
        now.set(file, same ? had : { text, letters: lettersIn(textsIn(text)) });
    }
    read = now;
    const all = inOrder([...now.values()].flatMap(({ letters }) => letters));
    if (all.join('') !== used.join('')) used = all;
    return used;
}

/** What missingLetters gave for each font, and the letters used that it was for. */
const missingOf = new WeakMap<Font, { of: readonly string[]; missing: readonly string[] }>();

/**
 * The letters used that a font does not have, nor has to be drawn. One whose capital it has is
 * not among them: the game shows that.
 */
export function missingLetters(font: Font): readonly string[] {
    const of = usedLetters();
    const known = missingOf.get(font);
    if (known?.of === of) return known.missing;
    const past = pastAscii(font);
    const has = new Set([...past, ...font.letters.keys()]);
    const missing = of.filter(
        (char) => !has.has(char) && !showsCapital(has, char, past.length > 0),
    );
    missingOf.set(font, { of, missing });
    return missing;
}
