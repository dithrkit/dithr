// ─── The sheet ───────────────────────────────────────────────────────────────
//
// The sprite sheet, to pick sprites and tiles from, in the SHEET pane at the
// right of the sprite tab, of the map tab and of the 3D tab. It shows the sheet as it is, at a
// whole-number zoom, and scrolls both ways when the sheet is larger than its
// room. Ctrl+wheel over it and the stepper in the pane's title change the zoom,
// which is the same in all of them and a setting of the project's, kept in
// .dithr/editor.json. Each tab keeps its own scroll position.
//
// The sprite under the pointer is outlined, and shown enlarged with its number
// and flags in a box at the left of the pane (drawStripHover).
//
// A sheet can have more cells than the engine draws as sprites
// (sys.limit('maxSprites')). The cells past that are shaded, and the box of
// one says it is not drawn.
//
// Tab opens the sheet view in any of them: the sheet alone, filling the tab,
// at a zoom that shows the whole sheet when one does. A sprite chosen there
// closes it; so do Tab and Esc. It has a scroll position of its own
// (viewScroll), so the pane is where it was when the view closes.
//
// Here "strip" is the part of the sheet that shows, in the pane or the view.

import { st } from './state.js';
import {
    CH,
    CW,
    FG,
    FOOT_H,
    GRIDC,
    GUTFG,
    PANELBG,
    SCROLLFG,
    TAB_H,
    TAB_MAP,
    TAB_SCENE,
    TAB_SPRITES,
    WIDE_W,
} from './config.js';
import { flagList } from './flags.js';
import { clamp, modKey, status, tileH, tileW } from './helpers.js';
import {
    beginContent,
    clipRect,
    endContent,
    fillRect,
    inRect,
    screenRect,
    tabLayout,
} from './layout.js';
import type { Shell } from './layout.js';
import { columnPane, foldW } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { columnW, isDragged } from './pane_width.js';
import type { ColumnSpec } from './pane_width.js';
import { titleRight } from './pane_layout.js';
import * as kit from '../../sdk/uikit/index.js';
import { size } from '../../sdk/uikit/index.js';

/** The largest zoom of the strip's sprites. */
export const STRIP_MAX_ZOOM = 8;
/** The strip chooses its own zoom to show sprites no larger than this, in pixels a side. */
const STRIP_FIT_CELL = 32;
/** Width of the strip's scrollbar. */
const STRIP_BAR_W = size.bar;
/** The least room for the sheet across its pane: one 128 pixels wide shows whole at 2x. */
const SHEET_W = 256;
/** The most on a wide screen, where that sheet shows at 3x, and on one of VAST_W, at 4x. */
const SHEET_WIDE_W = 384;
const SHEET_VAST_W = 512;
const VAST_W = 1800;
/** The most room that the pane's edge is dragged to: that sheet shows at 6x. */
const SHEET_MAX_W = 768;

/** The hover box shows the sprite this many pixels a side, or as near below it as a whole zoom is. */
const HOVER_PIC = 64;
/** Characters in a line of its flags before it wraps. */
const HOVER_CHARS = 24;
/** Space inside the hover box's frame. */
const HOVER_PAD = 3;

/** The hover box as it was last drawn: the sprite it shows, its frame and its picture. */
export interface StripHover {
    index: number;
    box: DithrRect;
    pic: DithrRect;
}

/** The hover box this frame, or null when the pointer is on no sprite of the strip. */
export let stripHover: StripHover | null = null;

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

/** The most room there can be for the sheet across its pane on this screen. */
function mostSheetW(): number {
    const wide = sys.width();
    return wide >= VAST_W ? SHEET_VAST_W : wide >= WIDE_W ? SHEET_WIDE_W : SHEET_W;
}

/** Beside the sheet in its pane: the scrollbar and the margins. */
const BESIDE_W = STRIP_BAR_W + 2 * size.inner;

/**
 * The column the SHEET pane is in, on every tab that has it, with one width.
 * It starts at what the sheet takes at the zoom that the strip chooses, so that
 * a wide screen gives the pane no more than shows the sheet larger. A zoom
 * chosen by hand does not move the pane's edge.
 */
