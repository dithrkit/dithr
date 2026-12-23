// ─── The view of the map ─────────────────────────────────────────────────────
//
// The map at a zoom, scrolled by whole tiles: where its tiles
// are on the screen, how far it scrolls, and what is drawn over it. It scrolls
// past the map's right and lower edges by half a view, so that the last tiles
// are not under the minimap. Past the edge, which is marked, is no map.

import { CW, FG, GRIDC } from './config.js';
import { clamp, tileH, tileW } from './helpers.js';
import { beginContent, endContent, inRect } from './layout.js';
import type { Shell } from './layout.js';
import { lastEditOf } from './live.js';
import { isLayerVisible, isObjectLayer } from './map_history.js';
import { drawFlagMarks, flagLine } from './map_flags.js';
import { fitTile, flagRoom, mapShell, shownTile, zoomRungs, zoomTile } from './map_layout.js';
import { drawGuides, drawMiniRooms, roomsShown } from './map_rooms.js';
import { TOOL_PEN, brushCell, brushInHand, tileToSpr } from './map_tiles.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Whether a press that began on the view goes on: it then goes on under what lies over it. */
let holding = false;

/** Note whether a press that began on the view is held. */
export function holdView(held: boolean): void {
    holding = held;
}

/**
 * Whether the view has the pointer: it is on the view and not on the zoom or
 * the minimap that lie over it, or a press that began on the view goes on.
 */
export function viewHasPointer(): boolean {
    const shell = mapShell();
    const { view, zoomBox, miniPane } = shell;
    const mx = mouse.x();
    const my = mouse.y();
    if (!inRect(view, mx, my)) return false;
    if (holding) return true;
    if (inRect(flagLine(view, flagRoom(shell)), mx, my)) return false;
    return !inRect(zoomBox, mx, my) && !inRect(miniPane, mx, my);
}

/** A tile's width on screen, at the zoom of the map view. */
export function tileSizeW() {
    return shownTile(mapShell().view).w;
}

/** A tile's height on screen, at the zoom of the map view. */
export function tileSizeH() {
    return shownTile(mapShell().view).h;
}

/** How many times its own size a tile is on screen: a zoom's, or the fit's. */
export function mapScale(): number {
    return tileSizeW() / tileW();
}

/** Whether the whole map can show at once, with a tile of a pixel or more. */
export function canFit(): boolean {
    return fitTile(mapShell().view) !== null;
}

/** The sheet position of a sprite. */
interface TileSrc {
    x: number;
    y: number;
}

/**
 * The cache of sheet positions by sprite index, for drawTiles, which looks one up per tile drawn.
 * It is kept between frames and cleared when the sheet's shape changes.
 */
let srcKey = '';
let srcTable: TileSrc[] = [];

/** The cache of sheet positions for a sheet of `sheetCols` tiles a row, `tw` by `th` pixels each. */
function tileSrcTable(sheetCols: number, tw: number, th: number): TileSrc[] {
    const key = `${sheetCols},${tw},${th}`;
    if (key !== srcKey) {
        srcKey = key;
        srcTable = [];
    }
    return srcTable;
}

/**
 * The tile under the pointer, or null outside the viewport. It can be a tile
 * past the edge of the map.
 */
export function tileUnderPointer() {
    const tsw = tileSizeW();
    const tsh = tileSizeH();
    const { view } = mapShell();
    if (!viewHasPointer()) return null;
    const at = ui.cell(view, tsw, tsh, {
        firstCol: st.mapCamX,
        firstRow: st.mapCamY,
        // every column that shows, the one cut off by the right edge included
        cols: st.mapCamX + Math.ceil(view.w / tsw),
    });

    return at ? { x: at.col, y: at.row } : null;
}

/** Whole tiles that show across and down the view. */
export function viewTiles(): { cols: number; rows: number } {
    const { view } = mapShell();
    return {
        cols: Math.max(1, Math.floor(view.w / tileSizeW())),
        rows: Math.max(1, Math.floor(view.h / tileSizeH())),
    };
}

/** The furthest the view scrolls, in tiles: the map then ends in the middle of it. */
export function maxCam(): { x: number; y: number } {
    const { cols, rows } = viewTiles();
    return {
        x: Math.max(0, map.width() - Math.ceil(cols / 2)),
        y: Math.max(0, map.height() - Math.ceil(rows / 2)),
    };
}

