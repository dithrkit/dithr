// ─── What goes on from the name being typed ──────────────────────────────────
//
// What the caret stands after, and the names that go on from it: those of the
// API, and those of the project's own code. It knows nothing of the editor:
// complete_list.ts shows the names, and test_complete.js runs this alone.

import { API, CART_CALLS } from './api_list.js';
import { codeOf } from './code_text.js';
import { KEYWORDS } from './config.js';

/** The name being typed. */
export interface Typed {
    /** The column it starts at. */
    start: number;
    /** What there is of it up to the caret: `''` right after a dot. */
    prefix: string;
    /** It comes after a dot: it belongs to something. */
    dotted: boolean;
    /** The part of the API before the dot, `gfx` in `gfx.sp`; `''` when it is none. */
    part: string;
}

/** A name that can be taken. */
export interface Suggestion {
    name: string;
    /** What stands beside it: the arguments of a call, or the file it is in. */
    note: string;
    /** Every way to call it, whole, as the foot of the list shows them. */
    calls: string[];
}

/** The names of a file of the project, and what it is called in the list. */
export interface FileNames {
    /** `''` for the file being edited. */
    file: string;
    names: readonly string[];
}

/** What the types have in text, as the list shows it. */
interface Entry {
    name: string;
    /** The arguments of each way to call it, none for a value. */
    args: string[];
}

const NAME_END = /[\w$]*$/;

/** A number, so that its letters are passed over, or a name. */
const WORDS = /\d[\w.]*|[A-Za-z_$][\w$]*/g;

/** The entries of a list of the API, with the ways to call one put together. */
function entriesOf(list: string[]): Entry[] {
    const entries: Entry[] = [];
    for (const text of list) {
        const open = text.indexOf('(');
        const name = open < 0 ? text : text.slice(0, open);
        let entry = entries.find((item) => item.name === name);
        if (!entry) entries.push((entry = { name, args: [] }));
        if (open >= 0) entry.args.push(text.slice(open));
    }
    return entries;
}

/** The entries of each part of the API, made when they are first asked for. */
const partEntries = new Map<string, Entry[]>();

function entriesOfPart(part: string): Entry[] {
    let entries = partEntries.get(part);
    if (!entries) partEntries.set(part, (entries = entriesOf(API[part])));
    return entries;
}

/** The arguments of each way to call a function of the API, as `(idx?, x?)`; none for what it has not. */
export function argsOf(part: string, name: string): readonly string[] {
    return entriesOfPart(part).find((entry) => entry.name === name)?.args ?? [];
}

/** Whether a name is a part of the API: `gfx`. */
function isPart(name: string): boolean {
    return Object.prototype.hasOwnProperty.call(API, name);
}

/** What the caret at column `at` of a line stands after. */
export function typedAt(line: string, at: number): Typed {
    const [prefix] = line.slice(0, at).match(NAME_END);
    const start = at - prefix.length;
    const before = line.slice(0, start).replace(/\?\.$/, '.');
    // Three dots spread a name, which belongs to nothing
    const dotted = before.endsWith('.') && !before.endsWith('..');
    let part = '';

    if (dotted) {
        const [owner] = before.slice(0, -1).match(NAME_END);
        // In `this.map.x` the map is the cart's own
        const ahead = before.slice(0, -1 - owner.length);
        if (isPart(owner) && (!/[.#]$/.test(ahead) || ahead.endsWith('...'))) part = owner;
    }
    return { start, prefix, dotted, part };
}

/**
 * Whether a file makes a thing of its own by a name: `const key`, `for (const
 * [key] of`, `import { key }`, `(key: string)`, `(key) =>`. `code` has no
 * comments and no text in quotes.
 */
export function declares(code: string, name: string): boolean {
    const own = `(?<![\\w$.])${name}(?![\\w$])`;
    // Not from one end of a long list to the other
    const inBrackets = '[^(){};]{0,400}?';
    return [
        `\\b(?:const|let|var|function|class|as)\\s+${own}`,
        // Taken out of a list or an object, or from another file
        `\\b(?:const|let|var|import)\\s*(?:type\\s*)?[[{][^=;()]{0,400}?${own}`,
        `\\bimport\\s+${own}`,
        // What a function is given
        `\\(${inBrackets}${own}\\s*\\??\\s*:`,
        `\\(${inBrackets}${own}${inBrackets}\\)\\s*=>`,
        `${own}\\s*=>`,
        `\\bfunction\\b${inBrackets}\\(${inBrackets}${own}`,
    ].some((made) => new RegExp(made).test(code));
}

/** The names in a text, each once and in order: not those in comments and in quotes. */
export function namesIn(text: string): string[] {
    const found = new Set<string>();
    for (const word of codeOf(text).code.match(WORDS) ?? []) {
        if (word.length > 1 && !/^\d/.test(word)) found.add(word);
    }
    return [...found].sort();
}

/** The entries of the functions a cart has for the engine, and their names. */
const CALLS = entriesOf(CART_CALLS);

/** How well a name goes on from a prefix: 0 as it is typed, 1 in another case, -1 not at all. */
function fits(name: string, prefix: string): number {
    if (name.startsWith(prefix)) return 0;
    return name.toLowerCase().startsWith(prefix.toLowerCase()) ? 1 : -1;
}

/** An entry of the API, in a part of it or on its own. */
function suggestion(entry: Entry, part: string): Suggestion {
    const ways = entry.args.length;
    const more = ways > 1 ? ` +${ways - 1}` : '';
    const whole = part ? `${part}.${entry.name}` : entry.name;
    return {
        name: entry.name,
        note: ways > 0 ? entry.args[0] + more : '',
        calls: entry.args.map((args) => whole + args),
    };
}

/**
 * The names that go on from what is typed, the best first. After a part of
 * the API they are what it has, in its order. Anywhere else they are the
 * names of the project, the file being edited first, and the API's parts. A
 * name that is all there already is one of them, so that it can be left as it is.
 */
export function suggest(typed: Typed, project: readonly FileNames[]): Suggestion[] {
    const { prefix } = typed;
    const ranked: Suggestion[][] = [[], []];
    const seen = new Set<string>();
    const add = (item: Suggestion) => {
        const rank = fits(item.name, prefix);
        if (rank < 0 || seen.has(item.name)) return;
        seen.add(item.name);
        ranked[rank].push(item);
    };

    if (typed.part) {
        for (const entry of entriesOfPart(typed.part)) add(suggestion(entry, typed.part));
        // None: the cart may have a thing of its own by that name
        if (seen.size > 0) return ranked.flat();
    }
    // Every name there is would be no help
    if (!prefix) return [];

    const own = project.filter(({ file }) => file === '');
    const others = project.filter(({ file }) => file !== '');
    for (const { names } of own) {
        for (const name of names) {
            // What the API has is told below, with what it is
            const known = isPart(name) || CALLS.some((call) => call.name === name);
            if (typed.dotted || !known) add({ name, note: '', calls: [] });
        }
    }
    if (!typed.dotted) {
        for (const part of Object.keys(API)) add({ name: part, note: 'API', calls: [] });
        for (const entry of CALLS) add(suggestion(entry, ''));
    }
    for (const { file, names } of others) {
        for (const name of names) if (!KEYWORDS.has(name)) add({ name, note: file, calls: [] });
    }
    const items = ranked.flat();
    // The name as it is and nothing to tell of it is no list
    return items.length === 1 && items[0].name === prefix && !items[0].note ? [] : items;
}