export const sheetColumn: ColumnSpec = {
    id: () => 'sheet',
    start: () => clamp(sheetCols() * tileW() * startZoom(), SHEET_W, mostSheetW()) + BESIDE_W,
    min: () => SHEET_W + BESIDE_W,
    max: SHEET_MAX_W + BESIDE_W,
};

/** The tab whose column the sheet is in. */
function sheetTab(): number {
    return st.activeTab === TAB_MAP || st.activeTab === TAB_SCENE ? st.activeTab : TAB_SPRITES;
}

/** The room for the sheet across its pane. */
function sheetRoomW(): number {
    return columnW(sheetTab(), 'right') - BESIDE_W;
}

/** The largest zoom up to `most` at which every column of the sheet shows in `room`. */
function zoomIn(room: number, most: number): number {
    const fit = Math.floor(room / (Math.max(1, sheetCols()) * tileW()));
    return clamp(fit, 1, Math.max(1, most));
}

/** The zoom in a pane as wide as it starts, where a sprite is no larger than STRIP_FIT_CELL. */
function startZoom(): number {
    return zoomIn(mostSheetW(), Math.floor(STRIP_FIT_CELL / Math.max(tileW(), tileH())));
}

/** The zoom the strip chooses. A pane that was dragged wider shows the sheet as large as it can. */
function fitZoom(): number {
    if (!isDragged(sheetTab(), 'right')) return startZoom();
    return zoomIn(sheetRoomW(), STRIP_MAX_ZOOM);
}

/** The largest zoom at which the sheet view shows the whole sheet; 1 when none does. */
function wholeSheetZoom(): number {
    const screen = screenRect();
    const roomW = screen.w - STRIP_BAR_W;
    const roomH = screen.h - TAB_H - FOOT_H - 1;
    const fit = Math.min(roomW / Math.max(1, gfx.sheetW()), roomH / Math.max(1, gfx.sheetH()));
    return clamp(Math.floor(fit), 1, STRIP_MAX_ZOOM);
}

/**
 * Screen pixels per sprite pixel in the strip: the zoom chosen, or the one
 * that fits. The sheet view is at that zoom or the one that shows the whole
 * sheet, whichever is larger.
 */
export function stripZoom(): number {
    const zoom = st.stripZoom > 0 ? clamp(st.stripZoom, 1, STRIP_MAX_ZOOM) : fitZoom();
    return st.sheetView ? Math.max(zoom, wholeSheetZoom()) : zoom;
}

/** A sprite's width in the strip. */
export function stripCellW(): number {
    return tileW() * stripZoom();
}

/** A sprite's height in the strip. */
export function stripCellH(): number {
    return tileH() * stripZoom();
}

/** The sheet filling the sheet view: its sprites (`stripTiles`) and its scrollbar (`stripBar`). */
function viewNode(): DithrUiNode {
    return {
        id: 'strip',
        grow: 1,
        dir: 'row',
        children: [
            { id: 'stripTiles', grow: 1 },
            { id: 'stripBar', w: STRIP_BAR_W },
        ],
    };
}

/** Whether the sheet is wider than the SHEET pane, which then has a bar at its foot. */
function paneOverflows(): boolean {
    return sheetCols() * stripCellW() > sheetRoomW();
}

/**
 * The sheet in the SHEET pane's layout: the same nodes as the view's, with
 * a bar at the foot (`stripBarX`) when the sheet is wider than the pane.
 */
export function sheetNode(): DithrUiNode {
    return {
        id: 'strip',
        basis: 0,
        grow: 1,
        dir: 'col',
        children: [
            {
                dir: 'row',
                basis: 0,
                grow: 1,
                children: [
                    { id: 'stripTiles', basis: 0, grow: 1 },
                    { id: 'stripBar', w: STRIP_BAR_W },
                ],
            },
            { id: 'stripBarX', h: STRIP_BAR_W, hidden: !paneOverflows() },
        ],
    };
}

