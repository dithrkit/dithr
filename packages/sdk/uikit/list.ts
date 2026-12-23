// ─── uikit: the list ─────────────────────────────────────────────────────────
//
// Rows, one of them chosen: sounds, patterns, files, the problems. The
// caller draws each row, and only the rows in view are drawn, so a list of
// thousands costs what a list of ten does. The wheel and its bar scroll it;
// with the keys, Up and Down move the choice, Enter opens it and Esc gives
// the keys back. With nav, Up and Down past its ends leave the list. A fold
// row is a heading among the rows that opens and shuts the rows under it.

import type { Changed } from './button.js';
import {
    arrowsGone,
    type ControlOpts,
    blocked,
    clipPop,
    clipPush,
    control,
    focus,
    pointerIn,
    setFocus,
    asParts,
    focusLit,
    navigating,
    pointerRests,
    stop,
} from './core.js';
import { scrollBar, scrollPos, scrollTo } from './scroll.js';
import {
    charW,
    cutText,
    drawRuns,
    drawingOnOn,
    edge,
    fill,
    print,
    textMid,
    textW,
} from './text.js';
import { caps, plainOver, size, theme } from './theme.js';

/** What a row is told when it is drawn. */
export interface RowState {
    hover: boolean;
    chosen: boolean;
}

/** What a list takes. */
export interface ListOpts extends ControlOpts {
    /** How tall a row is. Default: a line of text. */
    rowH?: number;
    /** Its rows can be dragged to another place in it. */
    canMove?: boolean;
    /**
     * Its rows can be dragged onto others. Given the row dragged and the one
     * under the pointer, -1 below the last: the row it would go to, -1 for the
     * list itself, or null when it cannot be let go there.
     */
    dropOn?: (from: number, over: number) => number | null;
}

/** What a list gives back. */
export interface ListResult {
    /** Another row was chosen. */
    changed: boolean;
    chosen: number;
    /** The chosen row was opened: a double press, or Enter. */
    opened: boolean;
    /** The row a press landed on this frame, chosen before or not; or null. */
    pressed: number | null;
    /** A row was dragged: put row `from` before row `to`, both as they are numbered now. */
    moved: { from: number; to: number } | null;
    /** The row a press was let go on this frame without having been dragged, or null. */
    clicked: number | null;
    /** The row being dragged onto others. */
    dragged: number | null;
    /** A row was let go on another: `to` as dropOn gave it. */
    dropped: { from: number; to: number } | null;
}

/** The row each list last had chosen: a new choice is brought into view. */
const shown = new Map<string, number>();

/** The list a press is held in, the row it went down on, and whether that row is being moved. */
let moveId = '';
let moveFrom = -1;
let moving = false;

/** The list and the row of the last press: a double press opens a row only when both are on it. */
let lastId = '';
let lastRow = -1;

/** How far the pointer goes before a press on a row becomes a move. */
const MOVE_SLACK = 3;

/** How near an edge a dragged row scrolls the list, and how far in a frame. */
const EDGE = 8;
const EDGE_STEP = 2;

/**
 * A list of `count` rows with row `chosen` lit, or none with -1. `drawRow`
 * draws row `row` in its rect, over the list's own fill of it; a control it
 * calls there gets a press before the list does.
 */
