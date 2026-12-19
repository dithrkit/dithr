// ─── The SEARCH pane ─────────────────────────────────────────────────────────
//
// The other pane of the code tab's left column: what is typed in its field
// is looked for in every text file the FILES tree shows, and the matches are
// listed under it, file by file, each line with its number and the match
// marked. A press on a line shows that place in the code. Enter in the field
// goes to the next match and Shift+Enter to the one before, as F3 and
// Shift+F3 do from the code; the matches in the file shown are marked there.
//
// Three switches beside the field: match case (Aa), whole word (ab) and
// regular expression (.*).
//
// An arrow at the field's left opens a second field, for what the matches
// are replaced with. While it is open each line of the list shows what it
// becomes, a button on the line under the pointer replaces that line's
// matches, Enter in the field replaces the match the code has chosen and
// goes on, and ALL (Mod+Enter) replaces every match in every file. Nothing
// is written: a replacement is an edit, undone as one, and a file that was
// not open is opened with it.
//
// A file that is open is searched as it is in the editor, edits and all; the
// others as they are on disk. The search runs a moment after what it looks
// for or a file last changed, not every frame, and stops at MOST matches.

import { st } from './state.js';
import { MATCHBG } from './config.js';
import { keptFor, openFile, pushUndo, selOrdered } from './buffer.js';
import { askFirst } from './file_ops.js';
import { readText, writeStamp } from './fileio.js';
import { filesStamp, projectFiles } from './files_pane.js';
import {
    IS_MAC,
    MOD_NAME,
    clamp,
    ensureVisible,
    modKey,
    resetBlink,
    snapCol,
    status,
} from './helpers.js';
import {
    Change,
    ChangeMark,
    Hit,
    LINE_MOST,
    LineHits,
    Query,
    compile,
    context,
    lineHits,
    preview,
    replaceLine,
    searchLines,
    stepHit,
    wrapRows,
} from './search_text.js';
import { hasConflict } from './save.js';
import { SEARCH_FIELD, SIDE_SEARCH, showSide, sideHead } from './side.js';
import { tourOpen } from './help_tour.js';
import * as kit from './uikit/index.js';

/** A file with matches: its lines that have one, each with its text when it was searched. */
interface FileHits {
    path: string;
    found: (LineHits & { text: string })[];
    count: number;
}

/** A row of the list: a file's heading (`entry` -1), or one row of a line with matches. */
interface Row {
    file: number;
    entry: number;
    /** Which row of its line this is, and how many the line takes. */
    part: number;
    parts: number;
    text: string;
    /** The matches on it; with a replacement, what goes and what comes. */
    marks: (Hit & { kind?: ChangeMark['kind'] })[];
}

/** The most matches found in all, and in one file. */
const MOST = 2000;
const FILE_MOST = 1000;

/** How many rows a line with matches may take. */
const LINE_ROWS = 3;

/** How many frames after the last change the search runs. */
const WAIT = 12;

/** Files that are not text, by the end of their names, and one that no one reads. */
const NOT_TEXT = /\.(png|jpe?g|gif|bmp|ico|wav|ogg|mp3|ttf|otf|zip|dithr|wasm|bin|pdf)$/i;
const LOCK_FILE = /(^|\/)package-lock\.json$/;

/** Between the list's edge and a row's text. */
const PAD = 2;

/** The field for what the matches are replaced with. */
const REPLACE_FIELD = 'search:replace';

/** What is looked for. */
const query: Query = { text: '', matchCase: false, word: false, regex: false };

/** The replace field shows, what is in it, and whether the new text takes the case of the old. */
let replaceOpen = false;
let replaceText = '';
let keepCase = false;

/** What the last search found, why it found nothing, and whether it stopped at MOST. */
let results: FileHits[] = [];
let total = 0;
let cut = false;
let error = '';

/** What the last search looked for and in what: another is due when one of these is another. */
let ranQuery = '';
let seenQuery = '';
let seenBuf = -1;
let seenFiles = -1;
let seenWrite = -1;
/** The file listed first: the one shown when what is looked for last changed. */
let firstPath = '';
/** Frames until the search runs; -1 when none is due. */
let wait = -1;

