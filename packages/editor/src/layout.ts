// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Panel rects for every tab, computed with ui.layout. Each layout is cached
// under a key and rebuilt only when the framebuffer size, a divider or the
// code font's size changes, so callers can ask for it every frame.

import { st } from './state.js';
import {
    TAB_H,
    FILE_TAB_H,
    FOOT_H,
    LINE_H,
    GUTTER,
    CH,
    CODE_CW,
    MINIMAP_W,
    SCROLLBAR_W,
    MIN_TABS_W,
    MIN_SIDE_W,
    MIN_GAME_H,
    MIN_BELOW_H,
    UI_NONE,
} from './config.js';

/** Rects of a layout, keyed by node id. */
export type Shell = Record<string, DithrUiRect>;

let fbW = 0;
let fbH = 0;
let laidSideW = 0;
let laidGameH = 0;
let laidCodeCw = 0;
let screen: DithrRect = { x: 0, y: 0, w: 0, h: 0 };
let side: DithrRect = { x: 0, y: 0, w: 0, h: 0 };
let cache: Record<string, Shell> = {};

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max));
}

/**
 * The right column's width for a divider left at `want` on a screen `w`
 * pixels wide: the tabs and the column each keep their smallest width.
 */
export function sideWidth(want: number, w = sys.width()): number {
    return clamp(Math.round(want), MIN_SIDE_W, Math.max(MIN_SIDE_W, w - MIN_TABS_W));
}

/**
 * The game panel's height for a divider left at `want` on a screen `h`
 * pixels tall: the game and console panels each keep their smallest height.
 */
export function gameHeight(want: number, h = sys.height()): number {
    return clamp(Math.round(want), MIN_GAME_H, Math.max(MIN_GAME_H, h - TAB_H - MIN_BELOW_H));
}

function sync() {
    const w = sys.width();
    const h = sys.height();
    const sideW = sideWidth(st.sideW, w);
    const gameH = gameHeight(st.gameH, h);
    if (
        w !== fbW ||
        h !== fbH ||
        sideW !== laidSideW ||
        gameH !== laidGameH ||
        CODE_CW !== laidCodeCw
    ) {
        fbW = w;
        fbH = h;
        laidSideW = sideW;
        laidGameH = gameH;
        // The code's gutter is as wide as its font's digits
        laidCodeCw = CODE_CW;
        // The tabs on the left, the game and console column on the right
        screen = ui.rect(0, 0, w - sideW, h);
        side = ui.rect(w - sideW, 0, sideW, h);
        cache = {};
    }
}

/** The area the tabs use: the framebuffer left of the side column. */
export function screenRect(): DithrRect {
    sync();
    return screen;
}

/**
 * The side column on the right: its header (`head`) with Play and Stop and
 * the game's scale, the game panel (`game`), and the rest (`below`), which
 * the console panel will use.
 */
export function sideShell(): Shell {
    sync();
    let shell = cache['#side'];
    if (!shell) {
        shell = ui.layout(side, {
            dir: 'col',
            children: [
                { id: 'head', h: TAB_H },
                { id: 'game', h: laidGameH },
                { id: 'below', grow: 1 },
            ],
        });
        cache['#side'] = shell;
    }
    return shell;
}

/** Lay out `spec()` over the tab area, reusing the result for `key`. */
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
 * The frame most tabs share: the tab bar (`tabs`) on top, `body()` filling the
 * middle and a footer (`footer`) of `footH` pixels at the bottom.
 */
export function tabLayout(key: string, footH: number, body: () => DithrUiNode): Shell {
    return screenLayout(key, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            { ...body(), grow: 1 },
            { id: 'footer', h: footH },
        ],
    }));
}

/** The tab bar across the top of every tab. */
export function tabBar(): DithrRect {
    return screenLayout('tabbar', () => ({ dir: 'col', children: [{ id: 'tabs', h: TAB_H }] }))
        .tabs;
}

/**
 * The code tab: the open-file tabs, then the editing area (`edit`) split into
 * the line-number `gutter` and the `text` area. The `minimap` and `scrollbar`
 * lie over the right edge of the text area, and the `replace` row of the find
 * bar lies over the last lines of the editing area, just above the footer.
 */
export function codeShell(): Shell {
    return tabLayout('code', FOOT_H, () => ({
        dir: 'col',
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
            { id: 'replace', position: 'absolute', left: 0, right: 0, bottom: 0, h: FOOT_H },
        ],
    }));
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
