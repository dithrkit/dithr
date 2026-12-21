// ─── Exporting the game from the editor ──────────────────────────────────────
//
// EXPORT on the settings' CART page (cart_page.ts) makes what `dithrkit
// export` makes. The work is `dithrkit dev`'s (dev_ask.ts): the editor saves
// everything, asks, and shows how it went on the row that asked. One export
// runs at a time.

import { saveAllCode } from './buffer.js';
import { ask, canAsk, forgetAsked, type DevReply } from './dev_ask.js';
import { status } from './helpers.js';
import { saveAssets } from './save.js';

/** One thing that can be exported: a row of the pane. */
export interface ExportRow {
    /** As `dithrkit export` names it: --cart is 'cart'. */
    target: string;
    /** The row's name. */
    label: string;
    /** What it is for, as the pointer on its button says. */
    tip: string;
    /** Where it is written, shown until one is. */
    where: string;
}

/** The rows, in the order of the pane. */
export const EXPORT_ROWS: ExportRow[] = [
    {
        target: 'cart',
        label: 'Cart file',
        tip: 'One file with the whole game: anyone who has dithr plays it',
        where: 'build/',
    },
];

/** How a row's last export went: none yet, under way, done or not done. */
export type ExportPhase = 'idle' | 'working' | 'done' | 'failed';

/** What a row shows of its last export. */
export interface ExportState {
    phase: ExportPhase;
    /** What the row says: where it is written, that it is, what was, or why not. */
    text: string;
}

/** How long an answer is waited for, in frames of the editor: about half a minute. */
const PATIENCE = 30 * 60;

/** What each target's last export came to, by target. */
const shown = new Map<string, ExportState>();
/** The target being exported, the id of its request, and the frames it has been waited for. */
let working: { target: string; id: number; frames: number } | null = null;

/** Whether dithrkit dev is there to export: without it the pane only says so. */
export function canExport(): boolean {
    return canAsk('export');
}

/** Whether an export is under way: no other starts until it is done. */
export function exporting(): boolean {
    return working !== null;
}

/** What a row shows now. */
export function exportState(row: ExportRow): ExportState {
    if (working?.target === row.target) return { phase: 'working', text: 'Exporting…' };
    return shown.get(row.target) ?? { phase: 'idle', text: row.where };
}

/** A size as a person reads it: 812 bytes, 14 KB, 1.3 MB. */
export function sizeText(bytes: number): string {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What was written, as the row says it: the one file, or the folder and how many. */
function writtenText(reply: DevReply): string {
    const dir = typeof reply.dir === 'string' ? reply.dir : '';
    const files = Array.isArray(reply.files) ? reply.files : [];
    const size = typeof reply.bytes === 'number' ? `, ${sizeText(reply.bytes)}` : '';

    if (files.length === 1) return `${dir}/${String(files[0])}${size}`;
    return `${dir}/, ${files.length} files${size}`;
}

/** The answer to an export is here: the row and the status bar say how it went. */
function ended(row: ExportRow, reply: DevReply): void {
    if (working?.target === row.target) working = null;
    if (reply.ok === true) {
        const text = writtenText(reply);

        shown.set(row.target, { phase: 'done', text });
        status(`Exported: ${text}`, 5);
        return;
    }
    const why = typeof reply.error === 'string' ? reply.error : 'dithrkit dev did not say why';

    if (reply.reason === 'build') {
        shown.set(row.target, { phase: 'failed', text: 'Not exported: the code does not build' });
        status('Not exported: PROBLEMS on the CODE tab lists what stops the build', 6);
        return;
    }
    shown.set(row.target, { phase: 'failed', text: `Not exported: ${why}` });
    status(typeof reply.hint === 'string' ? reply.hint : `Not exported: ${why}`, 6);
}

/**
 * Export what a row names: everything is saved first, as RUN does, since the
 * export is made from the project's files. Nothing is asked when a code file
 * could not be saved, which says so or asks about it itself.
 */
export function startExport(row: ExportRow): void {
    if (working !== null || !canExport()) return;
    if (saveAllCode() < 0) return;
    saveAssets();
    const id = ask('export', { target: row.target }, (reply) => ended(row, reply));

    if (id === 0) {
        ended(row, { ok: false, error: 'dithrkit dev could not be asked' });
        return;
    }
    working = { target: row.target, id, frames: 0 };
}

/** Count the wait for an answer, and give up on one that does not come; call every frame. */
export function watchExport(): void {
    if (working === null) return;
    working.frames += 1;
    if (working.frames < PATIENCE) return;
    const row = EXPORT_ROWS.find((one) => one.target === working?.target);

    // An answer that comes after all is dropped: the row has said there was none
    forgetAsked(working.id);
    if (row) ended(row, { ok: false, error: 'no answer from dithrkit dev' });
    working = null;
}
