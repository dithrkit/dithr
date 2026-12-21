// ─── What the cart's page of the settings holds ──────────────────────────────
//
// The values of cart.json that the page shows (cart_page.ts): where each is in
// the file, what it is when the file does not say, and what it may be. The
// limits are the engine's (src/cart.c), and a value is read as the engine
// reads it, so that the page shows what the game has: it never writes a number
// the game would read as another, and says when a text is longer than the game
// keeps.

import { setValue } from './json_edit.js';

/** A text of the cart: its name on the page, and the longest the engine keeps. */
export interface TextSpec {
    kind: 'text';
    label: string;
    steps: string[];
    /** What the engine takes it to be when cart.json does not say. */
    unset: string;
    /** The bytes of it, as UTF-8, that the engine keeps: a character each, but for those not ASCII. */
    max: number;
    tip: string;
    /** The only characters it may have, when not every one is allowed. */
    allow?: string;
}

/** A number of the cart, within the engine's limits. */
export interface NumberSpec {
    kind: 'number';
    label: string;
    steps: string[];
    unset: number;
    min: number;
    max: number;
    /** What follows the number on the page. */
    unit: string;
    tip: string;
}

export type Spec = TextSpec | NumberSpec;

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
/** What an app id is made of: names with dots between them. */
const ID_CHARS = `${LETTERS}${LETTERS.toUpperCase()}0123456789.-_`;

export const SPECS = {
    title: {
        kind: 'text',
        label: 'Title',
        steps: ['title'],
        unset: 'Untitled',
        max: 63,
        tip: 'The name of the game: on its window, its cart file and its cartridge',
    },
    author: {
        kind: 'text',
        label: 'Author',
        steps: ['author'],
        unset: '',
        max: 63,
        tip: 'Who made it',
    },
    version: {
        kind: 'text',
        label: 'Version',
        steps: ['version'],
        unset: '',
        max: 31,
        tip: 'Which version of the game this is, such as 1.0.0',
    },
    id: {
        kind: 'text',
        label: 'App id',
        steps: ['id'],
        unset: '',
        max: 127,
        allow: ID_CHARS,
        tip: 'What the operating system knows the game by, such as com.example.my-game',
    },
    description: {
        kind: 'text',
        label: 'Description',
        steps: ['description'],
        unset: '',
        max: 255,
        tip: 'A line or two about the game',
    },
    fps: {
        kind: 'number',
        label: 'Frames a second',
        steps: ['timing', 'fps'],
        unset: 60,
        min: 15,
        max: 60,
        unit: '',
        tip: 'How often the game is drawn, and _update runs',
    },
    ups: {
        kind: 'number',
        label: 'Fixed updates',
        steps: ['timing', 'ups'],
        unset: 60,
        min: 15,
        max: 240,
        unit: 'a second',
        tip: 'How often _fixedUpdate runs, whatever the frame rate',
    },
} as const satisfies Record<string, Spec>;

export type Field = keyof typeof SPECS;

/** The order of the members in cart.json: a new one goes after those before it. */
const ORDER: Record<string, string[]> = {
    '': ['title', 'author', 'version', 'description', 'id'],
    timing: ['fps', 'ups'],
};

/** What cart.json has some steps in, or undefined. */
function at(cart: unknown, steps: string[]): unknown {
    let value = cart;

    for (const step of steps) {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
        value = (value as Record<string, unknown>)[step];
    }
    return value;
}

/**
 * A text of the cart: the file's, whole, though the game may keep less of it
 * (tooLong). A value that is not a text is the text the engine makes of it.
 */
export function textOf(cart: unknown, field: Field): string {
    const spec: Spec = SPECS[field];
    const value = at(cart, spec.steps);

    if (spec.kind !== 'text') return '';
    return value === undefined || value === null ? spec.unset : String(value);
}

/** How many bytes a text is as UTF-8, which is what the engine counts. */
function bytesOf(text: string): number {
    let bytes = 0;

    for (const char of text) {
        const code = char.codePointAt(0) ?? 0;

        bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    }
    return bytes;
}

/** Whether the game keeps only the start of a text of the cart. */
export function tooLong(field: Field, text: string): boolean {
    const spec: Spec = SPECS[field];

    return spec.kind === 'text' && bytesOf(text) > spec.max;
}

/**
 * A number of the cart as the game has it: the file's, whole and within the
 * limits. A value that is not a number is the one the engine makes of it.
 */
export function numberOf(cart: unknown, field: Field): number {
    const spec: Spec = SPECS[field];
    const value = at(cart, spec.steps);

    if (spec.kind !== 'number') return 0;
    if (value === undefined || value === null) return spec.unset;
    // As JS_ToInt32 has it: what is no number is 0
    return Math.max(spec.min, Math.min(spec.max, Number(value) | 0));
}

/**
 * The text of a cart.json with a value of the page changed, and nothing else.
 * Null when the text is not a JSON object, or has something else where the
 * value's section should be.
 */
export function withValue(text: string, field: Field, value: string | number): string | null {
    const { steps } = SPECS[field];
    const order = ORDER[steps.length > 1 ? steps[0] : ''];
    const name = steps[steps.length - 1];

    return setValue(text, [...steps], value, order.slice(0, order.indexOf(name)));
}