export function list(
    id: string,
    rect: DithrRect,
    count: number,
    chosen: number,
    drawRow: (row: number, rect: DithrRect, state: RowState) => void,
    opts: ListOpts = {},
): ListResult {
    const rowH = opts.rowH ?? size.line;
    const content = count * rowH;
    const barW = content > rect.h ? size.bar : 0;
    const view = { x: rect.x, y: rect.y, w: rect.w - barW, h: rect.h };
    const bar = { x: view.x + view.w, y: rect.y, w: barW, h: rect.h };
    const most = Math.max(0, content - view.h);
    let pos = Math.min(scrollPos(id), most);
    let next = chosen;
    let opened = false;
    let pressed: number | null = null;
    let moved: ListResult['moved'] = null;
    let clicked: number | null = null;
    let dragged: number | null = null;
    let dropped: ListResult['dropped'] = null;

    // A choice made elsewhere, or with the keys, is brought into view
    if (shown.get(id) !== chosen && chosen >= 0 && chosen < count) {
        if (chosen * rowH < pos) pos = chosen * rowH;
        else if ((chosen + 1) * rowH > pos + view.h) pos = (chosen + 1) * rowH - view.h;
        scrollTo(id, pos);
    }
    shown.set(id, chosen);

    const turn = stop(id, rect, opts);
    const parts = asParts(true);
    if (turn !== null) {
        const to = chosen + turn.dy;
        if (turn.dy !== 0 && to >= 0 && to < count) {
            next = to;
            turn.dy = 0;
        }
        if (turn.confirm && chosen >= 0 && chosen < count) {
            opened = true;
            turn.confirm = false;
        }
    } else if (!navigating() && focus() === id && !opts.disabled && !blocked()) {
        const page = Math.max(1, Math.floor(view.h / rowH) - 1);
        if (key.btnr(key.UP) && !arrowsGone()) next--;
        if (key.btnr(key.DOWN) && !arrowsGone()) next++;
        if (key.btnr(key.PAGEUP)) next -= page;
        if (key.btnr(key.PAGEDOWN)) next += page;
        if (key.btnp(key.HOME)) next = 0;
        if (key.btnp(key.END)) next = count - 1;
        next = count > 0 ? Math.max(0, Math.min(count - 1, next)) : chosen;
        if (key.btnp(key.ENTER) && chosen >= 0 && chosen < count) opened = true;
        // Esc gives the keys back, as it does in a field
        if (key.btnp(key.ESCAPE)) setFocus(null);
    }

    fill(rect, theme.back);
    const lights = pointerIn(view) && !pointerRests() && !opts.disabled;
    const over = lights ? Math.floor((mouse.y() - view.y + pos) / rowH) : -1;
    clipPush(view);
    for (let row = Math.floor(pos / rowH); row < count && row * rowH - pos < view.h; row++) {
        const box = { x: view.x, y: view.y + row * rowH - pos, w: view.w, h: rowH };
        const state = { hover: row === over, chosen: row === chosen };
        if (state.chosen) fill(box, theme.on);
        else if (state.hover) fill(box, theme.raised);
        // A chosen row's text is in onText, whatever the row asks for
        const was = drawingOnOn(state.chosen);
        drawRow(row, box, state);
        drawingOnOn(was);
    }
    clipPop();

    // Asked after its rows, whose own controls come first
    const res = control(id, view, opts);
    asParts(parts);
    if (res.pressed) {
        const row = Math.floor((res.y + pos) / rowH);
        setFocus(id);
        moveId = '';
        if (row >= 0 && row < count) {
            next = row;
            pressed = row;
            if (res.clicks === 2 && lastId === id && lastRow === row) opened = true;
            moveId = id;
            moveFrom = row;
            moving = false;
        }
        lastId = id;
        lastRow = row;
    }
    if (moveId === id && opts.dropOn) {
        const from = moveFrom;
        const far = Math.max(Math.abs(res.dragX), Math.abs(res.dragY)) > MOVE_SLACK;
        if (res.held && far) moving = true;
        // Esc gives the drag up, and so does what takes the list's presses
        if (from >= count || (moving && key.btnp(key.ESCAPE)) || (!res.held && !res.released)) {
            moveId = '';
        } else if (!moving) {
            if (res.released) clicked = from;
        } else {
            const on = Math.floor((mouse.y() - view.y + pos) / rowH);
            const to = pointerIn(view) ? opts.dropOn(from, on < count ? on : -1) : null;
            if (res.released) {
                if (to !== null) dropped = { from, to };
            } else {
                dragged = from;
                if (to !== null) {
                    const top = view.y + to * rowH - pos;
                    clipPush(view);
                    edge(to < 0 ? view : { ...view, y: top, h: rowH }, theme.focus);
                    clipPop();
                }
                if (pointerIn(view)) {
                    const y = mouse.y() - view.y;
                    if (y < EDGE) scrollTo(id, Math.max(0, pos - EDGE_STEP));
                    else if (y >= view.h - EDGE) scrollTo(id, Math.min(most, pos + EDGE_STEP));
                }
            }
        }
        if (!res.held) moveId = '';
        if (moveId !== id) moving = false;
    } else if (moveId === id) {
        const before = Math.max(0, Math.min(count, Math.round((res.y + pos) / rowH)));
        if (opts.canMove && res.held && Math.abs(res.dragY) > MOVE_SLACK) moving = true;
        if (moving && res.held) {
            // A line where the row would go
            const lineY = view.y + before * rowH - pos - 1;
            fill(
                {
                    x: view.x,
                    y: Math.max(view.y, Math.min(view.y + view.h - 2, lineY)),
                    w: view.w,
                    h: 2,
                },
                theme.focus,
            );
        }
        if (!res.held) {
            if (!moving && res.released) clicked = moveFrom;
            // A row put where it was has not moved
            if (moving && res.released && before !== moveFrom && before !== moveFrom + 1) {
                moved = { from: moveFrom, to: before };
            }
            moveId = '';
            moving = false;
        }
    }

    scrollBar(id, view, bar, content, 3 * rowH);
    if (focusLit(id)) edge(rect, theme.focus);
    return {
        changed: next !== chosen,
        chosen: next,
        opened,
        pressed,
        moved,
        clicked,
        dragged,
        dropped,
    };
}

