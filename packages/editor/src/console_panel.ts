// ─── Console panel ───────────────────────────────────────────────────────────
//
// The CONSOLE page of the panel (panel.ts): one scrolling list of the game's
// logs and uncaught errors, the dev runtime's notes on the game, and the build
// results and type errors `dithrkit dev` sends. A new build or type check
// replaces the last one's messages, so those always show the current state.
// A message that names a place ends in it, as a link: a press opens the file
// there. The errors and warnings of builds and checks are also the PROBLEMS
// page's list (problems.ts).

import { BG, FG, GUTFG, SCROLLBAR_W, SCROLLBG, SCROLLFG } from './config.js';
import { buildEnded, settleBuild } from './build_wait.js';
import { fillRect } from './layout.js';
import { drawLeftOut, filterStamp, lists } from './panel_filter.js';
import * as kit from '../../sdk/uikit/index.js';

/** Messages kept; the oldest from the game and the dev runtime go first. */
const MAX_ENTRIES = 500;

/** Space between the panel's edge and its text. */
const PAD = 3;

/** A line of the list, and the space below it. */
const ROW_H = 12;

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
    /** The entry's place, on its last line; '' on the others. */
    link: string;
}

/** The list's rows, made again only when the entries, the width or what the funnel lists change. */
let listRows: ListRow[] = [];
let listRev = -1;
let listLen = -1;
let listWidth = -1;
let listFilter = -1;
/** Bumped whenever an entry is added or removed here. */
let rev = 0;

/** First row shown. */
let scrollRow = 0;
/** Stay at the newest message as more arrive, until scrolled up. */
let follow = true;

const TAGS: Record<DevSource, { label: string; col: number }> = {
    game: { label: 'game', col: kit.theme.mark5 },
    dev: { label: 'dev', col: kit.theme.mark1 },
    build: { label: 'build', col: kit.theme.mark2 },
    types: { label: 'types', col: kit.theme.mark4 },
    editor: { label: 'editor', col: kit.theme.mark3 },
};

const LEVEL_COL: Record<DevLevel, number> = {
    info: FG,
    warning: kit.theme.warning,
    error: kit.theme.error,
};

/**
 * What the dev runtime says when the errors before it are not those of the
 * code that runs now: before the game's code first runs, each time the game
 * starts (host.c); when the game takes new code as it runs (console.c); and
 * when it could not keep all that was said, with the start among what it
 * dropped, perhaps (dev_msg.c).
 */
const NEW_RUN =
    /^(?:The game started$|Code reloaded in |\d+ earlier messages? w(?:as|ere) dropped$)/;

/** How many errors of the game the list has since then, and what that was counted from. */
let thrown = 0;
let thrownFrom = '';

/**
 * How many errors the game has thrown, or logged with sys.error, since it
 * started or took new code, of those the list still has: CLEAR takes them
 * away.
 */
export function gameErrors(): number {
    const from = consoleStamp();

    if (from !== thrownFrom) {
        thrownFrom = from;
        thrown = 0;
        for (let at = entries.length - 1; at >= 0; at--) {
            const entry = entries[at];
            if (entry.source === 'dev' && NEW_RUN.test(entry.text)) break;
            if (entry.source === 'game' && entry.level === 'error') thrown++;
        }
    }
    return thrown;
}

/** The text of each row of the list as it was last drawn, for the tests. */
export function consoleRows(): string[] {
    return listRows.map((row) => row.text);
}

/** Take the dev runtime's new messages; call every frame. */
export function takeMessages(): void {
    if (typeof dev === 'undefined') return;
    settleBuild();
    for (const msg of dev.messages()) {
        if (msg.clear) {
            removeSource(msg.source);
            // A build's first message takes the last one's away
            if (msg.source === 'build') buildEnded();
        }
        if (msg.text !== '') entries.push(msg);
        rev++;
    }
    trim();
}

/**
 * Keep the list to MAX_ENTRIES by dropping the oldest of what the game, the
 * dev runtime and the editor said. Build and type results stay: each build or
 * check sends them once.
 */
