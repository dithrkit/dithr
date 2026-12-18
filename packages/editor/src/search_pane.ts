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
// A file that is open is searched as it is in the editor, edits and all; the
// others as they are on disk. The search runs a moment after what it looks
// for or a file last changed, not every frame, and stops at MOST matches.

import { st } from './state.js';
import { MATCHBG } from './config.js';
import { openFile, selOrdered } from './buffer.js';
import { readText, writeStamp } from './fileio.js';
import { filesStamp, projectFiles } from './files_pane.js';
import { clamp, ensureVisible, resetBlink, snapCol, status } from './helpers.js';
import {
    Hit,
    LineHits,
    Query,
    compile,
    context,
    lineHits,
    searchLines,
    stepHit,
    wrapRows,
} from './search_text.js';
import { SEARCH_FIELD, SIDE_SEARCH, showSide, sideHead } from './side.js';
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
    marks: Hit[];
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

/** What is looked for. */
const query: Query = { text: '', matchCase: false, word: false, regex: false };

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

/** The field had the keys when something came to lie over the pane. */
let held = false;

/** The matches in the file shown, line by line, and what they were found for. */
let marks: Hit[][] = [];
let marksFor = '';

/** What is looked for, as one text: two queries are the same when this is. */
function queryKey(): string {
    return JSON.stringify(query);
}

/** The lines of a file: as the editor has them if it is open, else as on disk. */
function linesOf(path: string): readonly string[] | null {
    if (path === st.fname) return st.buf;
    const open = st.openFiles.find((file) => file.path === path);
    if (open) return open.buf;
    let lines = onDisk.get(path);
    if (lines === undefined) {
        const text = readText(path);
        lines =
            text === undefined || text.includes('\0')
                ? null
                : text.replace(/\r\n/g, '\n').split('\n');
        onDisk.set(path, lines);
    }
    return lines;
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
    rows = [];
    results.forEach((file, at) => {
        rows.push({ file: at, entry: -1, part: 0, parts: 1, text: '', marks: [] });
        if (shut.has(file.path)) return;
        file.found.forEach((line, entry) => {
            const shown = context(line.text, line.hits, chars * LINE_ROWS);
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
                            return { x: x - from, len: Math.min(hit.x + hit.len, to) - x };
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

/** Whether the pane's field has the keys. */
export function searchFocused(): boolean {
    return kit.focus() === SEARCH_FIELD;
}

/** Whether there is something to step through: F3 is the pane's then. */
export function searchOn(): boolean {
    return showing() && query.text !== '';
}

/** Look for a text, as typing it in the field does. */
export function searchFor(text: string): void {
    query.text = text;
}

/** What is looked for, and how. */
export function searchQuery(): Query {
    return { ...query };
}

/**
 * What the last search found: its matches, the files they are in, in the
 * list's order, and why it could not look.
 */
export function searchFound(): { matches: number; files: string[]; error: string } {
    return { matches: total, files: results.map((file) => file.path), error };
}

/** Show the pane and give its field the keys, looking for what the code has chosen (Mod+Shift+F). */
export function openSearch(): void {
    const sel = selOrdered();

    if (sel && sel.a.y === sel.b.y && sel.b.x > sel.a.x) {
        searchFor(st.buf[sel.a.y].slice(sel.a.x, sel.b.x));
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

/** The line under the field: how many matches, or why there are none. */
function countLine(): { text: string; bad: boolean } {
    if (!query.text) return { text: '', bad: false };
    if (error) return { text: error, bad: true };
    if (queryKey() !== ranQuery) return { text: '', bad: false };
    if (total === 0) return { text: 'No results', bad: true };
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
    for (const mark of row.marks) {
        gfx.rectfill(
            left + mark.x * wide - 1,
            box.y,
            left + (mark.x + mark.len) * wide - 1,
            box.y + box.h - 2,
            MATCHBG,
        );
    }
    kit.print(row.text, left, midY, kit.theme.text);
    // The match itself in a colour that is read on its mark
    for (const mark of row.marks) {
        kit.print(
            row.text.slice(mark.x, mark.x + mark.len),
            left + mark.x * wide,
            midY,
            kit.theme.back,
        );
    }
}

/** Draw the pane in `rect`, and take its presses and its keys. */
export function drawSearchPane(rect: DithrRect, disabled: boolean): void {
    const head = sideHead(rect, disabled);
    const body = head.body;
    const high = kit.size.ctrl;
    const switchW = 18;
    const fieldW = body.w - 3 * switchW - 2 - kit.size.gap;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    let x = body.x + fieldW + kit.size.gap;

    if (head.left) return;
    // Under the help, the settings or a question the field takes no key, and
    // has the keys again when that is gone: after this frame's keys, so that
    // the Esc that shut the help is not its own
    if (disabled && searchFocused()) {
        held = true;
        kit.setFocus(null);
    }

    const field = kit.textField(
        SEARCH_FIELD,
        { x: body.x, y: body.y, w: fieldW, h: high },
        query.text,
        {
            hint: 'Search',
            keepKeys: true,
            invalid: error !== '',
            disabled,
        },
    );
    // Esc gives the keys to the code; what was typed is still what is looked for
    if (!field.cancelled) query.text = field.text;
    for (const [id, label, name, flag] of [
        ['search:case', 'Aa', 'Match case', 'matchCase'],
        ['search:word', 'ab', 'Whole word', 'word'],
        ['search:regex', '.*', 'Regular expression', 'regex'],
    ] as [string, string, string, 'matchCase' | 'word' | 'regex'][]) {
        const res = kit.toggle(id, { x, y: body.y, w: switchW, h: high }, label, query[flag], {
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
    // F3 from the field, as from the code
    else if (!disabled && searchFocused() && key.btnp(key.F3)) stepSearch(shift ? -1 : 1);

    const count = countLine();
    const countBox = { x: body.x, y: body.y + high + 2, w: body.w, h: kit.size.line };
    kit.label(countBox, count.text, { kind: count.bad ? 'error' : 'dim' });

    const top = countBox.y + countBox.h + 2;
    const listBox = { x: rect.x, y: top, w: rect.w, h: body.y + body.h - top };
    if (!query.text) {
        kit.emptyState('search:none', listBox, 'Search every file', {
            detail: 'Enter goes to the next match, Shift+Enter to the one before.',
        });
    } else if (results.length > 0) {
        drawResults(listBox, disabled);
    }
    if (!disabled && held) {
        kit.setFocus(SEARCH_FIELD, true);
        held = false;
    }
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
            const lit = own2 ? kit.theme.on : over && kit.pointerIn(whole) ? kit.theme.raised : -1;
            // The list has lit the row chosen and the one under the pointer itself
            if (lit >= 0 && index !== chosen && (own2 || !state.hover)) kit.fill(rowBox, lit);
            drawLine(row, rowBox, numW);
        },
        { disabled, name: 'Matches' },
    );
    // A press is not a wish for the keys: they are the code's, at the match
    if (kit.focus() === 'search:list') kit.setFocus(null);
    if (res.pressed !== null) {
        const row = rows[res.pressed];
        if (row && row.entry >= 0) {
            const line = results[row.file].found[row.entry];
            goTo(results[row.file].path, line.line, line.hits[0]);
        }
    }
}
