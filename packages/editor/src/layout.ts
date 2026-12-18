// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Panel rects for every tab, computed with ui.layout. Each layout is cached
// under a key and rebuilt only when the framebuffer size, the panel's height
// or the code font's size changes, so callers can ask for it every frame.

import { st } from './state.js';
import {
    TAB_H,
    FILE_TAB_H,
    FOOT_H,
    STATUS_H,
    PANEL_H,
    MIN_PANEL_H,
    FILES_W,
    SEARCH_W,
    SIDE_SHUT_W,
    PANE_GAP,
    MIN_TAB_H,
    LINE_H,
    GUTTER,
    CH,
    CODE_CW,
    MINIMAP_W,
    SCROLLBAR_W,
    UI_NONE,
    useFoot,
} from './config.js';

/** Rects of a layout, keyed by node id. */
export type Shell = Record<string, DithrUiRect>;

let fbW = 0;
let fbH = 0;
let laidPanelH = -1;
let laidEndW = 0;
let laidCodeCw = 0;
let screen: DithrRect = { x: 0, y: 0, w: 0, h: 0 };
let cache: Record<string, Shell> = {};

/**
 * The panel's height for a top edge left at `want` (0: where it starts) on a
 * screen `h` pixels tall: its smallest height or more, and no more than
 * leaves the tab above it its smallest height.
 */
export function panelHeightFor(want: number, h = sys.height()): number {
    const most = Math.max(0, h - TAB_H - STATUS_H - MIN_TAB_H);
    return Math.min(Math.max(MIN_PANEL_H, want > 0 ? Math.round(want) : PANEL_H), most);
}

/** The panel's height on a screen `h` pixels tall: none while it is shut. */
function panelHeight(h: number): number {
    return st.panelOpen ? panelHeightFor(st.panelH, h) : 0;
}

function sync() {
    const w = sys.width();
    const h = sys.height();
    const panelH = panelHeight(h);
    if (
        w !== fbW ||
        h !== fbH ||
        panelH !== laidPanelH ||
        st.statusEndW !== laidEndW ||
        CODE_CW !== laidCodeCw
    ) {
        fbW = w;
        fbH = h;
        laidPanelH = panelH;
        laidEndW = st.statusEndW;
        // The code's gutter is as wide as its font's digits
        laidCodeCw = CODE_CW;
        // Every tab makes room at its foot for the panel
        useFoot(panelH);
        screen = ui.rect(0, 0, w, h);
        cache = {};
    }
}

/** The whole screen: the top bar, the tab shown, and its foot. */
export function screenRect(): DithrRect {
    sync();
    return screen;
}

/** The part of the screen the tab shown has: below the top bar, above the panel and the status bar. */
export function bodyRect(): DithrRect {
    sync();
    return { x: screen.x, y: screen.y + TAB_H, w: screen.w, h: screen.h - TAB_H - FOOT_H };
}

/** The panel above the status bar; no height while it is shut. */
export function panelRect(): DithrRect {
    sync();
    return { x: screen.x, y: screen.y + screen.h - FOOT_H, w: screen.w, h: laidPanelH };
}

/** The right end of the status bar, which the shell draws: the rest is the tab's. */
export function statusEnd(): DithrRect {
    sync();
    return {
        x: screen.x + screen.w - laidEndW,
        y: screen.y + screen.h - STATUS_H,
        w: laidEndW,
        h: STATUS_H,
    };
}

/**
 * The foot of a tab, as a node of its layout: room for the panel, then the
 * status bar, whose left part is the tab's `footer`.
 */
export function footNode(): DithrUiNode {
    return {
        dir: 'col',
        h: FOOT_H,
        children: [
            { grow: 1 },
            {
                dir: 'row',
                h: STATUS_H,
                children: [{ id: 'footer', grow: 1 }, { w: laidEndW }],
            },
        ],
    };
}

/** Lay out `spec()` over the screen, reusing the result for `key`. */
export function screenLayout(key: string, spec: () => DithrUiNode): Shell {
    sync();
    let shell = cache[key];
    if (!shell) {
        shell = ui.layout(screen, spec());
        cache[key] = shell;
    }
    return shell;
}

/**
 * The frame most tabs share: the top bar (`tabs`), `body()` filling the
 * middle, and the foot, whose status bar is the tab's `footer`.
 */
export function tabLayout(key: string, body: () => DithrUiNode): Shell {
    return screenLayout(key, () => ({
        dir: 'col',
        children: [{ id: 'tabs', h: TAB_H }, { ...body(), grow: 1 }, footNode()],
    }));
}

/** The top bar across every tab. */
export function tabBar(): DithrRect {
    return screenLayout('tabbar', () => ({ dir: 'col', children: [{ id: 'tabs', h: TAB_H }] }))
        .tabs;
}

/**
 * The code tab: the `files` pane at the left, and beside it the open-file
 * tabs, then the editing area (`edit`) split into the line-number `gutter`
 * and the `text` area. The `minimap` and `scrollbar` lie over the right edge
 * of the text area, and the `replace` row of the find bar lies over the last
 * lines of the editing area, just above the footer.
 */