/** Keep the view within how far it scrolls. */
export function clampCam() {
    const most = maxCam();
    st.mapCamX = clamp(st.mapCamX, 0, most.x);
    st.mapCamY = clamp(st.mapCamY, 0, most.y);
}

/** The zoom the view steps to that is nearest `to`. */
export function nearestZoom(to: number): number {
    let best = 1;
    for (const zoom of zoomRungs()) {
        if (Math.abs(zoom - to) < Math.abs(best - to)) best = zoom;
    }
    return best;
}

/**
 * Zoom the view to the step nearest `to`; the tile at `pivotX`, `pivotY` on the
 * screen stays there, as near as whole tiles do.
 */
export function zoomMap(to: number, pivotX: number, pivotY: number): void {
    const { view } = mapShell();
    const next = nearestZoom(to);
    const left = Math.floor((pivotX - view.x) / tileSizeW());
    const top = Math.floor((pivotY - view.y) / tileSizeH());

    if (next === st.mapZoom && !st.mapFit) return;
    st.mapZoom = next;
    st.mapFit = false;
    st.mapCamX += left - Math.floor((pivotX - view.x) / tileSizeW());
    st.mapCamY += top - Math.floor((pivotY - view.y) / tileSizeH());
    clampCam();
}

/** Zoom the view about its middle. */
export function zoomMiddle(to: number): void {
    const { view } = mapShell();
    zoomMap(to, view.x + (view.w >> 1), view.y + (view.h >> 1));
}

/** Show the whole map, at the largest tile that lets it; nothing when it cannot all show. */
export function fitMap(): void {
    if (!canFit()) return;
    st.mapFit = true;
    st.mapCamX = 0;
    st.mapCamY = 0;
}

/** A place the zoom can be: one of its steps, or the one that fits the map. */
export interface ZoomRung {
    fit: boolean;
    zoom: number;
}

/**
 * Where the zoom is after `steps` steps in (above 0) or out. The steps are
 * those of zoomRungs, with the fit among them where it lies: a fit with the
 * tile of a step is that step. At an end it stays.
 */
export function zoomAfter(steps: number): ZoomRung {
    const fit = fitTile(mapShell().view);
    const places: ZoomRung[] = zoomRungs().map((zoom) => ({ fit: false, zoom }));
    const wideOf = (place: ZoomRung): number => (place.fit && fit ? fit.w : zoomTile(place.zoom).w);
    if (fit && !places.some((place) => wideOf(place) === fit.w)) {
        places.push({ fit: true, zoom: st.mapZoom });
        places.sort((one, two) => wideOf(one) - wideOf(two));
    }
    const out = steps < 0;
    let now = tileSizeW();
    let place: ZoomRung = { fit: st.mapFit, zoom: st.mapZoom };

    for (let left = Math.abs(steps); left > 0; left--) {
        const next = out
            ? places.filter((one) => wideOf(one) < now).pop()
            : places.find((one) => wideOf(one) > now);
        if (!next) break;
        place = next;
        now = wideOf(next);
    }
    return place;
}

/** How many times its own size a tile is at a place of the zoom. */
export function scaleAt(place: ZoomRung): number {
    const fit = place.fit ? fitTile(mapShell().view) : null;
    return (fit ?? zoomTile(place.zoom)).w / tileW();
}

/** Step the zoom in or out, about a place on the screen or the middle of the view. */
export function stepZoom(steps: number, pivotX?: number, pivotY?: number): void {
    const { view } = mapShell();
    const to = zoomAfter(steps);

    if (to.fit) fitMap();
    else if (to.zoom !== st.mapZoom || st.mapFit) {
        zoomMap(to.zoom, pivotX ?? view.x + (view.w >> 1), pivotY ?? view.y + (view.h >> 1));
    }
}

/** How long the mark of a cell lasts, in frames, and how long one blink of it is. */
const MARK_FRAMES = 180;
const MARK_BLINK = 30;

/** The cell that is marked: on the map and the layer shown when it was. */
let marked: { map: string; layer: number; x: number; y: number; at: number } | null = null;

/**
 * Show a cell of the map: in the middle of the view, with a mark around it
 * that blinks for a few seconds. For what leads to a cell from elsewhere.
 */
