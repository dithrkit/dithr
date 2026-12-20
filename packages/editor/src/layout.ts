// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Panel rects for every tab, computed with ui.layout. Each layout is cached
// under a key and rebuilt only when the framebuffer size, the panel's height
// or the code font's size changes, so callers can ask for it every frame.

import { isShut } from './fold.js';
import { columnW, defineColumns } from './pane_width.js';
import { st } from './state.js';
import {
    TAB_H,
    FILE_TAB_H,
    FOOT_H,
    STATUS_H,
    PANEL_H,
    MIN_PANEL_H,
    WIDE_W,
    FILES_W,
    FILES_WIDE_W,
    SEARCH_W,
    SIDE_SHUT_W,
    API_W,
    API_WIDE_W,
    PANE_GAP,
    MIN_TAB_H,
    LINE_H,
    GUTTER,
    CODE_CW,
    MINIMAP_W,
    SCROLLBAR_W,
    TAB_CODE,
    UI_NONE,
    useFoot,
} from './config.js';

/** Rects of a layout, keyed by node id. */
export type Shell = Record<string, DithrUiRect>;

/** The least that the code tab's columns are dragged to, and the most. */
const FILES_MIN_W = 110;
const SEARCH_MIN_W = 190;
const API_MIN_W = 150;
const CODE_SIDE_MAX_W = 520;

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
 * and the `text` area, and at the right the `api` column. The `minimap` and `scrollbar` lie over the right edge
 * of the text area.
 */
export function codeShell(): Shell {
    // The left column is as wide as the pane it shows, or a strip when folded away
    const sideW = isShut(TAB_CODE, 'left') ? SIDE_SHUT_W : columnW(TAB_CODE, 'left');
    const apiW = isShut(TAB_CODE, 'right') ? SIDE_SHUT_W : columnW(TAB_CODE, 'right');

    return tabLayout(`code:${sideW}:${apiW}`, () => ({
        dir: 'row',
        children: [
            { id: 'files', w: sideW },
            { w: PANE_GAP },
            codeColumn(),
            { w: PANE_GAP },
            { id: 'api', w: apiW },
        ],
    }));
}

const isWide = () => sys.width() >= WIDE_W;

defineColumns(TAB_CODE, {
    left: {
        id: () => (st.sideTab === 1 ? 'search' : 'files'),
        start: () => (st.sideTab === 1 ? SEARCH_W : isWide() ? FILES_WIDE_W : FILES_W),
        min: () => (st.sideTab === 1 ? SEARCH_MIN_W : FILES_MIN_W),
        max: CODE_SIDE_MAX_W,
    },
    right: {
        id: () => 'api',
        start: () => (isWide() ? API_WIDE_W : API_W),
        min: () => API_MIN_W,
        max: CODE_SIDE_MAX_W,
    },
    rect: (side) => codeShell()[side === 'left' ? 'files' : 'api'],
});

/** The code tab without the columns at its sides. */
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

/** Is the point inside the rect? */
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
