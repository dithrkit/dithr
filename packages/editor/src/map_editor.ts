// ─── Map editor ──────────────────────────────────────────────────────────────
//
// Layout:
//   Row 0         : tab bar (shared drawTabBar)
//   Left panel    : layer list
//   Right panel   : map viewport with tile painting
//   Bottom strip  : the sprite sheet, to choose tiles from (sheet_strip.ts)
//

import { readText, writeText } from './fileio.js';
import { drawStatus, hint, hintOver } from './hint.js';
import {
    currentLevelFile,
    maxLevels,
    releaseLevelFile,
    reserveLevelFile,
    setLevelFile,
} from './levels.js';
import { files } from './project.js';
import { st } from './state.js';
import { lastEditOf, pushAsset } from './live.js';
import {
    CW,
    CH,
    FG,
    GUTBG,
    FOOTBG,
    FOOTFG,
    GRIDC,
    FOOT_H,
    PANELBG,
    SEPC,
    SELBG,
    UI_DARK_GREY,
    UI_GREEN,
    UI_BLACK,
    UI_BLUE,
    UI_LIGHT_GREY,
    UI_RED,
    textMid,
    MAP_ZOOM_MAX,
    MAP_RECENT_MAX,
    GUTFG,
} from './config.js';
import { clamp, mapOpenZoom, modKey, status, tileW, tileH, MOD_NAME } from './helpers.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';
import { tabLayout, dialog, inRect, fillRect, beginContent, endContent } from './layout.js';
import type { Shell } from './layout.js';
import { command } from './commands.js';
import { ICONS, TOOL_BTN, drawToolbar, updateToolbar } from './toolbar.js';
import type { Toolbar } from './toolbar.js';
import {
    closeSheetView,
    drawStrip,
    drawStripHover,
    openSheetView,
    outlineInStrip,
    overStrip,
    sheetCols as stripCols,
    sheetViewOpen,
    sheetViewShell,
    showInStrip,
    sheetRows as stripRows,
    viewScroll,
    stripBlock,
    stripClip,
    stripKey,
    stripNode,
    updateStrip,
} from './sheet_strip.js';
import type { StripScroll } from './sheet_strip.js';
import { DIGITS, printPrompt, promptField } from './prompt.js';
import { createHistory, record, commit, undo, redo } from './stroke_history.js';
import type { StrokeHistory } from './stroke_history.js';

// ─── Map op types ────────────────────────────────────────────────────────────