export function showCell(x: number, y: number): void {
    const { cols, rows } = viewTiles();

    st.mapCamX = x - (cols >> 1);
    st.mapCamY = y - (rows >> 1);
    clampCam();
    marked = { map: map.current(), layer: st.mapLayer, x, y, at: sys.frame() };
}

/** The mark while it lasts and its map and layer are the ones shown, or null. */
function markShown(): typeof marked {
    if (!marked || marked.map !== map.current() || marked.layer !== st.mapLayer) return null;
    const since = sys.frame() - marked.at;
    return since >= 0 && since < MARK_FRAMES ? marked : null;
}

/** The cell that is marked now, or null: for the tests. */
export function markedCell(): { x: number; y: number } | null {
    const mark = markShown();
    return mark ? { x: mark.x, y: mark.y } : null;
}

/** Scroll the view so that the place at `px`, `py` of the minimap is in its middle. */
export function goToMini(px: number, py: number): void {
    const { minimap } = mapShell();
    const { cols, rows } = viewTiles();
    st.mapCamX = Math.floor(((px - minimap.x) / minimap.w) * map.width() - cols / 2);
    st.mapCamY = Math.floor(((py - minimap.y) / minimap.h) * map.height() - rows / 2);
    clampCam();
}

/** The corner of the room last gone to, and where the view was then: at the map's edge it is not in the middle. */
let goneTo = { x: 0, y: 0, camX: -1, camY: -1 };

/** The tile whose room the minimap marks: of the room gone to while the view stays there, or in the middle. */
function roomTile(): { x: number; y: number } {
    if (goneTo.camX === st.mapCamX && goneTo.camY === st.mapCamY) return goneTo;
    const { cols, rows } = viewTiles();
    return { x: st.mapCamX + (cols >> 1), y: st.mapCamY + (rows >> 1) };
}

/** Show the room at `px`, `py` of the minimap: in the middle of the view, or from its corner when it is larger. */
export function goToRoom(px: number, py: number): void {
    const room = roomsShown();
    if (!room) return;
    const { minimap } = mapShell();
    const { cols, rows } = viewTiles();
    const tileX = clamp(((px - minimap.x) / minimap.w) * map.width(), 0, map.width() - 1);
    const tileY = clamp(((py - minimap.y) / minimap.h) * map.height(), 0, map.height() - 1);
    const left = Math.floor(tileX / room.w) * room.w;
    const top = Math.floor(tileY / room.h) * room.h;
    st.mapCamX = left - Math.max(0, (cols - room.w) >> 1);
    st.mapCamY = top - Math.max(0, (rows - room.h) >> 1);
    clampCam();
    goneTo = { x: left, y: top, camX: st.mapCamX, camY: st.mapCamY };
}

/** A pan in progress: the drag distance it began at and the tiles it has moved the camera by. */
interface PanDrag {
    fromX: number;
    fromY: number;
    tilesX: number;
    tilesY: number;
}

export const midPan: PanDrag = { fromX: 0, fromY: 0, tilesX: 0, tilesY: 0 };
export const spacePan: PanDrag = { fromX: 0, fromY: 0, tilesX: 0, tilesY: 0 };

/**
 * Move the camera by a drag. The tiles are worked out from the whole drag
 * distance and only the difference to last frame is applied, so a slow drag
 * is not rounded away and the keys and the wheel still work while dragging.
 */
export function panByDrag(
    pan: PanDrag,
    dragX: number,
    dragY: number,
    tsw: number,
    tsh: number,
    begin: boolean,
) {
    if (begin) {
        pan.fromX = dragX;
        pan.fromY = dragY;
        pan.tilesX = 0;
        pan.tilesY = 0;
    }
    const tilesX = Math.round((dragX - pan.fromX) / tsw);
    const tilesY = Math.round((dragY - pan.fromY) / tsh);
    st.mapCamX -= tilesX - pan.tilesX;
    st.mapCamY -= tilesY - pan.tilesY;
    pan.tilesX = tilesX;
    pan.tilesY = tilesY;
    clampCam();
}

/** The colour each tile has on the minimap, by its number on the map; made again with the sheet. */
let miniInks: number[] = [];
let inkKey = '';

