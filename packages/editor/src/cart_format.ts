// ─── The cart format a project is saved in ───────────────────────────────────
//
// The editor always writes a file in its newest form, which an older dithr may
// not read: it would skip the file, and its editor would then save it without
// what it skipped. So once the editor has written a file of the project,
// cart.json says the format it is in, and an older dithr refuses the project
// instead (docs/cart-format-design.md).

import { renameMember, setValue } from './json_edit.js';

/** The format the editor saves in, the engine's CONSOLE_CART_FORMAT. */
export const CART_FORMAT = 2;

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
