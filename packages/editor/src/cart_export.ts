// ─── Exporting the game from the editor ──────────────────────────────────────
//
// EXPORT on the settings' CART page (cart_page.ts) makes what `dithrkit
// export` makes. The work is `dithrkit dev`'s (dev_ask.ts): the editor saves
// everything, asks, and shows how it went on the row that asked. One export
// runs at a time. The web page and the desktop program are made with players
// that are packages of their own: a row whose package is not installed says
// what to install, and exports nothing until it is. SHOW on a row that was
// exported asks for its folder in the system's file manager, and TRY on the
// web page's for the page in the browser, which dithrkit dev serves.

import { saveAllCode } from './buffer.js';
import { ask, canAsk, forgetAsked, type DevReply } from './dev_ask.js';
import { IS_MAC, status, statusError } from './helpers.js';
import { saveAssets, unsavedAssets } from './save.js';
import { isUnloaded } from './unloaded.js';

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
    {
        target: 'png',
        label: 'Cartridge',
        tip: 'The cart file in a picture of a cartridge, with the label SET LABEL made on the GAME tab',
        where: 'build/',
    },
    {
        target: 'web',
        label: 'Web page',
        tip: 'A folder to put on a website: the game plays in the browser',
        where: 'build/web/',
    },
    {
        target: 'desktop',
        label: 'Desktop',
        tip: 'A program for this system, with the game beside it',
        where: 'build/desktop/',
    },
];

/**
 * How a row's last export went: none yet, under way, done or not done. Or it
 * needs something installed first, and exports nothing.
 */
export type ExportPhase = 'idle' | 'working' | 'done' | 'failed' | 'needs';

/** What a row shows of its last export. */
export interface ExportState {
    phase: ExportPhase;
    /** What the row says: where it is written, that it is, what was, or why not. */
    text: string;
    /** The folder a done export was written to, from the project's: `build/web`. */
    dir?: string;
}

/** How long an answer is waited for, in frames of the editor: about half a minute. */
const PATIENCE = 30 * 60;

/** What each target's last export came to, by target. */
const shown = new Map<string, ExportState>();
/** What has to be installed before a target can be exported, by target: a command to run. */
let needs: Record<string, unknown> = {};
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
    const need = needs[row.target];

    if (working?.target === row.target) return { phase: 'working', text: 'Exporting…' };
    if (typeof need === 'string') return { phase: 'needs', text: `Needs ${need}` };
    return shown.get(row.target) ?? { phase: 'idle', text: row.where };
}

/**
 * Ask what each export needs installed: when the page opens, and after an
 * export, so that a row is right again once its package is there.
 */
export function checkExports(): void {
    ask('can-export', {}, (reply) => {
        const said = reply.needs;

        needs = typeof said === 'object' && said !== null ? (said as Record<string, unknown>) : {};
    });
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
    checkExports();
    if (reply.ok === true) {
        const text = writtenText(reply);

        shown.set(row.target, {
            phase: 'done',
            text,
            dir: typeof reply.dir === 'string' ? reply.dir : undefined,
        });
        status(`Exported: ${text}`, 5);
        return;
    }
    const why = typeof reply.error === 'string' ? reply.error : 'dithrkit dev did not say why';

    if (reply.reason === 'build') {
        shown.set(row.target, { phase: 'failed', text: 'Not exported: the code does not build' });
        statusError('Not exported: PROBLEMS on the CODE tab lists what stops the build');
        return;
    }
    shown.set(row.target, { phase: 'failed', text: `Not exported: ${why}` });
    statusError(typeof reply.hint === 'string' ? reply.hint : `Not exported: ${why}`);
}

/**
 * Export what a row names: everything is saved first, as RUN does, since the
 * export is made from the project's files. Nothing is asked when a code file
 * could not be saved, which says so or asks about it itself, nor when an asset
 * could not: the export would have its last saved version, and look like this one.
 */
export function startExport(row: ExportRow): void {
    if (working !== null || !canExport() || exportState(row).phase === 'needs') return;
    if (saveAllCode() < 0) return;
    if (!saveAssets()) {
        const paths = unsavedAssets();
        const broken = paths.find(isUnloaded);
        const text = broken
            ? `Not exported: ${broken} did not load, so it is not saved over`
            : `Not exported: could not save ${paths.join(', ')}`;

        shown.set(row.target, { phase: 'failed', text });
        statusError(text);
        return;
    }
    const id = ask('export', { target: row.target }, (reply) => ended(row, reply));

    if (id === 0) {
        ended(row, { ok: false, error: 'dithrkit dev could not be asked' });
        return;
    }
    working = { target: row.target, id, frames: 0 };
}

/** What the system's file manager is called, as SHOW's tip names it. */
export const FILE_MANAGER = IS_MAC
    ? 'Finder'
    : sys.platform() === 'windows'
      ? 'Explorer'
      : 'the file manager';

/** Whether a row's export can be shown: it was written, and dithrkit dev shows folders. */
export function canShow(row: ExportRow): boolean {
    const state = exportState(row);

    return state.phase === 'done' && state.dir !== undefined && canAsk('show');
}

/** Show the folder of a row's export in the system's file manager. */
export function showExport(row: ExportRow): void {
    const dir = exportState(row).dir;

    if (!canShow(row) || dir === undefined) return;
    const id = ask('show', { dir }, (reply) => {
        if (reply.ok === true) return;
        const why = typeof reply.error === 'string' ? reply.error : 'dithrkit dev did not say why';

        statusError(`Could not show ${dir}/: ${why}`);
    });

    if (id === 0) statusError(`Could not show ${dir}/: dithrkit dev could not be asked`);
}

/** Whether a row's export can be tried: the web page, once written, where dithrkit dev serves it. */
export function canTry(row: ExportRow): boolean {
    return row.target === 'web' && exportState(row).phase === 'done' && canAsk('try');
}

/** Try the web page: dithrkit dev serves it on this machine and opens it in the browser. */
export function tryExport(row: ExportRow): void {
    if (!canTry(row)) return;
    const id = ask('try', {}, (reply) => {
        const url = typeof reply.url === 'string' ? reply.url : '';
        const why = typeof reply.error === 'string' ? reply.error : 'dithrkit dev did not say why';

        if (reply.ok === true) status(`Opening ${url} in the browser`, 5);
        else if (url) status(`The page is at ${url}, but no browser opened: ${why}`, 8);
        else statusError(`Could not try the web page: ${why}`);
    });

    if (id === 0) statusError('Could not try the web page: dithrkit dev could not be asked');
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