export function codeShell(): Shell {
    // The left column is as wide as the pane it shows, or a strip when folded away
    const wide = st.sideShut ? SIDE_SHUT_W : st.sideTab === 1 ? SEARCH_W : FILES_W;

    return tabLayout(`code:${wide}`, () => ({
        dir: 'row',
        children: [{ id: 'files', w: wide }, { w: PANE_GAP }, codeColumn()],
    }));
}

/** The code tab without its files pane. */
function codeColumn(): DithrUiNode {
    return {
        dir: 'col',
        grow: 1,
        children: [
            { id: 'fileTabs', h: FILE_TAB_H },
            {
                id: 'edit',
                dir: 'row',
                grow: 1,
                children: [
                    { id: 'gutter', w: GUTTER * CODE_CW },
                    {
                        id: 'text',
                        grow: 1,
                        children: [
                            {
                                id: 'minimap',
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                right: SCROLLBAR_W + 1,
                                w: MINIMAP_W,
                            },
                            {
                                id: 'scrollbar',
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                right: 0,
                                w: SCROLLBAR_W,
                            },
                        ],
                    },
                ],
            },
            { id: 'replace', position: 'absolute', left: 0, right: 0, bottom: 0, h: STATUS_H },
        ],
    };
}

/** Number of text lines that fit in the code editing area. */
export function editRows(): number {
    return Math.floor(codeShell().edit.h / LINE_H);
}

/** Number of characters that fit across the code text area. */
export function editCols(): number {
    return Math.floor(codeShell().text.w / CODE_CW);
}

const DIALOG_PAD = 4; // inner margin of a dialog box
const DIALOG_HINT_BOTTOM = 2; // space below the hint line

/**
 * A `w` by `h` dialog centred on the framebuffer: its frame (`box`), the
 * `title` line at the top, the `body` below it and the key `hint` line along
 * the bottom edge.
 */
export function dialog(w: number, h: number): Shell {
    return screenLayout(`dialog:${w}x${h}`, () => ({
        justify: 'center',
        align: 'center',
        children: [
            {
                id: 'box',
                position: 'absolute',
                dir: 'col',
                w,
                h,
                pad: DIALOG_PAD,
                children: [
                    // The title line and the space below it
                    { id: 'title', h: CH + 6 },
                    { id: 'body', grow: 1 },
                    {
                        id: 'hint',
                        position: 'absolute',
                        left: DIALOG_PAD,
                        right: DIALOG_PAD,
                        bottom: DIALOG_HINT_BOTTOM,
                        h: CH,
                    },
                ],
            },
        ],
    }));
}

/**
 * A scroll area over `count` cells of `cell` pixels laid along `dir`. It shows
 * whole cells only: its size along `dir` is rounded down to a multiple of
 * `cell`. Read what it shows with `cellSpan`.
 */
export function cellList(id: string, dir: 'row' | 'col', count: number, cell: number): DithrUiNode {
    const col = dir === 'col';
    const len = count * cell;
    return {
        id,
        dir,
        scroll: true,
        snap: col ? [0, cell] : [cell, 0],
        children: [col ? { h: len } : { w: len }],
    };
}

/**
 * How many cells a `cellList` shows at once (`vis`) and the furthest it
 * scrolls (`max`), both in cells.
 */
export function cellSpan(
    list: DithrUiRect,
    dir: 'row' | 'col',
    cell: number,
): { vis: number; max: number } {
    const size = dir === 'col' ? list.h : list.w;
    const content = dir === 'col' ? list.contentH : list.contentW;
    return { vis: size / cell, max: (content - size) / cell };
}

/** Is the point inside the rect? */
/**
 * Scroll a `cellList` with the mouse wheel. `first` is the first cell it
 * shows; the result is the new first cell, kept within the list. The wheel
 * works while the pointer is over `over`, which is the list unless given.
 */
export function scrollCells(
    id: string,
    list: DithrUiRect,
    dir: 'row' | 'col',
    cell: number,
    first: number,
    over: DithrRect = list,
): number {
    const { vis, max } = cellSpan(list, dir, cell);
    return ui.scroll(id, over, first, { dir, size: vis, content: vis + max, step: 1 }).pos;
}

export function inRect(r: DithrRect, x: number, y: number): boolean {
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Fill a rect with a colour. */
export function fillRect(r: DithrRect, col: number): void {
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, col);
}

/**
 * Draw project content in a rect: open a window there in the interface layer,
 * then switch to the content layer, in the project's palette, cleared to its
 * colour `bg` and clipped to the rect. End with endContent.
 */
export function beginContent(r: DithrRect, bg = 0): void {
    dev.layer('content');
    if (r.w <= 0 || r.h <= 0) {
        // Nothing shows: draw nowhere
        gfx.clip(r.x, r.y, 0, 0);
        return;
    }
    dev.layer('ui');
    fillRect(r, UI_NONE);
    dev.layer('content');
    gfx.clip(r.x, r.y, r.w, r.h);
    fillRect(r, bg);
}

/** The part of rect `a` inside rect `b` (zero size when they do not meet). */
export function clipRect(a: DithrRect, b: DithrRect): DithrRect {
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x);
    const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y);
    return { x, y, w, h };
}

/** Back to the interface layer after beginContent. */
export function endContent(): void {
    gfx.clip();
    dev.layer('ui');
}
