// ─── Helpers ─────────────────────────────────────────────────────────────────

import { st } from './state.js';
import {
    MAP_OPEN_TILE,
    MAP_ZOOM_MAX,
    SCROLL_MARGIN,
    BRACKET_PAIRS,
    TAB_NAMES,
    CODE_CW,
    LINE_H,
} from './config.js';
import { codeShell, editRows, editCols } from './layout.js';
import { keepEditorLine } from './console_panel.js';

export const IS_MAC = sys.platform() === 'macos';
export const MOD_NAME = IS_MAC ? 'Cmd' : 'Ctrl';

export function modKey() {
    if (IS_MAC)
        return key.btn(key.LGUI) || key.btn(key.RGUI) || key.btn(key.LCTRL) || key.btn(key.RCTRL);
    return key.btn(key.LCTRL) || key.btn(key.RCTRL);
}

export function clamp(v: number, lo: number, hi: number) {
    return v < lo ? lo : v > hi ? hi : v;
}

/** Show a tab by its number with Ctrl. Returns true if a switch happened. */
export function handleTabSwitch() {
    if (!modKey()) return false;
    const tab = TAB_NAMES.findIndex((_, at) => key.btnp(key.NUM1 + at));
    if (tab < 0) return false;
    st.activeTab = tab;
    return true;
}

/**
 * The zoom the map view opens at and Home goes back to: the largest at which
 * a tile is MAP_OPEN_TILE pixels or less, so that an 8-pixel tile is as easy
 * to see and to hit as it is in the sheet.
 */
export function mapOpenZoom(): number {
    const tile = Math.max(tileW(), tileH(), 1);
    return clamp(Math.floor(MAP_OPEN_TILE / tile), 1, MAP_ZOOM_MAX);
}

// ─── The status message ──────────────────────────────────────────────────────
//
// News stands on the status bar for a few seconds. An error stands there in red
// for ERROR_SEC at least, and then until the next click or key: a press while
// it is up shuts it once that time is over. Each is kept in CONSOLE too, as a
// line of the editor's, so that one missed can still be read.

/** The fewest seconds an error stands on the status bar. */
export const ERROR_SEC = 3;

/** The keys, to see whether any was pressed. */
let allKeys: number[] | null = null;

/** The message came in the frame now running: its own press is not one after it. */
let fresh = false;

/** A click or a key came while the error stood. */
let seen = false;

/** Say `text` on the status bar for `sec` seconds; '' takes what it says away. */
export function status(text: string, sec = 3) {
    say(text, sec || 3, false);
}

/** Say on the status bar, in red, that something went wrong. */
export function statusError(text: string): void {
    say(text, ERROR_SEC, true);
}

function say(text: string, sec: number, error: boolean): void {
    st.msg = text;
    st.msgT = sec;
    st.msgError = error && text !== '';
    fresh = true;
    seen = false;
    if (text !== '') keepEditorLine(text, st.msgError);
}

/** Say again on the status bar what was said before, without keeping it in CONSOLE again. */
export function restoreStatus(held: { msg: string; msgT: number; msgError: boolean }): void {
    st.msg = held.msg;
    st.msgT = held.msgT;
    st.msgError = held.msgError;
}

/** Whether a mouse button or a key was pressed this frame. */
function pressedAny(): boolean {
    if (mouse.btnp(mouse.LEFT) || mouse.btnp(mouse.RIGHT) || mouse.btnp(mouse.MIDDLE)) {
        return true;
    }
    allKeys ??= Object.values(key).filter((code): code is number => typeof code === 'number');
    return allKeys.some((code) => key.btnp(code));
}

/** Age the status message by `dt` seconds: news goes when its time is over, an error after a press. */
export function ageStatus(dt: number): void {
    if (!st.msg) return;
    if (fresh) fresh = false;
    else if (st.msgError && !seen) seen = pressedAny();
    if (st.msgT > 0) st.msgT -= dt;
    if (st.msgT <= 0 && (!st.msgError || seen)) st.msg = '';
}

export function resetBlink() {
    st.blink = 0;
    st.curOn = true;
}

export function ensureVisible() {
    const rows = editRows();
    const cols = editCols();
    let newOy = st.oy;
    if (st.cy < newOy + SCROLL_MARGIN) newOy = Math.max(0, st.cy - SCROLL_MARGIN);
    if (st.cy > newOy + rows - 1 - SCROLL_MARGIN) newOy = st.cy - rows + 1 + SCROLL_MARGIN;
    newOy = clamp(newOy, 0, Math.max(0, st.buf.length - 1));
    st.oy = newOy;
    st.targetOy = newOy;
    if (st.cx < st.ox) st.ox = st.cx;
    if (st.cx >= st.ox + cols) st.ox = st.cx - cols + 1;
}

/**
 * The line and column of the code that the pointer is over, or null when it
 * is outside the text. The line is one of the buffer's; the column can be
 * past the end of it.
 */
