// ─── The buttons of a game, as cart.json has them ────────────────────────────
//
// A game asks for a button by a name (`input.btn('jump')`), and
// `input.mappings` in cart.json says what presses it: keys, the
// buttons and sticks of a pad, buttons of the mouse. The settings' CART page
// shows and changes them (cart_page.ts). What the names of the bindings are,
// and how many there may be, is the engine's (src/input.c, src/cart.h).

import { bytesOf } from './cart_form.js';
import { removeMember, renameMember, setMember } from './json_edit.js';

/** Where the buttons are in cart.json; writing it, the editor gives the old name the new one. */
const MAPPINGS = ['input', 'mappings'];

/**
 * The buttons of a cart.json's `input`: `mappings`, or as they were named
 * before, `default_mappings`. The new name wins, as for the engine.
 */
function mappingsOf(input: unknown): unknown {
    if (typeof input !== 'object' || input === null) return undefined;
    const own = (name: string): unknown => Object.entries(input).find(([key]) => key === name)?.[1];

    return Object.keys(input).includes('mappings') ? own('mappings') : own('default_mappings');
}

/** The most buttons the engine reads, and the most bindings of one: the rest are ignored. */
export const MAX_BUTTONS = 32;
export const MAX_BINDINGS = 8;
/** The longest name of a button the engine keeps, in bytes. */
export const NAME_MAX = 31;

/**
 * The keys by their numbers (`key.UP` is 1), as a binding names them after
 * `KEY_`: KEY_NAMES in src/input.c, without its first, which is no key.
 */
export const KEY_NAMES = [
    'UP',
    'DOWN',
    'LEFT',
    'RIGHT',
    'Z',
    'X',
    'C',
    'V',
    'SPACE',
    'ENTER',
    'ESCAPE',
    'LSHIFT',
    'RSHIFT',
    'A',
    'B',
    'D',
    'E',
    'F',
    'G',
    'H',
    'I',
    'J',
    'K',
    'L',
    'M',
    'N',
    'O',
    'P',
    'Q',
    'R',
    'S',
    'T',
    'U',
    'W',
    'Y',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    'F1',
    'F2',
    'F3',
    'F4',
    'F5',
    'F6',
    'F7',
    'F8',
    'F9',
    'F10',
    'F11',
    'F12',
    'BACKSPACE',
    'DELETE',
    'TAB',
    'HOME',
    'END',
    'PAGEUP',
    'PAGEDOWN',
    'LCTRL',
    'RCTRL',
    'LALT',
    'RALT',
    'GRAVE',
    'SLASH',
    'LGUI',
    'RGUI',
    'LBRACKET',
    'RBRACKET',
    'MINUS',
    'EQUALS',
    'COMMA',
    'PERIOD',
    'SEMICOLON',
    'APOSTROPHE',
    'BACKSLASH',
];

/** The buttons of a pad by their numbers (`pad.UP` is 0), as a binding names them after `PAD_`. */
export const PAD_NAMES = [
    'UP',
    'DOWN',
    'LEFT',
    'RIGHT',
    'A',
    'B',
    'X',
    'Y',
    'L1',
    'R1',
    'L2',
    'R2',
    'L3',
    'R3',
    'START',
    'SELECT',
    'GUIDE',
];

/** The sticks' axes by their numbers (`pad.LX` is 0), as a binding names them after `PAD_AXIS_`. */
export const AXIS_NAMES = ['LX', 'LY', 'RX', 'RY'];

/** The buttons of the mouse by their numbers, as a binding names them after `MOUSE_`. */
export const MOUSE_NAMES = ['LEFT', 'MIDDLE', 'RIGHT'];

/** The fingers a `TOUCH_` binding may name: DTR_MAX_FINGERS in src/touch.h. */
const MAX_FINGERS = 10;

/** A button of the game: its name, and what presses it. */
export interface GameButton {
    name: string;
    bindings: string[];
}

/** A binding as the engine reads one of a list (JS_ToCString): '' for what no text is made of. */
function bindingOf(value: unknown): string {
    try {
        return String(value);
    } catch {
        return '';
    }
}

/**
 * The game's buttons as cart.json has them, in the order the engine reads
 * them. A member that is no list is none, as for the engine.
 */
export function buttonsOf(cart: unknown): GameButton[] {
    const all = mappingsOf((cart as { input?: unknown } | null)?.input);

    if (typeof all !== 'object' || all === null) return [];
    return Object.entries(all)
        .filter(([, value]) => Array.isArray(value))
        .map(([name, value]) => ({ name, bindings: (value as unknown[]).map(bindingOf) }));
}

/**
 * Every name `input.mappings` has, a list or not: a button is not
 * given the name of one of them, as a file reads one member for a name.
 */
export function namesOf(cart: unknown): string[] {
    const all = mappingsOf((cart as { input?: unknown } | null)?.input);

    return typeof all === 'object' && all !== null && !Array.isArray(all) ? Object.keys(all) : [];
}

