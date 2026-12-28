// ─── The shapes for letters past ASCII ───────────────────────────────────────
//
// dithr's own fonts have ASCII only. For most letters past it the engine has a
// shape that the editor's text shows in place of the box (dev.standIn). They are
// kept here once asked for, as a letter that is drawn small is looked up by it.

import type { Letter } from './fonts.js';
import * as kit from '../../sdk/uikit/index.js';

const shapes = new Map<string, Letter | null>();

/** The shape for a character past ASCII; null when it has none, or one with no pixels. */
export function standInOf(char: string): Letter | null {
    let shape = shapes.get(char);
    if (shape === undefined) {
        const found = dev.standIn(char);
        shape = found?.rows.some((row) => row !== 0) ? found : null;
        shapes.set(char, shape);
    }
    return shape;
}

/** Whether the interface's text shows a character: a kana's shape, for one, is too wide for it. */
export function isReadable(char: string): boolean {
    return char <= '~' || (standInOf(char)?.width ?? Infinity) <= kit.charW();
}

/** A character in a line of text: a space would not be seen, and some have to be told by their code. */
export function charText(char: string): string {
    if (char === ' ') return 'space';
    return isReadable(char) ? char : codeName(char);
}

/** A character's code point, as Unicode writes it. */
export function codeName(char: string): string {
    return `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
}