/** The text of the files on disk, by path, as lines: null for one that is not text. */
const onDisk = new Map<string, string[] | null>();

/** The files whose matches are folded away. */
const shut = new Set<string>();

/** The rows of the list, and what they were made for. */
let rows: Row[] = [];
let rowsFor = '';
let rowsStale = true;

/** The field that had the keys when something came to lie over the pane. */
let held: string | null = null;
/** Whether ALL asked its question in this frame, which is drawn after the pane. */
let asking = false;

/** With nothing found: the switch that keeps the matches out, or null when neither does by itself. */
let culprit: 'matchCase' | 'word' | null = null;

/** The arrow that opens the replace field, and the one that shuts it. */
const MORE_ICON: kit.Icon = [
    [4, 3, 2],
    [4, 4, 3],
    [4, 5, 4],
    [4, 6, 5],
    [4, 7, 4],
    [4, 8, 3],
    [4, 9, 2],
];
const LESS_ICON: kit.Icon = [
    [2, 5, 8],
    [3, 6, 6],
    [4, 7, 4],
    [5, 8, 2],
];
/** Two arrows, one each way: replace this line's matches. */
const SWAP_ICON: kit.Icon = [
    [7, 2, 1],
    [2, 3, 7],
    [7, 4, 1],
    [3, 6, 1],
    [3, 7, 7],
    [3, 8, 1],
];

/** The matches in the file shown, line by line, and what they were found for. */
let marks: Hit[][] = [];
let marksFor = '';

/** What is looked for, as one text: two queries are the same when this is. */
function queryKey(): string {
    return JSON.stringify(query);
}

/** What a match is replaced with, and how. */
function change(): Change {
    return { text: replaceText, regex: query.regex, keepCase };
}

/**
 * The lines of a file as the editor has them, or as opening it would show
 * them: the text on disk, or the edits kept for it from last time.
 */
