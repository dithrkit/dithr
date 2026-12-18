// ─── The FILES pane ──────────────────────────────────────────────────────────
//
// The left of the code tab: the project's folders and files as a tree. A
// press on a file opens it, or shows it if it is open; a press on a folder
// shuts or opens it. Mod+O gives the tree the keys: Up and Down move the
// choice, Enter opens it, Esc gives the keys back to the code. Tool folders
// (node_modules, build, dist) and names that start with a dot are left out.
//
// A folder is shut until it is opened: by a press, or because the file the
// code shows is in it. Which are open is kept with the editor's settings
// (st.filesOpen), so the tree is as it was left when the project is opened
// again.
//
// The tree is read from disk, a folder at a time, when the tab is shown, when
// a file changes on disk, after the editor writes or removes one, and on
// Mod+O: not every frame.
//
// + NEW under the tree makes a file in the folder of the row chosen, and
// the three dots at the pane's head rename, duplicate or delete the file
// chosen (file_ops.ts):
// the row the keys chose while the tree has them, else the file shown. F2
// renames it while the tree has the keys.

import { st } from './state.js';
import { openFile } from './buffer.js';
import { listFolder, writeStamp } from './fileio.js';
import { askDelete, askNewFile, askRename, duplicateFile, fixedFile } from './file_ops.js';
import { SIDE_FILES, showSide, sideHead } from './side.js';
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
/** How many times it has been read: what is made from it is made again when this changes. */
let reads = 0;
/** The folders of the tree, by path. */
let dirs = new Set<string>();
/** The file the code showed when its folders were last opened. */
let shownFor: string | null = null;
/** One of its folders was not in the tree then: they are opened when the tree has them all. */
let revealDue = false;
/** The list of open folders the rows shown were made from. */
let openAt: readonly string[] | null = null;
/** The rows shown: those in open folders. Made again when the tree or a folder changes. */
let shown: FileRow[] = [];
let shownStale = true;
/** The row the keys chose, while the tree has them. */
let at = 0;
/** Something lay over the pane when it was last drawn (the help, a question). */
let covered = false;
/**
 * The row the keys chose when the pane's menu was opened, by its path: the
 * press that opens the menu takes the keys from the tree, and the menu is
 * still about that row.
 */
let keyPath: string | null = null;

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

/** Whether a folder is open. */
function isOpen(dir: string): boolean {
    return st.filesOpen.includes(dir);
}

/** Open or shut a folder. The list is kept in order, so that it is saved the same way. */
function setOpen(dir: string, open: boolean): void {
    if (isOpen(dir) === open) return;
    // A new list each time: the rows shown are made again when it is another
    st.filesOpen = open
        ? [...st.filesOpen, dir].sort()
        : st.filesOpen.filter((other) => other !== dir);
}

/** The folders a file is in, the outermost first. */
function foldersOf(path: string): string[] {
    const list: string[] = [];

    for (let cut = path.indexOf('/'); cut > 0; cut = path.indexOf('/', cut + 1)) {
        list.push(path.slice(0, cut));
    }
    return list;
}

/** Whether the tree has every folder a file is in. */
function inTree(path: string): boolean {
    return foldersOf(path).every((dir) => dirs.has(dir));
}

/** Open the folders a file is in: those of the tree. */
function reveal(path: string): void {
    for (const dir of foldersOf(path)) {
        if (dirs.has(dir)) setOpen(dir, true);
    }
}

/** The rows shown, read again from disk if that is due. */
export function fileRows(): readonly FileRow[] {
    if (stale || readAt !== writeStamp()) {
        all = [];
        scan('', 0);
        stale = false;
        readAt = writeStamp();
        reads++;
        shownStale = true;
        // A folder that is gone is not kept as an open one. Not when nothing
        // could be read: the project's folder always has its cart.json ...
        dirs = new Set(all.filter((row) => row.dir).map((row) => row.path));
        // ... nor when the tree was cut short: a folder past the cut may be there
        if (all.length > 0 && all.length < MAX_ROWS) {
            const kept = st.filesOpen.filter((dir) => dirs.has(dir));
            if (kept.length !== st.filesOpen.length) st.filesOpen = kept;
        }
        // A folder made since the file was shown is opened now that it is read
        if (revealDue && inTree(st.fname)) shownFor = null;
    }
    // The file the code shows is in sight: once for each, so that its folder
    // can be shut again by hand
    if (shownFor !== st.fname) {
        shownFor = st.fname;
        reveal(st.fname);
        // In a folder the tree leaves out, or has not read yet
        revealDue = !inTree(st.fname);
    }
    if (openAt !== st.filesOpen) {
        openAt = st.filesOpen;
        shownStale = true;
    }
    if (shownStale) {
        shown = all.filter((row) => {
            // In folders that are all open
            for (
                let cut = row.path.lastIndexOf('/');
                cut > 0;
                cut = row.path.lastIndexOf('/', cut - 1)
            ) {
                if (!isOpen(row.path.slice(0, cut))) return false;
            }
            return true;
        });
        shownStale = false;
    }
    return shown;
}

