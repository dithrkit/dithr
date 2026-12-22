// ─── The text of the project's files ─────────────────────────────────────────
//
// What every file of the project says, as the editor has it: one that is open
// with its edits, the others as they are on disk. The search and the list of
// names read it. What is read from disk is kept until a file changes.

import { st } from './state.js';
import { keptFor } from './buffer.js';
import { readText, writeStamp } from './fileio.js';
import { filesStamp, projectFiles } from './files_pane.js';

/** A file of code, and one that sets up a tool, as `eslint.config.js` does: not the game's. */
const CODE_FILE = /\.[cm]?[jt]sx?$/i;
const TOOL_FILE = /\.config\.[cm]?[jt]s$/i;

/** Whether a file of the project is code of the game. */
export function isGameCode(path: string): boolean {
    return CODE_FILE.test(path) && !TOOL_FILE.test(path);
}

/** The text of the files on disk, by path, as lines: null for one that is not text. */
const onDisk = new Map<string, string[] | null>();

/** What was last seen of the files, and how often it was something else. */
let seenFiles = -1;
let seenWrite = -1;
let changes = 0;

/**
 * A number that is another one when a file has changed: on disk, as the host
 * reports and the tree reads again, or by the editor's own hand. What was read
 * from disk before is then forgotten.
 */
export function textStamp(): number {
    // The tree is read again here if it is due, which moves its stamp
    projectFiles();
    const files = filesStamp();
    const write = writeStamp();

    if (files !== seenFiles || write !== seenWrite) {
        seenFiles = files;
        seenWrite = write;
        onDisk.clear();
        changes++;
    }
    return changes;
}

/**
 * The lines of a file as the editor has them, or as opening it would show
 * them: the text on disk, or the edits kept for it from last time.
 */
export function linesOf(path: string): readonly string[] | null {
    if (path === st.fname) return st.buf;
    const open = st.openFiles.find((file) => file.path === path);
    if (open) return open.buf;
    let lines = onDisk.get(path);
    if (lines === undefined) {
        const text = readText(path);
        if (text === undefined || text.includes('\0')) {
            lines = null;
        } else {
            const kept = keptFor(path, text);
            lines = (kept && !kept.stale ? kept.text : text).replace(/\r\n/g, '\n').split('\n');
        }
        onDisk.set(path, lines);
    }
    return lines;
}