/** What a tab's layout depends on in the sheet, for its cache key. */
export function sheetPaneKey(): string {
    return `${sheetRoomW()}:${paneOverflows()}`;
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
    const { strip, stripTiles: tiles, stripBar: bar, stripBarX: barX } = shell;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const wheel = mouse.wheel();

    if (modKey() && wheel !== 0 && inRect(strip, mouse.x(), mouse.y())) {
        st.stripZoom = clamp(stripZoom() + (wheel > 0 ? 1 : -1), 1, STRIP_MAX_ZOOM);
    }
    // Folded away it keeps its place, and is asked about still: a press on it may go on
    if (tiles.h > 0) clampScroll(tiles, scroll);
    if (!modKey() && tiles.h > 0) {
        const vis = visible(tiles);
        if (!shift) {
            scroll.y = ui.scroll(`${id}Y`, tiles, scroll.y, {
                size: vis.rows,
                content: sheetRows(),
                step: 1,
                bar,
            }).pos;
        }
        const across: DithrUiScrollOpts = {
            dir: 'row',
            size: vis.cols,
            content: sheetCols(),
            step: 1,
        };
        if (barX && barX.h > 0) across.bar = barX;
        scroll.x = ui.scroll(`${id}X`, tiles, scroll.x, across).pos;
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
    // One folded away is scrolled when it opens
    if (cols <= 0 || shell.stripTiles.h <= 0) return;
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
        gfx.rect(block.x + 1, block.y + 1, right - 1, bottom - 1, kit.theme.back);
    }
    gfx.clip();
}

/** The sheet that `emptyCells` was worked out for, and what it found. */
let emptyFor = '';
let emptyTw = 0;
let emptyTh = 0;
let empty: boolean[] = [];

/**
 * Which sprites of the sheet have nothing drawn, by number. Worked out again
 * only when the sheet's pixels are not those of the last call.
 */
function emptyCells(): boolean[] {
    const hex = gfx.sheetData();
    const tw = tileW();
    const th = tileH();
    if (hex === emptyFor && tw === emptyTw && th === emptyTh) return empty;

    // Two digits a pixel, row after row
    const sheetW = gfx.sheetW();
    const cols = sheetCols();
    const rows = sheetRows();
    const blank = '0'.repeat(2 * tw);
    empty = new Array<boolean>(cols * rows).fill(true);
    for (let row = 0; row < rows; row++) {
        for (let y = row * th; y < (row + 1) * th; y++) {
            for (let col = 0; col < cols; col++) {
                if (!empty[row * cols + col]) continue;
                const at = 2 * (y * sheetW + col * tw);
                if (!hex.startsWith(blank, at)) empty[row * cols + col] = false;
            }
        }
    }
    emptyFor = hex;
    emptyTw = tw;
    emptyTh = th;
    return empty;
}

/** Whether a sprite has nothing drawn, or is past the end of the sheet. */
export function isEmptySprite(spr: number): boolean {
    return emptyCells()[spr] ?? true;
}

/**
 * Faint lines at the left and top of each sprite that has nothing drawn, so
 * that an empty sheet shows where its sprites are. None lies over a drawing.
 */
function drawEmptyGrid(
    sheet: DithrRect,
    scroll: StripScroll,
    shownCols: number,
    shownRows: number,
) {
    const cols = sheetCols();
    const cw = stripCellW();
    const ch = stripCellH();
    const blank = emptyCells();

    for (let row = 0; row < shownRows; row++) {
        for (let col = 0; col < shownCols; col++) {
            if (!blank[(scroll.y + row) * cols + scroll.x + col]) continue;
            const x = sheet.x + col * cw;
            const y = sheet.y + row * ch;
            gfx.line(x, y, x + cw - 1, y, GRIDC);
            gfx.line(x, y, x, y + ch - 1, GRIDC);
        }
    }
}

/** The dither of the cells past the sprites the engine draws: every other pixel. */
const PAST_SHADE = 0x5a5a;

/** The first sprite the engine does not draw, or -1 when it draws every cell of the sheet. */
export function firstNotDrawn(): number {
    const most = sys.limit('maxSprites');
    return most > 0 && sheetCols() * sheetRows() > most ? most : -1;
}

