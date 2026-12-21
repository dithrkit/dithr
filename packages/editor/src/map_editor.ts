// ─── The map tab ─────────────────────────────────────────────────────────────
//
// What the mouse and the keys do to the map: the tools, the selection, the
// objects, and what the panes ask for. The tab is laid out by map_layout.ts,
// the panes are map_panes.ts, the view map_view.ts, the history
// map_history.ts, and the project's maps and their files map_files.ts.

import { dropButtons, stepButtons, twoButtons } from './buttons.js';
import { command } from './commands.js';
import { FOOTBG, MAP_ZOOM_MAX, TAB_MAP, TAB_SPRITES, UI_BLUE, UI_DARK_GREY } from './config.js';
import { fileThere, readText, writeWith } from './fileio.js';
import { MOD_NAME, mapOpenZoom, modKey, status } from './helpers.js';
import { drawFooterText, drawStatus, hint, hintOver } from './hint.js';
import { bodyRect, fillRect, inRect } from './layout.js';
import { justOpened } from './fold.js';
import { drawFolded } from './fold_pane.js';
import type { Shell } from './layout.js';
import { currentLevelFile, setLevelFile, startOfShown } from './levels.js';
import { pushAsset } from './live.js';
import { askMap, askName, askSure } from './tab_ask.js';
import {
    MAP_NAME_MAX,
    NEW_MAP_SIZE,
    deleteMap,
    duplicateMap,
    newMap,
    newMapName,
    renameMap,
    showLoaded,
    showMap,
    startOn,
} from './map_files.js';
import {
    STROKE_EDITS_MAX,
    applyMapOp,
    ensureLayerVis,
    isObjectLayer,
    mapCommit,
    mapHist,
    objectPlaces,
    recordLayer,
    recordTile,
    revertStroke,
    shiftMap,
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
import { drawFlagLine, flagLine } from './map_flags.js';
import { flagRoom, holdMinimap, mapShell } from './map_layout.js';
import {
    deleteObject,
    dropObjectEdit,
    editObject,
    objectTool,
    settleObject,
} from './map_objects.js';
import {
    drawLayersPane,
    drawMapsPane,
    drawObjectPane,
    drawTilePane,
    drawZoomBox,
} from './map_panes.js';
import type { LayersAsk, MapsAsk, ObjectAsk, TileAsk } from './map_panes.js';
import {
    TOOL_ERA,
    TOOL_FILL,
    TOOL_OBJ,
    TOOL_PEN,
    TOOL_RECT,
    TOOL_SEL,
    brushCell,
    brushInHand,
    brushOf,
    brushTile,
    chooseSize,
    chosenTile,
    noteRecent,
    pickBrush,
    setBrush,
    sprToTile,
    stampIndex,
    swapBrushes,
    takeBrush,
} from './map_tiles.js';
import type { Brush } from './map_tiles.js';
import {
    clampCam,
    drawMapView,
    drawMinimap,
    goToMini,
    goToRoom,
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
    canFit,
    fitMap,
    stepZoom,
    zoomMiddle,
} from './map_view.js';
import { files } from './project.js';
import { drawRail } from './rail.js';
import type { RailButton } from './rail.js';
import { roomsShown, whereText } from './map_rooms.js';
import {
    closeSheetView,
    drawSheetPane,
    drawStrip,
    drawStripHover,
    openSheetView,
    outlineInStrip,
    overStrip,
    sheetCols as stripCols,
    sheetViewOpen,
    sheetViewShell,
    showInStrip,
    updateStrip,
    viewScroll,
} from './sheet_strip.js';
import type { StripScroll } from './sheet_strip.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import { record, redo, undo } from './stroke_history.js';
import { ICONS } from './icons.js';
import * as kit from './uikit/index.js';
import { assetSaved } from './save.js';
import { clearUnloaded, isUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** The tools, in the order of their numbers. */
const MAP_TOOLS: Omit<RailButton, 'on'>[] = [
    { id: 'pen', icon: ICONS.pen, name: 'Pen', key: 'B' },
    { id: 'eraser', icon: ICONS.eraser, name: 'Eraser', key: 'E' },
    { id: 'fill', icon: ICONS.fill, name: 'Fill', key: 'F' },
    { id: 'rect', icon: ICONS.rect, name: 'Rectangle', key: 'R' },
    { id: 'select', icon: ICONS.select, name: 'Select', key: 'S' },
    { id: 'object', icon: ICONS.object, name: 'Objects', key: 'O', does: 'Place and move objects' },
];

/** The switches of the rail. */
function railSwitches(): RailButton[] {
    return [
        {
            id: 'grid',
            icon: ICONS.grid,
            name: 'Grid',
            key: 'G',
            does: 'Show the grid, or not',
            on: st.mapGridOn,
        },
        {
            id: 'rooms',
            icon: ICONS.rooms,
            name: 'Room guides',
            key: 'Shift+G',
            does: 'Show the room guides, or not',
            tip: 'Green lines where one room ends and the next begins',
            on: st.mapRooms,
        },
        {
            id: 'ghost',
            icon: ICONS.ghost,
            name: 'Other layers',
            key: 'H',
            does: 'Show the other layers, or not',
            tip: 'Show the layers that are not chosen too',
            on: !st.mapGhostLayers,
        },
        {
            id: 'flags',
            icon: ICONS.flags,
            name: 'Flags',
            key: 'Shift+F',
            does: 'Show the flags of the tiles, or not',
            tip: 'Mark the tiles whose sprite has a flag, each flag in its color',
            on: st.mapFlags,
        },
        {
            id: 'minimap',
            icon: ICONS.minimap,
            name: 'Minimap',
            key: 'M',
            does: 'Show the minimap, or not',
            tip: 'It hides by itself while the whole map is in view',
            on: st.mapMinimap,
        },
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
    else if (id === 'rooms') {
        st.mapRooms = !st.mapRooms;
        if (dev.roomSize().w === 0) status('This map has no rooms: SETTINGS… gives it some', 4);
    } else if (id === 'ghost') st.mapGhostLayers = !st.mapGhostLayers;
    else if (id === 'flags') st.mapFlags = !st.mapFlags;
    else if (id === 'minimap') st.mapMinimap = !st.mapMinimap;
    else chooseTool(MAP_TOOLS.findIndex((tool) => tool.id === id));
}

/**
 * Whether the keys are a control's: a number is typed into a pane, or a menu
 * is open. The press that ends that neither paints nor chooses.
 */
let busy = false;

/** The minimap is dragged on, so that the view goes along; and how far the pointer goes first. */
let miniPan = false;
const MINI_DRAG = 3;

/** Whether a key went down that is not a control's. */
function tapped(code: number): boolean {
    return !busy && key.btnp(code);
}

/** The left and the right button on the map. */
const buttons = twoButtons();

/** Whether a button is held on the map: a stroke, a drag or a selection goes on. */
export function mapDrawing(): boolean {
    return buttons.hold !== null;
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
 * Take the mouse for the sheet of a layout, scrolled to `scroll`: a press
 * chooses the tile under it for its button, and a drag with Shift (`shift`) a
 * stamp, a block of tiles. True when a tile was chosen or a stamp's drag ended.
 */
function pickFromStrip(shell: Shell, scroll: StripScroll, shift: boolean): boolean {
    const { press: left, cell } = updateStrip('mapTiles', shell, scroll);
    const right = ui.press('mapTiles', shell.stripTiles, mouse.RIGHT);
    const from = st.mapStampAnchor;

    if (from) {
        if (!(from.right ? right : left).held) {
            const brush = brushOf(from.right);
            if (brush) status(`Stamp ${brush.w}x${brush.h}`);
            st.mapStampAnchor = null;
            return true;
        }
        if (cell) {
            const { col, row } = cell;
            setBrush(from.right, {
                tile: stampIndex(Math.min(from.x, col), Math.min(from.y, row)),
                w: Math.abs(col - from.x) + 1,
                h: Math.abs(row - from.y) + 1,
            });
        }
        return false;
    }
    if (!cell || !(left.pressed || right.pressed)) return false;
    setBrush(!left.pressed, { tile: cell.index, w: 1, h: 1 });
    if (shift) st.mapStampAnchor = { x: cell.col, y: cell.row, right: !left.pressed };
    return !shift;
}

/**
 * Put a floating selection back on the map and commit the stroke in
 * progress and the object being edited. Before the map is saved on quit, Play or leaving the tab.
 */
export function settleMap(): void {
    settleObject();
    if (st.mapSelFloat) dropSelection();
    if (mapHist.pending.length > 0) mapCommit();
}

/** Paint a single tile, recording undo. Tile is a 1-based map ID (0=empty). */
function paintTile(tx: number, ty: number, newTile: number) {
    const mw = map.width();
    const mh = map.height();
    if (tx < 0 || tx >= mw || ty < 0 || ty >= mh) return;
    const prev = map.get(tx, ty, st.mapLayer);
    // A layer can be smaller than the map: past its edge there is no tile to change
    if (prev !== undefined && prev !== newTile) {
        recordTile(tx, ty, st.mapLayer, prev, newTile);
        map.set(tx, ty, newTile, st.mapLayer);
    }
}

/** Call `place` for each tile of the line from one tile to another, both included. */
function tileLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    place: (tx: number, ty: number) => void,
) {
    const ddx = Math.abs(x1 - x0);
    const ddy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = ddx - ddy;
    while (true) {
        place(x0, y0);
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
    const layer = st.mapLayer;
    const kept = dev.layerTiles(layer);
    if (!kept) return;
    const { w, tiles } = kept;
    const start = sy * w + sx;
    if (sx < 0 || sx >= w || sy < 0 || start >= tiles.length) return;
    const target = tiles[start];
    if (target === replacement) return;

    // Cells by number. Each is filled as it is queued, so none is queued twice
    const queue = new Int32Array(tiles.length);
    let head = 0;
    let tail = 0;
    const add = (cell: number) => {
        if (tiles[cell] !== target) return;
        tiles[cell] = replacement;
        queue[tail++] = cell;
    };
    add(start);
    while (head < tail) {
        const cell = queue[head++];
        const tx = cell % w;
        if (tx > 0) add(cell - 1);
        if (tx < w - 1) add(cell + 1);
        if (cell >= w) add(cell - w);
        if (cell + w < tiles.length) add(cell + w);
    }

    if (tail < STROKE_EDITS_MAX) {
        for (let i = 0; i < tail; i++) {
            paintTile(queue[i] % w, Math.floor(queue[i] / w), replacement);
        }
        return;
    }
    recordLayer(layer);
    dev.setLayerTiles(layer, tiles, w);
}

/** Paint a stamp with its top left at a tile; what has no tile in it leaves the map as it is. */
function paintStamp(tx: number, ty: number, stamp: Brush) {
    for (let dy = 0; dy < stamp.h; dy++) {
        for (let dx = 0; dx < stamp.w; dx++) {
            const tile = brushCell(stamp, dx, dy);
            if (tile > 0) paintTile(tx + dx, ty + dy, tile);
        }
    }
}

/** Where the floating selection was lifted from, to put it back if it is cancelled. */
interface LiftSource {
    layer: number;
    rect: { x0: number; y0: number; x1: number; y1: number };
    tiles: Int32Array;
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
    dropObjectEdit();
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
    const tiles = new Int32Array(w * h);
    let at = 0;
    liftSource = { layer: st.mapLayer, rect: { ...r }, tiles, stroke: mapHist.pending };
    for (let ty = r.y0; ty <= r.y1; ty++) {
        for (let tx = r.x0; tx <= r.x1; tx++) {
            tiles[at++] = map.get(tx, ty, st.mapLayer);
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
    const name = map.current();
    if (!name) return false;
    const own = currentLevelFile();
    const target = path ?? own;
    if (target === null) {
        status('Map save failed: no file for this level');
        return false;
    }
    // The map in memory is not that file, or only part of it: saving would drop the rest
    if (refuseSave(target)) return false;
    const ok = writeWith(target, () => dev.saveMap(target));
    assetSaved(target, ok);
    if (!quiet && ok) status('Map saved');
    if (target === own) st.mapDirty = !ok;
    if (ok && target === own) setLevelFile(name, target);
    return ok;
}

/**
 * Load map data from disk JSON saved by saveMapToDisk(). A file that is there
 * but is not a map, or does not fit, is not saved over (see unloaded.ts).
 */
export function loadMapFromDisk() {
    clearUnloaded(files.map);
    const json = readText(files.map);
    if (json === undefined && fileThere(files.map)) {
        markUnloaded(files.map);
        status(`Could not read ${files.map}: the editor will not save over it`, 8);
        return;
    }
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
    if (data.roomW && data.roomH) dev.setRoomSize(data.roomW, data.roomH);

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

/** Put the tiles that the map had back on it, `x` to the right and `y` down of where they were. */
function putTiles(layers: ({ w: number; tiles: Int32Array } | null)[], x: number, y: number): void {
    const wide = map.width();
    const tall = map.height();

    layers.forEach((kept, idx) => {
        if (!kept) return;
        const tiles = new Int32Array(wide * tall);
        const len = Math.min(kept.w, wide - x);
        const rows = Math.min(Math.floor(kept.tiles.length / kept.w), tall - y);
        for (let row = 0; row < rows && len > 0; row++) {
            const from = row * kept.w;
            tiles.set(kept.tiles.subarray(from, from + len), (row + y) * wide + x);
        }
        dev.setLayerTiles(idx, tiles, wide);
    });
}

/** What is wrong with a size of rooms, or '': they have both sides, or neither. */
function roomTrouble(room?: { w: number; h: number }): string {
    return room && room.w > 0 !== room.h > 0 ? 'A room needs a width and a height' : '';
}

/**
 * Change the size of the map shown and of its rooms, with what is on it moved
 * by `shift`: one step of the history. Says what stopped it, or ''.
 */
function resizeMap(
    w: number,
    h: number,
    room: { w: number; h: number },
    shift: { x: number; y: number },
): string {
    const was = dev.roomSize();
    const moved = shift.x > 0 || shift.y > 0;
    const sized = moved || w !== map.width() || h !== map.height();
    const roomed = room.w !== was.w || room.h !== was.h;

    if (!sized && !roomed) return '';
    settleMap();
    if (sized) {
        // Cropping drops tiles: the history keeps them, so the resize can be undone
        const now = snapshotTiles();
        if (moved) {
            now.shift = { x: -shift.x, y: -shift.y };
            now.places = objectPlaces();
        }
        if (!map.resize(w, h)) return 'There is no room for a map of that size';
        record(mapHist, now);
        if (moved) {
            putTiles(now.layers, shift.x, shift.y);
            shiftMap(shift.x, shift.y);
        }
    }
    if (roomed) {
        record(mapHist, { type: 'rooms', ...was });
        dev.setRoomSize(room.w, room.h);
    }
    mapCommit();
    clampCam();
    if (sized) status(`Resized to ${w}x${h}`);
    else status(room.w > 0 ? `Its rooms are ${room.w}x${room.h} tiles` : 'It has no rooms now');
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
        name: map.current(),
        max: MAP_NAME_MAX,
        size: { w: map.width(), h: map.height() },
        rooms: { size: dev.roomSize(), shift: { x: 0, y: 0 } },
        starts: startOfShown(),
        note: `Kept in ${currentLevelFile() ?? 'no file yet'}`,
        run: (name, w, h, starts, rooms) =>
            roomTrouble(rooms?.size) ||
            renameMap(name) ||
            (rooms ? resizeMap(w, h, rooms.size, rooms.shift) : '') ||
            startOn(starts),
    });
}

/** Do what a press on MAPS asked for. */
function doMaps(ask: MapsAsk): void {
    if (typeof ask === 'number') showMap(ask);
    else if (ask === 'new') askNewMap();
    else if (ask === 'settings') askSettings();
    else if (ask === 'rename') {
        askName('RENAME MAP', map.current(), MAP_NAME_MAX, renameMap);
    } else if (ask === 'duplicate') duplicateMap();
    else if (ask === 'delete') {
        askSure(
            `Delete the map ${map.current()} and its file ${currentLevelFile() ?? ''}? ` +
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
    const brush = brushOf(false);
    if (!brush) return;
    const { tile } = brush;
    // Tiles picked from the map are not one block of the sheet
    const { w, h } = brush.cells ? { w: 1, h: 1 } : brush;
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
        const w = rect.x1 - rect.x0 + 1;
        const h = rect.y1 - rect.y0 + 1;
        const tiles = Int32Array.from({ length: w * h }, (_, i) =>
            map.get(rect.x0 + (i % w), rect.y0 + Math.floor(i / w), st.mapLayer),
        );
        st.mapClipboard = { w, h, tiles };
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

/** Undo or redo; with a selection that floats, both take it back to where it was. */
function stepHistory(step: typeof undo): void {
    settleObject();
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

    // With no map there is only a button, pressed where it is drawn
    if (map.width() === 0 && !showLoaded()) return;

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
        hint('Click: choose for L or R  Shift+drag: stamp  Tab or Esc: close');
        return;
    }
    const shell = mapShell();
    const { view, minimap, zoomBox } = shell;

    // A sheet that was folded away did not follow what was chosen
    if (justOpened(TAB_MAP, 'right')) showChosen(shell);

    // ── Hints: what the pointer can do where it is ──
    hintOver(
        view,
        isObjectLayer(st.mapLayer)
            ? 'Drag: move, or draw one  Shift+click: copy'
            : 'Alt+click: pick up  Space+drag: pan',
    );
    hintOver(zoomBox, `${MOD_NAME}+wheel: zoom`);
    hintOver(flagLine(view, flagRoom(shell)), 'Click: choose the flags to show');
    const rooms = roomsShown() !== null;
    hintOver(minimap, rooms ? 'Click: go to that room  Drag: pan' : 'Click or drag: go there');
    hintOver(shell.layersPane, 'Click: choose  Dot: show or hide  F2: rename');
    hintOver(shell.strip, 'Click: choose for L or R  Shift+drag: stamp  Tab: whole sheet');

    // A press belongs to the panel it starts on. The minimap and the zoom lie on the
    // view, which is not asked while the pointer is on them
    const onMinimap = menuOpen ? NO_PRESS : ui.press('mapMinimap', minimap);
    holdMinimap(onMinimap.held);
    const ask = (button?: number): DithrUiPress =>
        button === undefined ? ui.press('mapView', view) : ui.press('mapView', view, button);
    const free = !busy && viewHasPointer();
    const mayGoOn = !busy && (free || !inRect(view, mouse.x(), mouse.y()));
    const left = mayGoOn ? ask() : NO_PRESS;
    const right = mayGoOn ? ask(mouse.RIGHT) : NO_PRESS;
    const pan = mayGoOn ? ask(mouse.MIDDLE) : NO_PRESS;
    // ... up to the frame it ends on, which the tools finish what they do on
    holdView([left, right, pan].some((press) => press.held || press.released));
    // Each button paints with its own tile, which it keeps until it comes up
    const objects = isObjectLayer(st.mapLayer);
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    if (!buttons.hold) takeBrush(undefined);
    const press = stepButtons(buttons, left, right, alt && !objects);
    if (press.pressed) takeBrush(brushOf(buttons.hold?.right ?? false));
    let mBtn = press.held;
    let mPress = press.pressed;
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
        if (inRect(view, mouse.x(), mouse.y())) stepZoom(by, mouse.x(), mouse.y());
        else stepZoom(by);
        return;
    }
    if (tapped(key.MINUS) && !ctrl) stepZoom(-1);
    if (tapped(key.EQUALS) && !ctrl) stepZoom(1);
    if (tapped(key.NUM0) && !ctrl) {
        if (canFit()) fitMap();
        else status('The map is larger than the view at zoom 1');
    }
    const tsw = tileSizeW();
    const tsh = tileSizeH();

    // ── Map viewport panning (arrow keys) ──
    if (!busy && !ctrl) {
        const speed = shift ? 4 : 1;
        if (key.btn(key.LEFT)) st.mapCamX -= speed;
        if (key.btn(key.RIGHT)) st.mapCamX += speed;
        if (key.btn(key.UP)) st.mapCamY -= speed;
        if (key.btn(key.DOWN)) st.mapCamY += speed;
    }
    clampCam();

    // ── Middle-click pan ──
    if (pan.held) panByDrag(midPan, pan.dragX, pan.dragY, tsw, tsh, pan.pressed);

    // ── Spacebar+drag pan ──
    if (!busy && key.btn(key.SPACE) && left.held) {
        panByDrag(spacePan, left.dragX, left.dragY, tsw, tsh, !st.mapSpacePan);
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
        // A press shows the whole of a room, until the pointer is dragged off
        if (onMinimap.pressed) miniPan = !rooms;
        if (Math.abs(onMinimap.dragX) + Math.abs(onMinimap.dragY) >= MINI_DRAG) miniPan = true;
        if (miniPan) goToMini(mouse.x(), mouse.y());
        else goToRoom(mouse.x(), mouse.y());
        return;
    }

    // ── Escape — cancel active operations ──
    if (tapped(key.ESCAPE)) {
        if (st.mapSelFloat) {
            dropSelection();
        } else if (st.mapSelRect) {
            st.mapSelRect = null;
            st.mapSelAnchor = null;
        } else if (buttons.hold) {
            // The press that goes on is given up: what it drew, or was about to
            dropButtons(buttons);
            mBtn = false;
            mPress = false;
            st.mapRectAnchor = null;
            st.mapPickFrom = null;
            revertStroke();
        } else {
            st.mapStampRect = null;
            st.mapStampAnchor = null;
            // A stamp picked from the map is put away as one of the sheet is
            if (st.mapLeft !== null) st.mapLeft = 'sheet';
        }
    }

    // A tile or stamp is used once it is painted with
    if (
        mPress &&
        hover &&
        !isObjectLayer(st.mapLayer) &&
        (st.mapTool === TOOL_PEN || st.mapTool === TOOL_FILL || st.mapTool === TOOL_RECT)
    ) {
        const used = brushInHand();
        if (used && !used.cells) noteRecent(used);
    }
    if (!objects) pickFromMap(hover);

    // ── Tool dispatch ──
    if (isObjectLayer(st.mapLayer)) {
        if (st.mapTool !== TOOL_OBJ) st.mapTool = TOOL_OBJ;
        const choosing = !buttons.hold?.right;
        objectTool(mBtn && choosing, mPress && choosing);
        if (tapped(key.DELETE)) deleteObject();
        // Once neither the mouse nor the keys are changing it, the change is one step back
        if (!mouse.btn(mouse.LEFT) && !kit.typing()) settleObject();
    } else if (st.mapTool === TOOL_PEN || st.mapTool === TOOL_ERA) {
        handlePenEraser(mBtn);
    } else if (st.mapTool === TOOL_FILL) {
        handleFill(mPress);
    } else if (st.mapTool === TOOL_RECT) {
        handleRect(mBtn, mPress);
    } else if (st.mapTool === TOOL_SEL) {
        // Only the left button selects
        const selects = !buttons.hold?.right;
        handleSelection(mBtn && selects, mPress && selects);
    }

    // ── The sheet: scroll, zoom, press to choose a tile for a button, Shift+drag for a stamp ──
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
    // A stroke that goes on stays on the layer it started on
    const drawing = buttons.hold !== null;
    if (tapped(key.LBRACKET) && !drawing) next--;
    if (tapped(key.RBRACKET) && !drawing) next++;
    // Ctrl and an arrow go through the tab's list, as on the other tabs
    if (ctrl && tapped(key.DOWN) && !drawing) next--;
    if (ctrl && tapped(key.UP) && !drawing) next++;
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
    if (tapped(key.G) && !ctrl) pressRail(shift ? 'rooms' : 'grid');
    if (tapped(key.H) && !ctrl) pressRail('ghost');
    if (tapped(key.F) && shift && !ctrl) pressRail('flags');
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
    if (tapped(key.E) && ctrl && !shift) editTile();
    if (tapped(key.F) && !ctrl && !shift) chooseTool(TOOL_FILL);
    if (tapped(key.R) && !ctrl && !shift) chooseTool(TOOL_RECT);
    if ((tapped(key.S) || tapped(key.V)) && !ctrl) chooseTool(TOOL_SEL);
    if (tapped(key.O) && !ctrl) chooseTool(TOOL_OBJ);

    if (tapped(key.X) && !ctrl) swapBrushes();

    // ── The panes' keys: an object layer, the map's settings, the layer's name ──
    if (ctrl && shift && tapped(key.O) && !drawing) doLayers({ kind: 'objects' });
    if (ctrl && shift && tapped(key.R)) doMaps('settings');
    if (tapped(key.F2)) doLayers({ kind: 'rename' });
    if (ctrl && tapped(key.D) && !shift && !drawing) doLayers({ kind: 'duplicate' });

    // ── Home — reset view ──
    if (tapped(key.HOME)) {
        st.mapCamX = 0;
        st.mapCamY = 0;
        st.mapZoom = mapOpenZoom();
        st.mapFit = false;
    }

    // ── Save map (Ctrl+S) ──
    if (ctrl && tapped(key.S) && !shift) {
        if (st.mapSelFloat) dropSelection();
        saveMapToDisk();
    }
}

// ─── Tool handlers ───────────────────────────────────────────────────────────

/** The end of a press with Alt picks up what it went over, for its button. */
let pickRight = false;
let pickTo = { x: 0, y: 0 };

/** Pick up the tile under a press with Alt, or the block of tiles that a drag goes over. */
function pickFromMap(hover: { x: number; y: number } | null): void {
    if (buttons.hold?.pick) {
        if (!hover) return;
        pickRight = buttons.hold.right;
        pickTo = hover;
        st.mapPickFrom ??= { ...hover };
        return;
    }
    const from = st.mapPickFrom;
    if (!from) return;
    st.mapPickFrom = null;
    const x = Math.min(from.x, pickTo.x);
    const y = Math.min(from.y, pickTo.y);
    const w = Math.min(Math.max(from.x, pickTo.x) + 1, map.width()) - x;
    const h = Math.min(Math.max(from.y, pickTo.y) + 1, map.height()) - y;
    if (w <= 0 || h <= 0) return;
    const brush = pickBrush(x, y, w, h);
    setBrush(pickRight, brush);
    if (st.mapTool === TOOL_ERA || st.mapTool === TOOL_SEL) chooseTool(TOOL_PEN);
    if (brush && !brush.cells && !pickRight) showChosen(mapShell());
    status(`Picked up ${brushText(brush)} for ${pickRight ? 'R' : 'L'}`);
}

function handlePenEraser(held: boolean) {
    const hover = tileUnderPointer();
    if (!hover || !held) return;
    const { x: tx, y: ty } = hover;
    if (tx >= map.width() || ty >= map.height()) return;
    const brush = st.mapTool === TOOL_ERA ? null : brushInHand();
    const onSheet = brush !== null && !brush.cells && brush.w * brush.h === 1;
    const still = st.mapLastPenX === tx && st.mapLastPenY === ty;

    if (brush && !onSheet) {
        // A stamp goes where the pointer is, not on every tile on the way
        if (!still) paintStamp(tx, ty, brush);
    } else if (!still) {
        tileLine(
            st.mapLastPenX >= 0 ? st.mapLastPenX : tx,
            st.mapLastPenX >= 0 ? st.mapLastPenY : ty,
            tx,
            ty,
            (atX, atY) => {
                paintTile(atX, atY, brush ? sprToTile(brush.tile) : 0);
            },
        );
    }
    st.mapLastPenX = tx;
    st.mapLastPenY = ty;
}

function handleFill(mPress: boolean) {
    if (!mPress) return;
    const hover = tileUnderPointer();
    if (!hover) return;
    const mw = map.width();
    const mh = map.height();
    if (hover.x < 0 || hover.x >= mw || hover.y < 0 || hover.y >= mh) return;
    floodFill(hover.x, hover.y, brushTile(brushInHand()));
    if (mapHist.pending.length > 0) mapCommit();
}

/** The tile that the press was over last: a rectangle let go off the map ends there. */
let rectTo = { x: 0, y: 0 };

function handleRect(mBtn: boolean, mPress: boolean) {
    const hover = tileUnderPointer();
    const from = st.mapRectAnchor;

    if (mBtn) {
        if (!hover) return;
        rectTo = hover;
        if (mPress && !from) st.mapRectAnchor = { ...hover };
        return;
    }
    if (!from) return;
    st.mapRectAnchor = null;
    const tile = brushTile(brushInHand());
    const lastX = Math.min(Math.max(from.x, rectTo.x), map.width() - 1);
    const lastY = Math.min(Math.max(from.y, rectTo.y), map.height() - 1);
    for (let ry = Math.min(from.y, rectTo.y); ry <= lastY; ry++) {
        for (let rx = Math.min(from.x, rectTo.x); rx <= lastX; rx++) paintTile(rx, ry, tile);
    }
    if (mapHist.pending.length > 0) mapCommit();
}

function handleSelection(mBtn: boolean, mPress: boolean) {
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

// ─── Draw ────────────────────────────────────────────────────────────────────

/** Mark the sheet of a layout: the tiles or the stamp chosen. */
function drawStripMarks(shell: Shell, scroll: StripScroll): void {
    const sheetCols = stripCols();
    if (sheetCols > 0) {
        const other = st.mapRight;
        if (other && !other.cells) {
            const row = Math.floor(other.tile / sheetCols);
            const col = other.tile % sheetCols;
            outlineInStrip(shell, scroll, col, row, other.w, other.h, UI_DARK_GREY);
        }
        const stamp = st.mapStampRect;
        if (st.mapLeft !== 'sheet') return;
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

/** What a button paints, in words. */
function brushText(brush: Brush | null): string {
    if (!brush) return 'empty';
    if (brush.w * brush.h === 1) return `tile ${brush.tile}`;
    return brush.cells ? `${brush.w}x${brush.h} tiles` : `${brush.w}x${brush.h} from ${brush.tile}`;
}

/** What the two buttons do with the tool chosen. */
function buttonsText(): string {
    if (isObjectLayer(st.mapLayer)) return 'Click: choose · Drag: move, or draw a new one';
    if (st.mapTool === TOOL_SEL) return 'Drag: select, or move what is selected';
    if (st.mapTool === TOOL_ERA) return 'Left and right erase';
    const verb = st.mapTool === TOOL_FILL ? 'fills with' : 'paints';
    const does = (brush: Brush | null) => (brush ? `${verb} ${brushText(brush)}` : 'erases');
    return `Left ${does(brushOf(false))} · Right ${does(brushOf(true))}`;
}

/** The status bar: the map, the layer, the tool, the tile pointed at; what the buttons do. */
function drawFooter(footer: DithrRect): void {
    const name = (text: string) => kit.cutText(text, 20 * kit.charW());
    const parts = [
        name(map.current()),
        name(map.layers()[st.mapLayer] ?? ''),
        MAP_TOOLS[st.mapTool].name,
    ];
    const where = whereText();
    if (where) parts.push(where);
    const text = parts.join(' · ');

    drawFooterText(footer, text, buttonsText());
}

/** Draw the tab of a project that has no map, or none that could be loaded. */
function drawNoMap(covered: boolean): void {
    const body = bodyRect();
    const broken = files.maps.find(isUnloaded);
    const none = kit.emptyState(
        'mapNone',
        body,
        broken ? `${broken} could not be loaded` : 'This project has no map',
        {
            tone: broken ? 'error' : 'plain',
            detail: broken ? 'Mend the file, or make another map.' : '',
            button: '+ NEW',
            name: 'New map',
            tip: 'Add a map to the project',
            disabled: covered,
        },
    );
    const { footer } = mapShell();
    fillRect(footer, FOOTBG);
    drawStatus(footer);
    if (none.pressed) askNewMap();
}

/**
 * Draw the map tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawMapEditor(covered: boolean): void {
    if (map.width() === 0) {
        drawNoMap(covered);
        return;
    }

    const count = map.layers().length;
    if (sheetViewOpen()) {
        const sheet = sheetViewShell();
        drawStrip(sheet, viewScroll);
        drawStripMarks(sheet, viewScroll);
        drawFooter(sheet.footer);
        drawStripHover(sheet, viewScroll);
        return;
    }
    const shell = mapShell();
    const { mapsPane, layersPane, sheetPane, tilePane, leftShut, rightShut } = shell;

    // ── The view first: the zoom and the minimap lie over it ──
    ensureLayerVis(count);
    drawMapView(shell);
    const zoom = drawZoomBox(shell, MAP_ZOOM_MAX, covered);
    drawMinimap(shell);
    drawFlagLine(shell.view, flagRoom(shell), covered);

    // ── The panes; what they ask for is done after the drawing ──
    let mapsAsk: MapsAsk | null = null;
    let layersAsk: LayersAsk | null = null;
    drawFolded(leftShut, { tab: TAB_MAP, side: 'left' }, { disabled: covered });
    drawFolded(rightShut, { tab: TAB_MAP, side: 'right' }, { disabled: covered });
    if (mapsPane.h > 0) mapsAsk = drawMapsPane(mapsPane, covered);
    if (layersPane.h > 0) layersAsk = drawLayersPane(layersPane, mapsPane.h <= 0, covered);
    const tools = MAP_TOOLS.map((item, at) => ({ ...item, on: at === st.mapTool }));
    const railAsk = drawRail('mapTools', shell.rail, tools, railSwitches(), covered);
    if (sheetPane.h > 0) drawSheetPane('mapSheet', shell, TAB_MAP, covered);
    let tileAsk: TileAsk = {};
    let objectAsk: ObjectAsk = {};
    if (tilePane.h > 0) {
        if (isObjectLayer(st.mapLayer)) objectAsk = drawObjectPane(tilePane, covered);
        else tileAsk = drawTilePane(tilePane, covered);
    }

    // ── The sheet, with the tile or stamp chosen outlined ──
    const scroll = stripScroll();
    drawStrip(shell, scroll);
    drawStripMarks(shell, scroll);
    drawFooter(shell.footer);
    if (!covered && !kit.blocked() && !kit.overlayOpen()) drawStripHover(shell, scroll);

    if (zoom?.fit) fitMap();
    else if (zoom?.steps) stepZoom(zoom.steps);
    else if (zoom?.to !== undefined) zoomMiddle(zoom.to);
    if (railAsk !== null) pressRail(railAsk);
    if (tileAsk.size) chooseSize(tileAsk.size.w, tileAsk.size.h);
    if (tileAsk.again) setBrush(tileAsk.right ?? false, tileAsk.again);
    if (tileAsk.size || (tileAsk.again && !tileAsk.right)) showChosen(shell);
    if (tileAsk.swap) swapBrushes();
    if (tileAsk.emptyRight) setBrush(true, null);
    if (objectAsk.fields) editObject(objectAsk.fields);
    if (objectAsk.remove) deleteObject();
    if (mapsAsk !== null) doMaps(mapsAsk);
    if (layersAsk !== null) doLayers(layersAsk);
    if (tileAsk.edit) editTile();
}