function trim(): void {
    let extra = entries.length - MAX_ENTRIES;
    if (extra <= 0) return;
    let kept = 0;
    for (const entry of entries) {
        const said = entry.source === 'game' || entry.source === 'dev' || entry.source === 'editor';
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

/**
 * Keep what the status bar said as a line of the editor's, so that it can be
 * read once the bar has let it go. The same line twice in a row is kept once.
 */
export function keepEditorLine(text: string, error: boolean): void {
    const level: DevLevel = error ? 'error' : 'info';
    const last = entries[entries.length - 1];

    if (last && last.source === 'editor' && last.level === level && last.text === text) return;
    entries.push({ source: 'editor', level, text });
    rev++;
    trim();
}

/** Take away the editor's lines, for the tests of what others say. */
export function dropEditorLines(): void {
    removeSource('editor');
}

/** The messages the panel lists, oldest first. */
export function consoleEntries(): readonly DevMessage[] {
    return entries;
}

/** Whether the list stays at its newest message: it does until it is scrolled up. */
export function consoleFollows(): boolean {
    return follow;
}

/** Clear what the game, the dev runtime and the editor said; build and type results stay. */
export function clearConsole(): void {
    removeSource('game');
    removeSource('dev');
    removeSource('editor');
}

/** A text that is another whenever the messages listed have changed. */
export function consoleStamp(): string {
    return `${rev}:${entries.length}`;
}

/** Where a message points: file:line:col, or nothing. */
export function placeOf(msg: DevMessage): string {
    if (!msg.file) return '';
    if (!msg.line) return msg.file;
    return `${msg.file}:${msg.line}:${msg.col ?? 1}`;
}

/** A character's advance: the space between two includes the gap after the first. */
function advance(): number {
    return Math.max(1, gfx.textWidth('00') - gfx.textWidth('0'));
}

/** How many characters fit in `width` pixels. The font is fixed-width. */
function charsIn(width: number): number {
    const step = advance();
    return Math.max(1, Math.floor((width + step - gfx.textWidth('0')) / step));
}

/**
 * Wrap text to `width` pixels, breaking at spaces where it can. The font is
 * fixed-width, so one character's width measures them all.
 */
export function wrapText(text: string, width: number): string[] {
    const perRow = charsIn(width);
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
        entry.rows = wrapText(entry.text, width);
        entry.rowsW = width;
    }
    return entry.rows;
}

/**
 * Draw the list of messages in `list`, and scroll it. Gives the message whose
 * link was pressed, or null; none is pressed while `disabled`.
 */
export function drawConsoleList(list: DithrRect, disabled = false): DevMessage | null {
    // The list's rows are made again only when the entries or the width change
    const tagW = gfx.textWidth('editor ');
    const textX = list.x + PAD + 1 + tagW;
    const textW = list.x + list.w - SCROLLBAR_W - PAD - textX;
    if (
        listRev !== rev ||
        listLen !== entries.length ||
        listWidth !== textW ||
        listFilter !== filterStamp()
    ) {
        const perRow = charsIn(textW);
        listRows = [];
        for (const entry of entries) {
            if (!lists('console', entry)) continue;
            const lines = rowsOf(entry, textW);
            const where = placeOf(entry);
            const last = lines.length - 1;
            // Its place ends its last line, or has a line to itself where it does not fit
            const fits = where !== '' && lines[last].length + 1 + where.length <= perRow;
            for (let i = 0; i < lines.length; i++) {
                const link = fits && i === last ? where : '';
                listRows.push({ entry, text: lines[i], first: i === 0, link });
            }
            if (where !== '' && !fits) {
                listRows.push({ entry, text: '', first: false, link: where });
            }
        }
        // Another list: a row's number is not the row it was, so it shows its newest
        if (listFilter !== filterStamp()) follow = true;
        listRev = rev;
        listLen = entries.length;
        listWidth = textW;
        listFilter = filterStamp();
    }
    const rows = listRows;
    let followed: DevMessage | null = null;

    fillRect(list, BG);
    if (list.h < ROW_H) return null;

    const visRows = Math.floor((list.h - 2 * PAD) / ROW_H);

    if (entries.length === 0) {
        gfx.print(
            'Logs, build results and type errors show here',
            list.x + PAD + 1,
            list.y + PAD,
            GUTFG,
        );
        scrollRow = 0;
        follow = true;
        return null;
    }
    if (rows.length === 0) {
        drawLeftOut('console', list, entries.length, 'message', disabled);
        scrollRow = 0;
        follow = true;
        return null;
    }

    const maxRow = Math.max(0, rows.length - visRows);
    if (follow) scrollRow = maxRow;
    const bar: DithrRect = {
        x: list.x + list.w - SCROLLBAR_W - 1,
        y: list.y + 1,
        w: SCROLLBAR_W,
        h: list.h - 2,
    };
    // Under the help's tour it stays where it is
    let thumb: DithrRect | null = null;
    if (!kit.covered()) {
        const scroll = ui.scroll('consoleList', list, scrollRow, {
            size: visRows,
            content: rows.length,
            step: WHEEL_ROWS,
            bar,
        });
        scrollRow = scroll.pos;
        follow = scrollRow >= scroll.max;
        thumb = scroll.thumb;
    }

    gfx.clip(list.x, list.y, list.w, list.h);
    const first = Math.floor(scrollRow);
    for (let i = 0; i < visRows && first + i < rows.length; i++) {
        const row = rows[first + i];
        const y = list.y + PAD + i * ROW_H;
        if (row.first) {
            const tag = TAGS[row.entry.source];
            gfx.print(tag.label, list.x + PAD + 1, y, tag.col);
        }
        // The text in the level's colour, then the place it leads to
        gfx.print(row.text, textX, y, LEVEL_COL[row.entry.level]);
        if (row.link !== '') {
            const link = {
                x: textX + (row.text === '' ? 0 : (row.text.length + 1) * advance()),
                y: y - kit.textMid(0, ROW_H),
                w: gfx.textWidth(row.link),
                h: ROW_H,
            };
            const res = kit.control(`consoleLink:${i}`, link, {
                name: `Open ${row.entry.file}`,
                disabled,
            });
            const lit = (res.hover || res.held) && !disabled;
            kit.label(link, row.link, {
                kind: 'link',
                col: lit ? kit.theme.text : kit.theme.textDim,
                cut: false,
            });
            if (res.pressed) followed = row.entry;
        }
    }
    gfx.clip();

    if (thumb) {
        fillRect(bar, SCROLLBG);
        fillRect(thumb, SCROLLFG);
    }
    return followed;
}
