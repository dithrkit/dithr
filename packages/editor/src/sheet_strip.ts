// ─── Sheet strip ─────────────────────────────────────────────────────────────
//
// The sprite sheet along the bottom of the sprite and map tabs, to pick
// sprites and tiles from. It shows the sheet as it is, at a whole-number zoom,
// and scrolls both ways when the sheet is larger than the strip. Ctrl+wheel over it changes the zoom; its top
// edge is a divider (dividers.ts) that changes its height. The zoom and the
// height are the same in both tabs and are settings of the project's, kept in
// .dithr/editor.json; each tab keeps its own scroll position.

import { st } from './state.js';
import { FG, FOOT_H, PANELBG, SCROLLFG, SEPC, TAB_H, UI_BLACK } from './config.js';
import { clamp, modKey, tileH, tileW } from './helpers.js';
import { beginContent, clipRect, endContent, fillRect, inRect, screenRect } from './layout.js';
import type { Shell } from './layout.js';

/** Rows of sprites the strip shows until its divider is dragged. */
export const STRIP_ROWS = 4;
/** The largest zoom of the strip's sprites. */
export const STRIP_MAX_ZOOM = 8;
/** The strip chooses its own zoom to show sprites no larger than this, in pixels a side. */
const STRIP_FIT_CELL = 32;
/** Width of the strip's scrollbar. */
const STRIP_BAR_W = 3;
/** The strip's divider leaves the panels above it this much height. */
const MIN_ABOVE_H = 96;

/** Where a tab has scrolled the strip to: the first column and row it shows. */
export interface StripScroll {
    x: number;
    y: number;
}

/** What the pointer did to the strip this frame. */
export interface StripInput {
    /** The press on the strip's sprites. */
    press: DithrUiPress;
    /** The sprite under the pointer: its column and row on the sheet and its index. */
    cell: DithrUiCell | null;
}

/** Sprites across the sheet. */
export function sheetCols(): number {
    return Math.floor(gfx.sheetW() / tileW());
}

/** Rows of sprites on the sheet. */
export function sheetRows(): number {
    return Math.floor(gfx.sheetH() / tileH());
}

/**
 * The zoom the strip chooses: the largest at which every column of the sheet
 * shows and a sprite is STRIP_FIT_CELL pixels a side or less.
 */
function fitZoom(): number {
    const room = screenRect().w - STRIP_BAR_W;
    const cols = Math.max(1, sheetCols());
    let zoom = Math.max(1, Math.floor(STRIP_FIT_CELL / Math.max(tileW(), tileH())));
    while (zoom > 1 && cols * tileW() * zoom > room) zoom--;
    return zoom;
}

/** Screen pixels per sprite pixel in the strip: the zoom chosen, or the one that fits. */
export function stripZoom(): number {
    return st.stripZoom > 0 ? clamp(st.stripZoom, 1, STRIP_MAX_ZOOM) : fitZoom();
}

/** A sprite's width in the strip. */
export function stripCellW(): number {
    return tileW() * stripZoom();
}

/** A sprite's height in the strip. */
export function stripCellH(): number {
    return tileH() * stripZoom();
}

/** The strip's height when it shows `rows` rows: they and the divider's line. */
function heightOf(rows: number): number {
    return rows * stripCellH() + 1;
}

/**
 * The strip's height: where its divider was left, or STRIP_ROWS rows. It
 * keeps a row's height or more, and leaves the panels above it MIN_ABOVE_H.
 */
export function stripHeight(want = st.stripH): number {
    const auto = heightOf(clamp(sheetRows(), 1, STRIP_ROWS));
    const most = Math.max(heightOf(1), screenRect().h - TAB_H - FOOT_H - MIN_ABOVE_H);
    return clamp(want > 0 ? Math.round(want) : auto, heightOf(1), most);
}

/** The strip in a tab's layout: `strip`, its sprites (`stripTiles`) and scrollbar (`stripBar`). */
export function stripNode(): DithrUiNode {
    return {
        id: 'strip',
        h: stripHeight(),
        dir: 'col',
        children: [
            // The divider's line
            { h: 1 },
            {
                dir: 'row',
                grow: 1,
                children: [
                    { id: 'stripTiles', grow: 1 },
                    { id: 'stripBar', w: STRIP_BAR_W },
                ],
            },
        ],
    };
}

/** What a tab's layout depends on in the strip, for its cache key. */
export function stripKey(): string {
    return `${stripHeight()}`;
}

/** The strip's rect in the tab area, for its divider. */
export function stripRect(): DithrRect {
    const screen = screenRect();
    const h = stripHeight();
    return { x: screen.x, y: screen.y + screen.h - FOOT_H - h, w: screen.w, h };
}

/** Whole columns and rows of sprites that show in the strip's sprite area. */
function visible(tiles: DithrRect): { cols: number; rows: number } {
    return {
        cols: Math.max(1, Math.floor(tiles.w / stripCellW())),
        rows: Math.max(1, Math.floor(tiles.h / stripCellH())),
    };
}

/** Keep a scroll position within the sheet. */
function clampScroll(tiles: DithrRect, scroll: StripScroll): void {
    const vis = visible(tiles);
    scroll.x = clamp(scroll.x, 0, Math.max(0, sheetCols() - vis.cols));
    scroll.y = clamp(scroll.y, 0, Math.max(0, sheetRows() - vis.rows));
}

/**
 * Take the mouse for the strip: the wheel scrolls it (sideways with Shift, or
 * with a trackpad), Ctrl+wheel zooms it, and its scrollbar drags. `id` names
 * the press on its sprites, which the result holds with the sprite under the
 * pointer. `scroll` is changed in place.
 */
