// ─── The web page of a game, as cart.json has it ─────────────────────────────
//
// A web export puts the game on a page. `web.toolbar` in cart.json says when
// the bar under the game shows, with its FULLSCREEN button and the "Made with
// Dithr" link, and `web.shell` names a page of the project's own to use in
// place of the built-in one. The settings' CART page shows and changes both
// (cart_page.ts). How they are read is the SDK's (lib/web-config.js,
// lib/web-shell.js).

import { removeMember, setValue } from './json_edit.js';

/** Where CUSTOMIZE puts a project's own copy of the page: where `dithrkit` puts it. */
export const SHELL_FILE = 'web/shell.html';

/** What `web.toolbar` may be, in the order the page has them. */
export const TOOLBARS: (string | boolean)[] = ['auto', true, false];
/** ... as the page names them, */
export const TOOLBAR_LABELS = ['AUTO', 'ON', 'OFF'];
/** ... and what each does. In fullscreen the bar is hidden whichever it is. */
export const TOOLBAR_NOTES = [
    'Shown, but not inside another page',
    'Shown, inside another page too',
    'Not shown: the game has the whole page',
];

/** The `web` section of a cart, or an empty one. */
function webOf(cart: unknown): { toolbar?: unknown; shell?: unknown } {
    const web = (cart as { web?: unknown } | null)?.web;

    return typeof web === 'object' && web !== null ? web : {};
}

/** Which of TOOLBARS a cart has: the first with none, and -1 for a value the export refuses. */
export function toolbarOf(cart: unknown): number {
    const value = webOf(cart).toolbar;

    return value === undefined ? 0 : TOOLBARS.indexOf(value as string | boolean);
}

/** The page of its own a cart names, or null for the built-in one. */
export function shellOf(cart: unknown): string | null {
    const shell = webOf(cart).shell;

    return typeof shell === 'string' && shell !== '' ? shell : null;
}

/** The text of a cart.json with one of TOOLBARS. Null when it cannot be. */
export function withToolbar(text: string, which: number): string | null {
    return setValue(text, ['web', 'toolbar'], TOOLBARS[which], ['shell']);
}

/**
 * The text of a cart.json that names a page of its own. Null when it cannot
 * be. The path is written with `/` between its names: the export on macOS and
 * Linux takes a `\` for a part of a name, where it is told nothing else.
 */
export function withShell(text: string, path: string): string | null {
    return setValue(text, ['web', 'shell'], path.replace(/\\/g, '/'));
}

/** What a cart.json holds, or undefined for a text that is none. */
function parsed(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/**
 * The text of a cart.json that names no page of its own: every `web.shell`
 * goes, as one alone is read, and a `web` left with nothing in it goes too.
 * Not where the file has a second `web`, which would then be the one read.
 */
export function withoutShell(text: string): string | null {
    let now = text;

    for (let next = removeMember(now, ['web', 'shell']); next !== null;) {
        now = next;
        next = removeMember(now, ['web', 'shell']);
    }
    const cart = parsed(now);
    const web = (cart as { web?: unknown } | null | undefined)?.web;

    if (cart === undefined) return null;
    if (now === text || typeof web !== 'object' || web === null || Array.isArray(web)) return now;
    if (Object.keys(web).length > 0) return now;
    const bare = removeMember(now, ['web']);

    return bare !== null && (parsed(bare) as { web?: unknown } | null)?.web === undefined
        ? bare
        : now;
}
