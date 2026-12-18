// ─── The map tab ─────────────────────────────────────────────────────────────
//
// What the mouse and the keys do to the map: the tools, the selection, the
// objects, and what the panes ask for. The tab is laid out by map_layout.ts,
// the panes are map_panes.ts, the view map_view.ts, the history
// map_history.ts, and the project's maps and their files map_files.ts.

import { command } from './commands.js';
import {
    CW,
    FOOTBG,
    FOOTFG,
    MAP_ZOOM_MAX,
    TAB_SPRITES,
    UI_BLUE,
    UI_GREEN,
    textMid,
} from './config.js';
import { readText, writeText } from './fileio.js';
import { MOD_NAME, mapOpenZoom, modKey, status, tileH, tileW } from './helpers.js';
import { drawStatus, hint, hintOver } from './hint.js';
import { bodyRect, fillRect, inRect } from './layout.js';
import type { Shell } from './layout.js';
import { currentLevelFile, setLevelFile } from './levels.js';
import { pushAsset } from './live.js';
import { askMap, askName, askSure } from './map_ask.js';
import {
    MAP_NAME_MAX,
    NEW_MAP_SIZE,
    deleteMap,
    duplicateMap,
    newMap,
    newMapName,
    renameMap,
    showMap,
} from './map_files.js';
import {
    applyMapOp,
    ensureLayerVis,
    isObjectLayer,
    mapCommit,
    mapHist,
    objectSpec,
    revertStroke,
    snapshotTiles,
} from './map_history.js';
import type { MapOp } from './map_history.js';
import {
    LAYER_NAME_MAX,
    chooseLayer,
    deleteLayer,
    duplicateLayer,
    moveLayer,
    newLayer,
    renameLayer,
    showLayer,
} from './map_layers.js';
import { mapShell } from './map_layout.js';
import {
    drawLayersPane,
    drawMapSideShut,
    drawMapsPane,
    drawTilePane,
    drawZoomBox,
} from './map_panes.js';
import type { LayersAsk, MapsAsk } from './map_panes.js';
import {
    TOOL_ERA,
    TOOL_FILL,
    TOOL_OBJ,
    TOOL_PEN,
    TOOL_RECT,
    TOOL_SEL,
    chooseRecent,
    chooseSize,
    chosenTile,
    getAutoGroup,
    noteRecent,
    sheetTileCount,
    sprToTile,
    stampIndex,
    tileToSpr,
} from './map_tiles.js';
import {
    clampCam,
    drawMapView,
    drawMinimap,
    goToMini,
    holdView,
    maxCam,
    midPan,
    panByDrag,
    spacePan,
    tileSizeH,
    tileSizeW,
    tileUnderPointer,
    viewHasPointer,
    viewTiles,
    zoomMap,
    zoomMiddle,
} from './map_view.js';
import { files } from './project.js';
import { drawRail } from './rail.js';
import type { RailButton } from './rail.js';
import {
    closeSheetView,
    drawSheetPane,
    drawStrip,
    drawStripHover,
    openSheetView,
    outlineInStrip,
    overStrip,
    sheetCols as stripCols,
    sheetRows as stripRows,
    sheetViewOpen,
    sheetViewShell,
    showInStrip,
    stripBlock,
    stripClip,
    updateStrip,
    viewScroll,
} from './sheet_strip.js';
import type { StripScroll } from './sheet_strip.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import { record, redo, undo } from './stroke_history.js';
import { ICONS } from './toolbar.js';
import * as kit from './uikit/index.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** The tools, in the order of their numbers. */
const MAP_TOOLS: Omit<RailButton, 'on'>[] = [
    { id: 'pen', icon: ICONS.pen, name: 'Pen', key: 'B' },
    { id: 'eraser', icon: ICONS.eraser, name: 'Eraser', key: 'E' },
    { id: 'fill', icon: ICONS.fill, name: 'Fill', key: 'F' },
    { id: 'rect', icon: ICONS.rect, name: 'Rectangle', key: 'R' },
    { id: 'select', icon: ICONS.select, name: 'Select', key: 'V' },
    { id: 'object', icon: ICONS.object, name: 'Objects', key: 'O' },
];