/** Shade, half over, the cells that show of those past the sprites the engine draws. */
function drawPastLimit(
    sheet: DithrRect,
    scroll: StripScroll,
    shownCols: number,
    shownRows: number,
): void {
    const most = firstNotDrawn();
    const cols = sheetCols();
    const cw = stripCellW();
    const ch = stripCellH();

    if (most < 0) return;
    gfx.fillp(PAST_SHADE);
    for (let row = 0; row < shownRows; row++) {
        // The first column of the row that shows past the limit
        const from = Math.max(0, most - ((scroll.y + row) * cols + scroll.x));
        if (from >= shownCols) continue;
        const y = sheet.y + row * ch;
        gfx.rectfill(sheet.x + from * cw, y, sheet.x + sheet.w - 1, y + ch - 1, PANELBG);
    }
    gfx.fillp(0);
}

/** Draw the strip: the part of the sheet it shows, in the content layer, and its scrollbars. */
export function drawStrip(shell: Shell, scroll: StripScroll): void {
    const { strip, stripTiles: tiles, stripBar: bar, stripBarX: barX } = shell;
    const cols = sheetCols();
    const rows = sheetRows();
    const tw = tileW();
    const th = tileH();
    const cw = stripCellW();
    const ch = stripCellH();

    stripHover = null;
    fillRect(strip, PANELBG);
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
    gfx.clip(tiles.x, tiles.y, tiles.w, tiles.h);
    drawEmptyGrid(sheet, scroll, shownCols, shownRows);
    drawPastLimit(sheet, scroll, shownCols, shownRows);
    gfx.clip();

    // The scrollbars, when rows or columns are hidden
    const vis = visible(tiles);
    if (rows > vis.rows && bar.h > 0) {
        const thumbH = Math.max(4, Math.floor((bar.h * vis.rows) / rows));
        const thumbY = bar.y + Math.floor(((bar.h - thumbH) * scroll.y) / (rows - vis.rows));
        gfx.rectfill(bar.x, thumbY, bar.x + bar.w - 1, thumbY + thumbH - 1, SCROLLFG);
    }
    if (barX && barX.h > 0 && cols > vis.cols) {
        const thumbW = Math.max(4, Math.floor((tiles.w * vis.cols) / cols));
        const thumbX =
            barX.x + Math.floor(((tiles.w - thumbW) * scroll.x) / Math.max(1, cols - vis.cols));
        gfx.rectfill(thumbX, barX.y, thumbX + thumbW - 1, barX.y + barX.h - 1, SCROLLFG);
    }
}

/**
 * Outline the sprite under the pointer and show it enlarged, with its number
 * and flags, in a box at the left of the SHEET pane (above the sprite, or
 * below it, in the sheet view). Call it last in a tab's drawing, after
 * drawStrip, and not while a prompt or dialog has the tab: the box lies over
 * the panels there. Nothing shows while a mouse button is down.
 */
export function drawStripHover(shell: Shell, scroll: StripScroll): void {
    const { strip, stripTiles: tiles } = shell;
    const cols = sheetCols();
    if (cols <= 0 || mouse.btn(mouse.LEFT) || mouse.btn(mouse.RIGHT) || mouse.btn(mouse.MIDDLE)) {
        return;
    }
    const cell = ui.cell(tiles, stripCellW(), stripCellH(), {
        firstCol: scroll.x,
        firstRow: scroll.y,
        cols,
        count: cols * sheetRows(),
    });
    if (!cell || cell.col >= cols) return;

    const lit = clipRect(cell, tiles);
    gfx.rect(lit.x, lit.y, lit.x + lit.w - 1, lit.y + lit.h - 1, kit.theme.textDim);

    // The picture at a whole zoom, then the sprite's number and its flags
    const tw = tileW();
    const th = tileH();
    const zoom = Math.max(1, Math.floor(HOVER_PIC / Math.max(tw, th)));
    const number = `#${cell.index}`;
    const flags = kit.wrapText(`Flags: ${flagList(gfx.fget(cell.index), 'none')}`, HOVER_CHARS);
    const most = firstNotDrawn();
    const past =
        most >= 0 && cell.index >= most
            ? kit.wrapText(`Not drawn: the engine draws sprites 0 to ${most - 1}`, HOVER_CHARS)
            : [];
    const lines = [...flags, ...past];
    const textW = Math.max(number.length, ...lines.map((line) => line.length)) * CW;
    const boxW = Math.max(tw * zoom, textW) + 2 * HOVER_PAD + 2;
    const boxH = th * zoom + (1 + lines.length) * CH + 2 * HOVER_PAD + 3;
    const screen = screenRect();
    const top = screen.y + TAB_H + 1;
    const beside = !st.sheetView;
    let boxY = beside
        ? Math.min(cell.y, screen.y + screen.h - FOOT_H - boxH - 1)
        : cell.y - boxH - 2;
    if (boxY < top) boxY = cell.y + cell.h + 2;
    const box = {
        // Centred on the sprite, within the tab area; or beside the pane
        x: clamp(
            beside ? strip.x - size.inner - boxW - 2 : cell.x + Math.floor((cell.w - boxW) / 2),
            screen.x + 1,
            Math.max(screen.x + 1, screen.x + screen.w - boxW - 1),
        ),
        y: boxY,
        w: boxW,
        h: boxH,
    };
    const pic = {
        x: box.x + Math.floor((boxW - tw * zoom) / 2),
        y: box.y + HOVER_PAD + 1,
        w: tw * zoom,
        h: th * zoom,
    };
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    beginContent(pic);
    gfx.sspr(cell.col * tw, cell.row * th, tw, th, pic.x, pic.y, pic.w, pic.h);
    endContent();
    const textX = box.x + HOVER_PAD + 1;
    const textY = pic.y + pic.h + 2;
    gfx.print(number, textX, textY, FG);
    flags.forEach((line, at) => gfx.print(line, textX, textY + (1 + at) * CH, GUTFG));
    past.forEach((line, at) =>
        gfx.print(line, textX, textY + (1 + flags.length + at) * CH, kit.theme.error),
    );
    stripHover = { index: cell.index, box, pic };
}

