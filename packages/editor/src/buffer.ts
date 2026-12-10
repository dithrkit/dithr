// ─── Selection helpers ───────────────────────────────────────────────────────

import { listFolders, listNames, readText, removeText, writeText } from './fileio.js';
import { st } from './state.js';
import { ensureVisible, resetBlink, status, MOD_NAME } from './helpers.js';
import { loadSharedSettings } from './settings.js';
import { loadProjectFiles } from './project.js';
import { resetLevelFiles } from './levels.js';
import { checkFiles, codeSaved, hasConflict, offerKept } from './save.js';

export function selOrdered() {
    if (!st.anchor) return null;
    let a = { x: st.anchor.x, y: st.anchor.y };
    let b = { x: st.cx, y: st.cy };
    if (a.y > b.y || (a.y === b.y && a.x > b.x)) {
        const t = a;
        a = b;
        b = t;
    }
    return { a, b };
}

export function selText() {
    const s = selOrdered();
    if (!s) return '';
    if (s.a.y === s.b.y) return st.buf[s.a.y].slice(s.a.x, s.b.x);
    const parts = [st.buf[s.a.y].slice(s.a.x)];
    for (let i = s.a.y + 1; i < s.b.y; i++) parts.push(st.buf[i]);
    parts.push(st.buf[s.b.y].slice(0, s.b.x));
    return parts.join('\n');
}

export function deleteSel() {
    const s = selOrdered();
    if (!s) return false;
    pushUndo();
    if (s.a.y === s.b.y) {
        st.buf[s.a.y] = st.buf[s.a.y].slice(0, s.a.x) + st.buf[s.a.y].slice(s.b.x);
    } else {
        st.buf[s.a.y] = st.buf[s.a.y].slice(0, s.a.x) + st.buf[s.b.y].slice(s.b.x);
        st.buf.splice(s.a.y + 1, s.b.y - s.a.y);
    }
    st.cx = s.a.x;
    st.cy = s.a.y;
    st.anchor = null;
    st.dirty = true;
    return true;
}

// ─── Undo ────────────────────────────────────────────────────────────────────

function snapshot() {
    return { buf: st.buf.map((l) => l), cx: st.cx, cy: st.cy };
}

/**
 * The most line slots all the undo snapshots of a file hold together. A snapshot
 * shares the line strings but has its own array, a slot of some 16 bytes per
 * line, so this is some 6 MB of the 64 MB heap per open file: a file of 20000
 * lines keeps 20 steps, not 200. The newest snapshot is kept even if it alone is over.
 */
export const UNDO_MAX_SLOTS = 400000;

export function pushUndo() {
    st.undoStack.push(snapshot());
    if (st.undoStack.length > st.MAXUNDO) st.undoStack.shift();
    let slots = 0;
    for (const snap of st.undoStack) slots += snap.buf.length;
    while (slots > UNDO_MAX_SLOTS && st.undoStack.length > 1) {
        slots -= st.undoStack.shift().buf.length;
    }
    st.redoStack = [];
    st.invalidateCaches();
}

export function doUndo() {
    if (!st.undoStack.length) {
        status('Nothing to undo');
        return;
    }
    st.redoStack.push(snapshot());
    const s = st.undoStack.pop();
    st.buf = s.buf;
    st.cx = s.cx;
    st.cy = s.cy;
    st.anchor = null;
    st.dirty = true;
    st.invalidateCaches();
    ensureVisible();
    resetBlink();
}

export function doRedo() {
    if (!st.redoStack.length) {
        status('Nothing to redo');
        return;
    }
    st.undoStack.push(snapshot());
    const s = st.redoStack.pop();
    st.buf = s.buf;
    st.cx = s.cx;
    st.cy = s.cy;
    st.anchor = null;
    st.dirty = true;
    st.invalidateCaches();
    ensureVisible();
    resetBlink();
}

// ─── File I/O ────────────────────────────────────────────────────────────────