/** The switches of the rail. */
function railSwitches(): RailButton[] {
    return [
        { id: 'grid', icon: ICONS.grid, name: 'Grid', key: 'G', on: st.mapGridOn },
        {
            id: 'ghost',
            icon: ICONS.ghost,
            name: 'Other layers',
            key: 'H',
            tip: 'Show the layers that are not chosen too',
            on: !st.mapGhostLayers,
        },
        { id: 'minimap', icon: ICONS.minimap, name: 'Minimap', key: 'M', on: st.mapMinimap },
    ];
}

/** Choose a tool; a selection is put down unless it is the tool for one. */
function chooseTool(tool: number): void {
    st.mapTool = tool;
    if (tool !== TOOL_SEL) clearSel();
    if (tool === TOOL_OBJ && !isObjectLayer(st.mapLayer)) {
        status(`Objects need an object layer (${MOD_NAME}+Shift+O adds one)`);
    }
}

/** Do what a button of the rail does. */
function pressRail(id: string): void {
    if (id === 'grid') st.mapGridOn = !st.mapGridOn;
    else if (id === 'ghost') st.mapGhostLayers = !st.mapGhostLayers;
    else if (id === 'minimap') st.mapMinimap = !st.mapMinimap;
    else chooseTool(MAP_TOOLS.findIndex((tool) => tool.id === id));
}

/**
 * Whether the keys are a control's: a number is typed into a pane, or a menu
 * is open. The press that ends that neither paints nor chooses.
 */
let busy = false;

/** Whether a key went down that is not a control's. */
function tapped(code: number): boolean {
    return !busy && key.btnp(code);
}

/** What the mouse does where nothing asks it. */
const NO_PRESS: DithrUiPress = {
    hover: false,
    held: false,
    pressed: false,
    released: false,
    clicked: false,
    x: 0,
    y: 0,
    dragX: 0,
    dragY: 0,
    clicks: 0,
};

/** Where the map tab has scrolled the sheet to, read from and written back to the state. */
function stripScroll(): StripScroll {
    return { x: st.mapPickScrollX, y: st.mapPickScrollY };
}

/** Scroll the sheet of a layout to show the tile or stamp chosen. */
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
 * Take the mouse for the sheet of a layout, scrolled to `scroll`: a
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

// ─── The map's size ──────────────────────────────────────────────────────────

/** Change the size of the map shown; says what stopped it, or ''. */
function resizeMap(w: number, h: number): string {
    if (w === map.width() && h === map.height()) return '';
    settleMap();
    // Cropping drops tiles: the history keeps them, so the resize can be undone
    record(mapHist, snapshotTiles());
    if (!map.resize(w, h)) {
        mapHist.pending = [];
        return 'There is no room for a map of that size';
    }
    mapCommit();
    clampCam();
    status(`Resized to ${w}x${h}`);
    return '';
}

// ─── What the panes ask for ──────────────────────────────────────────────────

/** Ask for a new map's name and size. */
function askNewMap(): void {
    askMap({
        title: 'NEW MAP',
        go: 'CREATE',
        name: newMapName(),
        max: MAP_NAME_MAX,
        size: { w: NEW_MAP_SIZE, h: NEW_MAP_SIZE },
        note: 'It gets a file of its own in the project',
        run: newMap,
    });
}

/** Ask for the name and the size of the map shown. */
function askSettings(): void {
    askMap({
        title: 'MAP SETTINGS',
        go: 'APPLY',
        name: map.currentLevel(),
        max: MAP_NAME_MAX,
        size: { w: map.width(), h: map.height() },
        note: `Kept in ${currentLevelFile() ?? 'no file yet'}`,
        run: (name, w, h) => renameMap(name) || resizeMap(w, h),
    });
}

/** Do what a press on MAPS asked for. */
function doMaps(ask: MapsAsk): void {
    if (typeof ask === 'number') showMap(ask);
    else if (ask === 'new') askNewMap();
    else if (ask === 'settings') askSettings();
    else if (ask === 'rename') {
        askName('RENAME MAP', map.currentLevel(), MAP_NAME_MAX, renameMap);
    } else if (ask === 'duplicate') duplicateMap();
    else if (ask === 'fold') st.mapSideShut = true;
    else if (ask === 'delete') {
        askSure(
            `Delete the map ${map.currentLevel()} and its file ${currentLevelFile() ?? ''}? ` +
                'They cannot be brought back.',
            deleteMap,
        );
    }
}

