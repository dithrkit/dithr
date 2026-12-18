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

/** A tile or stamp painted with: its top-left tile and its size in tiles. */
export type RecentTile = (typeof st.mapRecent)[number];

/** The tile or stamp chosen now. */
export function chosenTile(): RecentTile {
    const stamp = st.mapStampRect;
    if (!stamp) return { tile: st.mapTile, w: 1, h: 1 };
    return { tile: st.mapTile, w: stamp.x1 - stamp.x0 + 1, h: stamp.y1 - stamp.y0 + 1 };
}

export function sameTile(one: RecentTile, two: RecentTile): boolean {
    return one.tile === two.tile && one.w === two.w && one.h === two.h;
}

/** The tile or stamp chosen was painted with: it is the first of the recent ones. */
export function noteRecent(): void {
    const now = chosenTile();
    if (st.mapRecent.length > 0 && sameTile(st.mapRecent[0], now)) return;
    st.mapRecent = [now, ...st.mapRecent.filter((used) => !sameTile(used, now))].slice(
        0,
        MAP_RECENT_MAX,
    );
}

/** The recent tiles and stamps that are on the sheet as it is now. */
export function recentTiles(): RecentTile[] {
    const cols = stripCols();
    const rows = stripRows();
    return st.mapRecent.filter(
        (used) =>
            (used.tile % cols) + used.w <= cols && Math.floor(used.tile / cols) + used.h <= rows,
    );
}

/** Choose a recent tile or stamp again. */
export function chooseRecent(used: RecentTile): void {
    const cols = stripCols();
    const col = used.tile % cols;
    const row = Math.floor(used.tile / cols);
    st.mapTile = used.tile;
    st.mapStampAnchor = null;
    st.mapStampRect =
        used.w > 1 || used.h > 1
            ? { x0: col, y0: row, x1: col + used.w - 1, y1: row + used.h - 1 }
            : null;
}

/** Choose a block of tiles `w` by `h` from the one chosen on, as much of it as is on the sheet. */
export function chooseSize(w: number, h: number): void {
    const cols = stripCols();
    const { tile } = chosenTile();
    chooseRecent({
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
