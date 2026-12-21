// ─── What a file of code declares ────────────────────────────────────────────
//
// The outline of a file: its functions, classes, types and enums, in the order
// they stand in it. It is read from the text, with no knowledge of the
// language beyond its words: what is declared outside every pair of braces,
// by a word that starts its line. A `const` or a `let` is in the outline when
// its value is a function; the others are left out, since a game has dozens
// of them and they would bury the rest.
//
// A word that declares at the very start of a line is outside every brace,
// whatever was counted: a brace that is not shut yet, while a line is being
// typed, does not take the rest of the file out of the outline.

import { codeOf } from './code_text.js';

/** What an entry of the outline is. An interface is a type here. */
export type OutlineKind = 'function' | 'class' | 'type' | 'enum';

/** An entry of the outline: what is declared, and the line it is declared on, from 0. */
export interface OutlineEntry {
    kind: OutlineKind;
    name: string;
    line: number;
}

/** A brace, or a word that declares something, with the name after it. */
const WORD =
    /[{}]|\b(function|class|interface|type|enum|const|let|var)\b(?:\s*\*)?\s*([A-Za-z_$][\w$]*)?/g;

/** What may stand before the word on its line. */
const BEFORE = /^\s*(?:(?:export|default|declare|abstract|async|const)\s+)*$/;

/** How far after a name its value is looked for. */
const VALUE_REACH = 400;

/**
 * How far before a word the start of its line is looked for: further than
 * the words that may stand before it reach. A line of a file that is one long
 * line is not gone through again for each of its words.
 */
const BEFORE_REACH = 64;

/** What comes after the name of a type. */
const AFTER_TYPE = /^\s*[=<]/;
const AFTER_REACH = 16;

/** Words that are not the name of a class: one with no name comes from another. */
const NOT_NAMES = new Set(['extends', 'implements']);

const KINDS: Record<string, OutlineKind> = {
    function: 'function',
    class: 'class',
    interface: 'type',
    type: 'type',
    enum: 'enum',
};

const OPENS = '([{<';
const SHUTS = ')]}>';

/**
 * Where the value of a variable starts, after its name at `at`: past the `=`
 * that is outside every bracket of its type. -1 when it has none: a line
 * that ends outside every bracket ends the variable, with a `;` or without.
 */
function valueAt(code: string, at: number): number {
    const end = Math.min(code.length, at + VALUE_REACH);
    let depth = 0;

    for (let i = at; i < end; i++) {
        const ch = code[i];

        if (ch === '=' && code[i + 1] === '>') {
            // The arrow of a function's type
            i++;
        } else if (OPENS.includes(ch)) {
            depth++;
        } else if (SHUTS.includes(ch)) {
            if (--depth < 0) return -1;
        } else if (depth === 0) {
            if (ch === '=') return code[i + 1] === '=' ? -1 : i + 1;
            if (ch === ';' || ch === ',' || ch === '\n') return -1;
        }
    }
    return -1;
}

/** Whether the value that starts at `at` is a function: the word, or an arrow. */
function isFunction(code: string, at: number): boolean {
    const text = code.slice(at, at + VALUE_REACH).replace(/^\s*(?:async\b\s*)?/, '');

    if (/^function\b/.test(text) || /^[A-Za-z_$][\w$]*\s*=>/.test(text)) return true;
    // The types an arrow function is given: <T>(...)
    let from = 0;
    let depth = 0;
    if (text[0] === '<') {
        for (; from < text.length; from++) {
            if (text[from] === '<') depth++;
            else if (text[from] === '>' && text[from - 1] !== '=' && --depth === 0) break;
        }
        from++;
        while (/\s/.test(text[from] ?? '')) from++;
    }
    if (text[from] !== '(') return false;
    // Its arguments, then the arrow ...
    depth = 0;
    for (; from < text.length; from++) {
        if (text[from] === '(') depth++;
        else if (text[from] === ')' && --depth === 0) break;
    }
    const rest = text.slice(from + 1).trimStart();
    if (rest.startsWith('=>')) return true;
    if (rest[0] !== ':') return false;
    // ... with the type of what it gives between them: to the arrow that is
    // outside every bracket of that type
    depth = 0;
    for (let i = 1; i < rest.length; i++) {
        const ch = rest[i];

        if (ch === '=' && rest[i + 1] === '>') {
            if (depth === 0) return true;
            i++;
        } else if (OPENS.includes(ch)) {
            depth++;
        } else if (SHUTS.includes(ch)) {
            if (--depth < 0) return false;
        } else if (depth === 0 && (ch === ';' || ch === '=')) {
            return false;
        }
    }
    return false;
}

/** The outline of a file, from its lines. */
export function outlineOf(lines: readonly string[]): OutlineEntry[] {
    const text = lines.join('\n');
    const { code, placeOf } = codeOf(text);
    const list: OutlineEntry[] = [];
    // Where each line starts in the text
    const starts: number[] = [];
    let depth = 0;
    let line = 0;
    let sum = 0;

    for (const each of lines) {
        starts.push(sum);
        sum += each.length + 1;
    }
    WORD.lastIndex = 0;
    for (let hit = WORD.exec(code); hit; hit = WORD.exec(code)) {
        if (hit[0] === '{') {
            depth++;
            continue;
        }
        if (hit[0] === '}') {
            if (depth > 0) depth--;
            continue;
        }
        const word = hit[1];
        const name = hit[2];
        if (!name) continue;
        // `const enum Name`: the enum is the word
        if (word === 'const' && name === 'enum') {
            WORD.lastIndex = hit.index + word.length;
            continue;
        }
        // What stands before it on its line, if the line starts near enough
        const near = code.slice(Math.max(0, hit.index - BEFORE_REACH), hit.index);
        const lineAt = near.lastIndexOf('\n');
        if (lineAt < 0 && hit.index > BEFORE_REACH) continue;
        const before = near.slice(lineAt + 1);
        if (!BEFORE.test(before)) continue;
        if (NOT_NAMES.has(name)) continue;
        if (!/^\s/.test(before)) depth = 0;
        if (depth > 0) continue;
        let kind = KINDS[word];
        if (!kind) {
            const value = valueAt(code, hit.index + hit[0].length);
            if (value < 0 || !isFunction(code, value)) continue;
            kind = 'function';
        } else if (word === 'type') {
            // A variable named `type`, used at the start of a line
            const past = hit.index + hit[0].length;
            if (!AFTER_TYPE.test(code.slice(past, past + AFTER_REACH))) continue;
        }
        // A function declared more than once, for the ways to call it, is one entry
        const last = list[list.length - 1];
        if (kind === 'function' && last?.kind === kind && last.name === name) continue;
        const place = placeOf(hit.index);
        // The words are in the order of the lines
        while (line + 1 < starts.length && starts[line + 1] <= place) line++;
        list.push({ kind, name, line });
    }
    return list;
}

/** The entry the line is in: the last that starts at it or above it. -1 above the first. */
export function entryAt(list: readonly OutlineEntry[], line: number): number {
    let low = 0;
    let high = list.length;

    while (low < high) {
        const mid = (low + high) >> 1;
        if (list[mid].line <= line) low = mid + 1;
        else high = mid;
    }
    return low - 1;
}
