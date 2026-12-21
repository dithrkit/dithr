// ─── A map's rooms ───────────────────────────────────────────────────────────
//
// A map can have a room size, in tiles: the part of it that the game shows at
// once, say. It is kept in the map's file, where the game reads it, and is set
// in MAP SETTINGS. The guides show where each room ends, on the map and on the
// minimap. They restrict nothing. Rooms are counted from 0, across and down.

import { UI_DARK_GREEN } from './config.js';
import { clamp } from './helpers.js';
import { shownTile } from './map_layout.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The fewest pixels between two lines of the minimap: with less, they are left out. */
const MINI_GAP = 4;

/** The size of a room of the map shown, whose guides are on; null when there are none to show. */
export function roomsShown(): { w: number; h: number } | null {
    if (!st.mapRooms) return null;
    const room = dev.roomSize();
    return room.w > 0 ? room : null;
}

/** Where the pointer is, for the status bar: the tile, after its room on a map with rooms. */
export function whereText(): string {
    const x = st.mapHoverX;
    const y = st.mapHoverY;
    const { w, h } = dev.roomSize();
    if (x >= map.width() || y >= map.height()) return 'outside the map';
    if (x < 0) return '';
    const tile = `tile ${x},${y}`;
    return w > 0 ? `room ${Math.floor(x / w)},${Math.floor(y / h)} · ${tile}` : tile;
}

/** How many rooms go into a map: whole ones, or null when the last of them would be cut. */
export function roomsIn(
    size: { w: number; h: number },
    room: { w: number; h: number },
): { cols: number; rows: number } | null {
    if (size.w % room.w !== 0 || size.h % room.h !== 0) return null;
    return { cols: size.w / room.w, rows: size.h / room.h };
}

/** Draw the guides over the map in `view`: a line where a room ends, and each room's number. */
export function drawGuides(view: DithrRect): void {
    const room = roomsShown();
    if (!room) return;
    const { w: tsw, h: tsh } = shownTile(view);
    const left = view.x - st.mapCamX * tsw;
    const top = view.y - st.mapCamY * tsh;
    const endX = Math.min(view.x + view.w, left + map.width() * tsw) - 1;
    const endY = Math.min(view.y + view.h, top + map.height() * tsh) - 1;
    const firstCol = Math.floor(st.mapCamX / room.w);
    const firstRow = Math.floor(st.mapCamY / room.h);
    const stepX = room.w * tsw;
    const stepY = room.h * tsh;

    for (let col = Math.max(1, firstCol); left + col * stepX < endX; col++) {
        const x = left + col * stepX;
        if (x >= view.x) gfx.line(x, view.y, x, endY, kit.theme.good);
    }
    for (let row = Math.max(1, firstRow); top + row * stepY < endY; row++) {
        const y = top + row * stepY;
        if (y >= view.y) gfx.line(view.x, y, endX, y, kit.theme.good);
    }

    // The numbers, in the corners that show, where a room has room for the longest of them
    const lastCol = Math.ceil(map.width() / room.w) - 1;
    const lastRow = Math.ceil(map.height() / room.h) - 1;
    const longest = kit.textW(`ROOM ${lastCol},${lastRow}`) + 4;
    if (stepX < longest + 2 * kit.size.pad || stepY < 2 * kit.size.line) return;
    for (let row = firstRow; top + row * stepY < endY; row++) {
        for (let col = firstCol; left + col * stepX < endX; col++) {
            const text = `ROOM ${col},${row}`;
            const box = {
                x: left + col * stepX + 2,
                y: top + row * stepY + 2,
                w: kit.textW(text) + 4,
                h: kit.size.line,
            };
            if (box.x < view.x || box.y < view.y) continue;
            kit.fill(box, kit.theme.back);
            kit.label({ ...box, x: box.x + 2 }, text, { col: kit.theme.good, cut: false });
        }
    }
}

/** Draw the rooms on the minimap, and an edge round the one that has the tile `x`, `y`. */
export function drawMiniRooms(minimap: DithrRect, x: number, y: number): void {
    const room = roomsShown();
    if (!room) return;
    const mw = map.width();
    const mh = map.height();
    const atX = (tile: number) => minimap.x + Math.floor((Math.min(tile, mw) / mw) * minimap.w);
    const atY = (tile: number) => minimap.y + Math.floor((Math.min(tile, mh) / mh) * minimap.h);

    if ((room.w / mw) * minimap.w >= MINI_GAP) {
        for (let tile = room.w; tile < mw; tile += room.w) {
            kit.fill({ x: atX(tile), y: minimap.y, w: 1, h: minimap.h }, UI_DARK_GREEN);
        }
    }
    if ((room.h / mh) * minimap.h >= MINI_GAP) {
        for (let tile = room.h; tile < mh; tile += room.h) {
            kit.fill({ x: minimap.x, y: atY(tile), w: minimap.w, h: 1 }, UI_DARK_GREEN);
        }
    }
    const col = Math.floor(clamp(x, 0, mw - 1) / room.w);
    const row = Math.floor(clamp(y, 0, mh - 1) / room.h);
    const left = atX(col * room.w);
    const top = atY(row * room.h);
    // The line at its right and the one under it are its own too
    const right = Math.min(atX((col + 1) * room.w) + 1, minimap.x + minimap.w);
    const bottom = Math.min(atY((row + 1) * room.h) + 1, minimap.y + minimap.h);
    kit.edge({ x: left, y: top, w: right - left, h: bottom - top }, kit.theme.good);
}