/** Every file of the tree, in its order, whatever folders are shut. */
export function projectFiles(): string[] {
    fileRows();
    return all.filter((row) => !row.dir).map((row) => row.path);
}

/** A number that changes each time the tree is read from disk. */
export function filesStamp(): number {
    return reads;
}

/** Whether the tree has the keys. */
export function filesFocused(): boolean {
    return kit.focus() === 'files';
}

/** Give the tree the keys, with the file shown chosen (Mod+O). */
export function focusFiles(): void {
    showSide(SIDE_FILES);
    filesChanged();
    // The file shown is in the tree: the folders it is in are opened
    shownFor = null;
    const rows = fileRows();
    const own = rows.findIndex((row) => row.path === st.fname);
    at = own >= 0 ? own : Math.min(at, Math.max(0, rows.length - 1));
    kit.setFocus('files');
}

/** Open a row: a folder shuts or opens, a file is shown in the code. */
function openRow(row: FileRow): void {
    if (row.dir) {
        setOpen(row.path, !isOpen(row.path));
        return;
    }
    openFile(row.path);
    // The keys go with it, to the code
    kit.setFocus(null);
}

/** The lines of the pane's menu. */
const MENU_RENAME = 0;
const MENU_DUPLICATE = 1;
const MENU_DELETE = 3;

/** The folder a path is in; '' for the project's own. */
function dirOf(path: string): string {
    const cut = path.lastIndexOf('/');
    return cut < 0 ? '' : path.slice(0, cut);
}

/** Whether a file is open with edits that are not saved. */
function unsaved(path: string): boolean {
    if (path === st.fname) return st.dirty;
    return st.openFiles.some((file) => file.path === path && file.dirty);
}

/** Draw the pane in `rect`, and take its presses and its keys. */
export function drawFilesPane(rect: DithrRect, disabled: boolean): void {
    const rows = fileRows();
    const focused = filesFocused();
    const wasCovered = covered;

    if (focused) keyPath = rows[at]?.path ?? null;
    else if (!kit.overlayOpen()) keyPath = null;
    const keyAt = keyPath === null ? -1 : rows.findIndex((row) => row.path === keyPath);
    const chosen = focused
        ? at
        : keyAt >= 0
          ? keyAt
          : rows.findIndex((row) => row.path === st.fname);
    // What + NEW and the menu are about: a file that is not one of the cart's own
    const target: FileRow | undefined = rows[chosen];
    const free = target !== undefined && !target.dir && !fixedFile(target.path);
    const head = sideHead(rect, disabled, [
        { label: 'Rename', key: 'F2', disabled: !free },
        { label: 'Duplicate', disabled: !target || target.dir },
        'line',
        { label: 'Delete', disabled: !free },
    ]);
    const picked = head.picked;
    // + NEW is under the tree
    const high = kit.size.ctrl;
    const body = { ...head.body, h: head.body.h - high - kit.size.gap };
    const newBox = {
        x: body.x,
        y: head.body.y + head.body.h - high,
        w: kit.buttonW('+ NEW'),
        h: high,
    };

    covered = disabled;
    // The other pane shows from the next frame
    if (head.left) return;
    if (kit.button('files:pane:new', newBox, '+ NEW', { tip: 'Make a file', disabled }).pressed) {
        // In the folder chosen, or the one the file chosen is in
        const dir = !target ? '' : target.dir ? target.path : dirOf(target.path);
        kit.setFocus(null);
        askNewFile(dir);
    }
    if (target && picked !== null) {
        kit.setFocus(null);
        if (picked === MENU_RENAME) askRename(target.path);
        else if (picked === MENU_DUPLICATE) duplicateFile(target.path);
        else if (picked === MENU_DELETE) askDelete(target.path);
    }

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
                const open = isOpen(row.path);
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
    if (free && target && !disabled && key.btnp(key.F2)) {
        kit.setFocus(null);
        askRename(target.path);
        return;
    }
    at = res.chosen;
    if (res.opened && rows[at]) openRow(rows[at]);
}