export function openFile(path: string) {
    // If already open, just switch to it
    for (let i = 0; i < st.openFiles.length; i++) {
        if (st.openFiles[i].path === path) {
            switchToFile(i);
            status(`Switched to ${path}`);
            return;
        }
    }
    const data = readText(path);
    if (data === undefined) {
        status(`Cannot read: ${path}`);
        return;
    }
    storeFileState();
    let buf = data.replace(/\r\n/g, '\n').split('\n');
    if (!buf.length) buf = [''];
    const saved = buf.map((l) => l);
    // Edits kept when the editor last closed with this file unsaved come back, if the
    // file on disk is still the one they were made to; if not, the person is asked
    const kept = readKept(path);
    const stale = kept !== null && kept.base !== undefined && kept.base !== textHash(data);
    const restored = kept !== null && !stale && kept.text.replace(/\r\n/g, '\n') !== buf.join('\n');
    if (restored) buf = kept.text.replace(/\r\n/g, '\n').split('\n');
    st.openFiles.push({
        path,
        buf,
        cx: 0,
        cy: 0,
        ox: 0,
        oy: 0,
        targetOy: 0,
        anchor: null,
        undoStack: [],
        redoStack: [],
        dirty: restored,
        savedBuf: saved,
        eol: lineEnding(data),
        baseHash: textHash(data),
    });
    st.fileIdx = st.openFiles.length - 1;
    loadFileState(st.fileIdx);
    if (stale && kept) {
        offerKept(path, kept.text);
        status(`${path} changed since your edits were kept`);
        return;
    }
    status(restored ? `Opened ${path} with the edits kept from last time` : `Opened ${path}`);
}

/** A 32-bit hash of a text (FNV-1a), to tell whether a file is the one edits were made to. */
export function textHash(text: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16);
}

/** Edits kept for a file: the text, and the hash of the file's text they were made to. */
function readKept(path: string): { text: string; base?: string } | null {
    const raw = readText(keptName(path));
    if (raw === undefined) return null;
    try {
        const kept = JSON.parse(raw);
        if (typeof kept?.text === 'string' && typeof kept.base === 'string') return kept;
    } catch {
        // Kept before the base was recorded: the text alone
    }
    return { text: raw };
}

/**
 * The line ending a file's text mostly uses: CRLF or LF, whichever has more lines (the first
 * one found if they are as many), LF if it has no line break. A lone CR is not a line ending.
 */
export function lineEnding(text: string): string {
    let crlf = 0;
    let lf = 0;
    let first = '\n';
    for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) {
        const eol = at > 0 && text.charCodeAt(at - 1) === 13 ? '\r\n' : '\n';
        if (crlf + lf === 0) first = eol;
        if (eol === '\r\n') crlf++;
        else lf++;
    }
    if (crlf === lf) return first;
    return crlf > lf ? '\r\n' : '\n';
}

/** Where the unsaved edits of a code file are kept when the editor closes: .dithr/unsaved-<file>. */
export function keptName(path: string): string {
    const norm = path
        .replace(/\\/g, '/')
        .split('/')
        .filter((name) => name !== '' && name !== '.')
        .join('/');
    return `.dithr/unsaved-${norm.replace(/\//g, '-')}`;
}

/** Whether open file idx has unsaved edits. */
export function fileDirty(idx: number): boolean {
    return idx === st.fileIdx ? st.dirty : !!st.openFiles[idx]?.dirty;
}

/** Write open file idx to its path; false, with a message, if it cannot be. */
export function saveOpenFile(idx: number): boolean {
    if (idx < 0 || idx >= st.openFiles.length) return false;
    if (idx === st.fileIdx) storeFileState();
    const f = st.openFiles[idx];
    if (idx === st.fileIdx && st.fname) f.path = st.fname;
    // A file with nothing to save is not written: its timestamp and bytes stay
    if (!f.dirty && readText(f.path) !== undefined) {
        status(`No changes to save in ${f.path}`);
        return true;
    }
    // A change on disk since the editor looked is asked about, not overwritten
    checkFiles(true);
    if (hasConflict(f.path)) {
        status(`${f.path} changed on disk: answer the question first`);
        return false;
    }
    const out = f.buf.join(f.eol === '\r\n' ? '\r\n' : '\n');
    if (!writeText(f.path, out)) {
        status(`Write failed: ${f.path}`);
        return false;
    }
    f.dirty = false;
    f.baseHash = textHash(out);
    f.savedBuf = f.buf.map((l: string) => l);
    if (idx === st.fileIdx) {
        st.dirty = false;
        st.savedBuf = f.savedBuf;
    }
    // Edits kept from an earlier session are saved now
    removeText(keptName(f.path));
    status(`Saved ${f.path}`);
    // The host does not report the editor's own writes as changes on disk
    if (f.path.replace(/\\/g, '/').replace(/^(\.\/)+/, '') === 'cart.json') {
        loadSharedSettings();
        loadProjectFiles();
        resetLevelFiles();
    }
    // An asset's file edited as text: the asset's editor takes it in
    codeSaved(f.path);
    return true;
}

export function saveFile() {
    if (!st.fname) {
        status(`No file — open one first (${MOD_NAME}+O)`);
        return;
    }
    saveOpenFile(st.fileIdx);
}

