// ─── The names the code asks for ─────────────────────────────────────────────
//
// A game plays a sound or a pattern, loads a map and uses a font of its own by
// name: `sfx.play('lamp')`. A name that nothing has plays nothing, loads
// nothing, and says so only when its line runs. These are the rules PROBLEMS
// finds such names by, in the text of the code: a call of one of four
// functions whose first argument is a text in quotes with nothing added to it.
// A name that is put together when the game runs is not looked at.

import { codeOf } from './code_text.js';

/** What a name is asked of. */
export type NamedKind = 'sound' | 'pattern' | 'map' | 'font';

/** A call with a name: where the name starts in its file, both from 1. */
export interface NamedCall {
    kind: NamedKind;
    name: string;
    line: number;
    col: number;
}

/** The calls of a file, and whether it makes maps of its own, which have names the files do not. */
export interface NamedCalls {
    calls: NamedCall[];
    makesMaps: boolean;
}

/** The functions that take a name, and the one that makes a map with one. */
const CALL = /(?:^|[^\w$.])(sfx|mus|map|gfx)\s*\.\s*(play|load|font|create)\s*\(/g;

const KINDS: Record<string, NamedKind> = {
    'sfx.play': 'sound',
    'mus.play': 'pattern',
    'map.load': 'map',
    'gfx.font': 'font',
};

/** The sizes of the built-in font, which `gfx.font` takes where a name goes. */
const FONT_SIZES = new Set(['xs', 'sm', 'md', 'lg', 'xl']);

const SPACE = /\s/;

/** Where the next character that is neither a space nor in a comment is, from `at` on. */
export function pastSpace(text: string, at: number): number {
    let to = at;

    for (;;) {
        while (to < text.length && SPACE.test(text[to])) to++;
        if (text[to] !== '/' || (text[to + 1] !== '/' && text[to + 1] !== '*')) return to;
        const end = text[to + 1] === '/' ? text.indexOf('\n', to) : text.indexOf('*/', to + 2);
        if (end < 0) return text.length;
        to = end + (text[to + 1] === '/' ? 1 : 2);
    }
}

/**
 * Where the text in quotes that starts at `at` ends, at its other quote; -1
 * when it is not a plain one: it has a `\`, a template's `${`, or no end on
 * its line.
 */
export function quoteEnd(text: string, at: number): number {
    const quote = text[at];

    for (let to = at + 1; to < text.length; to++) {
        const ch = text[to];
        if (ch === quote) return to;
        if (ch === '\\' || (ch === '\n' && quote !== '`')) return -1;
        if (ch === '$' && quote === '`' && text[to + 1] === '{') return -1;
    }
    return -1;
}

/** The calls with a name in the text of a file of code. */
export function namedCalls(text: string): NamedCalls {
    const { code, placeOf } = codeOf(text);
    const calls: NamedCall[] = [];
    let makesMaps = false;
    // The line of the last name, where it starts and where it ends: the calls come in their order
    let line = 1;
    let lineAt = 0;
    let lineEnd = text.indexOf('\n');

    CALL.lastIndex = 0;
    for (let hit = CALL.exec(code); hit; hit = CALL.exec(code)) {
        const called = `${hit[1]}.${hit[2]}`;
        if (called === 'map.create') makesMaps = true;
        const kind = KINDS[called];
        if (!kind) continue;
        // In the code a space stands for the text in quotes: it is read where it is
        const at = pastSpace(text, placeOf(hit.index + hit[0].length));
        if (text[at] !== "'" && text[at] !== '"' && text[at] !== '`') continue;
        const end = quoteEnd(text, at);
        if (end < 0) continue;
        const after = text[pastSpace(text, end + 1)];
        // With more after it, it is a part of the name
        if (after !== ',' && after !== ')') continue;
        const name = text.slice(at + 1, end);
        if (name === '' || (kind === 'font' && FONT_SIZES.has(name))) continue;
        while (lineEnd >= 0 && lineEnd < at) {
            line++;
            lineAt = lineEnd + 1;
            lineEnd = text.indexOf('\n', lineAt);
        }
        calls.push({ kind, name, line, col: at + 2 - lineAt });
    }
    return { calls, makesMaps };
}

/** The most letters that may be wrong in a name for another to be offered. */
const NEAR = 2;

/**
 * How many letters are to be changed, added, taken away or turned round with
 * the next to make one name of another.
 */
function distance(a: string, b: string): number {
    let before: number[] = [];
    let row = Array.from({ length: b.length + 1 }, (_, at) => at);

    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            const swap = row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
            let least = Math.min(swap, row[j] + 1, next[j - 1] + 1);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                least = Math.min(least, before[j - 2] + 1);
            }
            next.push(least);
        }
        before = row;
        row = next;
    }
    return row[b.length];
}

/**
 * The name that was most likely meant: one that differs only in its capitals,
 * or the one with the fewest other letters, when those are few and fewer than
 * the letters that are right. '' when none is near.
 */
export function nearName(name: string, names: readonly string[]): string {
    let best = '';
    let least = NEAR + 1;
    const low = name.toLowerCase();

    for (const other of names) {
        if (other === '' || Math.abs(other.length - name.length) > NEAR) continue;
        const off = other.toLowerCase() === low ? 0 : distance(name, other);
        if (off < least && off * 2 < Math.max(name.length, other.length)) {
            best = other;
            least = off;
        }
    }
    return best;
}

/** What a row says of a name that nothing has. */
export function unknownText(call: NamedCall, names: readonly string[]): string {
    const near = nearName(call.name, names);
    return `No ${call.kind} is named ${call.name}${near ? `: did you mean ${near}?` : ''}`;
}

/**
 * The calls whose name nothing has. `names` gives the names there are of each
 * kind, or null for a kind that is not to be looked at.
 */
export function unknownCalls(
    calls: readonly NamedCall[],
    names: Record<NamedKind, readonly string[] | null>,
): NamedCall[] {
    return calls.filter((call) => {
        const have = names[call.kind];
        return have !== null && !have.includes(call.name);
    });
}