export function updateStrip(id: string, shell: Shell, scroll: StripScroll): StripInput {
    const { strip, stripTiles: tiles, stripBar: bar } = shell;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const wheel = mouse.wheel();

    if (modKey() && wheel !== 0 && inRect(strip, mouse.x(), mouse.y())) {
        st.stripZoom = clamp(stripZoom() + (wheel > 0 ? 1 : -1), 1, STRIP_MAX_ZOOM);
    }
    clampScroll(tiles, scroll);
    if (!modKey()) {
        const vis = visible(tiles);
        if (!shift) {
            scroll.y = ui.scroll(`${id}Y`, tiles, scroll.y, {
                size: vis.rows,
                content: sheetRows(),
                step: 1,
                bar,
            }).pos;
        }
        scroll.x = ui.scroll(`${id}X`, tiles, scroll.x, {
            dir: 'row',
            size: vis.cols,
            content: sheetCols(),
            step: 1,
        }).pos;
    }

    const press = ui.press(id, tiles);
    const cell = ui.cell(tiles, stripCellW(), stripCellH(), {
        firstCol: scroll.x,
        firstRow: scroll.y,
        cols: sheetCols(),
        count: sheetCols() * sheetRows(),
    });
    // Past the sheet's last column is no sprite, though it is a cell of the grid
    return { press, cell: cell && cell.col < sheetCols() ? cell : null };
}

/** Is the pointer over the strip? Its wheel and Ctrl+wheel are the strip's own. */
export function overStrip(shell: Shell): boolean {
    return inRect(shell.strip, mouse.x(), mouse.y());
}

/** Scroll the strip the least that shows the block of `w` by `h` sprites at `index`. */
export function showInStrip(shell: Shell, scroll: StripScroll, index: number, w = 1, h = 1): void {
    const cols = sheetCols();
    if (cols <= 0) return;
    const vis = visible(shell.stripTiles);
    const col = index % cols;
    const row = Math.floor(index / cols);
    if (col + w > scroll.x + vis.cols) scroll.x = col + w - vis.cols;
    if (col < scroll.x) scroll.x = col;
    if (row + h > scroll.y + vis.rows) scroll.y = row + h - vis.rows;
    if (row < scroll.y) scroll.y = row;
    clampScroll(shell.stripTiles, scroll);
}

/**
 * The rect in the strip of the block of `w` by `h` sprites whose top-left
 * sprite is at column `col` and row `row` of the sheet. It may lie outside
 * the strip.
 */
export function stripBlock(
    shell: Shell,
    scroll: StripScroll,
    col: number,
    row: number,
    w = 1,
    h = 1,
): DithrRect {
    const tiles = shell.stripTiles;
    return {
        x: tiles.x + (col - scroll.x) * stripCellW(),
        y: tiles.y + (row - scroll.y) * stripCellH(),
        w: w * stripCellW(),
        h: h * stripCellH(),
    };
}

/** Clip drawing to the strip's sprites; end with gfx.clip(). */
export function stripClip(shell: Shell): void {
    const tiles = shell.stripTiles;
    gfx.clip(tiles.x, tiles.y, tiles.w, tiles.h);
}

/**
 * Outline a block of sprites in the strip (see stripBlock) in `col`, with a
 * dark line inside it so that it shows on a sprite of any colour.
 */
export function outlineInStrip(
    shell: Shell,
    scroll: StripScroll,
    col: number,
    row: number,
    w = 1,
    h = 1,
    color = FG,
): void {
    const block = stripBlock(shell, scroll, col, row, w, h);
    const right = block.x + block.w - 1;
    const bottom = block.y + block.h - 1;
    stripClip(shell);
    gfx.rect(block.x, block.y, right, bottom, color);
    if (block.w > 4 && block.h > 4) {
        gfx.rect(block.x + 1, block.y + 1, right - 1, bottom - 1, UI_BLACK);
    }
    gfx.clip();
}

/** Draw the strip: the part of the sheet it shows, in the content layer, and its scrollbar. */
export function drawStrip(shell: Shell, scroll: StripScroll): void {
    const { strip, stripTiles: tiles, stripBar: bar } = shell;
    const cols = sheetCols();
    const rows = sheetRows();
    const tw = tileW();
    const th = tileH();
    const cw = stripCellW();
    const ch = stripCellH();

    fillRect(strip, PANELBG);
    gfx.line(strip.x, strip.y, strip.x + strip.w - 1, strip.y, SEPC);
    if (cols <= 0 || rows <= 0) return;

    // From the first sprite that shows to the last that does, cut off or not
    const shownCols = Math.min(cols - scroll.x, Math.ceil(tiles.w / cw));
    const shownRows = Math.min(rows - scroll.y, Math.ceil(tiles.h / ch));
    const sheet = { x: tiles.x, y: tiles.y, w: shownCols * cw, h: shownRows * ch };
    beginContent(clipRect(sheet, tiles));
    gfx.sspr(
        scroll.x * tw,
        scroll.y * th,
        shownCols * tw,
        shownRows * th,
        sheet.x,
        sheet.y,
        sheet.w,
        sheet.h,
    );
    endContent();

    // The scrollbar, when rows are hidden
    const vis = visible(tiles);
    if (rows > vis.rows && bar.h > 0) {
        const thumbH = Math.max(4, Math.floor((bar.h * vis.rows) / rows));
        const thumbY = bar.y + Math.floor(((bar.h - thumbH) * scroll.y) / (rows - vis.rows));
        gfx.rectfill(bar.x, thumbY, bar.x + bar.w - 1, thumbY + thumbH - 1, SCROLLFG);
    }
}