export function codeCellUnderPointer() {
    const { text } = codeShell();
    const at = ui.cell(text, CODE_CW, LINE_H, {
        firstCol: st.ox,
        firstRow: st.oy,
        // every column that shows, the one cut off by the right edge included
        cols: st.ox + Math.ceil(text.w / CODE_CW),
    });

    return at ? { row: clamp(at.row, 0, st.buf.length - 1), col: at.col } : null;
}

// ─── Word helpers ────────────────────────────────────────────────────────────

/** Hex text of bytes as a .hex file holds it: so many bytes on each line. */
export function hexLines(hex: string, bytes: number): string {
    const digits = Math.max(1, bytes) * 2;
    let text = '';
    for (let at = 0; at < hex.length; at += digits) text += `${hex.slice(at, at + digits)}\n`;
    return text;
}

export function isWordChar(c: string) {
    return (
        (c >= 'a' && c <= 'z') ||
        (c >= 'A' && c <= 'Z') ||
        (c >= '0' && c <= '9') ||
        c === '_' ||
        c === '$'
    );
}

/** How many UTF-16 units the character before col is: 2 for a surrogate pair, else 1. */
export function unitsBefore(line: string, col: number): number {
    if (col < 2) return 1;
    const lo = line.charCodeAt(col - 1);
    const hi = line.charCodeAt(col - 2);
    return lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff ? 2 : 1;
}

/** How many UTF-16 units the character at col is: 2 for a surrogate pair, else 1. */
export function unitsAt(line: string, col: number): number {
    const hi = line.charCodeAt(col);
    const lo = line.charCodeAt(col + 1);
    return hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff ? 2 : 1;
}

/**
 * The column of a cursor placed at col in a line: not past the line's end, and
 * not between the two halves of a character outside the BMP, where typing or
 * deleting would leave a lone surrogate (saved as invalid UTF-8). Moves left.
 */
export function snapCol(line: string, col: number): number {
    const c = Math.max(0, Math.min(col, line.length));
    return c > 0 && c < line.length && unitsAt(line, c - 1) === 2 ? c - 1 : c;
}

export function wordBoundaryLeft(line: string, col: number) {
    let c = col;
    if (c <= 0) return 0;
    c--;
    while (c > 0 && line[c] === ' ') c--;
    if (isWordChar(line[c])) {
        while (c > 0 && isWordChar(line[c - 1])) c--;
    } else {
        while (c > 0 && !isWordChar(line[c - 1]) && line[c - 1] !== ' ') c--;
    }
    return c;
}

/** The column where the word at a column of a line ends. */
export function wordEnd(line: string, col: number): number {
    let end = col;
    while (end < line.length && isWordChar(line[end])) end++;
    return end;
}

export function wordBoundaryRight(line: string, col: number) {
    let c = col;
    if (c >= line.length) return line.length;
    if (isWordChar(line[c])) {
        while (c < line.length && isWordChar(line[c])) c++;
    } else if (line[c] !== ' ') {
        while (c < line.length && !isWordChar(line[c]) && line[c] !== ' ') c++;
    }
    while (c < line.length && line[c] === ' ') c++;
    return c;
}

// ─── Bracket matching ───────────────────────────────────────────────────────

// ─── Bracket context helper ─────────────────────────────────────────────────
// Returns a boolean array: true at positions inside a string or comment.
function buildContextMask(line: string, inBlock: boolean) {
    const mask = new Uint8Array(line.length);
    let i = 0;
    const n = line.length;
    if (inBlock) {
        const end = line.indexOf('*/');
        if (end >= 0) {
            for (let j = 0; j <= end + 1; j++) mask[j] = 1;
            i = end + 2;
        } else {
            mask.fill(1);
            return mask;
        }
    }
    while (i < n) {
        if (line[i] === '/' && i + 1 < n) {
            if (line[i + 1] === '*') {
                const end = line.indexOf('*/', i + 2);
                if (end >= 0) {
                    for (let j = i; j <= end + 1; j++) mask[j] = 1;
                    i = end + 2;
                    continue;
                } else {
                    for (let j = i; j < n; j++) mask[j] = 1;
                    return mask;
                }
            }
            if (line[i + 1] === '/') {
                for (let j = i; j < n; j++) mask[j] = 1;
                return mask;
            }
        }
        if (line[i] === '"' || line[i] === "'" || line[i] === '`') {
            const q = line[i];
            mask[i] = 1;
            let j = i + 1;
            while (j < n && line[j] !== q) {
                if (line[j] === '\\') {
                    mask[j] = 1;
                    j++;
                }
                mask[j] = 1;
                j++;
            }
            if (j < n) mask[j] = 1;
            i = j < n ? j + 1 : j;
            continue;
        }
        i++;
    }
    return mask;
}