/** What a fold row takes. */
export interface FoldOpts extends ControlOpts {
    /** How many rows are under it, shown after its label. */
    count?: number;
    /** What kind of thing it is, shown dim before its label: `MAP`, `CODE`. */
    kind?: string;
}

/** The arrow of a fold row that is open, and of one that is shut. */
const OPEN = [
    [0, 1, 5],
    [1, 2, 3],
    [2, 3, 1],
];
const SHUT = [
    [1, 0, 1],
    [1, 1, 2],
    [1, 2, 3],
    [1, 3, 2],
    [1, 4, 1],
];

/** A heading that opens and shuts the rows under it. A press turns it over. */
export function foldRow(
    id: string,
    rect: DithrRect,
    label: string,
    open: boolean,
    opts: FoldOpts = {},
): Changed<boolean> {
    const res = control(id, rect, opts, label);
    const lit = (res.hover || res.held || focusLit(id)) && !opts.disabled;
    const midY = textMid(rect.y, rect.h);
    const count = opts.count === undefined ? '' : String(opts.count);
    const pillH = caps().h + 4;
    const pillW = count ? textW(count) + 6 : 0;
    let left = rect.x + 3;

    fill(rect, lit ? theme.over : theme.raised);
    if (focusLit(id)) edge(rect, theme.focus);
    else if (lit && plainOver()) edge(rect, theme.edgeStrong);
    drawRuns(open ? OPEN : SHUT, left, rect.y + Math.floor((rect.h - 5) / 2), theme.textDim);
    left += 8;
    if (opts.kind) {
        print(opts.kind, left, midY, theme.textDim);
        left += textW(opts.kind) + charW();
    }
    const room = rect.x + rect.w - left - (pillW ? pillW + size.gap + 2 : 0);
    const text = cutText(label, room);
    print(text, left, midY, opts.disabled ? theme.textOff : theme.text);
    if (count) {
        // Its count, in a pill
        const pill = {
            x: left + textW(text) + size.gap,
            y: rect.y + Math.floor((rect.h - pillH) / 2),
            w: pillW,
            h: pillH,
        };
        fill({ x: pill.x + 1, y: pill.y, w: pill.w - 2, h: pill.h }, theme.held);
        fill({ x: pill.x, y: pill.y + 1, w: pill.w, h: pill.h - 2 }, theme.held);
        print(count, pill.x + 3, textMid(pill.y, pill.h), theme.text);
    }
    return { changed: res.pressed, value: res.pressed ? !open : open };
}