/** Whether the engine knows a binding (dtr_input_parse_binding). */
export function knownBinding(binding: string): boolean {
    const after = (lead: string): string | null =>
        binding.startsWith(lead) ? binding.slice(lead.length) : null;
    const key = after('KEY_');
    const axis = after('PAD_AXIS_');
    const pad = after('PAD_');
    const button = after('MOUSE_');
    const finger = after('TOUCH_');

    if (key !== null) return KEY_NAMES.includes(key);
    if (axis !== null) return AXIS_NAMES.includes(axis);
    if (pad !== null) return PAD_NAMES.includes(pad);
    if (button !== null) return MOUSE_NAMES.includes(button);
    // As SDL_atoi reads it: the digits it starts with, or 0 with none
    if (finger !== null) {
        const which = parseInt(finger, 10) || 0;

        return which >= 0 && which < MAX_FINGERS;
    }
    return false;
}

/** A binding as the page shows it: a key by its name alone, the rest with what they are of. */
export function bindingText(binding: string): string {
    if (binding.startsWith('KEY_')) return binding.slice(4);
    if (binding.startsWith('PAD_AXIS_')) return `STICK ${binding.slice(9)}`;
    return binding.replace('_', ' ');
}

/**
 * What is wrong with a name for a button beside the other names of the list,
 * or '' for one that will do. A whole number is none: a member named by one
 * is read before the others, wherever the file has it.
 */
export function nameProblem(name: string, others: string[]): string {
    if (name === '') return 'A button needs a name';
    if (bytesOf(name) > NAME_MAX) return `A name is ${NAME_MAX} characters at the most`;
    if (/^\d+$/.test(name)) return 'A name is not a number alone';
    if (others.includes(name)) return `There is a button called ${name} already`;
    return '';
}

/** A name for a new button that none of the others has: button1, button2 and so on. */
export function newName(others: string[]): string {
    let at = 1;

    while (others.includes(`button${at}`)) at++;
    return `button${at}`;
}

/** A list of bindings as it is written: on one line. */
function listJson(bindings: unknown[]): string {
    return `[${bindings.map((binding) => JSON.stringify(binding)).join(', ')}]`;
}

/** What a cart.json holds, or null for a text that is none. */
function parsed(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

/** The bindings of a button as the file has them, whatever they are; null when it has no such list. */
function fileBindings(text: string, name: string): unknown[] | null {
    const all = mappingsOf((parsed(text) as { input?: unknown } | null)?.input);
    // By its own members: `__proto__` is a name like another in a file
    const list =
        typeof all === 'object' && all !== null
            ? Object.entries(all).find(([key]) => key === name)?.[1]
            : null;

    return Array.isArray(list) ? list : null;
}

/**
 * The text of a cart.json with a button added that nothing presses yet. Null
 * when it cannot be, and when the list has the name: what has it is kept.
 */
export function withButton(text: string, name: string): string | null {
    if (namesOf(parsed(text)).includes(name)) return null;
    return setMember(text, [...MAPPINGS, name], '[]');
}

/** The text of a cart.json with a button taken out: every member of its name, as one alone is read. */
export function withoutButton(text: string, name: string): string | null {
    let now = removeMember(text, [...MAPPINGS, name]);

    for (let next = now; next !== null; next = removeMember(next, [...MAPPINGS, name])) now = next;
    return now;
}

/**
 * The text of a cart.json with a button called something else, where it is.
 * Null when the list has no such button, or has the new name already. Of
 * members that share the old name the one that is read is named; the others
 * go, which would be read in its place.
 */
export function withButtonNamed(text: string, name: string, now: string): string | null {
    if (name !== now && namesOf(parsed(text)).includes(now)) return null;
    const named = renameMember(text, [...MAPPINGS, name], now);

    if (named === null || name === now) return named;
    return withoutButton(named, name) ?? named;
}

/** The text of a cart.json with one more binding of a button, after those it has. */
export function withBinding(text: string, name: string, binding: string): string | null {
    const list = fileBindings(text, name);

    return list && setMember(text, [...MAPPINGS, name], listJson([...list, binding]));
}

/**
 * The text of a cart.json with a binding of a button taken out: the one at a
 * place in its list. Null when the list has another there, or none.
 */
export function withoutBinding(
    text: string,
    name: string,
    at: number,
    binding: string,
): string | null {
    const list = fileBindings(text, name);

    if (!list || at < 0 || at >= list.length || bindingOf(list[at]) !== binding) return null;
    return setMember(text, [...MAPPINGS, name], listJson(list.filter((_, idx) => idx !== at)));
}

/** Where a row of things of some widths puts each, wrapped in the room there is. */
export interface Flow {
    places: { x: number; line: number }[];
    lines: number;
}

/**
 * Lay things out from left to right, `gap` apart, on as many lines as they
 * need in `room`. One wider than the room has a line to itself.
 */
export function flow(widths: number[], room: number, gap: number): Flow {
    const places: { x: number; line: number }[] = [];
    let left = 0;
    let line = 0;

    for (const wide of widths) {
        if (left > 0 && left + wide > room) {
            left = 0;
            line++;
        }
        places.push({ x: left, line });
        left += wide + gap;
    }
    return { places, lines: line + 1 };
}
