// ─── What the map is painted with ────────────────────────────────────────────
//
// The tools, the tile or stamp chosen, and those painted with last. A map
// holds a sprite's number plus one, so that 0 is no tile.

import { MAP_RECENT_MAX } from './config.js';
import { clamp, tileH, tileW } from './helpers.js';
import { sheetCols as stripCols, sheetRows as stripRows } from './sheet_strip.js';
import { st } from './state.js';

/** The tools, as st.mapTool numbers them. */
export const TOOL_PEN = 0;
export const TOOL_ERA = 1;
export const TOOL_FILL = 2;
export const TOOL_RECT = 3;
export const TOOL_SEL = 4;
export const TOOL_OBJ = 5;

/**
 * What a button paints: a tile or a stamp, a block of tiles. It is one of the
 * sheet, `tile` being the sprite at its top left, or else `cells` holds what it
 * has of the map, row by row, 0 being no tile and left as it is.
 */
export interface Brush {
    tile: number;
    w: number;
    h: number;
    cells?: number[];
}

/** The tile or stamp chosen on the sheet. */
export function chosenTile(): Brush {
    const stamp = st.mapStampRect;
    if (!stamp) return { tile: st.mapTile, w: 1, h: 1 };
    return { tile: st.mapTile, w: stamp.x1 - stamp.x0 + 1, h: stamp.y1 - stamp.y0 + 1 };
}

/** What a button paints, or null when it erases. */
export function brushOf(right: boolean): Brush | null {
    if (right) return st.mapRight;
    return st.mapLeft === 'sheet' ? chosenTile() : st.mapLeft;
}

/** Give a button something to paint, or null to erase. */
export function setBrush(right: boolean, brush: Brush | null): void {
    if (right) st.mapRight = brush;
    else if (brush && !brush.cells) chooseOnSheet(brush);
    else st.mapLeft = brush;
}

/** Swap what the two buttons paint. */
export function swapBrushes(): void {
    const left = brushOf(false);
    setBrush(false, st.mapRight);
    st.mapRight = left;
}

/** What the press that goes on paints; undefined when none does. */
let inHand: Brush | null | undefined;

/** A press began, or ended with undefined. */
export function takeBrush(brush: Brush | null | undefined): void {
    inHand = brush;
}

/** What the press that goes on paints, or the next one of the left button would. */
export function brushInHand(): Brush | null {
    return inHand === undefined ? brushOf(false) : inHand;
}

/** The map's tile at a place of a brush: 0 where it has none, or is not on the sheet. */
export function brushCell(brush: Brush, col: number, row: number): number {
    if (brush.cells) return brush.cells[row * brush.w + col] ?? 0;
    const sprite = brush.tile + stampIndex(col, row);
    return sprite < sheetTileCount() ? sprToTile(sprite) : 0;
}

/** The one tile that a brush fills with; 0 erases. */
export function brushTile(brush: Brush | null): number {
    if (!brush) return 0;
    return brush.cells ? (brush.cells.find((cell) => cell > 0) ?? 0) : sprToTile(brush.tile);
}

/**
 * The block of the map from a tile to another as something to paint: null when
 * it has no tile. One that is a block of the sheet as it is there is that.
 */
export function pickBrush(x: number, y: number, w: number, h: number): Brush | null {
    const cells: number[] = [];
    for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) cells.push(map.get(x + col, y + row, st.mapLayer));
    }
    if (cells.every((cell) => cell <= 0)) return null;
    const onSheet = { tile: tileToSpr(cells[0]), w, h };
    const fits = onSheet.tile >= 0 && (onSheet.tile % stripCols()) + w <= stripCols();
    if (fits && cells.every((cell, at) => cell === brushCell(onSheet, at % w, Math.floor(at / w))))
        return onSheet;
    return { tile: tileToSpr(cells.find((cell) => cell > 0) ?? 0), w, h, cells };
}

export function sameTile(one: Brush, two: Brush | null): boolean {
    if (!two || one.cells || two.cells) return false;
    return one.tile === two.tile && one.w === two.w && one.h === two.h;
}

/** A tile or stamp of the sheet was painted with: it is the first of the recent ones. */
export function noteRecent(now: Brush): void {
    if (st.mapRecent.length > 0 && sameTile(st.mapRecent[0], now)) return;
    st.mapRecent = [now, ...st.mapRecent.filter((used) => !sameTile(used, now))].slice(
        0,
        MAP_RECENT_MAX,
    );
}

/** The recent tiles and stamps that are on the sheet as it is now. */
export function recentTiles(): Brush[] {
    const cols = stripCols();
    const rows = stripRows();
    return st.mapRecent.filter(
        (used) =>
            (used.tile % cols) + used.w <= cols && Math.floor(used.tile / cols) + used.h <= rows,
    );
}

/** Choose a tile or stamp on the sheet: the left button paints it. */
function chooseOnSheet(used: Brush): void {
    const cols = stripCols();
    const col = used.tile % cols;
    const row = Math.floor(used.tile / cols);
    st.mapLeft = 'sheet';
    st.mapTile = used.tile;
    st.mapStampRect =
        used.w > 1 || used.h > 1
            ? { x0: col, y0: row, x1: col + used.w - 1, y1: row + used.h - 1 }
            : null;
}

/** Choose a block of tiles `w` by `h` from the one chosen on, as much of it as is on the sheet. */
export function chooseSize(w: number, h: number): void {
    const cols = stripCols();
    const { tile } = chosenTile();
    chooseOnSheet({
        tile,
        w: clamp(w, 1, Math.max(1, cols - (tile % cols))),
        h: clamp(h, 1, Math.max(1, stripRows() - Math.floor(tile / cols))),
    });
}

/** Number of tiles on the sprite sheet. */
export function sheetTileCount() {
    return Math.floor(gfx.sheetW() / tileW()) * Math.floor(gfx.sheetH() / tileH());
}

/** The sprite at a column and row of the sheet, which the stamp rectangle is in. */
export function stampIndex(col: number, row: number): number {
    return row * stripCols() + col;
}

/** Convert 0-based sprite index to 1-based map tile ID. */
export function sprToTile(sprIdx: number) {
    return sprIdx + 1;
}

/** Convert 1-based map tile ID to 0-based sprite index (-1 if empty). */
export function tileToSpr(tileId: number) {
    return tileId > 0 ? tileId - 1 : -1;
}

/** Return the auto-tile group base for a sprite index, or -1 if not in any group. */
export function getAutoGroup(sprIdx: number) {
    for (let i = 0; i < st.mapAutoGroups.length; i++) {
        const base = st.mapAutoGroups[i];
        if (sprIdx >= base && sprIdx < base + 16) return base;
    }
    return -1;
}