// ─── The SHEET pane ──────────────────────────────────────────────────────────

/**
 * Draw the SHEET pane of a tab, `note` dim in its title and the stepper of
 * its zoom, whose press is `<id>Zoom`. The sheet itself is drawStrip's.
 * `menu` is the pane's three-dots menu, for a tab that has one: the line
 * picked this frame is given back, or null.
 */
export function drawSheetPane(
    id: string,
    shell: Shell,
    tab: number,
    disabled: boolean,
    note = '',
    menu?: kit.MenuItem[],
): number | null {
    const { sheetPane } = shell;
    const column: Column = { tab, side: 'right' };
    const menuW = menu ? size.ctrl + size.gap : 0;
    const at = titleRight(sheetPane, kit.stepperW(1), foldW(column) + menuW);
    const labelW = kit.textW('Zoom') + size.gap;
    const noteX = sheetPane.x + size.inner + kit.textW('SHEET') + size.inner;

    const { picked } = columnPane(id, sheetPane, 'SHEET', column, { disabled, menu });
    kit.label({ x: noteX, y: sheetPane.y, w: at.x - labelW - noteX, h: size.title }, note, {
        kind: 'dim',
    });
    kit.label({ x: at.x - labelW, y: at.y, w: labelW, h: at.h }, 'Zoom', { kind: 'dim' });
    const zoom = kit.stepper(`${id}Zoom`, at, stripZoom(), {
        min: 1,
        max: STRIP_MAX_ZOOM,
        name: 'Zoom of the sheet',
        disabled,
    });
    if (zoom.changed) st.stripZoom = zoom.value;
    return picked;
}

// ─── The sheet view ──────────────────────────────────────────────────────────

/** Where the sheet view has scrolled to. */
export const viewScroll: StripScroll = { x: 0, y: 0 };

/** Is the sheet view open? */
export function sheetViewOpen(): boolean {
    return st.sheetView;
}

/** The sheet view's layout: the tab bar (`tabs`), the strip filling the tab, and the `footer`. */
export function sheetViewShell(): Shell {
    return tabLayout('sheetView', () => viewNode());
}

/**
 * Open the sheet view, scrolled to show the block of `w` by `h` sprites at
 * `index`, which is the one chosen now.
 */
export function openSheetView(index: number, w = 1, h = 1): void {
    st.sheetView = true;
    viewScroll.x = 0;
    viewScroll.y = 0;
    showInStrip(sheetViewShell(), viewScroll, index, w, h);
    status('Tab or Esc closes the sheet');
}

/** Close the sheet view. */
export function closeSheetView(): void {
    st.sheetView = false;
}
