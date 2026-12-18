// ─── The FILES pane ──────────────────────────────────────────────────────────
//
// The left of the code tab: the project's folders and files as a tree. A
// press on a file opens it, or shows it if it is open; a press on a folder
// shuts or opens it. Mod+O gives the tree the keys: Up and Down move the
// choice, Enter opens it, Esc gives the keys back to the code. Tool folders
// (node_modules, build, dist) and names that start with a dot are left out.
//
// The tree is read from disk, a folder at a time, when the tab is shown, when
// a file changes on disk, after the editor writes or removes one, and on
// Mod+O: not every frame.

import { st } from './state.js';
import { openFile } from './buffer.js';
import { listFolder, writeStamp } from './fileio.js';
import * as kit from './uikit/index.js';

/** A row of the tree: a folder or a file, `depth` folders down. */
export interface FileRow {
    /** From the project's folder, with no slash at either end. */
    path: string;
    name: string;
    depth: number;
    dir: boolean;
}

/** Folders that tools fill: not for browsing. */
const HIDDEN = new Set(['node_modules', 'build', 'dist']);

/** How deep the tree is read, and how many rows at most: a project is not a disk. */
const MAX_DEPTH = 8;
const MAX_ROWS = 2000;

/** How far a row is set in for each folder it is in, and before the first. */
const INDENT = 8;
const PAD = 4;

/** The arrow of a folder that is open, and of one that is shut. */
const OPEN_ICON = [
    [0, 1, 5],
    [1, 2, 3],
    [2, 3, 1],
];
const SHUT_ICON = [
    [1, 0, 1],
    [1, 1, 2],
    [1, 2, 3],
    [1, 3, 2],
    [1, 4, 1],
];

/** Every folder and file, in the order of the tree, as last read. */
let all: FileRow[] = [];
/** It is to be read again before it is next shown. */
let stale = true;
/** The editor's writes when it was read. */
let readAt = -1;
/** The folders that are shut. */
const shut = new Set<string>();
/** The rows shown: those in no shut folder. Made again when the tree or a folder changes. */
let shown: FileRow[] = [];
let shownStale = true;
/** The row the keys chose, while the tree has them. */
let at = 0;
/** Something lay over the pane when it was last drawn (the help, a question). */
let covered = false;

/** Read the tree again before it is next shown. */
export function filesChanged(): void {
    stale = true;
}

/** The order of names in a folder: by letter, whatever its case. */
function byName(a: string, b: string): number {
    const lowA = a.toLowerCase();
    const lowB = b.toLowerCase();
    if (lowA !== lowB) return lowA < lowB ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
}

/** Read a folder's rows, then those of the folders in it. */
function scan(dir: string, depth: number): void {
    const prefix = dir ? `${dir}/` : '';
    const listed = listFolder(dir);
    const folders = listed.dirs
        .filter((name) => !name.startsWith('.') && !HIDDEN.has(name))
        .sort(byName);
    const files = listed.files.filter((name) => !name.startsWith('.')).sort(byName);

    for (const name of folders) {
        if (all.length >= MAX_ROWS) return;
        // A folder too deep to read is not shown as an empty one
        if (depth + 1 >= MAX_DEPTH) continue;
        all.push({ path: prefix + name, name, depth, dir: true });
        scan(prefix + name, depth + 1);
    }
    for (const name of files) {
        if (all.length >= MAX_ROWS) return;
        all.push({ path: prefix + name, name, depth, dir: false });
    }
}

/** The rows shown, read again from disk if that is due. */
export function fileRows(): readonly FileRow[] {
    if (stale || readAt !== writeStamp()) {
        all = [];
        scan('', 0);
        stale = false;
        readAt = writeStamp();
        shownStale = true;
    }
    if (shownStale) {
        shown = all.filter((row) => {
            // In no folder that is shut
            for (
                let cut = row.path.lastIndexOf('/');
                cut > 0;
                cut = row.path.lastIndexOf('/', cut - 1)
            ) {
                if (shut.has(row.path.slice(0, cut))) return false;
            }
            return true;
        });
        shownStale = false;
    }
    return shown;
}