/** Ask for another name for the layer chosen. */
function askLayerName(): void {
    const name = map.layers()[st.mapLayer] || `Layer ${st.mapLayer}`;
    askName('RENAME LAYER', name, LAYER_NAME_MAX, renameLayer);
}

/** Do what a press on LAYERS asked for. */
function doLayers(ask: LayersAsk): void {
    if (ask.kind === 'fold') {
        st.mapSideShut = true;
        return;
    }
    if (ask.kind === 'show' || ask.kind === 'hide') {
        showLayer(ask.at, ask.kind === 'show');
        return;
    }
    // What floats over the map belongs to the layer it was lifted from
    settleMap();
    if (ask.kind === 'choose') chooseLayer(ask.at);
    else if (ask.kind === 'move') moveLayer(ask.from, ask.to);
    else if (ask.kind === 'rename') askLayerName();
    else if (ask.kind === 'duplicate') duplicateLayer();
    else if (ask.kind === 'delete') {
        const name = map.layers()[st.mapLayer];
        askSure(`Delete the layer ${name} and all that is on it?`, () => {
            settleMap();
            deleteLayer();
        });
    } else newLayer(ask.kind === 'objects');
}

/** Show the tile that is painted with in the sprite tab. */
function editTile(): void {
    const { tile, w, h } = chosenTile();
    showTab(TAB_SPRITES);
    showSprite(tile, w, h);
}

// ─── Update ──────────────────────────────────────────────────────────────────

/** Copy the tiles of the selection, or of what floats. */
function copySelection(): void {
    const float = st.mapSelFloat;
    const rect = st.mapSelRect;
    if (float) {
        st.mapClipboard = { w: float.w, h: float.h, tiles: float.tiles.slice() };
    } else if (rect) {
        const tiles: number[] = [];
        for (let ty = rect.y0; ty <= rect.y1; ty++) {
            for (let tx = rect.x0; tx <= rect.x1; tx++) tiles.push(map.get(tx, ty, st.mapLayer));
        }
        st.mapClipboard = { w: rect.x1 - rect.x0 + 1, h: rect.y1 - rect.y0 + 1, tiles };
    } else return;
    status(`Copied ${st.mapClipboard.w}x${st.mapClipboard.h}`);
}

/** Put what was copied over the map, under the pointer. */
function pasteTiles(): void {
    const clip = st.mapClipboard;
    if (!clip) return;
    if (st.mapSelFloat) dropSelection();
    const x = st.mapHoverX >= 0 ? st.mapHoverX : st.mapCamX;
    const y = st.mapHoverY >= 0 ? st.mapHoverY : st.mapCamY;
    st.mapSelFloat = { x, y, w: clip.w, h: clip.h, tiles: clip.tiles.slice() };
    liftSource = null;
    st.mapSelRect = null;
    st.mapTool = TOOL_SEL;
    status(`Pasted ${clip.w}x${clip.h}`);
}

/** Make the sixteen tiles around the one chosen an auto-tile group, or no longer one. */
function toggleAutoGroup(): void {
    const base = Math.floor(st.mapTile / 16) * 16;
    const at = st.mapAutoGroups.indexOf(base);
    if (at >= 0) st.mapAutoGroups.splice(at, 1);
    else st.mapAutoGroups.push(base);
    status(`${at >= 0 ? 'Removed' : 'Added'} auto-tile group ${base}-${base + 15}`);
}

/** Undo or redo; with a selection that floats, both take it back to where it was. */
function stepHistory(step: typeof undo): void {
    if (st.mapSelFloat) {
        cancelFloat();
        return;
    }
    // With nothing to undo the map is as it was: it is not saved again
    if (step(mapHist, applyMapOp)) {
        st.mapDirty = true;
        pushAsset('map');
    }
}

