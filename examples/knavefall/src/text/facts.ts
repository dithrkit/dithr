// What the texts of every language are made of.

/** What a relic is called, and what it does in one or two short lines. */
export type RelicText = readonly [name: string, ...lines: string[]];

/** What a danger is called, what it does in two lines, and the same in one line. */
export type DangerText = readonly [name: string, first: string, second: string, whole: string];

/** Names of cards by their value. The first one is for 2, the lowest. */
export const inOrder =
    (names: readonly string[]) =>
    (value: number): string =>
        names[value - 2];

/** The first letter of a sentence. */
export const capital = (text: string): string => text[0].toUpperCase() + text.slice(1);
