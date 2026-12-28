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

/** A switch of the cart. */
export interface FlagSpec {
    kind: 'flag';
    label: string;
    steps: string[];
    unset: boolean;
    /** What follows the switch on the page. */
    note: string;
    tip: string;
}

/** One of a few texts of the cart: the first is what the engine takes any other text to be. */
export interface ChoiceSpec {
    kind: 'choice';
    label: string;
    steps: string[];
    values: string[];
    /** What each does, in a line. */
    notes: string[];
    tip: string;
}

export type Spec = TextSpec | NumberSpec | FlagSpec | ChoiceSpec;

// The engine's limits on the game's screen and its window (CONSOLE_FB_* and
// CONSOLE_MAX_WINDOW_SIZE in src/console_defs.h)
export const SCREEN = { width: 320, height: 180 };
export const MIN_SIDE = 64;
export const MAX_LONG = 640;
export const MAX_SHORT = 480;
export const MAX_WINDOW = 16384;
/** The window of a cart that names none: so many times the game's size. */
export const WINDOW_SCALE = 3;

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
    width: {
        kind: 'number',
        label: 'Game width',
        steps: ['display', 'width'],
        unset: SCREEN.width,
        min: MIN_SIDE,
        max: MAX_LONG,
        unit: '',
        tip: 'How many pixels wide the game is',
    },
    height: {
        kind: 'number',
        label: 'Game height',
        steps: ['display', 'height'],
        unset: SCREEN.height,
        min: MIN_SIDE,
        max: MAX_LONG,
        unit: 'pixels',
        tip: 'How many pixels tall the game is',
    },
    windowWidth: {
        kind: 'number',
        label: 'Window width',
        steps: ['display', 'windowWidth'],
        unset: 0,
        min: 1,
        max: MAX_WINDOW,
        unit: '',
        tip: 'How wide the window opens, and the most the game grows to on a web page',
    },
    windowHeight: {
        kind: 'number',
        label: 'Window height',
        steps: ['display', 'windowHeight'],
        unset: 0,
        min: 1,
        max: MAX_WINDOW,
        unit: '',
        tip: 'How tall the window opens, and the most the game grows to on a web page',
    },
    scaleMode: {
        kind: 'choice',
        label: 'Fills the window',
        steps: ['display', 'scaleMode'],
        values: ['integer', 'letterbox', 'stretch', 'overscan', 'expand'],
        notes: [
            'By whole pixels, with bars round the game',
            'As large as fits in its shape, with bars',
            'All of it, out of shape',
            'All of it, with the edges cut off',
            'All of it: the game gets a larger screen',
        ],
        tip: 'How the game is fitted to a window or a screen of another size',
    },
    fullscreen: {
        kind: 'flag',
        label: 'Fullscreen',
        steps: ['display', 'fullscreen'],
        unset: false,
        note: 'when it starts',
        tip: 'Whether the game starts on the whole screen. A web page does not',
    },
    vsync: {
        kind: 'flag',
        label: 'Vsync',
        steps: ['display', 'vsync'],
        unset: true,
        note: '',
        tip: "Whether frames wait for the display's refresh, which keeps them whole",
    },
    bootScreen: {
        kind: 'flag',
        label: 'Boot screen',
        steps: ['display', 'bootScreen'],
        unset: true,
        note: 'for players',
        tip: "Whether the game opens with dithr's logo and chime. It never does in the editor",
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
    display: [
        'width',
        'height',
        'windowWidth',
        'windowHeight',
        'fullscreen',
        'vsync',
        'bootScreen',
        'scaleMode',
    ],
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
 * A value as the text the engine makes of it (JS_ToCString), or `unset` for
 * one the file does not give, or gives as an object that no text can be made of.
 */
function asText(value: unknown, unset: string): string {
    if (value === undefined || value === null) return unset;
    try {
        return String(value);
    } catch {
        return unset;
    }
}

/**
 * A text of the cart: the file's, whole, though the game may keep less of it
 * (tooLong). A value that is not a text is the text the engine makes of it.
 */
export function textOf(cart: unknown, field: Field): string {
    const spec: Spec = SPECS[field];
    const value = at(cart, spec.steps);

    if (spec.kind !== 'text') return '';
    return asText(value, spec.unset);
}

/** How many bytes a text is as UTF-8, which is what the engine counts. */
export function bytesOf(text: string): number {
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
 * A whole number as the engine reads one (JS_ToInt32): what is no number is 0,
 * and `unset` stands for one the file does not give, or gives as an object
 * that no number can be made of.
 */
export function intOf(value: unknown, unset: number): number {
    if (value === undefined || value === null) return unset;
    try {
        return Number(value) | 0;
    } catch {
        return unset;
    }
}

/** The sizes of the game and of its window. */
export interface Screen {
    width: number;
    height: number;
    windowWidth: number;
    windowHeight: number;
}

/** Whether the engine takes a size for the game: 64x64 to 640x480, either way up. */
export function sizeAllowed(width: number, height: number): boolean {
    const long = Math.max(width, height);
    const short = Math.min(width, height);

    return short >= MIN_SIDE && short <= MAX_SHORT && long <= MAX_LONG;
}

/** The most a side of the game may be beside the other: the two are not both long. */
export function sideMax(other: number): number {
    return other > MAX_SHORT ? MAX_SHORT : MAX_LONG;
}

/**
 * The game's size and its window's as the game has them (dtr_cart_validate):
 * a size that is not allowed is the default one, both sides of it, and a side
 * of the window the file does not give follows from the other, or from the game.
 */
export function screenOf(cart: unknown): Screen {
    let width = intOf(at(cart, ['display', 'width']), SCREEN.width);
    let height = intOf(at(cart, ['display', 'height']), SCREEN.height);
    let windowWidth = intOf(at(cart, ['display', 'windowWidth']), 0);
    let windowHeight = intOf(at(cart, ['display', 'windowHeight']), 0);
    const held = (side: number): number => Math.max(1, Math.min(MAX_WINDOW, side));

    if (!sizeAllowed(width, height)) ({ width, height } = SCREEN);
    if (windowWidth < 0 || windowWidth > MAX_WINDOW) windowWidth = 0;
    if (windowHeight < 0 || windowHeight > MAX_WINDOW) windowHeight = 0;
    if (windowWidth === 0 && windowHeight === 0) {
        windowWidth = width * WINDOW_SCALE;
        windowHeight = height * WINDOW_SCALE;
    } else if (windowHeight === 0) {
        windowHeight = Math.trunc((windowWidth * height) / width);
    } else if (windowWidth === 0) {
        windowWidth = Math.trunc((windowHeight * width) / height);
    }
    return { width, height, windowWidth: held(windowWidth), windowHeight: held(windowHeight) };
}

/**
 * A number of the cart as the game has it: the file's, whole and within the
 * limits. A value that is not a number is the one the engine makes of it.
 */
export function numberOf(cart: unknown, field: Field): number {
    const spec: Spec = SPECS[field];

    if (spec.kind !== 'number') return 0;
    if (spec.steps[0] === 'display') return screenOf(cart)[spec.steps[1] as keyof Screen];
    return Math.max(spec.min, Math.min(spec.max, intOf(at(cart, spec.steps), spec.unset)));
}

/** A switch of the cart as the game has it (JS_ToBool): the file's, or what the engine sets. */
export function flagOf(cart: unknown, field: Field): boolean {
    const spec: Spec = SPECS[field];
    const value = at(cart, spec.steps);

    if (spec.kind !== 'flag') return false;
    return value === undefined || value === null ? spec.unset : Boolean(value);
}

/** Which of its values a choice of the cart is for the game: the first, for a text that is none. */
export function choiceOf(cart: unknown, field: Field): number {
    const spec: Spec = SPECS[field];
    const value = at(cart, spec.steps);

    if (spec.kind !== 'choice') return 0;
    return Math.max(0, spec.values.indexOf(asText(value, '')));
}

/**
 * The text of a cart.json with a value of the page changed, and nothing else.
 * Null when the text is not a JSON object, or has something else where the
 * value's section should be.
 */
export function withValue(
    text: string,
    field: Field,
    value: string | number | boolean,
): string | null {
    const { steps } = SPECS[field];
    const order = ORDER[steps.length > 1 ? steps[0] : ''];
    const name = steps[steps.length - 1];

    return setValue(text, [...steps], value, order.slice(0, order.indexOf(name)));
}

/** A value of the page to write. */
export type Change = [field: Field, value: string | number | boolean];

/** The text of a cart.json with several values of the page changed; null when one could not be. */
export function withValues(text: string, changes: Change[]): string | null {
    let now: string | null = text;

    for (const [field, value] of changes) {
        if (now === null) return null;
        now = withValue(now, field, value);
    }
    return now;
}