/** Scroll the view with the wheel: sideways with Shift, or with a trackpad. */
function scrollView(view: DithrRect, shift: boolean): void {
    const most = maxCam();
    const { cols, rows } = viewTiles();
    if (!shift) {
        st.mapCamY = ui.scroll('mapCamY', view, st.mapCamY, {
            size: rows,
            content: most.y + rows,
            step: 3,
        }).pos;
    }
    st.mapCamX = ui.scroll('mapCamX', view, st.mapCamX, {
        dir: 'row',
        size: cols,
        content: most.x + cols,
        step: 3,
    }).pos;
}

export function updateMapEditor() {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const wheel = mouse.wheel();
    const menuOpen = kit.overlayOpen();

    busy = kit.typing() || menuOpen;

    // ── Auto-create map if none exists ──
    if (map.width() === 0 || map.height() === 0) {
        map.create(NEW_MAP_SIZE, NEW_MAP_SIZE, 'default');
        return;
    }

    // ── The sheet view (Tab): the sheet alone; a tile or stamp chosen there closes it ──
    if (tapped(key.TAB) && !ctrl) {
        if (sheetViewOpen()) {
            closeSheetView();
        } else {
            settleMap();
            st.mapHoverX = -1;
            st.mapHoverY = -1;
            const { tile, w, h } = chosenTile();
            openSheetView(tile, w, h);
        }
    }
    if (sheetViewOpen()) {
        if (tapped(key.ESCAPE)) {
            st.mapStampAnchor = null;
            closeSheetView();
        } else if (pickFromStrip(sheetViewShell(), viewScroll, shift)) {
            closeSheetView();
            // The pane, laid out at its own zoom again
            showChosen(mapShell());
        }
        hint('Click: choose  Shift+drag: stamp  Tab or Esc: close');
        return;
    }
    const shell = mapShell();
    const { view, minimap, zoomBox } = shell;

    // ── Hints: what the pointer can do where it is ──
    hintOver(
        view,
        isObjectLayer(st.mapLayer)
            ? `Space+drag: pan  ${MOD_NAME}+wheel: zoom`
            : 'Right-click: pick tile  Space+drag: pan',
    );
    hintOver(zoomBox, `${MOD_NAME}+wheel: zoom`);
    hintOver(minimap, 'Click or drag: go there');
    hintOver(shell.layersPane, 'Click: choose  Dot: show or hide  F2: rename');
    hintOver(shell.strip, 'Click: choose  Shift+drag: stamp  Tab: whole sheet');

    // A press belongs to the panel it starts on. The minimap and the zoom lie on the
    // view, which is not asked while the pointer is on them
    const onMinimap = menuOpen ? NO_PRESS : ui.press('mapMinimap', minimap);
    const ask = (button?: number): DithrUiPress =>
        button === undefined ? ui.press('mapView', view) : ui.press('mapView', view, button);
    const free = !busy && viewHasPointer();
    const mayGoOn = !busy && (free || !inRect(view, mouse.x(), mouse.y()));
    const tool = mayGoOn ? ask() : NO_PRESS;
    const pan = mayGoOn ? ask(mouse.MIDDLE) : NO_PRESS;
    const pick = mayGoOn ? ask(mouse.RIGHT) : NO_PRESS;
    // ... up to the frame it ends on, which the tools finish what they do on
    holdView([tool, pan, pick].some((press) => press.held || press.released));
    const mBtn = tool.held;
    const mPress = tool.pressed;
    const mRelease =
        !mBtn && (st.mapLastPenX >= 0 || mapHist.pending.length > 0 || st.mapSelAnchor !== null);

    // ── Zoom (Ctrl+wheel, about the pointer, or -/=, about the middle) ──
    if (
        ctrl &&
        wheel !== 0 &&
        !overStrip(shell) &&
        !menuOpen &&
        inRect(bodyRect(), mouse.x(), mouse.y())
    ) {
        const by = wheel > 0 ? 1 : -1;
        if (inRect(view, mouse.x(), mouse.y())) zoomMap(st.mapZoom + by, mouse.x(), mouse.y());
        else zoomMiddle(st.mapZoom + by);
        return;
    }
    if (tapped(key.MINUS) && !ctrl) zoomMiddle(st.mapZoom - 1);
    if (tapped(key.EQUALS) && !ctrl) zoomMiddle(st.mapZoom + 1);
    const tsw = tileSizeW();
    const tsh = tileSizeH();

    // ── Map viewport panning (arrow keys / WASD) ──
    if (!busy) {
        const speed = shift ? 4 : 1;
        if (key.btn(key.LEFT) || (key.btn(key.A) && !ctrl)) st.mapCamX -= speed;
        if (key.btn(key.RIGHT) || (key.btn(key.D) && !ctrl)) st.mapCamX += speed;
        if (key.btn(key.UP) || (key.btn(key.W) && !ctrl)) st.mapCamY -= speed;
        if (key.btn(key.DOWN) || (key.btn(key.S) && !ctrl)) st.mapCamY += speed;
    }
    clampCam();

    // ── Middle-click pan ──
    if (pan.held) panByDrag(midPan, pan.dragX, pan.dragY, tsw, tsh, pan.pressed);

    // ── Spacebar+drag pan ──
    if (!busy && key.btn(key.SPACE) && mBtn) {
        panByDrag(spacePan, tool.dragX, tool.dragY, tsw, tsh, !st.mapSpacePan);
        st.mapSpacePan = true;
        return;
    }
    if (st.mapSpacePan && !key.btn(key.SPACE)) st.mapSpacePan = false;

    // ── Hover tracking ──
    const hover = menuOpen ? null : tileUnderPointer();
    st.mapHoverX = hover ? hover.x : -1;
    st.mapHoverY = hover ? hover.y : -1;

    // ── The minimap: a press goes there, and a drag goes along ──
    if (onMinimap.held) {
        goToMini(mouse.x(), mouse.y());
        return;
    }

    // ── Escape — cancel active operations ──
    if (tapped(key.ESCAPE)) {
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
        pick.pressed &&
        hover &&
        !isObjectLayer(st.mapLayer) &&
        hover.x < map.width() &&
        hover.y < map.height()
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

    // ── The sheet: scroll, zoom, click to choose a tile, Shift+drag for a stamp ──
    if (!busy) {
        const scroll = stripScroll();
        pickFromStrip(shell, scroll, shift);
        st.mapPickScrollX = scroll.x;
        st.mapPickScrollY = scroll.y;
        if (!ctrl) scrollView(view, shift);
    }

    // ── Layer switching (keyboard) ──
    const layers = map.layers();
    if (st.mapLayer >= layers.length) st.mapLayer = Math.max(0, layers.length - 1);
    let next = st.mapLayer;
    if (tapped(key.LBRACKET)) next--;
    if (tapped(key.RBRACKET)) next++;
    if (next !== st.mapLayer && next >= 0 && next < layers.length) {
        settleMap();
        chooseLayer(next);
    }
    if (st.mapTool === TOOL_OBJ && !isObjectLayer(st.mapLayer)) st.mapTool = TOOL_PEN;

    // Commit stroke on mouse release
    if (mRelease && st.mapTool !== TOOL_SEL) {
        if (mapHist.pending.length > 0) mapCommit();
        st.mapLastPenX = -1;
        st.mapLastPenY = -1;
    }

    // ── Undo (Ctrl+Z), redo (Ctrl+Y or Ctrl+Shift+Z) ──
    if ((ctrl && tapped(key.Z) && !shift) || command('undo')) stepHistory(undo);
    if ((ctrl && (tapped(key.Y) || (shift && tapped(key.Z)))) || command('redo')) {
        stepHistory(redo);
    }

    // ── The switches ──
    if (tapped(key.G) && !ctrl) pressRail('grid');
    if (tapped(key.H) && !ctrl) pressRail('ghost');
    if (tapped(key.M) && !ctrl) pressRail('minimap');

    // ── The selection ──
    if (ctrl && tapped(key.C)) copySelection();
    if (ctrl && tapped(key.V)) pasteTiles();
    if (tapped(key.DELETE) && st.mapSelRect && !isObjectLayer(st.mapLayer)) {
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
    if (tapped(key.B) && !ctrl) chooseTool(TOOL_PEN);
    if (tapped(key.E) && !ctrl) chooseTool(TOOL_ERA);
    if (tapped(key.F) && !ctrl) chooseTool(TOOL_FILL);
    if (tapped(key.R) && !ctrl && !shift) chooseTool(TOOL_RECT);
    if (tapped(key.V) && !ctrl) chooseTool(TOOL_SEL);
    if (tapped(key.O) && !ctrl) chooseTool(TOOL_OBJ);

    // ── Auto-tile (Ctrl+A), and its groups (Ctrl+Shift+A) ──
    if (ctrl && tapped(key.A) && !shift) {
        st.mapAutoTile = !st.mapAutoTile;
        status(`Auto-tile ${st.mapAutoTile ? 'ON' : 'OFF'}`);
    }
    if (ctrl && shift && tapped(key.A)) toggleAutoGroup();

    // ── The panes' keys: an object layer, the map's settings, the layer's name ──
    if (ctrl && shift && tapped(key.O)) doLayers({ kind: 'objects' });
    if (ctrl && shift && tapped(key.R)) doMaps('settings');
    if (tapped(key.F2)) doLayers({ kind: 'rename' });

    // ── Home — reset view ──
    if (tapped(key.HOME)) {
        st.mapCamX = 0;
        st.mapCamY = 0;
        st.mapZoom = mapOpenZoom();
    }

    // ── Save map (Ctrl+S) ──
    if ((ctrl && tapped(key.S) && !shift) || command('save')) {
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

    const { view } = mapShell();
    if (!viewHasPointer()) return;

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
    if (tapped(key.DELETE) && st.mapObjSel >= 0 && st.mapObjSel < objs.length) {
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

// ─── Draw ────────────────────────────────────────────────────────────────────

/** Mark the sheet of a layout: the auto-tile groups, and the tile or stamp chosen. */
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

/**
 * Draw the map tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawMapEditor(covered: boolean): void {
    if (map.width() === 0 || map.height() === 0) return;

    const count = map.layers().length;
    if (sheetViewOpen()) {
        const sheet = sheetViewShell();
        drawStrip(sheet, viewScroll);
        drawStripMarks(sheet, viewScroll);
        drawFooter(sheet.footer, count);
        drawStripHover(sheet, viewScroll);
        return;
    }
    const shell = mapShell();
    const { mapsPane, layersPane, tilePane, sideShut } = shell;

    // ── The view first: the zoom and the minimap lie over it ──
    ensureLayerVis(count);
    drawMapView(shell);
    const zoom = drawZoomBox(shell, MAP_ZOOM_MAX, covered);
    drawMinimap(shell);

    // ── The panes; what they ask for is done after the drawing ──
    let mapsAsk: MapsAsk | null = null;
    let layersAsk: LayersAsk | null = null;
    let unfold = false;
    if (st.mapSideShut) {
        unfold = drawMapSideShut(sideShut, covered);
    } else {
        if (mapsPane.h > 0) mapsAsk = drawMapsPane(mapsPane, covered);
        layersAsk = drawLayersPane(layersPane, mapsPane.h <= 0, covered);
    }
    const tools = MAP_TOOLS.map((item, at) => ({ ...item, on: at === st.mapTool }));
    const railAsk = drawRail('mapTools', shell.rail, tools, railSwitches(), covered);
    drawSheetPane('mapSheet', shell, covered);
    const tileAsk = tilePane.h > 0 ? drawTilePane(tilePane, covered) : {};

    // ── The sheet, with the tile or stamp chosen outlined ──
    const scroll = stripScroll();
    drawStrip(shell, scroll);
    drawStripMarks(shell, scroll);
    drawFooter(shell.footer, count);
    if (!covered && !kit.overlayOpen()) drawStripHover(shell, scroll);

    if (zoom !== null) zoomMiddle(zoom);
    if (unfold) st.mapSideShut = false;
    if (railAsk !== null) pressRail(railAsk);
    if (tileAsk.size) chooseSize(tileAsk.size.w, tileAsk.size.h);
    if (tileAsk.again) chooseRecent(tileAsk.again);
    if (tileAsk.size || tileAsk.again) showChosen(shell);
    if (mapsAsk !== null) doMaps(mapsAsk);
    if (layersAsk !== null) doLayers(layersAsk);
    if (tileAsk.edit) editTile();
}
