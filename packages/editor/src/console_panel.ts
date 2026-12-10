// ─── Console panel ───────────────────────────────────────────────────────────
//
// The side column below the game: one scrolling list of the game's logs and
// uncaught errors, the dev runtime's notes on the game, and the build results
// and type errors `dithrkit dev` sends. A new build or type check replaces the
// last one's messages, so those always show the current state.

import {
    CH,
    FG,
    GUTFG,
    HEADBG,
    PANELBG,
    SCROLLBAR_W,
    SCROLLBG,
    SCROLLFG,
    SEPC,
    TAB_H,
    TABHOV,
    UI_BLUE,
    UI_GREEN,
    UI_ORANGE,
    UI_PINK,
    UI_RED,
    UI_YELLOW,
    textMid,
} from './config.js';
import { fillRect } from './layout.js';

/** Messages kept; the oldest from the game and the dev runtime go first. */
const MAX_ENTRIES = 500;

/** Space between the panel's edge and its text. */
const PAD = 3;

/** Rows a wheel notch scrolls. */
const WHEEL_ROWS = 3;

interface Entry extends DevMessage {
    /** The text wrapped to `rowsW` pixels, cached. */
    rows?: string[];
    rowsW?: number;
}

const entries: Entry[] = [];

/** One line of the list, with the entry it belongs to. */
interface ListRow {
    entry: Entry;
    text: string;
    first: boolean;
}

/** The list's rows and counts, made again only when the entries or the width change. */
let listRows: ListRow[] = [];
let listErrors = 0;
let listWarnings = 0;
let listRev = -1;
let listLen = -1;
let listWidth = -1;
/** Bumped whenever an entry is added or removed here. */
let rev = 0;

/** First row shown. */
let scrollRow = 0;
/** Stay at the newest message as more arrive, until scrolled up. */
let follow = true;

const TAGS: Record<DevSource, { label: string; col: number }> = {
    game: { label: 'game', col: UI_GREEN },
    dev: { label: 'dev', col: UI_BLUE },
    build: { label: 'build', col: UI_ORANGE },
    types: { label: 'types', col: UI_PINK },
};

const LEVEL_COL: Record<DevLevel, number> = {
    info: FG,
    warning: UI_YELLOW,
    error: UI_RED,
};

/** Take the dev runtime's new messages; call every frame. */
export function takeMessages(): void {
    if (typeof dev === 'undefined') return;
    for (const msg of dev.messages()) {
        if (msg.clear) removeSource(msg.source);
        if (msg.text !== '') entries.push(msg);
        rev++;
    }
    trim();
}

/**
 * Keep the list to MAX_ENTRIES by dropping the oldest of what the game and the
 * dev runtime said. Build and type results stay: each build or check sends
 * them once.
 */
function trim(): void {
    let extra = entries.length - MAX_ENTRIES;
    if (extra <= 0) return;
    let kept = 0;
    for (const entry of entries) {
        const said = entry.source === 'game' || entry.source === 'dev';
        if (said && extra > 0) extra--;
        else entries[kept++] = entry;
    }
    entries.length = kept;
}

function removeSource(source: DevSource): void {
    let kept = 0;
    for (const entry of entries) {
        if (entry.source !== source) entries[kept++] = entry;
    }
    entries.length = kept;
    rev++;
}

/**
 * List an error of the editor's own, so that it shows where the game's do. The
 * same error in a row (a fault met every frame) is listed once.
 */
export function reportEditorError(where: string, err: unknown): void {
    const text = `editor ${where}: ${err instanceof Error ? err.message : String(err)}`;
    const last = entries[entries.length - 1];
    if (last && last.source === 'dev' && last.level === 'error' && last.text === text) return;
    entries.push({ source: 'dev', level: 'error', text });
    rev++;
    trim();
}

/** The messages the panel lists, oldest first. */
export function consoleEntries(): readonly DevMessage[] {
    return entries;
}

/** Clear what the game and the dev runtime said; build and type results stay. */
export function clearConsole(): void {
    removeSource('game');
    removeSource('dev');
}

/** Errors and warnings listed. */
function counts(): { errors: number; warnings: number } {
    let errors = 0;
    let warnings = 0;
    for (const entry of entries) {
        if (entry.level === 'error') errors++;
        else if (entry.level === 'warning') warnings++;
    }
    return { errors, warnings };
}

/** Where a message points: file:line:col, or nothing. */
function place(msg: DevMessage): string {
    if (!msg.file) return '';
    if (!msg.line) return `${msg.file} `;
    return `${msg.file}:${msg.line}:${msg.col ?? 1} `;
}

/**
 * Wrap text to `width` pixels, breaking at spaces where it can. The font is
 * fixed-width, so one character's width measures them all.
 */
