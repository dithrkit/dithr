// ─── The window's title ──────────────────────────────────────────────────────
//
// `* Coin Room - dithr editor`: the title in cart.json, as it is saved, and a
// star while something is not. The engine is told only when that changes.

import { readText, writeStamp } from './fileio.js';
import { cartIn } from './project.js';

/** The game's title, as cart.json last gave it. */
let name = '';
/** cart.json changed on disk since it was read. */
let stale = true;
/** The editor's writes when it was read. */
let readAt = -1;
/** What the engine was last told. */
let told = '';

/** cart.json changed: read the title again before it is next shown. */
export function titleChanged(): void {
    stale = true;
}

/** Read the title if it may be another. A cart.json that is not JSON leaves the last one. */
function readName(): void {
    if (!stale && readAt === writeStamp()) return;
    stale = false;
    readAt = writeStamp();
    const cart = cartIn(readText('cart.json'));
    if (cart === null) return;
    // On one line, whatever it holds
    name = typeof cart.title === 'string' ? cart.title.replace(/\s+/g, ' ').trim() : '';
}

/** Give the window its title. `unsaved`: something is not saved. Each frame. */
export function giveTitle(unsaved: boolean): void {
    if (typeof dev === 'undefined') return;
    readName();
    const title = `${unsaved ? '* ' : ''}${name || 'Untitled'} - dithr editor`;
    if (title === told) return;
    dev.windowTitle(title);
    told = title;
}