function linesOf(path: string): readonly string[] | null {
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

/** Whether a query has a match in any file. */
function finds(re: RegExp, paths: string[]): boolean {
    return paths.some((path) => {
        const lines = linesOf(path);
        return lines !== null && searchLines(lines, re, 1).count > 0;
    });
}

/** The switch that has matches when it is off, of those that are on, or null. */
function findCulprit(paths: string[]): typeof culprit {
    for (const flag of ['matchCase', 'word'] as const) {
        if (!query[flag]) continue;
        const re = compile({ ...query, [flag]: false });
        if (re !== null && typeof re !== 'string' && finds(re, paths)) return flag;
    }
    return null;
}

/** Search now. */
function run(): void {
    const re = compile(query);

    freshen();
    wait = -1;
    ranQuery = queryKey();
    results = [];
    total = 0;
    cut = false;
    error = '';
    culprit = null;
    rowsStale = true;
    if (re === null) return;
    if (typeof re === 'string') {
        error = re;
        return;
    }
    const paths = projectFiles().filter((path) => !NOT_TEXT.test(path) && !LOCK_FILE.test(path));
    const own = paths.indexOf(firstPath);
    if (own > 0) {
        paths.splice(own, 1);
        paths.unshift(firstPath);
    }
    for (const path of paths) {
        if (total >= MOST) {
            cut = true;
            break;
        }
        const lines = linesOf(path);
        if (lines === null) continue;
        const res = searchLines(lines, re, Math.min(FILE_MOST, MOST - total));
        if (res.count === 0) continue;
        results.push({
            path,
            found: res.found.map((row) => ({ ...row, text: lines[row.line] })),
            count: res.count,
        });
        total += res.count;
        if (res.cut) cut = true;
    }
    if (total === 0) culprit = findCulprit(paths);
}

/**
 * Forget what was read from disk if a file has changed since: on disk, as
 * the host reports and the tree reads again, or by the editor's own hand.
 * True if one has.
 */
function freshen(): boolean {
    // The tree is read again here if it is due, which moves its stamp
    projectFiles();
    const files = filesStamp();
    const write = writeStamp();

    if (files === seenFiles && write === seenWrite) return false;
    seenFiles = files;
    seenWrite = write;
    onDisk.clear();
    return true;
}

/** See what changed since the last frame, and search when it is time. */
function watch(): void {
    const key = queryKey();

    if (key !== seenQuery) {
        seenQuery = key;
        firstPath = st.fname;
        shut.clear();
        wait = WAIT;
    }
    if (freshen()) wait = WAIT;
    if (st._bufVersion !== seenBuf) {
        seenBuf = st._bufVersion;
        wait = WAIT;
    }
    if (wait > 0) wait--;
    if (wait === 0) run();
}

/** The name of a path, without its folders. */
function nameOf(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}

/** How wide the column of line numbers is, in characters. */
function numChars(): number {
    let most = 0;
    for (const file of results) {
        if (file.found.length > 0)
            most = Math.max(most, file.found[file.found.length - 1].line + 1);
    }
    return Math.max(3, String(most).length);
}

/** Make the rows of the list, for lines of `chars` characters. */
function makeRows(chars: number): void {
    // With the replace field open a line shows what it becomes
    const re = replaceOpen ? compile(query) : null;

    rows = [];
    results.forEach((file, at) => {
        rows.push({ file: at, entry: -1, part: 0, parts: 1, text: '', marks: [] });
        if (shut.has(file.path)) return;
        file.found.forEach((line, entry) => {
            const shown: { text: string; marks: Row['marks'] } =
                re instanceof RegExp && line.text.length <= LINE_MOST
                    ? (({ text, marks }) => context(text, marks, chars * LINE_ROWS))(
                          preview(re, line.text, change()),
                      )
                    : context(line.text, line.hits, chars * LINE_ROWS);
            const pieces = wrapRows(shown.text, chars, LINE_ROWS);
            const parts = pieces.length;
            for (let part = 0; part < parts; part++) {
                const { from, to } = pieces[part];
                // What its rows have no room for is left out, and the last says so
                const more = part === parts - 1 && to < shown.text.length;
                rows.push({
                    file: at,
                    entry,
                    part,
                    parts,
                    text: more ? `${shown.text.slice(from, to - 1)}…` : shown.text.slice(from, to),
                    // The piece of each match that is on this row
                    marks: shown.marks
                        .filter((hit) => hit.x < to && hit.x + hit.len > from)
                        .map((hit) => {
                            const x = Math.max(hit.x, from);
                            return {
                                ...hit,
                                x: x - from,
                                len: Math.min(hit.x + hit.len, to) - x,
                            };
                        }),
                });
            }
        });
    });
}

/** Show a match in the code: its file, its line, and the match chosen. */
function goTo(path: string, line: number, hit: Hit): void {
    if (path !== st.fname) openFile(path);
    if (st.fname !== path) return;
    st.cy = clamp(line, 0, st.buf.length - 1);
    const text = st.buf[st.cy];
    st.anchor = { x: snapCol(text, Math.min(hit.x, text.length)), y: st.cy };
    st.cx = snapCol(text, Math.min(hit.x + hit.len, text.length));
    ensureVisible();
    resetBlink();
}

/**
 * Go to the next match (1) or the one before (-1): from the cursor in the
 * file shown, then on through the files in the order of the list, round its
 * ends.
 */
export function stepSearch(dir: number): void {
    // What was just typed is looked for first
    if (wait >= 0 || queryKey() !== ranQuery) run();
    if (error) {
        status(error, 4);
        return;
    }
    if (results.length === 0) {
        if (query.text) status(`Not found: ${query.text}`);
        return;
    }
    const own = results.findIndex((file) => file.path === st.fname);
    if (own >= 0) {
        // Past what is chosen going forward, before it going back
        const sel = selOrdered();
        const edge = sel && sel.a.y === sel.b.y ? (dir > 0 ? sel.b.x : sel.a.x) : st.cx;
        const next = stepHit(results[own].found, st.cy, edge, dir);
        if (next) {
            goTo(st.fname, next.line, next.hit);
            return;
        }
    }
    // The next file with matches; round to this one again when it is the only one
    const count = results.length;
    const at = own >= 0 ? (own + dir + count) % count : dir > 0 ? 0 : count - 1;
    const file = results[at];
    const line = dir > 0 ? file.found[0] : file.found[file.found.length - 1];
    goTo(file.path, line.line, dir > 0 ? line.hits[0] : line.hits[line.hits.length - 1]);
    if (count === 1) status('Search wrapped');
}

/** Whether the SEARCH pane shows. */
function showing(): boolean {
    return !st.sideShut && st.sideTab === SIDE_SEARCH;
}

/** Whether one of the pane's fields has the keys. */
export function searchFocused(): boolean {
    return kit.focus() === SEARCH_FIELD || kit.focus() === REPLACE_FIELD;
}

/** Whether there is something to step through: F3 is the pane's then. */
export function searchOn(): boolean {
    return showing() && query.text !== '';
}

/** Look for a text, as typing it in the field does. */
export function searchFor(text: string): void {
    query.text = text;
}

/** Replace with a text, as typing it in the replace field does; the field shows. */
export function replaceWith(text: string): void {
    replaceOpen = true;
    replaceText = text;
    rowsStale = true;
}

/** What is looked for, and how. */
export function searchQuery(): Query {
    return { ...query };
}

/** What the matches are replaced with, how, and whether the replace field shows. */
export function searchChange(): Change & { open: boolean } {
    return { ...change(), open: replaceOpen };
}

/**
 * What the last search found: its matches, the files they are in, in the
 * list's order, and why it could not look.
 */
export function searchFound(): { matches: number; files: string[]; error: string } {
    return { matches: total, files: results.map((file) => file.path), error };
}

/**
 * Show the pane and give its field the keys, looking for what the code has
 * chosen (Mod+F); with `replace` the replace field shows too (Mod+H).
 */
export function openSearch(replace = false): void {
    const sel = selOrdered();

    if (sel && sel.a.y === sel.b.y && sel.b.x > sel.a.x) {
        searchFor(st.buf[sel.a.y].slice(sel.a.x, sel.b.x));
    }
    if (replace && !replaceOpen) {
        replaceOpen = true;
        rowsStale = true;
    }
    showSide(SIDE_SEARCH);
    kit.setFocus(SEARCH_FIELD, true);
}

/**
 * The matches in each line of the file shown, to mark in the code; null
 * while the pane does not show or looks for nothing.
 */
export function searchMarks(): readonly Hit[][] | null {
    if (!showing() || !query.text) return null;
    const key = `${st._bufVersion}:${st.fname}:${queryKey()}`;
    if (key !== marksFor) {
        const re = compile(query);
        marksFor = key;
        marks = re instanceof RegExp ? st.buf.map((line) => lineHits(re, line)) : [];
    }
    return marks;
}

// ─── Replacing ───────────────────────────────────────────────────────────────

/**
 * Replace matches in a file, as one edit that undo takes back: all of them,
 * or those of one line, or with `x` the one that starts at that column of
 * the line. The file is shown, opened if it was not. Gives how many were
 * replaced: none while a question about the file waits for its answer,
 * which may put another text in place of this one.
 */
function replaceIn(path: string, re: RegExp, line?: number, x?: number): number {
    if (path !== st.fname) openFile(path);
    if (st.fname !== path || hasConflict(path)) return 0;
    const from = line ?? 0;
    const to = line === undefined ? st.buf.length : Math.min(line + 1, st.buf.length);
    let count = 0;

    for (let at = from; at < to; at++) {
        const res = replaceLine(re, st.buf[at], change(), x);
        if (res.count === 0) continue;
        // The file as it was, once, before its first line changes
        if (count === 0) pushUndo();
        st.buf[at] = res.text;
        count += res.count;
    }
    if (count > 0) {
        st.dirty = true;
        st.invalidateCaches();
        st.cy = clamp(st.cy, 0, st.buf.length - 1);
        st.cx = snapCol(st.buf[st.cy], Math.min(st.cx, st.buf[st.cy].length));
        st.anchor = null;
    }
    return count;
}

/** The pattern to replace with, after a search for what the field now holds; null with a word why not. */
function ready(): RegExp | null {
    if (wait >= 0 || queryKey() !== ranQuery) run();
    const re = compile(query);
    if (re instanceof RegExp) return re;
    if (typeof re === 'string') status(re, 4);
    return null;
}

/**
 * Replace the match the code has chosen, if what it has chosen is one, and
 * go to the next: Enter in the replace field.
 */
function replaceChosen(): void {
    const re = ready();
    const sel = selOrdered();

    if (re === null) return;
    if (sel && sel.a.y === sel.b.y) {
        const hit = lineHits(re, st.buf[sel.a.y]).find(
            (found) => found.x === sel.a.x && found.len === sel.b.x - sel.a.x,
        );
        if (hit) {
            const before = st.buf[sel.a.y].length;
            if (replaceIn(st.fname, re, sel.a.y, hit.x) > 0) {
                // The cursor after what came, so that the next is looked for past it
                st.cy = sel.a.y;
                st.cx = snapCol(st.buf[st.cy], hit.x + hit.len + st.buf[st.cy].length - before);
                run();
            }
        }
    }
    stepSearch(1);
}

/** Replace the matches of a line of the list, and show the line. */
function replaceEntry(file: FileHits, entry: number): void {
    const re = ready();
    const line = file.found[entry];

    if (re === null || line === undefined) return;
    goTo(file.path, line.line, line.hits[0]);
    // It could not be opened, which the status line says
    if (st.fname !== file.path) return;
    if (hasConflict(file.path)) {
        status(`Answer the question about ${file.path} first`, 4);
        return;
    }
    // The list is of a search before the last edit: the line is another now
    if (st.buf[line.line] !== line.text) {
        st.anchor = null;
        status('That line has changed: the list is made again', 4);
        run();
        return;
    }
    const count = replaceIn(file.path, re, line.line);
    st.cx = snapCol(st.buf[st.cy], Math.min(line.hits[0].x, st.buf[st.cy].length));
    st.anchor = null;
    if (count > 0) status(`Replaced ${count} in ${file.path}`);
    else if (line.text.length > LINE_MOST) status('That line is too long to replace in', 4);
    else status('Nothing to replace there');
    run();
}

/** The files with a match, every one and not only the first MOST matches, and how many matches. */
function everyMatch(re: RegExp): { paths: string[]; count: number } {
    const paths: string[] = [];
    let count = 0;

    for (const path of projectFiles()) {
        if (NOT_TEXT.test(path) || LOCK_FILE.test(path)) continue;
        const lines = linesOf(path);
        if (lines === null) continue;
        let here = 0;
        for (const line of lines) here += replaceLine(re, line, change()).count;
        if (here === 0) continue;
        paths.push(path);
        count += here;
    }
    return { paths, count };
}

/** Replace every match in the files given, and show the file that was shown again. */
function replaceEvery(re: RegExp, paths: string[]): void {
    const shown = st.fname;
    let count = 0;
    let files = 0;
    let left = 0;

    for (const path of paths) {
        const here = replaceIn(path, re);
        // A file with a question to answer first is opened, and left as it is
        if (here === 0 && hasConflict(path)) left++;
        if (here === 0) continue;
        count += here;
        files++;
    }
    if (shown && st.fname !== shown) openFile(shown);
    const waits = left > 0 ? `. ${left} more wait${left === 1 ? 's' : ''} for your answer` : '';
    status(`Replaced ${count} in ${files} file${files === 1 ? '' : 's'}: not saved yet${waits}`, 5);
    run();
}

/**
 * Replace every match in every file: ALL, or Mod+Enter in the replace
 * field. It asks first when a file other than the one shown would change.
 */
function replaceAll(): void {
    const re = ready();

    if (re === null) return;
    const all = everyMatch(re);
    if (all.count === 0) {
        status(`Not found: ${query.text}`);
        return;
    }
    if (all.paths.length === 1 && all.paths[0] === st.fname) {
        replaceEvery(re, all.paths);
        return;
    }
    const files = `${all.paths.length} file${all.paths.length === 1 ? '' : 's'}`;
    const what = `${all.count} match${all.count === 1 ? '' : 'es'}`;
    // The field has the keys again when the question is answered
    if (searchFocused()) {
        held = kit.focus();
        asking = true;
    }
    kit.setFocus(null);
    askFirst(
        `Replace ${what} in ${files}? Each file is opened with the change as an edit: ` +
            'nothing is saved until you save it.',
        'REPLACE ALL',
        () => replaceEvery(re, all.paths),
    );
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** The line under the fields: how many matches, or why there are none. */
function countLine(): { text: string; bad: boolean } {
    if (!query.text) return { text: '', bad: false };
    if (error) return { text: error, bad: true };
    if (queryKey() !== ranQuery) return { text: '', bad: false };
    // The list's place says so
    if (total === 0) return { text: '', bad: false };
    const files = `${results.length} file${results.length === 1 ? '' : 's'}`;
    if (cut) return { text: `First ${total} matches, in ${files}`, bad: false };
    return { text: `${total} match${total === 1 ? '' : 'es'} in ${files}`, bad: false };
}

/** Draw a row of a line with matches. */
function drawLine(row: Row, box: DithrRect, numW: number): void {
    const line = results[row.file].found[row.entry];
    const midY = kit.textMid(box.y, box.h);
    const left = box.x + PAD + numW + kit.charW();
    const wide = kit.charW();

    if (row.part === 0) {
        const num = String(line.line + 1);
        kit.print(num, box.x + PAD + numW - kit.textW(num), midY, kit.theme.textDim);
    }
    // A match, or what comes in its place, stands on a mark
    for (const mark of row.marks) {
        if (mark.kind === 'old') continue;
        gfx.rectfill(
            left + mark.x * wide - 1,
            box.y,
            left + (mark.x + mark.len) * wide - 1,
            box.y + box.h - 2,
            mark.kind === 'new' ? kit.theme.good : MATCHBG,
        );
    }
    kit.print(row.text, left, midY, kit.theme.text);
    for (const mark of row.marks) {
        const from = left + mark.x * wide;
        const text = row.text.slice(mark.x, mark.x + mark.len);

        if (mark.kind === 'old') {
            // What goes is struck out
            kit.print(text, from, midY, kit.theme.error);
            gfx.line(
                from - 1,
                box.y + (box.h >> 1),
                from + mark.len * wide - 1,
                box.y + (box.h >> 1),
                kit.theme.error,
            );
        } else {
            // In a colour that is read on its mark
            kit.print(text, from, midY, kit.theme.back);
        }
    }
}

/** Draw the pane in `rect`, and take its presses and its keys. */
export function drawSearchPane(rect: DithrRect, disabled: boolean): void {
    const head = sideHead(rect, disabled && !tourOpen());
    const body = head.body;
    const high = kit.size.ctrl;
    const switchW = 18;
    const moreW = high + 2;
    const fieldX = body.x + moreW;
    const fieldW = body.w - moreW - 3 * switchW - 2 - kit.size.gap;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    let x = fieldX + fieldW + kit.size.gap;
    let top = body.y;

    if (head.left) return;
    // Under the help, the settings or a question a field takes no key, and
    // has the keys again when that is gone: after this frame's keys, so that
    // the Esc that shut the help is not its own
    if (disabled && searchFocused()) {
        held = kit.focus();
        kit.setFocus(null);
    }

    if (
        kit.button('search:more', { x: body.x, y: top, w: high, h: high }, '', {
            icon: replaceOpen ? LESS_ICON : MORE_ICON,
            name: replaceOpen ? 'Hide replace' : 'Replace',
            // Cmd+H hides the window on a Mac
            key: IS_MAC ? 'Cmd+Alt+F' : `${MOD_NAME}+H`,
            does: 'Search and replace',
            disabled,
        }).pressed
    ) {
        replaceOpen = !replaceOpen;
        rowsStale = true;
        kit.setFocus(replaceOpen ? REPLACE_FIELD : SEARCH_FIELD, true);
    }
    const field = kit.textField(
        SEARCH_FIELD,
        { x: fieldX, y: top, w: fieldW, h: high },
        query.text,
        { hint: 'Search', keepKeys: true, invalid: error !== '', disabled },
    );
    // Esc gives the keys to the code; what was typed is still what is looked for
    if (!field.cancelled) query.text = field.text;
    for (const [id, label, name, flag] of [
        ['search:case', 'Aa', 'Match case', 'matchCase'],
        ['search:word', 'ab', 'Whole word', 'word'],
        ['search:regex', '.*', 'Regular expression', 'regex'],
    ] as [string, string, string, 'matchCase' | 'word' | 'regex'][]) {
        const res = kit.toggle(id, { x, y: top, w: switchW, h: high }, label, query[flag], {
            name,
            disabled,
        });
        if (res.changed) {
            query[flag] = res.value;
            // The keys stay with the field: what is typed next is still what to find
            kit.setFocus(SEARCH_FIELD, true);
        }
        x += switchW + 1;
    }
    watch();
    if (field.entered) stepSearch(shift ? -1 : 1);
    top += high + 2;

    // The replace field, under it
    if (replaceOpen) {
        const allW = body.x + body.w - (fieldX + fieldW + kit.size.gap + switchW + 1);
        const was = replaceText;
        const repl = kit.textField(
            REPLACE_FIELD,
            { x: fieldX, y: top, w: fieldW, h: high },
            replaceText,
            { hint: 'Replace', keepKeys: true, disabled },
        );

        if (!repl.cancelled) replaceText = repl.text;
        x = fieldX + fieldW + kit.size.gap;
        const keep = kit.toggle('search:keep', { x, y: top, w: switchW, h: high }, 'AB', keepCase, {
            name: 'Keep the case',
            tip: 'Lamp gives Lantern, LAMP gives LANTERN',
            disabled,
        });
        if (keep.changed) {
            keepCase = keep.value;
            kit.setFocus(REPLACE_FIELD, true);
        }
        if (replaceText !== was || keep.changed) rowsStale = true;
        x += switchW + 1;
        const all = kit.button('search:all', { x, y: top, w: allW, h: high }, 'ALL', {
            tip: 'Replace every match in every file',
            key: `${MOD_NAME}+Enter`,
            does: 'Replace every match in every file',
            disabled: disabled || !query.text || error !== '',
        });
        // With Mod a field is given no key, Enter among them
        const chord = !disabled && kit.focus() === REPLACE_FIELD && modKey() && key.btnp(key.ENTER);
        if (all.pressed || chord) replaceAll();
        else if (repl.entered) replaceChosen();
        // Tab goes from one field to the other
        if (!disabled && searchFocused() && key.btnp(key.TAB) && !modKey()) {
            kit.setFocus(kit.focus() === SEARCH_FIELD ? REPLACE_FIELD : SEARCH_FIELD, true);
        }
        top += high + 2;
    }
    // F3 from a field, as from the code
    if (!disabled && searchFocused() && key.btnp(key.F3)) stepSearch(shift ? -1 : 1);

    const count = countLine();
    const countBox = { x: body.x, y: top, w: body.w, h: kit.size.line };
    kit.label(countBox, count.text, { kind: count.bad ? 'error' : 'dim' });

    top = countBox.y + countBox.h + 2;
    const listBox = { x: rect.x, y: top, w: rect.w, h: body.y + body.h - top };
    if (!query.text) {
        kit.emptyState('search:none', listBox, 'Search every file', {
            detail: 'Enter goes to the next match, Shift+Enter to the one before.',
        });
    } else if (results.length > 0) {
        drawResults(listBox, disabled);
    } else if (error === '' && queryKey() === ranQuery) {
        drawNoMatch(listBox, disabled);
    }
    if (asking) {
        // The question opened in this frame: the field waits for its answer
        asking = false;
    } else if (!disabled && held !== null) {
        kit.setFocus(held, true);
        held = null;
    }
}

/** Draw what the list's place says when nothing was found, with the switch to turn off if it is why. */
function drawNoMatch(box: DithrRect, disabled: boolean): void {
    const on = [
        query.matchCase ? 'match case' : '',
        query.word ? 'whole word' : '',
        query.regex ? 'regular expression' : '',
    ].filter(Boolean);
    const list = on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}` : on[0];
    const text = kit.cutText(
        query.text,
        box.w - 2 * kit.size.inner - kit.textW('No matches for ""'),
    );
    const off = culprit;
    const none = kit.emptyState('search:nomatch', box, `No matches for "${text}"`, {
        detail: list
            ? `${list[0].toUpperCase()}${list.slice(1)} ${on.length > 1 ? 'are' : 'is'} on.`
            : '',
        button:
            off === null
                ? undefined
                : off === 'word'
                  ? 'TURN WHOLE WORD OFF'
                  : 'TURN MATCH CASE OFF',
        tip: 'There are matches then',
        disabled,
    });
    if (off === null || !none.pressed) return;
    query[off] = false;
    kit.setFocus(SEARCH_FIELD, true);
}

/** Draw the list of matches, and take its presses. */
function drawResults(box: DithrRect, disabled: boolean): void {
    const digits = numChars();
    const numW = digits * kit.charW();
    // Room for the bar, whether it shows or not: the rows do not move when it comes
    const chars = Math.max(
        8,
        Math.floor((box.w - 2 * PAD - numW - kit.charW() - kit.size.bar) / kit.charW()),
    );
    const key2 = `${chars}:${digits}`;
    /** The line whose button was pressed, to replace once the list is drawn. */
    let swap: { file: FileHits; entry: number } | null = null;

    if (rowsStale || rowsFor !== key2) {
        makeRows(chars);
        rowsFor = key2;
        rowsStale = false;
    }
    // The line the cursor is on is the one chosen, if it has a match
    const own = results.findIndex((file) => file.path === st.fname);
    const chosen =
        own < 0
            ? -1
            : rows.findIndex(
                  (row) =>
                      row.file === own &&
                      row.entry >= 0 &&
                      row.part === 0 &&
                      results[own].found[row.entry].line === st.cy,
              );
    const over = kit.pointerIn(box) && !disabled;
    const res = kit.list(
        'search:list',
        box,
        rows.length,
        chosen,
        (index, rowBox, state) => {
            const row = rows[index];
            const file = results[row.file];

            if (row.entry < 0) {
                const open = !shut.has(file.path);
                const name = nameOf(file.path);
                const fold = kit.foldRow(`search:file:${row.file}`, rowBox, name, open, {
                    count: file.count,
                    tip: name === file.path ? undefined : file.path,
                    disabled,
                });
                if (fold.changed) {
                    if (fold.value) shut.delete(file.path);
                    else shut.add(file.path);
                    rowsStale = true;
                }
                return;
            }
            // A line of several rows is one thing under the pointer, and when chosen
            const first = index - row.part;
            const whole = {
                x: rowBox.x,
                y: rowBox.y - row.part * rowBox.h,
                w: rowBox.w,
                h: row.parts * rowBox.h,
            };
            const own2 = first === chosen;
            const under = over && kit.pointerIn(whole);
            const lit = own2 ? kit.theme.on : under ? kit.theme.raised : -1;
            // The list has lit the row chosen and the one under the pointer itself
            if (lit >= 0 && index !== chosen && (own2 || !state.hover)) kit.fill(rowBox, lit);
            drawLine(row, rowBox, numW);
            // The line under the pointer has a button that replaces its matches
            if (replaceOpen && under && row.part === 0) {
                const side = rowBox.h;
                const hit = { x: rowBox.x + rowBox.w - side - 1, y: rowBox.y, w: side, h: side };
                kit.fill(hit, lit);
                if (
                    kit.button('search:one', hit, '', {
                        icon: SWAP_ICON,
                        name: 'Replace in this line',
                        disabled,
                    }).pressed
                ) {
                    swap = { file, entry: row.entry };
                }
            }
        },
        { disabled, name: 'Matches' },
    );
    // A press is not a wish for the keys: they are the code's, at the match
    if (kit.focus() === 'search:list') kit.setFocus(null);
    if (swap !== null) {
        const { file, entry } = swap as { file: FileHits; entry: number };
        replaceEntry(file, entry);
    } else if (res.pressed !== null) {
        const row = rows[res.pressed];
        if (row && row.entry >= 0) {
            const line = results[row.file].found[row.entry];
            goTo(results[row.file].path, line.line, line.hits[0]);
        }
    }
}