/** The colour most of a tile's pixels have, leaving out the ones seen through. */
function tileInk(tile: number): number {
    const known = miniInks[tile];
    if (known !== undefined) return known;
    const tw = tileW();
    const th = tileH();
    const cols = Math.max(1, Math.floor(gfx.sheetW() / tw));
    const left = ((tile - 1) % cols) * tw;
    const top = Math.floor((tile - 1) / cols) * th;
    const counts = new Map<number, number>();
    let ink = 0;
    let most = 0;
    for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
            const col = gfx.sget(left + x, top + y);
            const count = (counts.get(col) ?? 0) + 1;
            counts.set(col, count);
            if (col !== 0 && count > most) {
                most = count;
                ink = col;
            }
        }
    }
    miniInks[tile] = ink;
    return ink;
}

/** The minimap's pixels as runs [x, y, length, colour], and what they were made from. */
/** The layer the minimap shows: the one chosen, or for an object layer the tiles under it. */
function miniLayer(): number {
    if (!isObjectLayer(st.mapLayer)) return st.mapLayer;
    const tiles = map
        .layers()
        .map((_, idx) => idx)
        .filter((idx) => !isObjectLayer(idx));
    return tiles.filter((idx) => idx < st.mapLayer).pop() ?? tiles[0] ?? st.mapLayer;
}

let miniRuns: number[][] = [];
let miniKey = '';

function minimapRuns(mmW: number, mmH: number, mw: number, mh: number): number[][] {
    const layer = miniLayer();
    const sheet = `${lastEditOf('sheet')}:${gfx.sheetW()}x${gfx.sheetH()}`;
    const key = `${sheet}:${lastEditOf('map')}:${map.current()}:${layer}:${mmW}x${mmH}:${mw}x${mh}`;
    if (key === miniKey) return miniRuns;
    miniKey = key;
    if (sheet !== inkKey) {
        inkKey = sheet;
        miniInks = [];
    }
    miniRuns = [];
    for (let py = 0; py < mmH; py++) {
        const ty = Math.floor((py / mmH) * mh);
        let from = 0;
        let ink = 0;
        for (let px = 0; px <= mmW; px++) {
            const tile = px < mmW ? map.get(Math.floor((px / mmW) * mw), ty, layer) : 0;
            const next = tile > 0 ? tileInk(tile) : 0;
            if (next === ink) continue;
            if (ink > 0) miniRuns.push([from, py, px - from, ink]);
            from = px;
            ink = next;
        }
    }
    return miniRuns;
}

/** The smallest tile, in pixels either way, that the grid and the flags are drawn on. */
const DETAIL_PX = 4;

/** The stripes past the map's edge. */
const STRIPES = 0x8421;

/** Draw what is past the map's right and lower edges, and the line along them. */
function drawOutside(view: DithrRect): void {
    const right = view.x + (map.width() - st.mapCamX) * tileSizeW();
    const bottom = view.y + (map.height() - st.mapCamY) * tileSizeH();
    const endX = view.x + view.w;
    const endY = view.y + view.h;
    const stripe = (x: number, y: number, toX: number, toY: number) => {
        if (toX <= x || toY <= y) return;
        const rect = { x, y, w: toX - x, h: toY - y };
        kit.fill(rect, kit.theme.back);
        gfx.fillp(STRIPES);
        kit.fill(rect, kit.theme.raised);
        gfx.fillp(0);
    };

    stripe(Math.max(view.x, right), view.y, endX, endY);
    stripe(view.x, Math.max(view.y, bottom), Math.min(right, endX), endY);
    if (right < endX) gfx.line(right, view.y, right, Math.min(bottom, endY - 1), kit.theme.focus);
    if (bottom < endY) gfx.line(view.x, bottom, Math.min(right, endX - 1), bottom, kit.theme.focus);
}

