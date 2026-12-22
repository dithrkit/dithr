// ─── The cart format a project is saved in ───────────────────────────────────
//
// The editor always writes a file in its newest form, which an older dithr may
// not read: it would skip the file, and its editor would then save it without
// what it skipped. So once the editor has written a file of the project,
// cart.json says the format it is in, and an older dithr refuses the project
// instead (docs/cart-format-design.md).

import { setValue } from './json_edit.js';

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
