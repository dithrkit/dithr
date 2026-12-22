// ─── What the code draws and plays ───────────────────────────────────────────
//
// The rules USES finds a sprite, a sound or a pattern by in the text of the
// code: a call that draws a sprite (gfx.spr, gfx.sprRot, gfx.sprAffine) or
// plays a sound or a pattern (sfx.play, mus.play), by what its first argument
// starts with. That is a number, a name in plain quotes, or a constant that
// was given one of the two where it was made: `const S_MOTH = 64`, and then
// `gfx.spr(S_MOTH + frame, x, y)`, is a use of sprite 64. What is worked out
// when the game runs is not found: a sprite number that comes from a table, a
// call through a function of the game's own.

import { codeOf } from './code_text.js';
import { pastSpace, quoteEnd } from './name_rules.js';

/** What a call draws or plays. */
export type UseKind = 'sprite' | 'sound' | 'pattern';

/** A use in the code: the number or the name the call starts with, and where, both from 1. */
export interface CodeUse {
    kind: UseKind;
    value: number | string;
    line: number;
    col: number;
}

/** The constants of a file that are a number or a name. */
export type Consts = Map<string, number | string>;

/** A constant where it is made, up to its value. */
const CONST = /(?:^|[^\w$.])const\s+([A-Za-z_$][\w$]*)\s*(?::\s*(?:number|string)\s*)?=/g;

/** The calls that take what they draw or play first. */
const CALL = /(?:^|[^\w$.])(gfx|sfx|mus)\s*\.\s*(spr|sprRot|sprAffine|play)\s*\(/g;

const KINDS: Record<string, UseKind> = {
    'gfx.spr': 'sprite',
    'gfx.sprRot': 'sprite',
    'gfx.sprAffine': 'sprite',
    'sfx.play': 'sound',
    'mus.play': 'pattern',
};

/** A whole number as it is written, and a name as one is. */
const NUMBER = /^(?:0[xX][0-9a-fA-F]+|\d+)(?![\w.])/;
const NAME = /^[A-Za-z_$][\w$]*/;

/**
 * The number or the name in plain quotes that the text has at `at`, and
 * where it ends. Null for anything else.
 */
function valueAt(text: string, at: number): { value: number | string; end: number } | null {
    const ch = text[at];

    if (ch === "'" || ch === '"' || ch === '`') {
        const end = quoteEnd(text, at);
        return end < 0 || end === at + 1 ? null : { value: text.slice(at + 1, end), end: end + 1 };
    }
    const number = NUMBER.exec(text.slice(at, at + 24));
    return number ? { value: Number(number[0]), end: at + number[0].length } : null;
}

/**
 * The constants of a text that are given a number or a name and nothing
 * more. One that is made twice with two values is left out: which is meant
 * where is not told by its name.
 */
export function constsOf(text: string): Consts {
    const { code, placeOf } = codeOf(text);
    const found: Consts = new Map();
    const twice = new Set<string>();

    CONST.lastIndex = 0;
    for (let hit = CONST.exec(code); hit; hit = CONST.exec(code)) {
        const read = valueAt(text, pastSpace(text, placeOf(hit.index + hit[0].length)));
        if (!read) continue;
        const after = text[pastSpace(text, read.end)];
        // With more after it, it is worked out
        if (
            after !== undefined &&
            after !== ';' &&
            after !== ',' &&
            !/[\r\nA-Za-z_$}]/.test(after)
        ) {
            continue;
        }
        const name = hit[1];
        if (found.has(name) && found.get(name) !== read.value) twice.add(name);
        found.set(name, read.value);
    }
    for (const name of twice) found.delete(name);
    return found;
}

/**
 * The calls of a text that draw a sprite or play a sound or a pattern, with
 * what the first argument starts with: a number, a name in quotes, or one of
 * `consts`. A sum counts by its first part: `S_MOTH + frame` is S_MOTH.
 */
export function codeUses(text: string, consts: Consts): CodeUse[] {
    const { code, placeOf } = codeOf(text);
    const uses: CodeUse[] = [];
    // The line of the last use, and where it starts and ends: the calls come in their order
    let line = 1;
    let lineAt = 0;
    let lineEnd = text.indexOf('\n');

    CALL.lastIndex = 0;
    for (let hit = CALL.exec(code); hit; hit = CALL.exec(code)) {
        const kind = KINDS[`${hit[1]}.${hit[2]}`];
        if (!kind) continue;
        const at = pastSpace(text, placeOf(hit.index + hit[0].length));
        let read = valueAt(text, at);
        if (!read) {
            const name = NAME.exec(text.slice(at, at + 80));
            const value = name ? consts.get(name[0]) : undefined;
            if (!name || value === undefined) continue;
            read = { value, end: at + name[0].length };
        }
        // A sprite has a number only
        if (kind === 'sprite' && typeof read.value !== 'number') continue;
        const after = text[pastSpace(text, read.end)];
        // After a name in quotes more makes another name; a number may have more added
        const whole = after === ',' || after === ')';
        if (!whole && (typeof read.value === 'string' || after !== '+')) continue;
        while (lineEnd >= 0 && lineEnd < at) {
            line++;
            lineAt = lineEnd + 1;
            lineEnd = text.indexOf('\n', lineAt);
        }
        uses.push({ kind, value: read.value, line, col: at + 1 - lineAt });
    }
    return uses;
}

/**
 * The sprites of a block of `w` by `h` from `index` on, on a sheet of `cols`
 * columns and `count` sprites: those that are on it, row by row.
 */
export function blockSprites(
    index: number,
    w: number,
    h: number,
    cols: number,
    count: number,
): number[] {
    const list: number[] = [];

    if (cols <= 0 || index < 0) return list;
    for (let row = 0; row < Math.max(1, h); ++row) {
        for (let col = 0; col < Math.max(1, w); ++col) {
            const at = index + row * cols + col;
            if ((index % cols) + col < cols && at < count) list.push(at);
        }
    }
    return list;
}

/** `3 map layers`, `1 code file`: a count and what it counts. */
function counted(count: number, one: string): string {
    return `${count} ${one}${count === 1 ? '' : 's'}`;
}

/**
 * What the list's first line says after its subject: `10 uses in 2 map
 * layers and 1 code file`, or `No uses`.
 */
export function usesText(uses: number, layers: number, patterns: number, files: number): string {
    const parts = [
        layers > 0 ? counted(layers, 'map layer') : '',
        patterns > 0 ? counted(patterns, 'pattern') : '',
        files > 0 ? counted(files, 'code file') : '',
    ].filter((part) => part !== '');

    if (uses <= 0 || parts.length === 0) return 'No uses';
    const last = parts.pop() as string;
    return `${counted(uses, 'use')} in ${parts.length > 0 ? `${parts.join(', ')} and ` : ''}${last}`;
}