interface MapOp {
    [key: string]: any;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const TOOL_PEN = 0;
const TOOL_ERA = 1;
const TOOL_FILL = 2;
const TOOL_RECT = 3;
const TOOL_SEL = 4;
const TOOL_OBJ = 5;

/** The tools, in the order of their numbers, by the id of their buttons. */
const MAP_TOOL_IDS = ['pen', 'eraser', 'fill', 'rect', 'select', 'object'];

/** The tool buttons, below the layer list. */
const MAP_TOOLS: Toolbar = [
    { id: 'pen', icon: ICONS.pen, tip: 'Pen (B)' },
    { id: 'eraser', icon: ICONS.eraser, tip: 'Eraser (E)' },
    { id: 'fill', icon: ICONS.fill, tip: 'Fill (F)' },
    { id: 'rect', icon: ICONS.rect, tip: 'Rectangle (R)' },
    { id: 'select', icon: ICONS.select, tip: 'Select (V)' },
    { id: 'object', icon: ICONS.object, tip: 'Objects (O)' },
];

/** The switches, below the tools. */
const MAP_SWITCHES: Toolbar = [
    { id: 'grid', icon: ICONS.grid, tip: 'Grid (G)' },
    { id: 'ghost', icon: ICONS.ghost, tip: 'Other layers, dimmed (H)' },
    { id: 'autoTile', icon: ICONS.autoTile, tip: `Auto-tile (${MOD_NAME}+A)` },
    { id: 'minimap', icon: ICONS.minimap, tip: 'Minimap (M)' },
];

/** Width and height of a recently used tile in its list. */
const RECENT_CELL = 16;

/** A tile or stamp painted with: its top-left tile and its size in tiles. */
type RecentTile = (typeof st.mapRecent)[number];

/** The tile or stamp chosen now. */
function chosenTile(): RecentTile {
    const stamp = st.mapStampRect;
    if (!stamp) return { tile: st.mapTile, w: 1, h: 1 };
    return { tile: st.mapTile, w: stamp.x1 - stamp.x0 + 1, h: stamp.y1 - stamp.y0 + 1 };
}

function sameTile(one: RecentTile, two: RecentTile): boolean {
    return one.tile === two.tile && one.w === two.w && one.h === two.h;
}

/** The tile or stamp chosen was painted with: it is the first of the recent ones. */
function noteRecent(): void {
    const now = chosenTile();
    if (st.mapRecent.length > 0 && sameTile(st.mapRecent[0], now)) return;
    st.mapRecent = [now, ...st.mapRecent.filter((used) => !sameTile(used, now))].slice(
        0,
        MAP_RECENT_MAX,
    );
}

/** The recent tiles and stamps that are on the sheet as it is now. */
function recentTiles(): RecentTile[] {
    const cols = stripCols();
    const rows = stripRows();
    return st.mapRecent.filter(
        (used) =>
            (used.tile % cols) + used.w <= cols && Math.floor(used.tile / cols) + used.h <= rows,
    );
}

/** Columns of the recent tiles' list. */
function recentCols(list: DithrRect): number {
    return Math.max(1, Math.floor(list.w / RECENT_CELL));
}

/** Choose a recent tile or stamp again. */
function chooseRecent(used: RecentTile): void {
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

/** Is a tool button or a switch on? */
function toolLit(id: string): boolean {
    if (id === 'grid') return st.mapGridOn;
    if (id === 'ghost') return st.mapGhostLayers;
    if (id === 'autoTile') return st.mapAutoTile;
    if (id === 'minimap') return st.mapMinimap;
    return MAP_TOOL_IDS[st.mapTool] === id;
}

/** Characters of a layer's name the layer list shows. */
const LAYER_NAME_MAX = 14;
/** Width of the left panel: a layer's eye, its name and a margin. */
const sideW = (): number => (LAYER_NAME_MAX + 2) * CW + 4;
const layerRowH = (): number => CH + 2; // a row of the layer list, in the editor's font

const ZOOM_LEVELS = Array.from({ length: MAP_ZOOM_MAX }, (_, i) => i + 1);

/**
 * The most the undo history keeps in all, in tile edits; an edit is an object of
 * about 100 bytes, so this is some 10 MB of the 64 MB heap. The newest stroke
 * is kept even if it is over: filling a big layer can still be undone.
 */
const MAP_HIST_MAX_WEIGHT = 100000;

/** What an undo step weighs: a tile edit is one, a snapshot of layers is a slot per tile. */
function mapOpWeight(op: MapOp): number {
    let total = 1;
    if (Array.isArray(op.layers)) {
        for (const data of op.layers) if (Array.isArray(data)) total += data.length;
    }
    if (Array.isArray(op.spec?.data)) total += op.spec.data.length;
    return total;
}

const mapHist: StrokeHistory<MapOp> = createHistory<MapOp>(100, MAP_HIST_MAX_WEIGHT, mapOpWeight);

// ─── Layout ──────────────────────────────────────────────────────────────────
//
// The left panel (`side`) holds the layer list (`layerPanel`), whose height
// follows the number of layers; the map viewport (`view`) fills the rest, above
// the sheet strip (`strip`), which tiles are chosen from. The `minimap` lies
// over the bottom-left corner of the viewport and is hidden, so its rect is
// empty, when it is switched off.

const MINIMAP_MAX_W = 64;
const MINIMAP_MAX_H = 48;
const MINIMAP_MARGIN = 4;

/** Number of tiles on the sprite sheet. */
function sheetTileCount() {
    return Math.floor(gfx.sheetW() / tileW()) * Math.floor(gfx.sheetH() / tileH());
}

function mapShell(layerCount: number) {
    const layerPanelH = layerCount * layerRowH() + layerRowH() + 4;
    const mw = map.width();
    const mh = map.height();
    const mmScale = Math.min(MINIMAP_MAX_W / mw, MINIMAP_MAX_H / mh, 1);
    const mmW = Math.max(Math.floor(mw * mmScale), 8);
    const mmH = Math.max(Math.floor(mh * mmScale), 6);
    const mmOff = !st.mapMinimap || mw <= 0 || mh <= 0;
    return tabLayout(
        `map:${layerPanelH}:${mmW}x${mmH}:${mmOff}:${sideW()}:${stripKey()}`,
        FOOT_H,
        () => ({
            dir: 'col',
            children: [
                {
                    dir: 'row',
                    grow: 1,
                    children: [
                        {
                            id: 'side',
                            dir: 'col',
                            w: sideW(),
                            children: [
                                { id: 'layerPanel', h: layerPanelH },
                                {
                                    dir: 'col',
                                    grow: 1,
                                    pad: [4, 0, 0, 2],
                                    gap: 2,
                                    children: [
                                        { id: 'toolRow', h: TOOL_BTN },
                                        { id: 'switchRow', h: TOOL_BTN },
                                        { id: 'recentLabel', h: CH + 1 },
                                        { id: 'recent', grow: 1 },
                                    ],
                                },
                            ],
                        },
                        { w: 1 },
                        {
                            id: 'view',
                            grow: 1,
                            children: [
                                {
                                    id: 'minimap',
                                    position: 'absolute',
                                    left: MINIMAP_MARGIN,
                                    bottom: MINIMAP_MARGIN,
                                    w: mmW,
                                    h: mmH,
                                    hidden: mmOff,
                                },
                            ],
                        },
                    ],
                },
                stripNode(),
            ],
        }),
    );
}

/** Where the map tab has scrolled the sheet strip to, read from and written back to the state. */
function stripScroll(): StripScroll {
    return { x: st.mapPickScrollX, y: st.mapPickScrollY };
}

/** Scroll the sheet strip of the map tab's layout to show the tile or stamp chosen. */
function showChosen(shell: Shell): void {
    const shown = stripScroll();
    const stamp = st.mapStampRect;
    if (stamp) {
        showInStrip(shell, shown, st.mapTile, stamp.x1 - stamp.x0 + 1, stamp.y1 - stamp.y0 + 1);
    } else {
        showInStrip(shell, shown, st.mapTile);
    }
    st.mapPickScrollX = shown.x;
    st.mapPickScrollY = shown.y;
}

/**
 * Take the mouse for the sheet strip of a layout, scrolled to `scroll`: a
 * click chooses the tile under it, and a drag with Shift (`shift`) a stamp, a
 * block of tiles. True when a tile was chosen or a stamp's drag ended.
 */
function pickFromStrip(shell: Shell, scroll: StripScroll, shift: boolean): boolean {
    const { press: pick, cell: picked } = updateStrip('mapTiles', shell, scroll);
    let chosen = false;
    if (pick.pressed && picked) {
        if (shift) {
            st.mapStampAnchor = { x: picked.col, y: picked.row };
        } else {
            st.mapTile = picked.index;
            st.mapStampRect = null;
            st.mapStampAnchor = null;
            chosen = true;
        }
    }

    // Stamp drag
    if (pick.held && st.mapStampAnchor && picked) {
        const { col, row } = picked;
        st.mapStampRect = {
            x0: Math.min(st.mapStampAnchor.x, col),
            y0: Math.min(st.mapStampAnchor.y, row),
            x1: Math.max(st.mapStampAnchor.x, col),
            y1: Math.max(st.mapStampAnchor.y, row),
        };
    }
    if (!pick.held && st.mapStampAnchor) {
        if (st.mapStampRect) {
            st.mapTile = stampIndex(st.mapStampRect.x0, st.mapStampRect.y0);
            const stampW = st.mapStampRect.x1 - st.mapStampRect.x0 + 1;
            const stampH = st.mapStampRect.y1 - st.mapStampRect.y0 + 1;
            status(`Stamp ${stampW}x${stampH}`);
        }
        st.mapStampAnchor = null;
        chosen = true;
    }
    return chosen;
}

/** The map viewport; it does not depend on the layer count. */
function mapView() {
    return mapShell(0).view;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** A tile's width on screen, at the zoom of the map view. */
function tileSizeW() {
    return tileW() * st.mapZoom;
}

/** A tile's height on screen, at the zoom of the map view. */
function tileSizeH() {
    return tileH() * st.mapZoom;
}

/** Commit wrapper that also marks dirty state. */
function mapCommit() {
    commit(mapHist);
    st.mapDirty = true;
    pushAsset('map');
}

/** A layer as the history keeps it: its kind, name and contents. */
interface LayerSpec {
    name: string;
    tile: boolean;
    /** The tiles; rows are `w` long, as a layer can be of another width than the map. */
    data: number[];
    w: number;
    objects: any[];
}

function layerSpec(idx: number): LayerSpec | null {
    const layer = map.data()?.layers[idx];
    if (!layer) return null;
    const tile = layer.type === 'tilelayer';
    return {
        name: layer.name,
        tile,
        data: tile && Array.isArray(layer.data) ? layer.data : [],
        w: layer.width > 0 ? layer.width : map.width(),
        objects: !tile && Array.isArray(layer.objects) ? layer.objects : [],
    };
}

/** Add a layer made from a spec after the last; its index, or -1. */
function appendLayer(spec: LayerSpec): number {
    const idx = spec.tile ? map.addLayer(spec.name) : map.addObjectLayer(spec.name);
    if (idx < 0) return idx;
    if (spec.tile) {
        const w = spec.w;
        for (let i = 0; i < spec.data.length; i++) {
            if (spec.data[i] !== 0) map.set(i % w, Math.floor(i / w), spec.data[i], idx);
        }
    } else {
        for (const obj of spec.objects) map.addObject(idx, obj);
    }
    return idx;
}

/**
 * Put a layer back at index `at`. The map can only add layers at the end, so
 * the layers that were above it are taken off and added again behind it.
 */
function insertLayer(at: number, spec: LayerSpec): number {
    const count = map.layers().length;
    const above: LayerSpec[] = [];
    for (let i = at; i < count; i++) {
        const above1 = layerSpec(i);
        if (above1) above.push(above1);
    }
    for (let i = count - 1; i >= at; i--) map.removeLayer(i);
    const idx = appendLayer(spec);
    for (const layer of above) appendLayer(layer);
    return idx;
}

/** A copy of an object with every field and its props, as the history keeps it. */
function objectSpec(layer: number, idx: number): any {
    const o = map.layerObjects(layer)[idx];
    if (!o) return null;
    const copy = JSON.parse(JSON.stringify(o));
    delete copy.idx;
    return copy;
}

/**
 * Put an object back at index `at` of a layer. The map can only add objects at
 * the end, so the ones after it are taken off and added again behind it.
 */
function insertObject(layer: number, at: number, obj: any): number {
    const count = map.layerObjects(layer).length;
    const start = Math.min(at, count);
    const after: any[] = [];
    for (let i = start; i < count; i++) after.push(objectSpec(layer, i));
    for (let i = count - 1; i >= start; i--) map.removeObject(layer, i);
    const idx = map.addObject(layer, obj);
    for (const o of after) map.addObject(layer, o);
    return idx;
}

/** The map's size and every tile layer's tiles (null for an object layer), for the history. */
function snapshotTiles(): MapOp {
    const data = map.data();
    const layers: (number[] | null)[] = [];
    const widths: number[] = [];
    for (const layer of data?.layers ?? []) {
        layers.push(layer.type === 'tilelayer' && Array.isArray(layer.data) ? layer.data : null);
        // A layer's rows are as long as it is wide, which may not be the map's width
        widths.push(layer.width > 0 ? layer.width : map.width());
    }
    return { type: 'resize', w: map.width(), h: map.height(), layers, widths };
}

/** Undo the stroke being drawn, which is not yet in the history. */
function revertStroke() {
    const { pending } = mapHist;
    if (pending.length === 0) return;
    mapHist.pending = [];
    for (let i = pending.length - 1; i >= 0; i--) applyMapOp(pending[i]);
    pushAsset('map');
}

/**
 * Put a floating selection back on the map and commit the stroke in
 * progress. Before the map is saved on quit, Play or leaving the tab.
 */
export function settleMap(): void {
    if (st.mapSelFloat) dropSelection();
    if (mapHist.pending.length > 0) mapCommit();
}

/** Paint a single tile, recording undo. Tile is a 1-based map ID (0=empty). */
function paintTile(tx: number, ty: number, newTile: number) {
    const mw = map.width();
    const mh = map.height();
    if (tx < 0 || tx >= mw || ty < 0 || ty >= mh) return;
    const prev = map.get(tx, ty, st.mapLayer);
    if (prev !== newTile) {
        record(mapHist, { x: tx, y: ty, layer: st.mapLayer, prev, next: newTile });
        map.set(tx, ty, newTile, st.mapLayer);
    }
}

/** Convert 0-based sprite index to 1-based map tile ID. */
function sprToTile(sprIdx: number) {
    return sprIdx + 1;
}

/** Convert 1-based map tile ID to 0-based sprite index (-1 if empty). */
function tileToSpr(tileId: number) {
    return tileId > 0 ? tileId - 1 : -1;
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

/** Bresenham line between two tile coords, calling paintTile for each. */
function bresenhamLine(x0: number, y0: number, x1: number, y1: number, tile: number) {
    const ddx = Math.abs(x1 - x0);
    const ddy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = ddx - ddy;
    while (true) {
        paintTile(x0, y0, tile);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -ddy) {
            err -= ddy;
            x0 += sx;
        }
        if (e2 < ddx) {
            err += ddx;
            y0 += sy;
        }
    }
}

/** Flood fill from (sx, sy) replacing target tile with replacement. */
function floodFill(sx: number, sy: number, replacement: number) {
    const mw = map.width();
    const mh = map.height();
    if (sx < 0 || sx >= mw || sy < 0 || sy >= mh) return;
    const target = map.get(sx, sy, st.mapLayer);
    if (target === replacement) return;

    // Flat queue of interleaved x,y pairs to avoid per-pixel array allocation
    const queue = [sx, sy];
    let head = 0;
    const visited = new Uint8Array(mw * mh);
    visited[sy * mw + sx] = 1;
    while (head < queue.length) {
        const px = queue[head++];
        const py = queue[head++];
        if (map.get(px, py, st.mapLayer) !== target) continue;
        paintTile(px, py, replacement);
        if (px > 0 && !visited[py * mw + px - 1]) {
            visited[py * mw + px - 1] = 1;
            queue.push(px - 1, py);
        }
        if (px < mw - 1 && !visited[py * mw + px + 1]) {
            visited[py * mw + px + 1] = 1;
            queue.push(px + 1, py);
        }
        if (py > 0 && !visited[(py - 1) * mw + px]) {
            visited[(py - 1) * mw + px] = 1;
            queue.push(px, py - 1);
        }
        if (py < mh - 1 && !visited[(py + 1) * mw + px]) {
            visited[(py + 1) * mw + px] = 1;
            queue.push(px, py + 1);
        }
    }
}

/**
 * The tile under the pointer, or null outside the viewport. It can be a tile
 * past the edge of the map.
 */
function tileUnderPointer() {
    const tsw = tileSizeW();
    const tsh = tileSizeH();
    const view = mapView();
    const at = ui.cell(view, tsw, tsh, {
        firstCol: st.mapCamX,
        firstRow: st.mapCamY,
        // every column that shows, the one cut off by the right edge included
        cols: st.mapCamX + Math.ceil(view.w / tsw),
    });

    return at ? { x: at.col, y: at.row } : null;
}

/** The sprite at a column and row of the sheet, which the stamp rectangle is in. */
function stampIndex(col: number, row: number): number {
    return row * stripCols() + col;
}

/** Paint stamp pattern at tile position (tx,ty). Uses mapStampRect for multi-tile. */
function paintStamp(tx: number, ty: number) {
    const sr = st.mapStampRect;
    if (!sr) {
        paintTile(tx, ty, sprToTile(st.mapTile));
        return;
    }
    const sw = gfx.sheetW();
    const sheetCount = sw > 0 ? sheetTileCount() : 0;
    const stampW = sr.x1 - sr.x0 + 1;
    const stampH = sr.y1 - sr.y0 + 1;
    for (let dy = 0; dy < stampH; dy++) {
        for (let dx = 0; dx < stampW; dx++) {
            const sprIdx = stampIndex(sr.x0 + dx, sr.y0 + dy);
            if (sprIdx >= sheetCount) continue;
            paintTile(tx + dx, ty + dy, sprToTile(sprIdx));
        }
    }
}

/** Where the floating selection was lifted from, to put it back if it is cancelled. */
interface LiftSource {
    layer: number;
    rect: { x0: number; y0: number; x1: number; y1: number };
    tiles: number[];
    /** The stroke of the lift: it is in the history or still being drawn. */
    stroke: MapOp[];
}
let liftSource: LiftSource | null = null;

/** Forget every undo and redo step and any floating selection, as the level was loaded again. */
export function clearMapHistory(): void {
    mapHist.undoStack = [];
    mapHist.redoStack = [];
    mapHist.pending = [];
    st.mapSelFloat = null;
    st.mapSelDrag = null;
    st.mapSelRect = null;
    st.mapObjSel = -1;
    liftSource = null;
}

/** Whether a selection floats above the map, which has a hole where it was lifted from. */
export function mapFloating(): boolean {
    return st.mapSelFloat !== null;
}

/**
 * Take a floating selection back to where it was lifted from, and its lift out
 * of the history: Ctrl+Z then returns to before the lift, not to a map with
 * the selection both there and floating. A pasted selection is just dropped:
 * it is not on the map yet. True if there was a float.
 */
function cancelFloat(): boolean {
    if (!st.mapSelFloat) return false;
    const src = liftSource;
    liftSource = null;
    st.mapSelFloat = null;
    st.mapSelDrag = null;
    if (!src) return true;
    const w = src.rect.x1 - src.rect.x0 + 1;
    for (let i = 0; i < src.tiles.length; i++) {
        map.set(src.rect.x0 + (i % w), src.rect.y0 + Math.floor(i / w), src.tiles[i], src.layer);
    }
    if (mapHist.pending === src.stroke) mapHist.pending = [];
    else if (mapHist.undoStack[mapHist.undoStack.length - 1] === src.stroke)
        mapHist.undoStack.pop();
    st.mapSelRect = { ...src.rect };
    st.mapDirty = true;
    pushAsset('map');
    return true;
}

/** Lift tiles from selection rect into a floating selection. */
function liftSelection() {
    const r = st.mapSelRect;
    if (!r) return;
    const w = r.x1 - r.x0 + 1;
    const h = r.y1 - r.y0 + 1;
    const tiles: number[] = [];
    liftSource = { layer: st.mapLayer, rect: { ...r }, tiles, stroke: mapHist.pending };
    for (let ty = r.y0; ty <= r.y1; ty++) {
        for (let tx = r.x0; tx <= r.x1; tx++) {
            const t = map.get(tx, ty, st.mapLayer);
            tiles.push(t);
            paintTile(tx, ty, 0);
        }
    }
    if (mapHist.pending.length > 0) mapCommit();
    st.mapSelFloat = { x: r.x0, y: r.y0, w, h, tiles: tiles.slice() };
    st.mapSelRect = null;
}

/** Drop floating selection back onto the map. */
function dropSelection() {
    const f = st.mapSelFloat;
    if (!f) return;
    for (let dy = 0; dy < f.h; dy++) {
        for (let dx = 0; dx < f.w; dx++) {
            const t = f.tiles[dy * f.w + dx];
            if (t > 0) paintTile(f.x + dx, f.y + dy, t);
        }
    }
    if (mapHist.pending.length > 0) mapCommit();
    st.mapSelFloat = null;
    st.mapSelDrag = null;
    st.mapSelRect = null;
}

// ─── Auto-tile helpers ───────────────────────────────────────────────────────

/** Return the auto-tile group base for a sprite index, or -1 if not in any group. */
function getAutoGroup(sprIdx: number) {
    for (let i = 0; i < st.mapAutoGroups.length; i++) {
        const base = st.mapAutoGroups[i];
        if (sprIdx >= base && sprIdx < base + 16) return base;
    }
    return -1;
}

/** Compute 4-bit bitmask for a tile at (tx,ty) based on NESW same-group neighbors. */
function autoTileMask(tx: number, ty: number, base: number) {
    const mw = map.width();
    const mh = map.height();
    let mask = 0;
    // N
    if (ty > 0) {
        const t = tileToSpr(map.get(tx, ty - 1, st.mapLayer));
        if (t >= base && t < base + 16) mask |= 1;
    }
    // E
    if (tx < mw - 1) {
        const t = tileToSpr(map.get(tx + 1, ty, st.mapLayer));
        if (t >= base && t < base + 16) mask |= 2;
    }
    // S
    if (ty < mh - 1) {
        const t = tileToSpr(map.get(tx, ty + 1, st.mapLayer));
        if (t >= base && t < base + 16) mask |= 4;
    }
    // W
    if (tx > 0) {
        const t = tileToSpr(map.get(tx - 1, ty, st.mapLayer));
        if (t >= base && t < base + 16) mask |= 8;
    }
    return mask;
}

/** Re-resolve a single auto-tile at (tx,ty) if it belongs to a group. */
function resolveAutoTile(tx: number, ty: number) {
    const mw = map.width();
    const mh = map.height();
    if (tx < 0 || tx >= mw || ty < 0 || ty >= mh) return;
    const cur = tileToSpr(map.get(tx, ty, st.mapLayer));
    if (cur < 0) return;
    const base = getAutoGroup(cur);
    if (base < 0) return;
    const mask = autoTileMask(tx, ty, base);
    const want = sprToTile(base + mask);
    if (map.get(tx, ty, st.mapLayer) !== want) {
        record(mapHist, {
            x: tx,
            y: ty,
            layer: st.mapLayer,
            prev: map.get(tx, ty, st.mapLayer),
            next: want,
        });
        map.set(tx, ty, want, st.mapLayer);
    }
}

/** Paint with auto-tile: place tile and update NESW neighbors. */
function paintAutoTile(tx: number, ty: number, sprIdx: number) {
    const base = getAutoGroup(sprIdx);
    if (base < 0) {
        paintTile(tx, ty, sprToTile(sprIdx));
        return;
    }
    const prev = map.get(tx, ty, st.mapLayer);
    // Place tile and compute final mask with it in place
    map.set(tx, ty, sprToTile(base), st.mapLayer);
    const mask = autoTileMask(tx, ty, base);
    const want = sprToTile(base + mask);
    map.set(tx, ty, want, st.mapLayer);
    // Record single undo op
    if (prev !== want) {
        record(mapHist, { x: tx, y: ty, layer: st.mapLayer, prev, next: want });
    }
    // Update NESW neighbors
    resolveAutoTile(tx - 1, ty);
    resolveAutoTile(tx + 1, ty);
    resolveAutoTile(tx, ty - 1);
    resolveAutoTile(tx, ty + 1);
}

/** Erase with auto-tile: clear tile and update NESW neighbors. */
function eraseAutoTile(tx: number, ty: number) {
    const cur = tileToSpr(map.get(tx, ty, st.mapLayer));
    paintTile(tx, ty, 0);
    if (cur >= 0 && getAutoGroup(cur) >= 0) {
        resolveAutoTile(tx - 1, ty);
        resolveAutoTile(tx + 1, ty);
        resolveAutoTile(tx, ty - 1);
        resolveAutoTile(tx, ty + 1);
    }
}

/** Check if current layer is an object layer. */
function isObjectLayer(idx: number) {
    return map.layerType(idx) === 'objectgroup';
}

/** Ensure mapLayerVis array has enough slots. */
function ensureLayerVis(count: number) {
    while (st.mapLayerVis.length < count) st.mapLayerVis.push(true);
}

/** Check if layer is visible. */
function isLayerVisible(idx: number) {
    if (idx >= st.mapLayerVis.length) return true;
    return st.mapLayerVis[idx];
}

/** Apply a single undo/redo op — handles tile ops and layer structural ops. */
function applyMapOp(op: MapOp): MapOp {
    if (op.type === 'resize') {
        const now = snapshotTiles();
        map.resize(op.w, op.h);
        for (let li = 0; li < op.layers.length; li++) {
            const data: number[] | null = op.layers[li];
            if (!data) continue;
            const lw: number = op.widths?.[li] ?? op.w;
            for (let idx = 0; idx < data.length; idx++) {
                if (data[idx] !== 0) map.set(idx % lw, Math.floor(idx / lw), data[idx], li);
            }
        }
        st.mapCamX = clamp(st.mapCamX, 0, Math.max(0, map.width() - 1));
        st.mapCamY = clamp(st.mapCamY, 0, Math.max(0, map.height() - 1));
        return now;
    }
    if (op.type === 'addLayer') {
        const { idx } = op;
        const spec = layerSpec(idx);
        const vis = isLayerVisible(idx);
        map.removeLayer(idx);
        if (idx < st.mapLayerVis.length) st.mapLayerVis.splice(idx, 1);
        if (st.mapLayer >= map.layers().length) st.mapLayer = Math.max(0, map.layers().length - 1);
        return { type: 'removeLayer', idx, name: spec?.name ?? 'Layer', spec, vis };
    }
    if (op.type === 'removeLayer') {
        const newIdx = op.spec ? insertLayer(op.idx, op.spec) : map.addLayer(op.name);
        if (newIdx >= 0) {
            // The layer is shown or hidden as it was, and the ones above keep theirs
            ensureLayerVis(newIdx);
            st.mapLayerVis.splice(newIdx, 0, op.vis ?? true);
            ensureLayerVis(map.layers().length);
            st.mapLayer = newIdx;
        }
        return { type: 'addLayer', idx: newIdx >= 0 ? newIdx : 0, name: op.name };
    }
    if (op.type === 'addObj') {
        // The whole object as it is now, so undoing the removal brings all of it back
        const obj = objectSpec(op.layer, op.idx) ?? op.obj;
        map.removeObject(op.layer, op.idx);
        st.mapObjSel = -1;
        return { type: 'removeObj', layer: op.layer, idx: op.idx, obj };
    }
    if (op.type === 'removeObj') {
        const idx = insertObject(op.layer, op.idx, op.obj);
        st.mapObjSel = idx;
        return { type: 'addObj', layer: op.layer, idx: idx >= 0 ? idx : 0, obj: op.obj };
    }
    if (op.type === 'moveObj') {
        map.setObject(op.layer, op.idx, { x: op.prevX, y: op.prevY });
        return {
            type: 'moveObj',
            layer: op.layer,
            idx: op.idx,
            prevX: op.nextX,
            prevY: op.nextY,
            nextX: op.prevX,
            nextY: op.prevY,
        };
    }
    if (op.type === 'resizeObj') {
        map.setObject(op.layer, op.idx, { w: op.prevW, h: op.prevH });
        return {
            type: 'resizeObj',
            layer: op.layer,
            idx: op.idx,
            prevW: op.nextW,
            prevH: op.nextH,
            nextW: op.prevW,
            nextH: op.prevH,
        };
    }
    map.set(op.x, op.y, op.prev, op.layer);
    return { x: op.x, y: op.y, layer: op.layer, prev: op.next, next: op.prev };
}

/** Drop selection and clear selection state. */
function clearSel() {
    if (st.mapSelFloat) dropSelection();
    st.mapSelRect = null;
    st.mapSelAnchor = null;
}

/**
 * Save the level on screen to its own file as JSON. quiet: say so only if it
 * fails, as autosave does. path: write a copy there instead.
 */
export function saveMapToDisk(quiet = false, path?: string): boolean {
    const data = map.data();
    if (!data) return false;
    const own = currentLevelFile();
    const target = path ?? own;
    if (target === null) {
        status('Map save failed: no file for this level');
        return false;
    }
    // The map in memory is not that file, or only part of it: saving would drop the rest
    if (refuseSave(target)) return false;
    const ok = writeText(target, JSON.stringify(data));
    if (!quiet || !ok) status(ok ? 'Map saved' : 'Map save failed');
    if (ok && target === own) {
        st.mapDirty = false;
        setLevelFile(data.name, target);
    }
    return ok;
}

/**
 * Load map data from disk JSON saved by saveMapToDisk(). A file that is there
 * but is not a map, or does not fit, is not saved over (see unloaded.ts).
 */
export function loadMapFromDisk() {
    clearUnloaded(files.map);
    const json = readText(files.map);
    if (!json || json.trim() === '') return;
    let data;
    try {
        data = JSON.parse(json);
    } catch {
        data = null;
    }
    if (!data || !data.width || !data.height) {
        markUnloaded(files.map);
        status(`Bad ${files.map}: the editor will not save over it`, 8);
        return;
    }

    // Create the level (includes one default tile layer)
    if (!map.create(data.width, data.height, data.name || 'map_0')) {
        markUnloaded(files.map);
        status(`${files.map} is too large to load`, 8);
        return;
    }

    const { layers } = data;
    if (!layers || !layers.length) return;

    // First layer was created by map.create — rename and populate it
    // Additional layers need to be added
    for (let li = 0; li < layers.length; li++) {
        const layer = layers[li];
        if (li === 0) {
            // Rename the default layer created by map.create
            if (layer.name) map.renameLayer(0, layer.name);
        } else {
            // Add additional layers
            const added =
                layer.type === 'objectgroup'
                    ? map.addObjectLayer(layer.name || `Objects ${li + 1}`)
                    : map.addLayer(layer.name || `Layer ${li + 1}`);
            if (added < 0) {
                // Out of room (too many layers, or too many tiles): keep nothing half-loaded
                markUnloaded(files.map);
                status(`${files.map} has more than fits: layer ${li + 1} not loaded`, 8);
                return;
            }
        }

        // Populate tile data
        if (layer.type !== 'objectgroup' && layer.data) {
            for (let idx = 0; idx < layer.data.length; idx++) {
                if (layer.data[idx] !== 0) {
                    const tx = idx % data.width;
                    const ty = Math.floor(idx / data.width);
                    map.set(tx, ty, layer.data[idx], li);
                }
            }
        }

        // Populate objects
        if (layer.type === 'objectgroup' && layer.objects) {
            for (let oi = 0; oi < layer.objects.length; oi++) {
                map.addObject(li, layer.objects[oi]);
            }
        }
    }
}

// ─── Update ──────────────────────────────────────────────────────────────────

export function updateMapEditor() {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    const mx = mouse.x();
    const my = mouse.y();
    const wheel = mouse.wheel();

    const mw = map.width();
    const mh = map.height();

    // ── Auto-create map if none exists ──
    if (mw === 0 || mh === 0) {
        map.create(64, 64, 'default');
        return;
    }

    // ── Resize dialog mode ──
    if (st.mapResizeMode) {
        updateResizeDialog();
        return;
    }

    // ── Layer rename dialog mode ──
    if (st.mapRenameMode) {
        updateRenameDialog();
        return;
    }

    // ── Level picker mode ──
    if (st.mapLevelMode) {
        updateLevelPicker();
        return;
    }

    const tsw = tileSizeW();
    const tsh = tileSizeH();
    const layers = map.layers();

    // ── The sheet view (Tab): the strip alone; a tile or stamp chosen there closes it ──
    if (key.btnp(key.TAB) && !ctrl) {
        if (sheetViewOpen()) {
            closeSheetView();
        } else {
            settleMap();
            st.mapHoverX = -1;
            st.mapHoverY = -1;
            const stamp = st.mapStampRect;
            if (stamp) {
                const stampW = stamp.x1 - stamp.x0 + 1;
                openSheetView(st.mapTile, stampW, stamp.y1 - stamp.y0 + 1);
            } else {
                openSheetView(st.mapTile);
            }
        }
    }
    if (sheetViewOpen()) {
        if (key.btnp(key.ESCAPE)) {
            st.mapStampAnchor = null;
            closeSheetView();
        } else if (pickFromStrip(sheetViewShell(), viewScroll, shift)) {
            closeSheetView();
            // The tab's own strip, laid out at its own zoom again
            showChosen(mapShell(layers.length));
        }
        hint('Click: choose  Shift+drag: stamp  Tab or Esc: close');
        return;
    }
    const shell = mapShell(layers.length);
    const { view, minimap, layerPanel } = shell;

    // ── Hints: what the pointer can do where it is ──
    hintOver(
        view,
        isObjectLayer(st.mapLayer)
            ? `Space+drag: pan  ${MOD_NAME}+wheel: zoom`
            : 'Right-click: pick tile  Space+drag: pan',
    );
    hintOver(minimap, 'Click: go there');
    hintOver(layerPanel, 'Click: choose  *: show or hide  F2: rename');
    if (st.mapRecent.length > 0) hintOver(shell.recent, 'Click: choose again');
    hintOver(shell.strip, 'Click: choose  Shift+drag: stamp  Tab: whole sheet');

    // A press belongs to the panel it starts on. The minimap sits on the view,
    // so it is asked first and takes presses that land on it.
    const onMinimap = ui.press('mapMinimap', minimap);
    const tool = ui.press('mapView', view);
    const mBtn = tool.held;
    const mPress = tool.pressed;
    const mRelease =
        !mBtn && (st.mapLastPenX >= 0 || mapHist.pending.length > 0 || st.mapSelAnchor !== null);

    // ── Zoom (Ctrl+wheel or +/-) ──
    if (ctrl && wheel !== 0 && !overStrip(shell)) {
        let zi = ZOOM_LEVELS.indexOf(st.mapZoom);
        if (zi < 0) zi = 0;
        zi = clamp(zi + (wheel > 0 ? 1 : -1), 0, ZOOM_LEVELS.length - 1);
        st.mapZoom = ZOOM_LEVELS[zi];
        clampCam();
        return;
    }
    if (key.btnp(key.MINUS) && !ctrl) {
        const zi = ZOOM_LEVELS.indexOf(st.mapZoom);
        st.mapZoom = ZOOM_LEVELS[clamp((zi < 0 ? 0 : zi) - 1, 0, ZOOM_LEVELS.length - 1)];
        clampCam();
    }
    if (key.btnp(key.EQUALS) && !ctrl) {
        const zi = ZOOM_LEVELS.indexOf(st.mapZoom);
        st.mapZoom = ZOOM_LEVELS[clamp((zi < 0 ? 0 : zi) + 1, 0, ZOOM_LEVELS.length - 1)];
        clampCam();
    }

    // ── Map viewport panning (arrow keys / WASD) ──
    const speed = shift ? 4 : 1;
    if (key.btn(key.LEFT) || key.btn(key.A)) st.mapCamX -= speed;
    if (key.btn(key.RIGHT) || key.btn(key.D)) st.mapCamX += speed;
    if (key.btn(key.UP) || key.btn(key.W)) st.mapCamY -= speed;
    if (key.btn(key.DOWN) || (key.btn(key.S) && !ctrl)) st.mapCamY += speed;
    clampCam();

    // ── Middle-click pan ──
    const pan = ui.press('mapView', view, mouse.MIDDLE);
    if (pan.held) panByDrag(midPan, pan.dragX, pan.dragY, tsw, tsh, pan.pressed);

    // ── Spacebar+drag pan ──
    if (key.btn(key.SPACE) && mBtn) {
        panByDrag(spacePan, tool.dragX, tool.dragY, tsw, tsh, !st.mapSpacePan);
        st.mapSpacePan = true;
        return;
    }
    if (st.mapSpacePan && !key.btn(key.SPACE)) st.mapSpacePan = false;

    // ── Hover tracking ──
    const hover = tileUnderPointer();
    st.mapHoverX = hover ? hover.x : -1;
    st.mapHoverY = hover ? hover.y : -1;

    // ── Minimap click-to-navigate ──
    if (onMinimap.pressed) {
        const visCols2 = Math.floor(view.w / tsw);
        const visRows2 = Math.floor(view.h / tsh);
        st.mapCamX = Math.floor(((mx - minimap.x) / minimap.w) * mw - visCols2 / 2);
        st.mapCamY = Math.floor(((my - minimap.y) / minimap.h) * mh - visRows2 / 2);
        clampCam();
        return;
    }

    // ── Escape — cancel active operations ──
    if (key.btnp(key.ESCAPE)) {
        if (st.mapSelFloat) {
            dropSelection();
        } else if (st.mapSelRect) {
            st.mapSelRect = null;
            st.mapSelAnchor = null;
        } else {
            st.mapRectAnchor = null;
            st.mapStampRect = null;
            st.mapStampAnchor = null;
            revertStroke();
        }
    }

    // ── Layer panel click handling ──
    const layerPanelY = layerPanel.y;
    const layerRow = ui.cell(layerPanel, layerPanel.w, layerRowH(), { count: layers.length });
    if (ui.press('mapLayers', layerPanel).pressed) {
        if (layerRow) {
            const layerIdx = layerRow.row;
            const eyeX = layerPanel.x + 2;
            if (mx >= eyeX && mx < eyeX + CW * 2) {
                ensureLayerVis(layers.length);
                st.mapLayerVis[layerIdx] = !st.mapLayerVis[layerIdx];
            } else if (layerIdx === st.mapLayer) {
                // Click on active layer name to rename
                st.mapRenameMode = true;
                st.mapRenameTxt = layers[layerIdx] || `Layer ${layerIdx}`;
            } else {
                st.mapLayer = layerIdx;
                st.mapObjSel = -1;
                if (st.mapTool === TOOL_OBJ && !isObjectLayer(st.mapLayer)) st.mapTool = TOOL_PEN;
            }
        }
        const btnY = layerPanelY + layers.length * layerRowH() + 2;
        if (my >= btnY && my < btnY + layerRowH()) {
            if (mx >= layerPanel.x + 2 && mx < layerPanel.x + 2 + CW * 3 && layers.length < 8) {
                const name = `Layer ${layers.length}`;
                const newIdx = map.addLayer(name);
                if (newIdx >= 0) {
                    record(mapHist, { type: 'addLayer', idx: newIdx, name });
                    mapCommit();
                    ensureLayerVis(layers.length + 1);
                    status('Layer added');
                }
            } else if (
                mx >= layerPanel.x + 2 + CW * 4 &&
                mx < layerPanel.x + 2 + CW * 7 &&
                layers.length > 1
            ) {
                const ri = st.mapLayer;
                const lname = layers[ri] || `Layer ${ri}`;
                const spec = layerSpec(ri);
                const vis = isLayerVisible(ri);
                map.removeLayer(ri);
                record(mapHist, { type: 'removeLayer', idx: ri, name: lname, spec, vis });
                mapCommit();
                if (ri < st.mapLayerVis.length) st.mapLayerVis.splice(ri, 1);
                if (st.mapLayer >= layers.length - 1) st.mapLayer = Math.max(0, layers.length - 2);
                status('Layer removed');
            }
        }
        return;
    }

    // ── Recently used tiles and stamps (below the tool buttons): a click chooses one again ──
    const recents = recentTiles();
    const again = ui.cell(shell.recent, RECENT_CELL, RECENT_CELL, {
        cols: recentCols(shell.recent),
        count: recents.length,
    });
    if (ui.press('mapRecent', shell.recent).pressed && again) {
        chooseRecent(recents[again.index]);
        showChosen(shell);
    }
    // A tile or stamp is used once it is painted with
    if (
        mPress &&
        hover &&
        !isObjectLayer(st.mapLayer) &&
        (st.mapTool === TOOL_PEN || st.mapTool === TOOL_FILL || st.mapTool === TOOL_RECT)
    ) {
        noteRecent();
    }

    // ── Tool dispatch ──
    if (isObjectLayer(st.mapLayer)) {
        if (st.mapTool !== TOOL_OBJ) st.mapTool = TOOL_OBJ;
        handleObjectTool(mBtn, mPress, mRelease);
    } else if (st.mapTool === TOOL_PEN || st.mapTool === TOOL_ERA) {
        handlePenEraser(mBtn, mPress, mRelease, tsw);
    } else if (st.mapTool === TOOL_FILL) {
        handleFill(mPress);
    } else if (st.mapTool === TOOL_RECT) {
        handleRect(mBtn, mPress, mRelease);
    } else if (st.mapTool === TOOL_SEL) {
        handleSelection(mBtn, mPress, mRelease);
    }

    // Pick tile from map (right-click)
    if (
        ui.press('mapView', view, mouse.RIGHT).pressed &&
        hover &&
        !isObjectLayer(st.mapLayer) &&
        hover.x >= 0 &&
        hover.x < mw &&
        hover.y >= 0 &&
        hover.y < mh
    ) {
        const raw = map.get(hover.x, hover.y, st.mapLayer);
        if (raw > 0) {
            st.mapTile = tileToSpr(raw);
            st.mapTool = TOOL_PEN;
            st.mapStampRect = null;
            showChosen(shell);
            status(`Picked sprite ${st.mapTile}`);
        }
    }

    // ── Sheet strip: scroll, zoom, click to choose a tile, Shift+drag for a stamp ──
    const scroll = stripScroll();
    pickFromStrip(shell, scroll, shift);
    st.mapPickScrollX = scroll.x;
    st.mapPickScrollY = scroll.y;

    // ── Viewport scroll with wheel (no ctrl) ──
    if (!ctrl) {
        const tsw = tileSizeW();
        const tsh = tileSizeH();
        // Shift turns the wheel sideways; a trackpad pans both ways without it
        if (!shift) {
            st.mapCamY = ui.scroll('mapCamY', view, st.mapCamY, {
                size: Math.floor(view.h / tsh),
                content: map.height(),
                step: 3,
            }).pos;
        }
        st.mapCamX = ui.scroll('mapCamX', view, st.mapCamX, {
            dir: 'row',
            size: Math.floor(view.w / tsw),
            content: map.width(),
            step: 3,
        }).pos;
    }

    // ── Layer switching (keyboard) ──
    if (st.mapLayer >= layers.length) st.mapLayer = Math.max(0, layers.length - 1);
    if (key.btnp(key.LBRACKET) && st.mapLayer > 0) {
        st.mapLayer--;
        st.mapObjSel = -1;
    }
    if (key.btnp(key.RBRACKET) && st.mapLayer < layers.length - 1) {
        st.mapLayer++;
        st.mapObjSel = -1;
    }
    if (st.mapTool === TOOL_OBJ && !isObjectLayer(st.mapLayer)) st.mapTool = TOOL_PEN;

    // Commit stroke on mouse release
    if (mRelease && st.mapTool !== TOOL_SEL) {
        if (mapHist.pending.length > 0) mapCommit();
        st.mapLastPenX = -1;
        st.mapLastPenY = -1;
    }

    // Undo (Ctrl+Z)
    const wantUndo = (ctrl && key.btnp(key.Z) && !shift) || command('undo');
    const wantRedo = (ctrl && (key.btnp(key.Y) || (shift && key.btnp(key.Z)))) || command('redo');
    if (wantUndo && st.mapSelFloat) {
        cancelFloat();
    } else if (wantUndo) {
        // With nothing to undo the map is as it was: it is not saved again
        if (undo(mapHist, applyMapOp)) {
            st.mapDirty = true;
            pushAsset('map');
        }
    }

    // Redo (Ctrl+Y or Ctrl+Shift+Z)
    if (wantRedo && st.mapSelFloat) {
        cancelFloat();
    } else if (wantRedo) {
        if (redo(mapHist, applyMapOp)) {
            st.mapDirty = true;
            pushAsset('map');
        }
    }

    // ── Tool buttons and switches (below the layer list) ──
    const { toolRow, switchRow } = shell;
    // Their tips open below the two rows, over neither
    const tipY = switchRow.y + switchRow.h + 1;
    const hit =
        updateToolbar('mapTools', MAP_TOOLS, toolRow.x, toolRow.y, tipY) ??
        updateToolbar('mapSwitches', MAP_SWITCHES, switchRow.x, switchRow.y, tipY);

    // ── Grid toggle ──
    if ((key.btnp(key.G) && !ctrl) || hit === 'grid') st.mapGridOn = !st.mapGridOn;

    // ── Ghost layers toggle ──
    if ((key.btnp(key.H) && !ctrl) || hit === 'ghost') st.mapGhostLayers = !st.mapGhostLayers;

    // ── Copy selection (Ctrl+C) ──
    if (ctrl && key.btnp(key.C) && (st.mapSelRect || st.mapSelFloat)) {
        let src = st.mapSelFloat;
        if (!src && st.mapSelRect) {
            const r = st.mapSelRect;
            const w = r.x1 - r.x0 + 1;
            const h = r.y1 - r.y0 + 1;
            const tiles = [];
            for (let ty = r.y0; ty <= r.y1; ty++) {
                for (let tx = r.x0; tx <= r.x1; tx++) {
                    tiles.push(map.get(tx, ty, st.mapLayer));
                }
            }
            src = { x: r.x0, y: r.y0, w, h, tiles };
        }
        if (src) {
            st.mapClipboard = { w: src.w, h: src.h, tiles: src.tiles.slice() };
            status(`Copied ${src.w}x${src.h}`);
        }
    }

    // ── Paste (Ctrl+V) ──
    if (ctrl && key.btnp(key.V) && st.mapClipboard) {
        if (st.mapSelFloat) dropSelection();
        const c = st.mapClipboard;
        const px = st.mapHoverX >= 0 ? st.mapHoverX : st.mapCamX;
        const py = st.mapHoverY >= 0 ? st.mapHoverY : st.mapCamY;
        st.mapSelFloat = { x: px, y: py, w: c.w, h: c.h, tiles: c.tiles.slice() };
        liftSource = null;
        st.mapSelRect = null;
        st.mapTool = TOOL_SEL;
        status(`Pasted ${c.w}x${c.h}`);
    }

    // ── Delete selection ──
    if (key.btnp(key.DELETE) && st.mapSelRect && !isObjectLayer(st.mapLayer)) {
        const r = st.mapSelRect;
        for (let ty = r.y0; ty <= r.y1; ty++) {
            for (let tx = r.x0; tx <= r.x1; tx++) {
                paintTile(tx, ty, 0);
            }
        }
        if (mapHist.pending.length > 0) mapCommit();
        st.mapSelRect = null;
        status('Cleared selection');
    }

    // ── Tool switch ──
    if (key.btnp(key.B) && !ctrl) {
        st.mapTool = TOOL_PEN;
        clearSel();
    }
    if (key.btnp(key.E) && !ctrl) {
        st.mapTool = TOOL_ERA;
        clearSel();
    }
    if (key.btnp(key.F) && !ctrl) {
        st.mapTool = TOOL_FILL;
        clearSel();
    }
    if (key.btnp(key.R) && !ctrl && !shift) {
        st.mapTool = TOOL_RECT;
        clearSel();
    }
    if (key.btnp(key.V) && !ctrl) st.mapTool = TOOL_SEL;
    if (key.btnp(key.O) && !ctrl) {
        st.mapTool = TOOL_OBJ;
        clearSel();
    }
    if (hit !== null && MAP_TOOL_IDS.includes(hit)) {
        st.mapTool = MAP_TOOL_IDS.indexOf(hit);
        if (st.mapTool !== TOOL_SEL) clearSel();
        if (st.mapTool === TOOL_OBJ && !isObjectLayer(st.mapLayer)) {
            status(`Objects need an object layer (${MOD_NAME}+Shift+O adds one)`);
        }
    }

    // ── Minimap toggle (M) ──
    if ((key.btnp(key.M) && !ctrl) || hit === 'minimap') st.mapMinimap = !st.mapMinimap;

    // ── Auto-tile toggle (Ctrl+A) ──
    if ((ctrl && key.btnp(key.A) && !shift) || hit === 'autoTile') {
        st.mapAutoTile = !st.mapAutoTile;
        status(`Auto-tile ${st.mapAutoTile ? 'ON' : 'OFF'}`);
    }

    // ── Define auto-tile group (Ctrl+Shift+A) ──
    if (ctrl && shift && key.btnp(key.A)) {
        const base = Math.floor(st.mapTile / 16) * 16;
        let exists = false;
        for (let i = 0; i < st.mapAutoGroups.length; i++) {
            if (st.mapAutoGroups[i] === base) {
                st.mapAutoGroups.splice(i, 1);
                exists = true;
                break;
            }
        }
        if (exists) {
            status(`Removed auto-tile group ${base}-${base + 15}`);
        } else {
            st.mapAutoGroups.push(base);
            status(`Added auto-tile group ${base}-${base + 15}`);
        }
    }

    // ── Add object layer (Ctrl+Shift+O) ──
    if (ctrl && shift && key.btnp(key.O) && layers.length < 8) {
        const name = `Objects ${layers.length}`;
        const newIdx = map.addObjectLayer(name);
        if (newIdx >= 0) {
            record(mapHist, { type: 'addLayer', idx: newIdx, name });
            mapCommit();
            ensureLayerVis(layers.length + 1);
            st.mapLayer = newIdx;
            st.mapTool = TOOL_OBJ;
            status('Object layer added');
        }
    }

    // ── Resize dialog (Ctrl+Shift+R) ──
    if (ctrl && shift && key.btnp(key.R)) {
        st.mapResizeMode = true;
        st.mapResizeW = `${map.width()}`;
        st.mapResizeH = `${map.height()}`;
        st.mapResizeField = 0;
    }

    // ── Rename layer (F2) ──
    if (key.btnp(key.F2)) {
        const layers2 = map.layers();
        st.mapRenameMode = true;
        st.mapRenameTxt = layers2[st.mapLayer] || `Layer ${st.mapLayer}`;
    }

    // ── Level picker (Ctrl+L) ──
    if (ctrl && key.btnp(key.L)) {
        st.mapLevelMode = true;
        st.mapLevelIdx = 0;
    }

    // ── Home — reset view ──
    if (key.btnp(key.HOME)) {
        st.mapCamX = 0;
        st.mapCamY = 0;
        st.mapZoom = mapOpenZoom();
    }

    // ── Save map (Ctrl+S) ──
    if (ctrl && key.btnp(key.S) && !shift) {
        if (st.mapSelFloat) dropSelection();
        saveMapToDisk();
    }
}

// ─── Tool handlers ───────────────────────────────────────────────────────────

function handlePenEraser(mBtn: boolean, _mPress: boolean, _mRelease: boolean, _ts: number) {
    const hover = tileUnderPointer();
    if (!hover) return;

    if (mBtn) {
        const mw = map.width();
        const mh = map.height();
        const tx = hover.x;
        const ty = hover.y;
        if (tx < 0 || tx >= mw || ty < 0 || ty >= mh) return;

        if (st.mapTool === TOOL_ERA) {
            if (st.mapAutoTile) {
                if (st.mapLastPenX >= 0 && (st.mapLastPenX !== tx || st.mapLastPenY !== ty)) {
                    const ddx = Math.abs(tx - st.mapLastPenX);
                    const ddy = Math.abs(ty - st.mapLastPenY);
                    const bsx = st.mapLastPenX < tx ? 1 : -1;
                    const bsy = st.mapLastPenY < ty ? 1 : -1;
                    let berr = ddx - ddy;
                    let cx = st.mapLastPenX;
                    let cy = st.mapLastPenY;
                    while (true) {
                        eraseAutoTile(cx, cy);
                        if (cx === tx && cy === ty) break;
                        const e2 = 2 * berr;
                        if (e2 > -ddy) {
                            berr -= ddy;
                            cx += bsx;
                        }
                        if (e2 < ddx) {
                            berr += ddx;
                            cy += bsy;
                        }
                    }
                } else {
                    eraseAutoTile(tx, ty);
                }
            } else if (st.mapLastPenX >= 0 && (st.mapLastPenX !== tx || st.mapLastPenY !== ty)) {
                bresenhamLine(st.mapLastPenX, st.mapLastPenY, tx, ty, 0);
            } else {
                paintTile(tx, ty, 0);
            }
        } else if (st.mapStampRect) {
            // Stamp brush — paint only when position changes
            if (st.mapLastPenX !== tx || st.mapLastPenY !== ty || st.mapLastPenX < 0) {
                paintStamp(tx, ty);
            }
        } else if (st.mapAutoTile && getAutoGroup(st.mapTile) >= 0) {
            if (st.mapLastPenX !== tx || st.mapLastPenY !== ty || st.mapLastPenX < 0) {
                paintAutoTile(tx, ty, st.mapTile);
            }
        } else {
            const newTile = sprToTile(st.mapTile);
            if (st.mapLastPenX >= 0 && (st.mapLastPenX !== tx || st.mapLastPenY !== ty)) {
                bresenhamLine(st.mapLastPenX, st.mapLastPenY, tx, ty, newTile);
            } else {
                paintTile(tx, ty, newTile);
            }
        }
        st.mapLastPenX = tx;
        st.mapLastPenY = ty;
    }
}

function handleFill(mPress: boolean) {
    if (!mPress) return;
    const hover = tileUnderPointer();
    if (!hover) return;
    const mw = map.width();
    const mh = map.height();
    if (hover.x < 0 || hover.x >= mw || hover.y < 0 || hover.y >= mh) return;
    floodFill(hover.x, hover.y, sprToTile(st.mapTile));
    if (mapHist.pending.length > 0) mapCommit();
}

function handleRect(mBtn: boolean, mPress: boolean, _mRelease: boolean) {
    const hover = tileUnderPointer();
    if (!hover) return;

    if (mPress && st.mapRectAnchor === null) {
        st.mapRectAnchor = { x: hover.x, y: hover.y };
        return;
    }

    if (!mBtn && st.mapRectAnchor !== null) {
        // Commit the rectangle
        const ax = st.mapRectAnchor.x;
        const ay = st.mapRectAnchor.y;
        const bx = hover.x;
        const by = hover.y;
        const x0 = Math.min(ax, bx);
        const y0 = Math.min(ay, by);
        const x1 = Math.max(ax, bx);
        const y1 = Math.max(ay, by);
        for (let ry = y0; ry <= y1; ry++) {
            for (let rx = x0; rx <= x1; rx++) {
                paintTile(rx, ry, sprToTile(st.mapTile));
            }
        }
        if (mapHist.pending.length > 0) mapCommit();
        st.mapRectAnchor = null;
    }
}

function handleSelection(mBtn: boolean, mPress: boolean, _mRelease: boolean) {
    const hover = tileUnderPointer();
    if (!hover) return;

    // Click while float exists — move or drop
    if (mPress && st.mapSelFloat) {
        const f = st.mapSelFloat;
        if (hover.x >= f.x && hover.x < f.x + f.w && hover.y >= f.y && hover.y < f.y + f.h) {
            st.mapSelDrag = { ox: hover.x - f.x, oy: hover.y - f.y };
            return;
        }
        dropSelection();
        return;
    }

    // Drag float
    if (mBtn && st.mapSelDrag && st.mapSelFloat) {
        st.mapSelFloat.x = hover.x - st.mapSelDrag.ox;
        st.mapSelFloat.y = hover.y - st.mapSelDrag.oy;
        return;
    }
    if (!mBtn && st.mapSelDrag) {
        st.mapSelDrag = null;
        return;
    }

    // Click inside existing selection — lift it
    if (mPress && st.mapSelRect) {
        const r = st.mapSelRect;
        if (hover.x >= r.x0 && hover.x <= r.x1 && hover.y >= r.y0 && hover.y <= r.y1) {
            liftSelection();
            const f = st.mapSelFloat;
            st.mapSelDrag = { ox: hover.x - f.x, oy: hover.y - f.y };
            return;
        }
        st.mapSelRect = null;
    }

    // Start new selection marquee
    if (mPress && !st.mapSelAnchor) {
        st.mapSelAnchor = { x: hover.x, y: hover.y };
        return;
    }

    // Drag — update selection rect
    if (mBtn && st.mapSelAnchor) {
        st.mapSelRect = {
            x0: Math.min(st.mapSelAnchor.x, hover.x),
            y0: Math.min(st.mapSelAnchor.y, hover.y),
            x1: Math.max(st.mapSelAnchor.x, hover.x),
            y1: Math.max(st.mapSelAnchor.y, hover.y),
        };
        return;
    }

    // Release — finalize selection
    if (!mBtn && st.mapSelAnchor) {
        if (st.mapSelRect) {
            const w = st.mapSelRect.x1 - st.mapSelRect.x0 + 1;
            const h = st.mapSelRect.y1 - st.mapSelRect.y0 + 1;
            status(`Selected ${w}x${h}`);
        }
        st.mapSelAnchor = null;
    }
}

function handleObjectTool(mBtn: boolean, mPress: boolean, _mRelease: boolean) {
    const mx = mouse.x();
    const my = mouse.y();
    const tw = tileW();
    const th = tileH();
    const tsw = tw * st.mapZoom;
    const tsh = th * st.mapZoom;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    const view = mapView();
    if (!inRect(view, mx, my)) return;

    // Convert mouse to pixel coords in map space
    const mapPx = ((mx - view.x) / tsw) * tw + st.mapCamX * tw;
    const mapPy = ((my - view.y) / tsh) * th + st.mapCamY * th;

    const objs = map.layerObjects(st.mapLayer);

    // Drag in progress
    if (mBtn && st.mapObjDrag && st.mapObjSel >= 0 && st.mapObjSel < objs.length) {
        if (st.mapObjDrag.resize) {
            const nw = Math.max(
                tw,
                Math.round(st.mapObjDrag.startW + (mapPx - st.mapObjDrag.anchorX)),
            );
            const nh = Math.max(
                th,
                Math.round(st.mapObjDrag.startH + (mapPy - st.mapObjDrag.anchorY)),
            );
            map.setObject(st.mapLayer, st.mapObjSel, { w: nw, h: nh });
        } else {
            const nx = Math.round(mapPx - st.mapObjDrag.ox);
            const ny = Math.round(mapPy - st.mapObjDrag.oy);
            map.setObject(st.mapLayer, st.mapObjSel, { x: nx, y: ny });
        }
        st.mapDirty = true;
        pushAsset('map');
        return;
    }
    if (!mBtn && st.mapObjDrag) {
        if (st.mapObjSel >= 0 && st.mapObjSel < objs.length) {
            const o = objs[st.mapObjSel];
            if (st.mapObjDrag.resize) {
                if (o.w !== st.mapObjDrag.startW || o.h !== st.mapObjDrag.startH) {
                    record(mapHist, {
                        type: 'resizeObj',
                        layer: st.mapObjDrag.layer,
                        idx: st.mapObjSel,
                        prevW: st.mapObjDrag.startW,
                        prevH: st.mapObjDrag.startH,
                        nextW: o.w,
                        nextH: o.h,
                    });
                    mapCommit();
                }
            } else if (o.x !== st.mapObjDrag.startX || o.y !== st.mapObjDrag.startY) {
                record(mapHist, {
                    type: 'moveObj',
                    layer: st.mapObjDrag.layer,
                    idx: st.mapObjSel,
                    prevX: st.mapObjDrag.startX,
                    prevY: st.mapObjDrag.startY,
                    nextX: o.x,
                    nextY: o.y,
                });
                mapCommit();
            }
        }
        st.mapObjDrag = null;
        return;
    }

    if (mPress) {
        // Hit test: find object under cursor
        let hit = -1;
        for (let i = objs.length - 1; i >= 0; i--) {
            const o = objs[i];
            const ow = o.w > 0 ? o.w : tw;
            const oh = o.h > 0 ? o.h : th;
            if (mapPx >= o.x && mapPx < o.x + ow && mapPy >= o.y && mapPy < o.y + oh) {
                hit = i;
                break;
            }
        }

        if (hit >= 0) {
            st.mapObjSel = hit;
            const o = objs[hit];
            const ow = o.w > 0 ? o.w : tw;
            const oh = o.h > 0 ? o.h : th;
            // Check if near bottom-right corner for resize
            const hDistX = tw * 0.6;
            const hDistY = th * 0.6;
            if (Math.abs(mapPx - (o.x + ow)) < hDistX && Math.abs(mapPy - (o.y + oh)) < hDistY) {
                st.mapObjDrag = {
                    resize: true,
                    startW: ow,
                    startH: oh,
                    startX: o.x,
                    startY: o.y,
                    anchorX: mapPx,
                    anchorY: mapPy,
                    layer: st.mapLayer,
                };
            } else {
                st.mapObjDrag = {
                    ox: mapPx - o.x,
                    oy: mapPy - o.y,
                    startX: o.x,
                    startY: o.y,
                    layer: st.mapLayer,
                };
            }
        } else if (shift) {
            // Shift+click: add new object
            const name = `obj_${st.mapObjCounter}`;
            st.mapObjCounter++;
            const snapX = Math.floor(mapPx / tw) * tw;
            const snapY = Math.floor(mapPy / th) * th;
            const obj = {
                name,
                type: '',
                x: snapX,
                y: snapY,
                w: tw * 2,
                h: th * 2,
            };
            const idx = map.addObject(st.mapLayer, obj);
            if (idx >= 0) {
                record(mapHist, { type: 'addObj', layer: st.mapLayer, idx, obj });
                mapCommit();
                st.mapObjSel = idx;
                st.mapDirty = true;
                pushAsset('map');
                status(`Added ${name}`);
            }
        } else {
            st.mapObjSel = -1;
        }
    }

    // Delete selected object
    if (key.btnp(key.DELETE) && st.mapObjSel >= 0 && st.mapObjSel < objs.length) {
        // Every field and the props: undo puts the object back as it was
        const obj = objectSpec(st.mapLayer, st.mapObjSel);
        map.removeObject(st.mapLayer, st.mapObjSel);
        record(mapHist, {
            type: 'removeObj',
            layer: st.mapLayer,
            idx: st.mapObjSel,
            obj,
        });
        mapCommit();
        status('Removed object');
        st.mapObjSel = -1;
        st.mapDirty = true;
        pushAsset('map');
    }
}

function updateResizeDialog() {
    const limits = { allow: DIGITS, max: 4 };
    const field =
        st.mapResizeField === 0
            ? promptField('mapW', st.mapResizeW, limits)
            : promptField('mapH', st.mapResizeH, limits);

    if (st.mapResizeField === 0) st.mapResizeW = field.text;
    else st.mapResizeH = field.text;

    if (key.btnp(key.TAB)) {
        st.mapResizeField = st.mapResizeField === 0 ? 1 : 0;
        return;
    }
    if (field.cancelled) {
        st.mapResizeMode = false;
        return;
    }
    if (field.submitted) {
        const w = parseInt(st.mapResizeW, 10) || 0;
        const h = parseInt(st.mapResizeH, 10) || 0;
        if (w >= 1 && w <= 4096 && h >= 1 && h <= 4096) {
            // Cropping drops tiles: the history keeps them, so the resize can be undone
            record(mapHist, snapshotTiles());
            if (map.resize(w, h)) {
                mapCommit();
                status(`Resized to ${w}x${h}`);
            } else {
                mapHist.pending = [];
                status('Could not resize the map');
            }
        } else {
            status('Invalid size (1-4096)');
        }
        st.mapResizeMode = false;
    }
}

function updateRenameDialog() {
    const field = promptField('mapLayerName', st.mapRenameTxt, { max: 31 });

    st.mapRenameTxt = field.text;
    if (field.cancelled) {
        st.mapRenameMode = false;
        return;
    }
    if (field.submitted) {
        const name = st.mapRenameTxt.trim();
        if (name.length > 0) {
            map.renameLayer(st.mapLayer, name);
            st.mapDirty = true;
            pushAsset('map');
            status('Renamed layer');
        }
        st.mapRenameMode = false;
    }
}

function updateLevelPicker() {
    const levels = map.levels();
    if (key.btnp(key.ESCAPE)) {
        st.mapLevelMode = false;
        return;
    }
    if (key.btnp(key.UP) && st.mapLevelIdx > 0) st.mapLevelIdx--;
    if (key.btnp(key.DOWN) && st.mapLevelIdx < levels.length) st.mapLevelIdx++;
    if (key.btnp(key.ENTER)) {
        // The level on screen is written to its own file before another is shown
        clearSel();
        const file = currentLevelFile();
        if (st.mapDirty || (file !== null && readText(file) === undefined)) {
            if (!saveMapToDisk(true)) {
                st.mapLevelMode = false;
                return;
            }
        }
        if (st.mapLevelIdx < levels.length) {
            map.load(levels[st.mapLevelIdx]);
            status(`Loaded ${levels[st.mapLevelIdx]}`);
        } else if (levels.length >= maxLevels()) {
            status(`A cart has at most ${maxLevels()} maps`);
        } else {
            let n = levels.length;
            while (levels.includes(`level_${n}`)) n++;
            const name = `level_${n}`;
            // The new level's file is listed in cart.json first: if that fails, no level
            const path = reserveLevelFile(name);
            if (path === null) {
                status('Could not add a level: cart.json has unsaved edits or cannot be written');
            } else if (!map.create(64, 64, name)) {
                // No level was made: its file is not left listed in cart.json
                releaseLevelFile(name, path);
                status(`Could not create ${name}`);
            } else {
                saveMapToDisk(true);
                status(`Created ${name} in ${path}`);
            }
        }
        // What is on screen is another level: its history and selection are not this one's
        st.mapLevelMode = false;
        st.mapLayer = 0;
        st.mapCamX = 0;
        st.mapCamY = 0;
        st.mapSelRect = null;
        st.mapSelFloat = null;
        st.mapObjSel = -1;
        mapHist.undoStack.length = 0;
        mapHist.redoStack.length = 0;
        mapHist.pending.length = 0;
        pushAsset('map');
    }
}

// ─── Camera helpers ──────────────────────────────────────────────────────────

function maxCamX() {
    const tsw = tileSizeW();
    return Math.max(0, map.width() - Math.floor(mapView().w / tsw));
}

function maxCamY() {
    const tsh = tileSizeH();
    return Math.max(0, map.height() - Math.floor(mapView().h / tsh));
}

function clampCam() {
    st.mapCamX = clamp(st.mapCamX, 0, maxCamX());
    st.mapCamY = clamp(st.mapCamY, 0, maxCamY());
}

/** A pan in progress: the drag distance it began at and the tiles it has moved the camera by. */
interface PanDrag {
    fromX: number;
    fromY: number;
    tilesX: number;
    tilesY: number;
}
const midPan: PanDrag = { fromX: 0, fromY: 0, tilesX: 0, tilesY: 0 };
const spacePan: PanDrag = { fromX: 0, fromY: 0, tilesX: 0, tilesY: 0 };

/**
 * Move the camera by a drag. The tiles are worked out from the whole drag
 * distance and only the difference to last frame is applied, so a slow drag
 * is not rounded away and the keys and the wheel still work while dragging.
 */
function panByDrag(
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

// ─── Draw ────────────────────────────────────────────────────────────────────

/** Mark the sheet strip of a layout: the auto-tile groups, and the tile or stamp chosen. */
function drawStripMarks(shell: Shell, scroll: StripScroll): void {
    const sheetCols = stripCols();
    if (sheetCols > 0) {
        // Auto-tile group indicator: a dot in the sprite's top-right corner
        if (st.mapAutoTile) {
            const { stripTiles } = shell;
            stripClip(shell);
            for (let row = scroll.y; row < stripRows(); row++) {
                if (stripBlock(shell, scroll, scroll.x, row).y >= stripTiles.y + stripTiles.h)
                    break;
                for (let col = scroll.x; col < sheetCols; col++) {
                    const cell = stripBlock(shell, scroll, col, row);
                    if (cell.x >= stripTiles.x + stripTiles.w) break;
                    if (getAutoGroup(row * sheetCols + col) < 0) continue;
                    gfx.rectfill(
                        cell.x + cell.w - 4,
                        cell.y + 1,
                        cell.x + cell.w - 2,
                        cell.y + 3,
                        UI_GREEN,
                    );
                }
            }
            gfx.clip();
        }
        const stamp = st.mapStampRect;
        if (stamp) {
            const w = stamp.x1 - stamp.x0 + 1;
            const h = stamp.y1 - stamp.y0 + 1;
            outlineInStrip(shell, scroll, stamp.x0, stamp.y0, w, h, UI_BLUE);
        } else {
            const col = st.mapTile % sheetCols;
            outlineInStrip(shell, scroll, col, Math.floor(st.mapTile / sheetCols));
        }
    }
}

/** The status bar: the layer, zoom, tool and place on the map, and the level's name. */
function drawFooter(footer: DithrRect, layerCount: number): void {
    const footY = footer.y;
    fillRect(footer, FOOTBG);
    const footTextY = textMid(footY, footer.h);
    const toolNames = ['pen', 'era', 'fill', 'rect', 'sel', 'obj'];
    let info = `L:${st.mapLayer}/${layerCount - 1} Z:${st.mapZoom}x ${toolNames[st.mapTool]}`;
    if (st.mapAutoTile) info += ' AT';
    if (st.mapHoverX >= 0) info += ` (${st.mapHoverX},${st.mapHoverY})`;
    else info += ` (${st.mapCamX},${st.mapCamY})`;
    if (st.mapStampRect) {
        const sw2 = st.mapStampRect.x1 - st.mapStampRect.x0 + 1;
        const sh2 = st.mapStampRect.y1 - st.mapStampRect.y0 + 1;
        info += ` stamp:${sw2}x${sh2}`;
    }
    if (st.mapObjSel >= 0 && isObjectLayer(st.mapLayer)) {
        const objs = map.layerObjects(st.mapLayer);
        if (st.mapObjSel < objs.length) {
            const o = objs[st.mapObjSel];
            info += ` [${o.name || 'obj'}]`;
        }
    }
    if (st.mapDirty) info = `* ${info}`;
    gfx.print(info, CW, footTextY, FOOTFG);
    // Level name on right
    const lvl = map.currentLevel();
    if (lvl) gfx.print(lvl, footer.x + footer.w - (lvl.length + 1) * CW, footTextY, FOOTFG);
    // A status message or a hint lies over it
    drawStatus(footer);
}

export function drawMapEditor() {
    const mw = map.width();
    const mh = map.height();
    if (mw === 0 || mh === 0) {
        return;
    }

    const layers = map.layers();
    if (sheetViewOpen()) {
        const sheet = sheetViewShell();
        drawStrip(sheet, viewScroll);
        drawStripMarks(sheet, viewScroll);
        drawFooter(sheet.footer, layers.length);
        drawStripHover(sheet, viewScroll);
        return;
    }

    const sw = gfx.sheetW();
    const sh = gfx.sheetH();
    const sheetCols = sw > 0 ? Math.floor(sw / tileW()) : 0;
    const sheetRows = sh > 0 ? Math.floor(sh / tileH()) : 0;
    const sheetCount = sheetCols * sheetRows;
    const tsw = tileSizeW();
    const tsh = tileSizeH();
    const shell = mapShell(layers.length);
    const { view, minimap, side, layerPanel, footer } = shell;
    const visCols = Math.ceil(view.w / tsw) + 1;
    const visRows = Math.ceil(view.h / tsh) + 1;
    const tw = tileW();
    const th = tileH();
    const zoomed1 = st.mapZoom === 1;
    const srcs = tileSrcTable(sheetCols, tw, th);

    // ── Map viewport: tiles in the content layer ──
    // map.draw cuts tiles of the cart's tile size from the sheet and spaces the cells by it
    const drawTiles = (li: number) => {
        // At one pixel to a pixel the engine draws the whole layer in one call
        if (zoomed1 && sheetCols > 0) {
            map.draw(st.mapCamX, st.mapCamY, view.x, view.y, visCols, visRows, li);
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

    // Tile preview on cursor (ghost of selected tile/stamp)
    if (
        st.mapHoverX >= 0 &&
        st.mapHoverY >= 0 &&
        st.mapTool === TOOL_PEN &&
        sheetCols > 0 &&
        !st.mapSelFloat
    ) {
        const hx = view.x + (st.mapHoverX - st.mapCamX) * tsw;
        const hy = view.y + (st.mapHoverY - st.mapCamY) * tsh;
        if (inRect(view, hx, hy)) {
            if (st.mapStampRect) {
                const sr = st.mapStampRect;
                for (let dy = sr.y0; dy <= sr.y1; dy++) {
                    for (let dx = sr.x0; dx <= sr.x1; dx++) {
                        const sprIdx = stampIndex(dx, dy);
                        if (sprIdx >= sheetCount) continue;
                        const srcX = (sprIdx % sheetCols) * tw;
                        const srcY = Math.floor(sprIdx / sheetCols) * th;
                        const px = hx + (dx - sr.x0) * tsw;
                        const py = hy + (dy - sr.y0) * tsh;
                        gfx.sspr(srcX, srcY, tw, th, px, py, tsw, tsh);
                    }
                }
            } else {
                const srcX = (st.mapTile % sheetCols) * tw;
                const srcY = Math.floor(st.mapTile / sheetCols) * th;
                gfx.sspr(srcX, srcY, tw, th, hx, hy, tsw, tsh);
            }
        }
    }
    endContent();

    // ── Map viewport: marks over the tiles ──
    gfx.clip(view.x, view.y, view.w, view.h);

    // Objects of other layers, unless ghost mode hides those layers
    if (!st.mapGhostLayers) {
        for (let li = 0; li < layers.length; li++) {
            if (li === st.mapLayer || !isLayerVisible(li) || !isObjectLayer(li)) continue;
            const objs = map.layerObjects(li);
            const camPx = st.mapCamX * tw;
            const camPy = st.mapCamY * th;
            const ghostScale = st.mapZoom;
            for (let oi = 0; oi < objs.length; oi++) {
                const o = objs[oi];
                const ox = view.x + (o.x - camPx) * ghostScale;
                const oy = view.y + (o.y - camPy) * ghostScale;
                const ow2 = Math.max(o.w * ghostScale, 4);
                const oh2 = Math.max(o.h * ghostScale, 4);
                gfx.rect(
                    Math.floor(ox),
                    Math.floor(oy),
                    Math.floor(ox + ow2 - 1),
                    Math.floor(oy + oh2 - 1),
                    UI_GREEN,
                );
            }
        }
    }

    // Rect tool preview
    if (st.mapRectAnchor !== null && st.mapHoverX >= 0) {
        const ax = st.mapRectAnchor.x;
        const ay = st.mapRectAnchor.y;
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
        gfx.rect(px0, py0, px1, py1, UI_BLUE);
    }

    // Floating selection outline
    if (st.mapSelFloat && sheetCols > 0) {
        const f = st.mapSelFloat;
        const fx0 = view.x + (f.x - st.mapCamX) * tsw;
        const fy0 = view.y + (f.y - st.mapCamY) * tsh;
        gfx.rect(fx0, fy0, fx0 + f.w * tsw - 1, fy0 + f.h * tsh - 1, UI_BLUE);
    }

    // Grid overlay
    if (st.mapGridOn) {
        for (let c = 0; c <= visCols; c++) {
            const x = view.x + c * tsw;
            gfx.line(x, view.y, x, view.y + view.h - 1, GRIDC);
        }
        for (let r = 0; r <= visRows; r++) {
            const y = view.y + r * tsh;
            gfx.line(view.x, y, view.x + view.w - 1, y, GRIDC);
        }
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
        const scale = st.mapZoom;
        for (let i = 0; i < objs.length; i++) {
            const o = objs[i];
            const ox = view.x + (o.x - camPx) * scale;
            const oy = view.y + (o.y - camPy) * scale;
            const ow = Math.max(o.w * scale, 4);
            const oh = Math.max(o.h * scale, 4);
            const col = i === st.mapObjSel ? UI_BLUE : UI_GREEN;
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
            const sox = view.x + (so.x - camPx) * scale;
            const soy = view.y + (so.y - camPy) * scale;
            const sow = Math.max(so.w * scale, 4);
            const soh = Math.max(so.h * scale, 4);
            const hx = Math.floor(sox + sow - 3);
            const hy = Math.floor(soy + soh - 3);
            gfx.rectfill(hx, hy, hx + 4, hy + 4, UI_BLUE);
        }
    }

    gfx.clip(); // reset clip

    // ── Minimap overlay ──
    if (minimap.w > 0) {
        const mmW = minimap.w;
        const mmH = minimap.h;
        const mmX = minimap.x;
        const mmY = minimap.y;
        // Background
        gfx.rectfill(mmX - 1, mmY - 1, mmX + mmW, mmY + mmH, UI_BLACK);
        // Tiles — the active layer, sampled; made again only when the map changes
        for (const run of minimapRuns(mmW, mmH, mw, mh)) {
            gfx.line(
                mmX + run[0],
                mmY + run[1],
                mmX + run[0] + run[2] - 1,
                mmY + run[1],
                UI_LIGHT_GREY,
            );
        }
        // Viewport indicator
        const visCols2 = Math.floor(view.w / tsw);
        const visRows2 = Math.floor(view.h / tsh);
        const vx0 = mmX + Math.floor((st.mapCamX / mw) * mmW);
        const vy0 = mmY + Math.floor((st.mapCamY / mh) * mmH);
        const vx1 = vx0 + Math.max(Math.floor((visCols2 / mw) * mmW), 1);
        const vy1 = vy0 + Math.max(Math.floor((visRows2 / mh) * mmH), 1);
        gfx.rect(vx0, vy0, Math.min(vx1, mmX + mmW - 1), Math.min(vy1, mmY + mmH - 1), FG);
    }

    // ── Sheet strip: the tile or stamp chosen is outlined ──
    const scroll = stripScroll();
    drawStrip(shell, scroll);
    drawStripMarks(shell, scroll);

    // ── Left panel: the layer list ──
    const layerPanelY = layerPanel.y;
    const panelRight = layerPanel.x + layerPanel.w - 1;
    fillRect(side, GUTBG);
    gfx.line(side.x + side.w, side.y, side.x + side.w, side.y + side.h - 1, SEPC);

    // Layer panel
    gfx.rectfill(
        layerPanel.x,
        layerPanelY + 1,
        panelRight,
        layerPanelY + layerPanel.h - 1,
        PANELBG,
    );
    ensureLayerVis(layers.length);
    for (let i = 0; i < layers.length; i++) {
        const ly = layerPanelY + 1 + i * layerRowH();
        const isActive = i === st.mapLayer;
        if (isActive) gfx.rectfill(layerPanel.x, ly, panelRight, ly + layerRowH() - 1, SELBG);
        const vis = st.mapLayerVis[i];
        gfx.print(vis ? '*' : '-', layerPanel.x + 2, ly + 1, vis ? FG : UI_DARK_GREY);
        let name = layers[i] || `Layer ${i}`;
        const isObj = isObjectLayer(i);
        if (isObj) name = `\u25A1${name}`;
        if (name.length > LAYER_NAME_MAX) name = `${name.slice(0, LAYER_NAME_MAX - 1)}\u2026`;
        gfx.print(name, layerPanel.x + 2 + CW * 2, ly + 1, isActive ? FG : UI_LIGHT_GREY);
    }

    // Add/remove layer buttons
    const btnY = layerPanelY + 1 + layers.length * layerRowH() + 1;
    gfx.print('[+]', layerPanel.x + 2, btnY, layers.length < 8 ? FG : UI_DARK_GREY);
    gfx.print('[-]', layerPanel.x + 2 + CW * 4, btnY, layers.length > 1 ? FG : UI_DARK_GREY);

    // Tool buttons and switches
    drawToolbar('mapTools', MAP_TOOLS, shell.toolRow.x, shell.toolRow.y, toolLit);
    drawToolbar('mapSwitches', MAP_SWITCHES, shell.switchRow.x, shell.switchRow.y, toolLit);

    // Recently used tiles and stamps, each fitted to its cell; the one chosen is outlined
    const recents = recentTiles();
    if (recents.length > 0) {
        const { recent, recentLabel } = shell;
        const perRow = recentCols(recent);
        const now = chosenTile();
        const under = ui.cell(recent, RECENT_CELL, RECENT_CELL, {
            cols: perRow,
            count: recents.length,
        });
        gfx.print('RECENT', recentLabel.x, recentLabel.y, GUTFG);
        for (let i = 0; i < recents.length; i++) {
            const used = recents[i];
            const cell = {
                x: recent.x + (i % perRow) * RECENT_CELL,
                y: recent.y + Math.floor(i / perRow) * RECENT_CELL,
                w: RECENT_CELL,
                h: RECENT_CELL,
            };
            const srcW = used.w * tw;
            const srcH = used.h * th;
            const fit = Math.min(RECENT_CELL / srcW, RECENT_CELL / srcH);
            const scale = fit >= 1 ? Math.floor(fit) : fit;
            const picW = Math.max(1, Math.floor(srcW * scale));
            const picH = Math.max(1, Math.floor(srcH * scale));
            const pic = {
                x: cell.x + Math.floor((RECENT_CELL - picW) / 2),
                y: cell.y + Math.floor((RECENT_CELL - picH) / 2),
                w: picW,
                h: picH,
            };
            beginContent(pic);
            gfx.sspr(
                (used.tile % sheetCols) * tw,
                Math.floor(used.tile / sheetCols) * th,
                srcW,
                srcH,
                pic.x,
                pic.y,
                picW,
                picH,
            );
            endContent();
            if (sameTile(used, now)) {
                gfx.rect(cell.x, cell.y, cell.x + cell.w - 1, cell.y + cell.h - 1, FG);
            } else if (under && under.index === i) {
                gfx.rect(cell.x, cell.y, cell.x + cell.w - 1, cell.y + cell.h - 1, UI_LIGHT_GREY);
            }
        }
    }

    drawFooter(footer, layers.length);

    // ── The tile under the pointer in the sheet strip, enlarged ──
    if (!st.mapResizeMode && !st.mapRenameMode && !st.mapLevelMode) drawStripHover(shell, scroll);

    // ── Resize dialog overlay ──
    if (st.mapResizeMode) drawResizeDialog();

    // ── Rename dialog overlay ──
    if (st.mapRenameMode) drawRenameDialog();

    // ── Level picker overlay ──
    if (st.mapLevelMode) drawLevelPicker();
}

/** The minimap's lit pixels as runs [x, y, length], and what they were made from. */
let miniRuns: number[][] = [];
let miniKey = '';

function minimapRuns(mmW: number, mmH: number, mw: number, mh: number): number[][] {
    const key = `${lastEditOf('map')}:${map.currentLevel()}:${st.mapLayer}:${mmW}x${mmH}:${mw}x${mh}`;
    if (key === miniKey) return miniRuns;
    miniKey = key;
    miniRuns = [];
    for (let py = 0; py < mmH; py++) {
        const ty = Math.floor((py / mmH) * mh);
        let from = -1;
        for (let px = 0; px <= mmW; px++) {
            const lit = px < mmW && map.get(Math.floor((px / mmW) * mw), ty, st.mapLayer) > 0;
            if (lit && from < 0) from = px;
            else if (!lit && from >= 0) {
                miniRuns.push([from, py, px - from]);
                from = -1;
            }
        }
    }
    return miniRuns;
}

/** Fill and outline a dialog box. */
function drawDialogBox(box: DithrRect, title: DithrRect, heading: string) {
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    gfx.print(heading, title.x, title.y, FG);
}

function drawResizeDialog() {
    const { box, title, body, hint } = dialog(CW * 36, CH * 7 + 4);
    drawDialogBox(box, title, 'Resize Map');

    const wVal = parseInt(st.mapResizeW, 10) || 0;
    const hVal = parseInt(st.mapResizeH, 10) || 0;
    const wOk = wVal >= 1 && wVal <= 4096;
    const hOk = hVal >= 1 && hVal <= 4096;

    let fy = body.y;
    gfx.print('W:', body.x, fy, st.mapResizeField === 0 ? FG : UI_LIGHT_GREY);
    if (st.mapResizeField === 0)
        printPrompt('mapW', st.mapResizeW, body.x + CW * 3, fy, wOk ? FG : UI_RED);
    else gfx.print(st.mapResizeW, body.x + CW * 3, fy, wOk ? FG : UI_RED);
    fy += CH + 4;
    gfx.print('H:', body.x, fy, st.mapResizeField === 1 ? FG : UI_LIGHT_GREY);
    if (st.mapResizeField === 1)
        printPrompt('mapH', st.mapResizeH, body.x + CW * 3, fy, hOk ? FG : UI_RED);
    else gfx.print(st.mapResizeH, body.x + CW * 3, fy, hOk ? FG : UI_RED);
    gfx.print('Tab:switch Enter:ok Esc:cancel', hint.x, hint.y, UI_LIGHT_GREY);
}

function drawRenameDialog() {
    const { box, title, body, hint } = dialog(CW * 40, CH * 5);
    drawDialogBox(box, title, 'Rename Layer');
    // The longest name, 31 characters, fits the box
    printPrompt('mapLayerName', st.mapRenameTxt, body.x, body.y, FG);
    gfx.print('Enter:ok Esc:cancel', hint.x, hint.y, UI_LIGHT_GREY);
}

function drawLevelPicker() {
    const levels = map.levels();
    const count = levels.length + 1;
    const { box, title, body, hint } = dialog(CW * 36, count * (CH + 2) + CH * 3 + 6);
    const rowLeft = box.x + 2;
    const rowRight = box.x + box.w - 3;
    drawDialogBox(box, title, 'Levels');
    let ly = body.y;
    for (let i = 0; i < levels.length; i++) {
        const isCur = levels[i] === map.currentLevel();
        const isSel = i === st.mapLevelIdx;
        if (isSel) gfx.rectfill(rowLeft, ly, rowRight, ly + CH + 1, SELBG);
        gfx.print((isCur ? '> ' : '  ') + levels[i], body.x, ly, FG);
        ly += CH + 2;
    }
    const isSel = st.mapLevelIdx === levels.length;
    if (isSel) gfx.rectfill(rowLeft, ly, rowRight, ly + CH + 1, SELBG);
    gfx.print('  + New level', body.x, ly, UI_GREEN);
    gfx.print('Enter:select Esc:close', hint.x, hint.y, UI_LIGHT_GREY);
}
