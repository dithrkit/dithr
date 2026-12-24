// ─── The cart format a project is saved in ───────────────────────────────────
//
// The editor always writes a file in its newest form, which an older dithr may
// not read: it would skip the file, and its editor would then save it without
// what it skipped. So once the editor has written a file of the project,
// cart.json says the format it is in, and an older dithr refuses the project
// instead (docs/cart-format-design.md).

import { CART_KEYS, GONE_KEYS, OLD_KEYS } from './cart_keys.js';
import { renameMember, setValue } from './json_edit.js';

/** The format the editor saves in, the engine's CONSOLE_CART_FORMAT. */
export const CART_FORMAT = 3;

/**
 * cart.json's text saying the format the editor saves in, changing nothing
 * else in it; the text as it is when it says that already, or a newer one, or
 * something that is not a format at all (the engine refused that project), or
 * is not a JSON object.
 */
export function withFormat(text: string): string {
    let cart: unknown;

    try {
        cart = JSON.parse(text);
    } catch {
        return text;
    }
    if (cart === null || typeof cart !== 'object' || Array.isArray(cart)) return text;
    const format = (cart as { cartFormat?: unknown }).cartFormat;
    if (format !== undefined && !(Number.isInteger(format) && (format as number) >= 0)) return text;
    if (format !== undefined && (format as number) >= CART_FORMAT) return text;
    return setValue(text, ['cartFormat'], CART_FORMAT) ?? text;
}

/** A member of a cart.json under the name it had before, and the name it has now. */
export interface OldName {
    section: string;
    was: string;
    now: string;
}

/** The members of cart.json that were renamed: the engine still reads them under the old name. */
export const OLD_NAMES: OldName[] = [
    { section: 'input', was: 'default_mappings', now: 'mappings' },
    { section: 'audio', was: 'channels', now: 'enabled' },
];

/** An object's own member by its name; undefined when there is none, as for `__proto__`. */
function ownMember(object: object, name: string): unknown {
    return Object.entries(object).find(([key]) => key === name)?.[1];
}

/**
 * Whether the old `audio.channels` turned sound on, as the engine reads it: a
 * number as JS_ToInt32 makes it, 0 being off; absent or null, on.
 */
function channelsOn(channels: unknown): boolean {
    if (channels === undefined || channels === null) return true;
    try {
        return (Number(channels) | 0) !== 0;
    } catch {
        // An object that is no number at all: the engine keeps its default, on
        return true;
    }
}

/**
 * cart.json's text with the members that were renamed under their new names,
 * where they are and as they mean the same, changing nothing else: one the
 * section has under its new name already is left, as the engine reads that.
 * The text as it is when it is not a JSON object.
 */
export function withNewNames(text: string): string {
    let cart: unknown;

    try {
        cart = JSON.parse(text);
    } catch {
        return text;
    }
    if (cart === null || typeof cart !== 'object' || Array.isArray(cart)) return text;
    for (const { section, was, now } of OLD_NAMES) {
        const inside = ownMember(cart, section);

        if (inside === null || typeof inside !== 'object' || Array.isArray(inside)) continue;
        const names = Object.keys(inside);
        if (!names.includes(was) || names.includes(now)) continue;
        let next = renameMember(text, [section, was], now);
        // The number of channels becomes whether there is sound
        if (next !== null && was === 'channels') {
            next = setValue(next, [section, now], channelsOn(ownMember(inside, was)));
        }
        text = next ?? text;
    }
    return text;
}

// ─── Keys that dithr does not know ───────────────────────────────────────────
//
// A misspelt key of cart.json does nothing and says nothing, so the PROBLEMS
// page warns of it, as dithrkit does (packages/sdk/lib/cart-keys.js, which
// this follows: the two say the same). It is never refused: a cart made for a
// later version may have a key this one doesn't know.

/** A key of cart.json that dithr doesn't know or no longer reads, with the path to it. */
export interface StrangeKey {
    path: string[];
    text: string;
}

/** How many letters must be changed, added, taken out or swapped to make one text the other. */
export function distance(a: string, b: string): number {
    const rows = [Array.from({ length: b.length + 1 }, (_, at) => at)];

    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            const changed = a[i - 1] === b[j - 1] ? 0 : 1;
            row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + changed);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
            }
        }
        rows.push(row);
    }
    return rows[a.length][b.length];
}

/** A key as it is compared for a likeness: without case, `_` or `-`. */
function folded(key: string): string {
    return key.toLowerCase().replace(/[_-]/g, '');
}

const pathOf = (part: string, name: string): string => (part ? `${part}.${name}` : name);

/** Keys never offered as the one meant: `sealed` is for exports to write, and stops the editor. */
const NOT_OFFERED = ['sealed'];

/** The keys of a part that dithr reads by their current names, and that may be offered. */
function offered(part: string): string[] {
    return CART_KEYS[part].filter((name) => {
        const path = pathOf(part, name);
        return !OLD_KEYS.includes(path) && !GONE_KEYS.includes(path) && !NOT_OFFERED.includes(path);
    });
}

/**
 * The key an unknown one was likely meant to be, as a path, or '': one of its
 * part that differs only in case, `_` or `-`; then one of another part that
 * does, unless the key is a section's name; then one of its part a letter or
 * two away.
 */
function likely(key: string, at: string): string {
    const own = offered(at);
    const same = own.find((name) => folded(name) === folded(key));
    if (same) return pathOf(at, same);
    if (!Object.keys(CART_KEYS).some((part) => folded(part) === folded(key))) {
        for (const part of Object.keys(CART_KEYS)) {
            const there =
                part === at
                    ? undefined
                    : offered(part).find((name) => folded(name) === folded(key));
            if (there) return pathOf(part, there);
        }
    }
    const most = key.length > 4 ? 2 : 1;
    let best = '';
    let bestDistance = most + 1;
    for (const name of own) {
        const away = distance(folded(name), folded(key));
        if (away < bestDistance) {
            best = name;
            bestDistance = away;
        }
    }
    return best ? pathOf(at, best) : '';
}

/**
 * Each key of a cart.json's text that dithr doesn't know, or no longer reads;
 * none when the text is not a JSON object. Keys inside `input.mappings`, the
 * game's own button names, and sections that are not objects are not looked at.
 */
export function strangeKeys(text: string): StrangeKey[] {
    let cart: unknown;

    try {
        cart = JSON.parse(text);
    } catch {
        return [];
    }
    if (cart === null || typeof cart !== 'object' || Array.isArray(cart)) return [];
    const found: StrangeKey[] = [];
    const look = (object: object, at: string): void => {
        for (const key of Object.keys(object)) {
            const path = at ? [at, key] : [key];
            const name = path.join('.');
            if (CART_KEYS[at].includes(key)) {
                if (GONE_KEYS.includes(name)) {
                    found.push({
                        path,
                        text: `${name} does nothing now: dithr no longer reads it`,
                    });
                }
                const inside =
                    at === '' && Object.keys(CART_KEYS).includes(key)
                        ? (object as Record<string, unknown>)[key]
                        : null;
                if (inside !== null && typeof inside === 'object' && !Array.isArray(inside)) {
                    look(inside, key);
                }
                continue;
            }
            const meant = likely(key, at);
            found.push({
                path,
                text: meant
                    ? `${name} is not a setting dithr knows: is it ${meant}?`
                    : `${name} is not a setting dithr knows, and does nothing`,
            });
        }
    };

    look(cart, '');
    return found;
}