/** Whether the tree has the keys. */
export function filesFocused(): boolean {
    return kit.focus() === 'files';
}

/** Give the tree the keys, with the file shown chosen (Mod+O). */
export function focusFiles(): void {
    filesChanged();
    // The file shown is in the tree: the folders it is in are opened
    for (let cut = st.fname.indexOf('/'); cut > 0; cut = st.fname.indexOf('/', cut + 1)) {
        if (shut.delete(st.fname.slice(0, cut))) shownStale = true;
    }
    const rows = fileRows();
    const own = rows.findIndex((row) => row.path === st.fname);
    at = own >= 0 ? own : Math.min(at, Math.max(0, rows.length - 1));
    kit.setFocus('files');
}

/** Open a row: a folder shuts or opens, a file is shown in the code. */
function openRow(row: FileRow): void {
    if (row.dir) {
        if (shut.has(row.path)) shut.delete(row.path);
        else shut.add(row.path);
        shownStale = true;
        return;
    }
    openFile(row.path);
    // The keys go with it, to the code
    kit.setFocus(null);
}

/** Whether a file is open with edits that are not saved. */
function unsaved(path: string): boolean {
    if (path === st.fname) return st.dirty;
    return st.openFiles.some((file) => file.path === path && file.dirty);
}

/** Draw the pane in `rect`, and take its presses and its keys. */
export function drawFilesPane(rect: DithrRect, disabled: boolean): void {
    const { body } = kit.pane('files:pane', rect, 'FILES');
    const rows = fileRows();
    const focused = filesFocused();
    const chosen = focused ? at : rows.findIndex((row) => row.path === st.fname);
    const wasCovered = covered;

    covered = disabled;

    if (rows.length === 0) {
        kit.emptyState('files:none', body, 'No files');
        return;
    }
    const res = kit.list(
        'files',
        body,
        rows.length,
        chosen,
        (index, box, state) => {
            const row = rows[index];
            const midY = kit.textMid(box.y, box.h);
            const left = box.x + PAD + row.depth * INDENT;
            const dot = !row.dir && unsaved(row.path);
            const room = box.x + box.w - PAD - (dot ? 6 : 0) - (left + INDENT);
            const lit = state.chosen || state.hover;
            const name = kit.cutText(row.name, room);

            if (row.dir) {
                const open = !shut.has(row.path);
                kit.drawRuns(
                    open ? OPEN_ICON : SHUT_ICON,
                    left + (open ? 0 : 1),
                    box.y + ((box.h - (open ? 3 : 5)) >> 1),
                    kit.theme.textDim,
                );
            }
            kit.print(
                name,
                left + INDENT,
                midY,
                lit || row.dir ? kit.theme.text : kit.theme.textDim,
            );
            if (name !== row.name) kit.tipOver(box, row.path);
            if (dot) {
                const dotY = box.y + ((box.h - 3) >> 1);
                gfx.rectfill(
                    box.x + box.w - PAD - 3,
                    dotY,
                    box.x + box.w - PAD - 1,
                    dotY + 2,
                    kit.theme.focus,
                );
            }
        },
        { disabled, name: 'Files' },
    );
    // The Esc that shut what lay over the pane was not the tree's
    if (focused && wasCovered && !disabled && !filesFocused() && key.btnp(key.ESCAPE)) {
        kit.setFocus('files');
    }
    // A press is not a wish for the keys, on a row or below the last: Mod+O is
    if (!focused && filesFocused()) kit.setFocus(null);
    if (res.pressed !== null) {
        kit.setFocus(null);
        openRow(rows[res.pressed]);
        return;
    }
    if (!focused) return;
    at = res.chosen;
    if (res.opened && rows[at]) openRow(rows[at]);
}
