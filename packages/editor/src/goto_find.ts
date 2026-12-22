// ─── What GO TO finds ────────────────────────────────────────────────────────
//
// How a typed text matches the names of the things GO TO lists, and in what
// order they come, with nothing of the editor's: tests/js/test_goto_find.js
// runs it alone. The text is looked for anywhere in a name, case ignored. A
// name that is the whole text comes first, then names that start with it,
// then the rest; among those, the things of the tab further left first, and
// then as they were given.

/** A thing that can be gone to: its tab, by number, and its name. */
export interface Named {
    tab: number;
    name: string;
}

/** How a name matches: the whole of it, its start, somewhere else, or not at all. */
export const WHOLE = 0;
export const START = 1;
export const INSIDE = 2;
export const NONE = -1;

/** How `name` matches `text`, case ignored. An empty text matches nothing. */
export function matchOf(name: string, text: string): number {
    const want = text.trim().toLowerCase();
    const have = name.toLowerCase();

    if (want === '') return NONE;
    if (have === want) return WHOLE;
    if (have.startsWith(want)) return START;
    return have.includes(want) ? INSIDE : NONE;
}

/** Where the text is in a name, to light it: its start and length, or null. */
export function matchAt(name: string, text: string): { at: number; len: number } | null {
    const want = text.trim().toLowerCase();
    const at = want === '' ? -1 : name.toLowerCase().indexOf(want);

    return at < 0 ? null : { at, len: want.length };
}

/** The things whose names match the text, best first. */
export function findNamed<T extends Named>(things: readonly T[], text: string): T[] {
    const found: { thing: T; how: number; at: number }[] = [];

    things.forEach((thing, at) => {
        const how = matchOf(thing.name, text);
        if (how !== NONE) found.push({ thing, how, at });
    });
    found.sort((one, two) => one.how - two.how || one.thing.tab - two.thing.tab || one.at - two.at);
    return found.map((each) => each.thing);
}

/** The number a text is, when it is only digits (spaces round them aside): or null. */
export function numberIn(text: string): number | null {
    const digits = /^\s*(\d{1,6})\s*$/.exec(text);

    return digits ? Number(digits[1]) : null;
}