export function findMatchingBracket(row: number, col: number) {
    const ch = st.buf[row] ? st.buf[row][col] : undefined;
    if (!ch || !BRACKET_PAIRS[ch]) return null;
    const open = '([{';
    const isOpen = open.indexOf(ch) >= 0;
    const target = BRACKET_PAIRS[ch];
    const dir = isOpen ? 1 : -1;
    let depth = 0;
    let r = row;
    let c = col;
    let steps = 0;
    // Get block state for this row from cache
    let inBlock = r < st._blockStateCache.length ? st._blockStateCache[r] : false;
    let mask = buildContextMask(st.buf[r], inBlock);
    while (r >= 0 && r < st.buf.length && steps < 5000) {
        const line = st.buf[r];
        while (c >= 0 && c < line.length) {
            if (!mask[c]) {
                const cur = line[c];
                if (cur === ch) depth++;
                else if (cur === target) depth--;
                if (depth === 0) return { y: r, x: c };
            }
            c += dir;
            steps++;
        }
        r += dir;
        if (r >= 0 && r < st.buf.length) {
            c = dir > 0 ? 0 : st.buf[r].length - 1;
            inBlock = r < st._blockStateCache.length ? st._blockStateCache[r] : false;
            mask = buildContextMask(st.buf[r], inBlock);
        }
    }
    return null;
}

export function getCachedBracketMatch() {
    if (
        st._bracketMatchCache &&
        st._bracketMatchCache.cy === st.cy &&
        st._bracketMatchCache.cx === st.cx
    ) {
        return st._bracketMatchCache.result;
    }
    const result = findMatchingBracket(st.cy, st.cx);
    st._bracketMatchCache = { cy: st.cy, cx: st.cx, result };
    return result;
}

// ─── Block comment state tracking ────────────────────────────────────────────

export function trackBlockState(line: string, inBlock: boolean) {
    let i = 0;
    const n = line.length;
    if (inBlock) {
        const end = line.indexOf('*/');
        if (end >= 0) {
            i = end + 2;
        } else return true;
    }
    while (i < n) {
        const c = line[i];
        if (c === '/' && i + 1 < n) {
            if (line[i + 1] === '*') {
                const end = line.indexOf('*/', i + 2);
                if (end >= 0) {
                    i = end + 2;
                    continue;
                } else return true;
            }
            if (line[i + 1] === '/') return false;
        }
        if (c === '"' || c === "'" || c === '`') {
            let j = i + 1;
            while (j < n && line[j] !== c) {
                if (line[j] === '\\') j++;
                j++;
            }
            i = j < n ? j + 1 : j;
            continue;
        }
        i++;
    }
    return false;
}

// ─── Cache rebuilders ────────────────────────────────────────────────────────

/**
 * Bring the block-comment state and bracket depth of each line (as it starts)
 * up to line `upTo`. An entry depends only on the lines before it, so those
 * from the first line that is not as it was when they were made on are kept.
 */
function rebuildCaches(upTo: number) {
    const lines = st._cacheLines;
    const have = Math.min(st._blockStateCache.length, st._bracketDepthCache.length, lines.length);
    let same = 0;
    while (same < have && same < upTo && lines[same] === st.buf[same]) same++;
    // Entry `same` depends on lines before it, which are unchanged
    const start = Math.min(same, Math.max(0, have - 1), upTo);
    let inBlock = start < have ? st._blockStateCache[start] : false;
    let depth = start < have ? st._bracketDepthCache[start] : 0;
    st._blockStateCache.length = start;
    st._bracketDepthCache.length = start;
    lines.length = start;
    for (let r = start; r < upTo; r++) {
        st._blockStateCache[r] = inBlock;
        st._bracketDepthCache[r] = depth;
        const line = st.buf[r];
        lines[r] = line;
        const mask = buildContextMask(line, inBlock);
        for (let c = 0; c < line.length; c++) {
            if (mask[c]) continue;
            const ch = line[c];
            if (ch === '(' || ch === '[' || ch === '{') depth++;
            else if (ch === ')' || ch === ']' || ch === '}') depth--;
        }
        inBlock = trackBlockState(line, inBlock);
    }
}

export function ensureCaches() {
    const needed = Math.min(st.oy + editRows() + 1, st.buf.length);
    if (st._lastCacheVersion !== st._bufVersion || needed > st._blockStateCache.length) {
        rebuildCaches(needed);
        st._bracketMatchCache = null;
        st._lastCacheVersion = st._bufVersion;
    }
}

// ─── Indent / line helpers ───────────────────────────────────────────────────

export function getIndent(line: number) {
    const m = st.buf[line].match(/^(\s*)/);
    return m ? m[1] : '';
}

/** A cart's sprite tile width in pixels, from `sprites.tileW`; 8 when the engine gives none. */
export function tileW(): number {
    const v = sys.config('sprites.tileW');
    return typeof v === 'number' && v > 0 ? v : 8;
}

/** A cart's sprite tile height in pixels, from `sprites.tileH`; 8 when the engine gives none. */
export function tileH(): number {
    const v = sys.config('sprites.tileH');
    return typeof v === 'number' && v > 0 ? v : 8;
}