/** Draw the map in the view, and over it what is chosen, dragged and pointed at. */
export function drawMapView(shell: Shell): void {
    const mw = map.width();
    const mh = map.height();
    const layers = map.layers();
    const sw = gfx.sheetW();
    const sheetCols = sw > 0 ? Math.floor(sw / tileW()) : 0;
    const tsw = tileSizeW();
    const tsh = tileSizeH();
    const { view } = shell;
    const visCols = Math.ceil(view.w / tsw) + 1;
    const visRows = Math.ceil(view.h / tsh) + 1;
    const tw = tileW();
    const th = tileH();
    const zoomed1 = tsw === tw && tsh === th;
    // Below zoom 1 the engine shrinks the tiles of a layer in one call
    const shrunk = tsw < tw || tsh < th;
    // The grid and the flags are left out where a tile is too small to see them on
    const detail = tsw >= DETAIL_PX && tsh >= DETAIL_PX;
    // An object is drawn at least this large, or as large as a tile where tiles are smaller
    const boxLeast = Math.min(DETAIL_PX, tsw, tsh);
    const srcs = tileSrcTable(sheetCols, tw, th);

    // ── Map viewport: tiles in the content layer ──
    // map.draw cuts tiles of the cart's tile size from the sheet and spaces the cells by it
    const drawTiles = (li: number) => {
        // At one pixel to a pixel the engine draws the whole layer in one call
        if (zoomed1 && sheetCols > 0) {
            map.draw(st.mapCamX, st.mapCamY, view.x, view.y, visCols, visRows, li);
            return;
        }
        if (shrunk) {
            dev.drawMapSmall(
                li,
                st.mapCamX,
                st.mapCamY,
                view.x,
                view.y,
                visCols,
                visRows,
                tsw,
                tsh,
            );
            return;
        }
        // The sheet position of a tile comes from a table, and the screen position of a column
        // or row from the loop, so that a tile costs its map.get and its gfx.sspr and little else
        const camX = st.mapCamX;
        const camY = st.mapCamY;
        const cols = Math.min(visCols, mw - camX);
        const rows = Math.min(visRows, mh - camY);
        for (let r = 0; r < rows; r++) {
            const dy = view.y + r * tsh;
            for (let c = 0; c < cols; c++) {
                const tile = map.get(camX + c, camY + r, li);
                if (tile > 0 && sheetCols > 0) {
                    let src = srcs[tile - 1];
                    if (src === undefined) {
                        const spr = tile - 1;
                        src = { x: (spr % sheetCols) * tw, y: Math.floor(spr / sheetCols) * th };
                        srcs[spr] = src;
                    }
                    gfx.sspr(src.x, src.y, tw, th, view.x + c * tsw, dy, tsw, tsh);
                }
            }
        }
    };
    beginContent(view);
    // Other layers bottom to top, hidden in ghost mode; then the active layer
    if (!st.mapGhostLayers) {
        for (let li = 0; li < layers.length; li++) {
            if (li === st.mapLayer || !isLayerVisible(li) || isObjectLayer(li)) continue;
            drawTiles(li);
        }
    }
    if (isLayerVisible(st.mapLayer) && !isObjectLayer(st.mapLayer)) drawTiles(st.mapLayer);

    // Floating selection
    if (st.mapSelFloat && sheetCols > 0) {
        const f = st.mapSelFloat;
        for (let dy = 0; dy < f.h; dy++) {
            for (let dx = 0; dx < f.w; dx++) {
                const t = f.tiles[dy * f.w + dx];
                if (t > 0) {
                    const spr = tileToSpr(t);
                    const srcX = (spr % sheetCols) * tw;
                    const srcY = Math.floor(spr / sheetCols) * th;
                    const px = view.x + (f.x + dx - st.mapCamX) * tsw;
                    const py = view.y + (f.y + dy - st.mapCamY) * tsh;
                    gfx.sspr(srcX, srcY, tw, th, px, py, tsw, tsh);
                }
            }
        }
    }

    // What the next press paints, under the pointer
    const brush = st.mapTool === TOOL_PEN && !st.mapPickFrom ? brushInHand() : null;
    if (brush && st.mapHoverX >= 0 && sheetCols > 0 && !st.mapSelFloat) {
        const hx = view.x + (st.mapHoverX - st.mapCamX) * tsw;
        const hy = view.y + (st.mapHoverY - st.mapCamY) * tsh;
        for (let dy = 0; dy < brush.h; dy++) {
            for (let dx = 0; dx < brush.w; dx++) {
                const spr = tileToSpr(brushCell(brush, dx, dy));
                if (spr < 0) continue;
                const srcX = (spr % sheetCols) * tw;
                const srcY = Math.floor(spr / sheetCols) * th;
                gfx.sspr(srcX, srcY, tw, th, hx + dx * tsw, hy + dy * tsh, tsw, tsh);
            }
        }
    }
    endContent();

    // ── Map viewport: marks over the tiles ──
    gfx.clip(view.x, view.y, view.w, view.h);
    drawOutside(view);

    // Grid overlay, as far as the map goes: under every mark, whose edges lie on its lines
    if (st.mapGridOn && detail) {
        const cols = Math.min(visCols, mw - st.mapCamX);
        const rows = Math.min(visRows, mh - st.mapCamY);
        for (let c = 0; c < cols; c++) {
            const x = view.x + c * tsw;
            gfx.line(x, view.y, x, view.y + rows * tsh - 1, GRIDC);
        }
        for (let r = 0; r < rows; r++) {
            const y = view.y + r * tsh;
            gfx.line(view.x, y, view.x + cols * tsw - 1, y, GRIDC);
        }
    }

    // The flags of the tiles that are drawn
    if (st.mapFlags && detail) {
        const drawn: number[] = [];
        for (let li = 0; li < layers.length; li++) {
            if (!isLayerVisible(li) || isObjectLayer(li)) continue;
            if (li === st.mapLayer || !st.mapGhostLayers) drawn.push(li);
        }
        const cols = Math.min(visCols, mw - st.mapCamX);
        const rows = Math.min(visRows, mh - st.mapCamY);
        const float = sheetCols > 0 ? st.mapSelFloat : null;
        drawFlagMarks(drawn, view.x, view.y, cols, rows, tsw, tsh, float);
    }

    // Objects of other layers, unless ghost mode hides those layers
    if (!st.mapGhostLayers) {
        for (let li = 0; li < layers.length; li++) {
            if (li === st.mapLayer || !isLayerVisible(li) || !isObjectLayer(li)) continue;
            const objs = map.layerObjects(li);
            const camPx = st.mapCamX * tw;
            const camPy = st.mapCamY * th;
            const ghostX = tsw / tw;
            const ghostY = tsh / th;
            for (let oi = 0; oi < objs.length; oi++) {
                const o = objs[oi];
                const ox = view.x + (o.x - camPx) * ghostX;
                const oy = view.y + (o.y - camPy) * ghostY;
                const ow2 = Math.max(o.w * ghostX, boxLeast);
                const oh2 = Math.max(o.h * ghostY, boxLeast);
                gfx.rect(
                    Math.floor(ox),
                    Math.floor(oy),
                    Math.floor(ox + ow2 - 1),
                    Math.floor(oy + oh2 - 1),
                    kit.theme.mark5,
                );
            }
        }
    }

    // The rectangle or the object being drawn, or the tiles being picked up
    const from = st.mapRectAnchor ?? st.mapPickFrom;
    if (from && st.mapHoverX >= 0) {
        const ax = from.x;
        const ay = from.y;
        const bx = st.mapHoverX;
        const by = st.mapHoverY;
        const x0 = Math.min(ax, bx);
        const y0 = Math.min(ay, by);
        const x1 = Math.max(ax, bx);
        const y1 = Math.max(ay, by);
        const px0 = view.x + (x0 - st.mapCamX) * tsw;
        const py0 = view.y + (y0 - st.mapCamY) * tsh;
        const px1 = view.x + (x1 - st.mapCamX + 1) * tsw - 1;
        const py1 = view.y + (y1 - st.mapCamY + 1) * tsh - 1;
        gfx.rect(px0, py0, px1, py1, FG);
    }

    // Selection rectangle
    if (st.mapSelRect) {
        const r = st.mapSelRect;
        const px0 = view.x + (r.x0 - st.mapCamX) * tsw;
        const py0 = view.y + (r.y0 - st.mapCamY) * tsh;
        const px1 = view.x + (r.x1 - st.mapCamX + 1) * tsw - 1;
        const py1 = view.y + (r.y1 - st.mapCamY + 1) * tsh - 1;
        gfx.rect(px0, py0, px1, py1, kit.theme.mark1);
    }

    // Floating selection outline
    if (st.mapSelFloat && sheetCols > 0) {
        const f = st.mapSelFloat;
        const fx0 = view.x + (f.x - st.mapCamX) * tsw;
        const fy0 = view.y + (f.y - st.mapCamY) * tsh;
        gfx.rect(fx0, fy0, fx0 + f.w * tsw - 1, fy0 + f.h * tsh - 1, kit.theme.mark1);
    }

    drawGuides(view);

    // The cell a problem led to, while its mark lasts: over the grid's lines
    const mark = markShown();
    if (mark && (sys.frame() - mark.at) % MARK_BLINK < MARK_BLINK >> 1) {
        const px = view.x + (mark.x - st.mapCamX) * tsw;
        const py = view.y + (mark.y - st.mapCamY) * tsh;
        gfx.rect(px - 1, py - 1, px + tsw, py + tsh, kit.theme.warning);
    }

    // Hover cursor (outline)
    if (st.mapHoverX >= 0 && st.mapHoverY >= 0) {
        const hx = view.x + (st.mapHoverX - st.mapCamX) * tsw;
        const hy = view.y + (st.mapHoverY - st.mapCamY) * tsh;
        if (inRect(view, hx, hy)) {
            gfx.rect(hx, hy, hx + tsw - 1, hy + tsh - 1, FG);
        }
    }

    // ── Object layer drawing ──
    if (isObjectLayer(st.mapLayer)) {
        const objs = map.layerObjects(st.mapLayer);
        const camPx = st.mapCamX * tw;
        const camPy = st.mapCamY * th;
        const scaleX = tsw / tw;
        const scaleY = tsh / th;
        for (let i = 0; i < objs.length; i++) {
            const o = objs[i];
            const ox = view.x + (o.x - camPx) * scaleX;
            const oy = view.y + (o.y - camPy) * scaleY;
            const ow = Math.max(o.w * scaleX, boxLeast);
            const oh = Math.max(o.h * scaleY, boxLeast);
            const col = i === st.mapObjSel ? kit.theme.mark1 : kit.theme.mark5;
            gfx.rect(
                Math.floor(ox),
                Math.floor(oy),
                Math.floor(ox + ow - 1),
                Math.floor(oy + oh - 1),
                col,
            );
            if (ow > CW * 3) {
                let label = o.name || 'obj';
                if (label.length * CW > ow) label = label.slice(0, Math.floor(ow / CW));
                gfx.print(label, Math.floor(ox + 1), Math.floor(oy + 1), col);
            }
        }
        // Resize handle on selected object
        if (st.mapObjSel >= 0 && st.mapObjSel < objs.length) {
            const so = objs[st.mapObjSel];
            const sox = view.x + (so.x - camPx) * scaleX;
            const soy = view.y + (so.y - camPy) * scaleY;
            const sow = Math.max(so.w * scaleX, boxLeast);
            const soh = Math.max(so.h * scaleY, boxLeast);
            const hx = Math.floor(sox + sow - 3);
            const hy = Math.floor(soy + soh - 3);
            gfx.rectfill(hx, hy, hx + 4, hy + 4, kit.theme.mark1);
        }
    }

    gfx.clip(); // reset clip
}