/** Save every code file with unsaved edits; the number saved, or -1 if one could not be. */
export function saveAllCode(): number {
    let saved = 0;
    for (let i = 0; i < st.openFiles.length; i++) {
        if (!fileDirty(i)) continue;
        if (!saveOpenFile(i)) return -1;
        saved++;
    }
    return saved;
}

/**
 * Keep the unsaved edits of every code file in .dithr, as the editor closes.
 * They come back when the file is opened again.
 */
export function keepUnsavedCode(): void {
    storeFileState();
    for (let i = 0; i < st.openFiles.length; i++) {
        const f = st.openFiles[i];
        if (f.dirty) {
            const kept = { base: f.baseHash, text: f.buf.join(f.eol === '\r\n' ? '\r\n' : '\n') };
            writeText(keptName(f.path), JSON.stringify(kept));
        }
    }
}

/**
 * Close open file idx; one with unsaved edits is asked about first (the
 * answer is in close_ask.ts).
 */
export function requestClose(idx: number) {
    if (idx < 0 || idx >= st.openFiles.length) return;
    if (fileDirty(idx)) st.closeAsk = st.openFiles[idx].path;
    else closeFile(idx);
}

export function openBrowser() {
    st.brDir = '';
    refreshBrowser();
    st.brMode = true;
}

export function refreshBrowser() {
    const dirs = listFolders(st.brDir);
    const files = listNames(st.brDir);
    st.brEntries = [];
    if (st.brDir) {
        st.brEntries.push({ name: '..', isDir: true });
    }
    // Tool folders are not browsed; sys.listFiles lists the whole tree below, with
    // its folders: only the files of this folder are files here
    const hidden = new Set(['node_modules', 'build', 'dist']);
    const folders = new Set(dirs);
    for (const name of dirs) {
        if (!name.startsWith('.') && !hidden.has(name)) st.brEntries.push({ name, isDir: true });
    }
    for (const name of files) {
        if (!name.includes('/') && !name.includes('\\') && !folders.has(name)) {
            st.brEntries.push({ name, isDir: false });
        }
    }
    st.brIdx = 0;
    st.brScroll = 0;
}

// ─── Multi-file helpers ──────────────────────────────────────────────────────

export function storeFileState() {
    if (st.fileIdx < 0 || st.fileIdx >= st.openFiles.length) return;
    const f = st.openFiles[st.fileIdx];
    f.buf = st.buf;
    f.cx = st.cx;
    f.cy = st.cy;
    f.ox = st.ox;
    f.oy = st.oy;
    f.targetOy = st.targetOy;
    f.anchor = st.anchor;
    f.undoStack = st.undoStack;
    f.redoStack = st.redoStack;
    f.dirty = st.dirty;
    f.savedBuf = st.savedBuf;
}

export function loadFileState(idx: number) {
    const f = st.openFiles[idx];
    st.buf = f.buf;
    st.cx = f.cx;
    st.cy = f.cy;
    st.ox = f.ox;
    st.oy = f.oy;
    st.targetOy = f.targetOy;
    st.anchor = f.anchor;
    st.undoStack = f.undoStack;
    st.redoStack = f.redoStack;
    st.dirty = f.dirty;
    st.savedBuf = f.savedBuf;
    st.fname = f.path;
    st.fileIdx = idx;
    st.invalidateCaches();
}

export function switchToFile(idx: number) {
    if (idx === st.fileIdx) return;
    if (idx < 0 || idx >= st.openFiles.length) return;
    storeFileState();
    loadFileState(idx);
}

export function closeFile(idx: number) {
    if (idx < 0 || idx >= st.openFiles.length) return;
    // Closed clean, saved or let go: edits kept from an earlier session are no longer wanted
    removeText(keptName(st.openFiles[idx].path));
    if (st.openFiles.length === 1) {
        st.openFiles = [];
        st.fileIdx = -1;
        st.buf = [''];
        st.fname = '';
        st.cx = 0;
        st.cy = 0;
        st.ox = 0;
        st.oy = 0;
        st.targetOy = 0;
        st.anchor = null;
        st.undoStack = [];
        st.redoStack = [];
        st.dirty = false;
        st.savedBuf = [];
        st.invalidateCaches();
        return;
    }
    if (idx === st.fileIdx) {
        st.openFiles.splice(idx, 1);
        st.fileIdx = Math.min(idx, st.openFiles.length - 1);
        loadFileState(st.fileIdx);
    } else {
        st.openFiles.splice(idx, 1);
        if (idx < st.fileIdx) st.fileIdx--;
    }
}