export function wrapText(text: string, width: number): string[] {
    // A character's advance: the space between two includes the gap after the first
    const advance = Math.max(1, gfx.textWidth('00') - gfx.textWidth('0'));
    const perRow = Math.max(1, Math.floor((width + advance - gfx.textWidth('0')) / advance));
    const rows: string[] = [];
    for (const para of text.split('\n')) {
        let rest = para.replace(/\t/g, '  ');
        while (rest.length > perRow) {
            let cut = rest.lastIndexOf(' ', perRow);
            if (cut <= 0) cut = perRow;
            rows.push(rest.slice(0, cut));
            rest = rest.slice(cut).replace(/^ /, '');
        }
        rows.push(rest);
    }
    return rows;
}

/** An entry's rows at a width, wrapping it again only when the width changes. */
function rowsOf(entry: Entry, width: number): string[] {
    if (entry.rows === undefined || entry.rowsW !== width) {
        entry.rows = wrapText(place(entry) + entry.text, width);
        entry.rowsW = width;
    }
    return entry.rows;
}

export function drawConsolePanel(r: DithrRect): void {
    const head: DithrRect = { x: r.x, y: r.y, w: r.w, h: TAB_H };
    const list: DithrRect = { x: r.x, y: r.y + TAB_H, w: r.w, h: Math.max(0, r.h - TAB_H) };
    const textY = textMid(head.y, head.h);

    // The list's rows are made again only when the entries or the width change
    const tagW = gfx.textWidth('types ');
    const textX = list.x + PAD + 1 + tagW;
    const textW = list.x + list.w - SCROLLBAR_W - PAD - textX;
    if (listRev !== rev || listLen !== entries.length || listWidth !== textW) {
        listRows = [];
        for (const entry of entries) {
            const lines = rowsOf(entry, textW);
            for (let i = 0; i < lines.length; i++) {
                listRows.push({ entry, text: lines[i], first: i === 0 });
            }
        }
        ({ errors: listErrors, warnings: listWarnings } = counts());
        listRev = rev;
        listLen = entries.length;
        listWidth = textW;
    }
    const rows = listRows;

    // ── Header: title, counts and Clear ──
    fillRect(head, HEADBG);
    gfx.line(head.x, head.y, head.x, head.y + head.h - 1, SEPC);
    gfx.print('CONSOLE', head.x + PAD + 1, textY, FG);

    const clearText = ' CLEAR ';
    const clearW = gfx.textWidth(clearText);
    const clearRect = ui.rect(head.x + head.w - clearW - 4, head.y, clearW, head.h);
    const clearBtn = ui.press('consoleClear', clearRect);
    if (clearBtn.hover) fillRect(clearRect, TABHOV);
    gfx.print(clearText, clearRect.x, textY, GUTFG);
    if (clearBtn.pressed) clearConsole();

    const errors = listErrors;
    const warnings = listWarnings;
    let countX = clearRect.x - gfx.textWidth('0');
    if (warnings > 0) {
        const text = `${warnings} WARN`;
        countX -= gfx.textWidth(text);
        gfx.print(text, countX, textY, UI_YELLOW);
        countX -= gfx.textWidth('00');
    }
    if (errors > 0) {
        const text = `${errors} ERR`;
        countX -= gfx.textWidth(text);
        gfx.print(text, countX, textY, UI_RED);
    }

    // ── The list ──
    fillRect(list, PANELBG);
    gfx.line(list.x, list.y, list.x, list.y + list.h - 1, SEPC);
    if (list.h < CH) return;

    const visRows = Math.floor((list.h - 2 * PAD) / CH);

    if (entries.length === 0) {
        gfx.print(
            'Logs, build results and type errors show here',
            list.x + PAD + 1,
            list.y + PAD,
            GUTFG,
        );
        scrollRow = 0;
        follow = true;
        return;
    }

    const maxRow = Math.max(0, rows.length - visRows);
    if (follow) scrollRow = maxRow;
    const bar: DithrRect = {
        x: list.x + list.w - SCROLLBAR_W - 1,
        y: list.y + 1,
        w: SCROLLBAR_W,
        h: list.h - 2,
    };
    const scroll = ui.scroll('consoleList', list, scrollRow, {
        size: visRows,
        content: rows.length,
        step: WHEEL_ROWS,
        bar,
    });
    scrollRow = scroll.pos;
    follow = scrollRow >= scroll.max;

    gfx.clip(list.x, list.y, list.w, list.h);
    const first = Math.floor(scrollRow);
    for (let i = 0; i < visRows && first + i < rows.length; i++) {
        const row = rows[first + i];
        const y = list.y + PAD + i * CH;
        if (row.first) {
            const tag = TAGS[row.entry.source];
            gfx.print(tag.label, list.x + PAD + 1, y, tag.col);
        }
        // The place, then the text, in the level's colour
        const where = row.first ? place(row.entry) : '';
        const shown = where.length > 0 && row.text.startsWith(where) ? where : '';
        if (shown !== '') gfx.print(shown, textX, y, GUTFG);
        gfx.print(
            row.text.slice(shown.length),
            textX + gfx.textWidth(shown),
            y,
            LEVEL_COL[row.entry.level],
        );
    }
    gfx.clip();

    if (scroll.thumb) {
        fillRect(bar, SCROLLBG);
        fillRect(scroll.thumb, SCROLLFG);
    }
}