/** Draw the minimap in its pane: the layer chosen, each tile in its main colour, and the part of the map the view shows. */
export function drawMinimap(shell: Shell): void {
    const { miniPane, minimap } = shell;
    const mw = map.width();
    const mh = map.height();

    if (miniPane.w <= 0 || minimap.w <= 0) return;
    kit.pane('mapMini', miniPane, 'MINIMAP');
    beginContent(minimap);
    for (const [x, y, len, ink] of minimapRuns(minimap.w, minimap.h, mw, mh)) {
        kit.fill({ x: minimap.x + x, y: minimap.y + y, w: len, h: 1 }, ink);
    }
    endContent();
    const { cols, rows } = viewTiles();
    const marked = roomTile();
    drawMiniRooms(minimap, marked.x, marked.y);
    const left = minimap.x + Math.floor((st.mapCamX / mw) * minimap.w);
    const top = minimap.y + Math.floor((st.mapCamY / mh) * minimap.h);
    const right = left + Math.max(2, Math.ceil((cols / mw) * minimap.w));
    const bottom = top + Math.max(2, Math.ceil((rows / mh) * minimap.h));
    kit.edge(
        {
            x: left,
            y: top,
            w: Math.min(right, minimap.x + minimap.w) - left,
            h: Math.min(bottom, minimap.y + minimap.h) - top,
        },
        FG,
    );
}
