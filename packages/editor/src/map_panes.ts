// ─── The MAPS, LAYERS and TILE panes ─────────────────────────────────────────
//
// What these panes of the map tab show, and the presses on them. What a press
// asks for is given back, for map_editor.ts to do once everything is drawn.

import { SIDE_SHUT_W } from './config.js';
import { MOD_NAME, tileH, tileW } from './helpers.js';
import { beginContent, endContent } from './layout.js';
import type { Shell } from './layout.js';
import { mapRoom, mapsLoaded, shownSlot } from './map_files.js';
import { isLayerVisible, isObjectLayer } from './map_history.js';
import { layerRoom } from './map_layers.js';
import { chosenTile, recentTiles, sameTile } from './map_tiles.js';
import type { RecentTile } from './map_tiles.js';
import { paneRow } from './pane_layout.js';
import { files } from './project.js';
import { sheetCols, sheetRows } from './sheet_strip.js';
import { FOLD_ICON, UNFOLD_ICON } from './side.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The room for the mark at the left of a row: the arrow of the map shown, a layer's dot. */
const MARK_W = 12;

/** The arrow of the map shown. */
const ARROW = [
    [0, 0, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 2],
    [0, 4, 1],
];

/** The dot of a layer that shows, and of one that is hidden. */
const DOT = [
    [1, 0, 3],
    [0, 1, 5],
    [0, 2, 5],
    [0, 3, 5],
    [1, 4, 3],
];
const RING = [
    [1, 0, 3],
    [0, 1, 1],
    [4, 1, 1],
    [0, 2, 1],
    [4, 2, 1],
    [0, 3, 1],
    [4, 3, 1],
    [1, 4, 3],
];

/** Draw a row of a list: its text, and `note` dim at its right. `left` is where the text starts. */
function drawRow(rect: DithrRect, text: string, note: string, chosen: boolean, off = false): void {
    const noteW = kit.textW(note);
    const right = rect.x + rect.w - kit.size.gap;
    const col = chosen ? kit.theme.onText : off ? kit.theme.textOff : kit.theme.text;

    kit.label(
        { x: rect.x + MARK_W, y: rect.y, w: right - noteW - rect.x - MARK_W - 4, h: rect.h },
        text,
        { col },
    );
    kit.label({ x: right - noteW, y: rect.y, w: noteW, h: rect.h }, note, {
        kind: 'dim',
        col: chosen ? kit.theme.onText : undefined,
    });
}

/** Where the list of a pane goes, over a row of buttons. */
function listRect(body: DithrRect): DithrRect {
    return { ...body, h: body.h - kit.size.ctrl - kit.size.gap };
}

/** The row of buttons at the foot of a pane. */
function footRow(body: DithrRect): DithrRect {
    return paneRow(body, body.y + body.h - kit.size.ctrl);
}

// ─── MAPS ────────────────────────────────────────────────────────────────────

/** What a press on MAPS asks for: a map to show by its slot, or something of the one shown. */
export type MapsAsk = number | 'new' | 'settings' | 'rename' | 'duplicate' | 'delete' | 'fold';

/** Draw MAPS: the project's maps and their sizes. */
export function drawMapsPane(rect: DithrRect, disabled: boolean): MapsAsk | null {
    const levels = map.levels();
    const shown = shownSlot();
    const full = !mapRoom();
    let asked: MapsAsk | null = null;

    const pane = kit.pane('mapMaps', rect, 'MAPS', {
        menu: disabled
            ? undefined
            : [
                  { label: 'Rename…' },
                  { label: 'Duplicate', disabled: full },
                  'line',
                  { label: 'Delete…', disabled: mapsLoaded() < 2 },
              ],
        after: [foldButton(disabled)],
    });
    if (pane.picked === 0) asked = 'rename';
    if (pane.picked === 1) asked = 'duplicate';
    if (pane.picked === 3) asked = 'delete';
    if (pane.pressed === 'fold') asked = 'fold';

    const list = kit.list(
        'mapList',
        listRect(pane.body),
        Math.max(levels.length, files.maps.length),
        shown,
        (row, at, state) => {
            if (levels[row] === undefined) {
                // A file cart.json lists that is not a map: PROBLEMS and the log say why
                drawRow(at, '(not loaded)', '', state.chosen, true);
                return;
            }
            if (state.chosen) {
                kit.drawRuns(ARROW, at.x + 4, at.y + ((at.h - 5) >> 1), kit.theme.onText);
            }
            drawRow(at, levels[row], `${map.width(row)}x${map.height(row)}`, state.chosen);
        },
        { disabled },
    );
    if (list.opened) asked = 'rename';
    else if (list.changed) asked = list.chosen;
    // The arrows are the view's, not the list's
    if (kit.focus() === 'mapList') kit.setFocus(null);

    const foot = footRow(pane.body);
    const newW = kit.buttonW('+ NEW');
    const add = kit.button('mapNew', { ...foot, w: newW }, '+ NEW', {
        tip: full ? 'The project has as many maps as a cart can' : 'Add a map to the project',
        name: 'New map',
        disabled: disabled || full,
    });
    const setting = kit.button(
        'mapSettings',
        { ...foot, x: foot.x + newW + kit.size.gap, w: kit.buttonW('SETTINGS…') },
        'SETTINGS…',
        {
            name: 'Settings of the map',
            key: `${MOD_NAME}+Shift+R`,
            tip: 'Its name and its size',
            disabled,
        },
    );
    if (add.pressed) asked = 'new';
    if (setting.pressed) asked = 'settings';
    return asked;
}

/** The arrow in the title of the upper pane, which folds both away. */
function foldButton(disabled: boolean): kit.PaneButton {
    return { id: 'fold', icon: FOLD_ICON, name: 'Hide maps and layers', disabled };
}

/** Draw the strip that MAPS and LAYERS are when folded away; true when its arrow is pressed. */
export function drawMapSideShut(rect: DithrRect, disabled: boolean): boolean {
    const top = rect.y + ((kit.size.title - kit.size.ctrl) >> 1);

    kit.fill(rect, kit.theme.panel);
    return kit.button('mapUnfold', { x: rect.x, y: top, w: SIDE_SHUT_W, h: kit.size.ctrl }, '', {
        icon: UNFOLD_ICON,
        name: 'Maps and layers',
        disabled,
    }).pressed;
}

// ─── LAYERS ──────────────────────────────────────────────────────────────────

/** What a press on LAYERS asks for; `at` is a layer's index, as the map numbers them. */
export type LayersAsk =
    | { kind: 'choose' | 'show' | 'hide'; at: number }
    | { kind: 'move'; from: number; to: number }
    | { kind: 'tiles' | 'objects' | 'rename' | 'duplicate' | 'delete' | 'fold' };

/**
 * Draw LAYERS: the layers of the map shown, the one drawn last, over the
 * others, at the top. `alone` says that MAPS does not show above it: the
 * arrow that folds the column is then in this title.
 */
export function drawLayersPane(
    rect: DithrRect,
    alone: boolean,
    disabled: boolean,
): LayersAsk | null {
    const layers = map.layers();
    const count = layers.length;
    const full = !layerRoom();
    const at = st.mapLayer;
    let asked: LayersAsk | null = null;

    const pane = kit.pane('mapLayers', rect, `LAYERS · ${map.currentLevel()}`, {
        menu: disabled
            ? undefined
            : [
                  { label: 'Rename…', key: 'F2' },
                  { label: 'Duplicate', disabled: full },
                  { label: 'Move up', disabled: at >= count - 1 },
                  { label: 'Move down', disabled: at <= 0 },
                  'line',
                  { label: 'Delete…', disabled: count < 2 },
              ],
        after: alone ? [foldButton(disabled)] : [],
    });
    if (pane.picked === 0) asked = { kind: 'rename' };
    if (pane.picked === 1) asked = { kind: 'duplicate' };
    if (pane.picked === 2) asked = { kind: 'move', from: at, to: at + 1 };
    if (pane.picked === 3) asked = { kind: 'move', from: at, to: at - 1 };
    if (pane.picked === 5) asked = { kind: 'delete' };
    if (pane.pressed === 'fold') asked = { kind: 'fold' };

    const list = kit.list(
        'mapLayerList',
        listRect(pane.body),
        count,
        count - 1 - at,
        (row, box, state) => {
            const idx = count - 1 - row;
            const shown = isLayerVisible(idx);
            const dot = { x: box.x, y: box.y, w: MARK_W, h: box.h };
            const res = kit.control(`mapLayerDot:${idx}`, dot, {
                name: shown ? 'Hide the layer' : 'Show the layer',
                tip: 'Here only: the game draws the layers it asks for',
                disabled,
            });
            if (res.pressed) asked = { kind: shown ? 'hide' : 'show', at: idx };
            kit.drawRuns(
                shown ? DOT : RING,
                dot.x + 3,
                dot.y + ((dot.h - 5) >> 1),
                state.chosen || res.hover ? kit.theme.onText : kit.theme.textDim,
            );
            drawRow(
                box,
                layers[idx] || `Layer ${idx}`,
                isObjectLayer(idx) ? 'objects' : 'tiles',
                state.chosen,
                !shown,
            );
        },
        { disabled, canMove: true },
    );
    if (list.moved) {
        // Rows count from the top, and the place is one between two rows
        const to = list.moved.to > list.moved.from ? list.moved.to - 1 : list.moved.to;
        asked = { kind: 'move', from: count - 1 - list.moved.from, to: count - 1 - to };
    } else if (list.opened) asked = { kind: 'rename' };
    else if (list.changed) asked = { kind: 'choose', at: count - 1 - list.chosen };
    if (kit.focus() === 'mapLayerList') kit.setFocus(null);

    const foot = footRow(pane.body);
    const add = kit.menuButton(
        'mapLayerNew',
        { ...foot, w: kit.buttonW('+ NEW') },
        '+ NEW',
        [{ label: 'Tile layer' }, { label: 'Object layer', key: `${MOD_NAME}+Shift+O` }],
        {
            name: 'New layer',
            tip: full ? 'The map has as many layers as it can' : undefined,
            disabled: disabled || full,
        },
    );
    if (add.picked === 0) asked = { kind: 'tiles' };
    if (add.picked === 1) asked = { kind: 'objects' };
    return asked;
}

// ─── TILE ────────────────────────────────────────────────────────────────────

/** The width of the labels of the TILE pane's rows. */
const LABEL_W = 48;

/** A side of the picture of a tile painted with lately. */
const RECENT_CELL = 16;

/** What a press on TILE asks for. */
export interface TileAsk {
    /** The size of the stamp, in tiles. */
    size?: { w: number; h: number };
    /** A tile or stamp painted with lately, to choose again. */
    again?: RecentTile;
    /** Show the tile in the sprite tab. */
    edit?: boolean;
}

/** Draw a tile or stamp fitted into `cell`, in its middle. */
function drawTilePic(used: RecentTile, cell: DithrRect): void {
    const cols = sheetCols();
    const srcW = used.w * tileW();
    const srcH = used.h * tileH();
    const fit = Math.min(cell.w / srcW, cell.h / srcH);
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    const wide = Math.max(1, Math.floor(srcW * scale));
    const tall = Math.max(1, Math.floor(srcH * scale));
    const pic = {
        x: cell.x + ((cell.w - wide) >> 1),
        y: cell.y + ((cell.h - tall) >> 1),
        w: wide,
        h: tall,
    };
    beginContent(pic);
    gfx.sspr(
        (used.tile % cols) * tileW(),
        Math.floor(used.tile / cols) * tileH(),
        srcW,
        srcH,
        pic.x,
        pic.y,
        wide,
        tall,
    );
    endContent();
}

/** The flags that a tile of the block has, as a line of text. */
function flagText(used: RecentTile): string {
    const cols = sheetCols();
    let any = 0;
    let every = 0xff;

    for (let row = 0; row < used.h; row++) {
        for (let col = 0; col < used.w; col++) {
            const flags = gfx.fget(used.tile + row * cols + col);
            any |= flags;
            every &= flags;
        }
    }
    const names: string[] = [];
    for (let bit = 0; bit < 8; bit++) if ((any >> bit) & 1) names.push(`${bit}`);
    if (names.length === 0) return 'none';
    return names.join(' ') + (any === every ? '' : '  (not on every tile)');
}

/** Draw TILE: the tile or stamp that is painted with, its size and flags, and those used lately. */
export function drawTilePane(rect: DithrRect, disabled: boolean): TileAsk {
    const { body } = kit.pane('mapTile', rect, 'TILE');
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const now = chosenTile();
    const cols = sheetCols();
    const ask: TileAsk = {};
    // The press that ends the typing of a size chooses nothing: the size is this tile's
    const typing = kit.typing();
    let top = body.y;

    const line = kit.formRow(paneRow(body, top), 'Tile', LABEL_W);
    const well = { x: line.x, y: top, w: high, h: high };
    kit.fill(well, kit.theme.back);
    drawTilePic(now, { x: well.x + 1, y: well.y + 1, w: high - 2, h: high - 2 });
    kit.edge(well, kit.theme.held);
    kit.label(
        { x: well.x + high + kit.size.gap + 2, y: top, w: 150, h: high },
        now.w * now.h > 1 ? `tiles from ${now.tile}` : `tile ${now.tile}`,
    );

    top += step;
    const sizes = kit.formRow(paneRow(body, top), 'Size', LABEL_W);
    const sideW = kit.stepperW(2);
    const side = (id: string, at: number, text: string, value: number, max: number) => {
        kit.label({ x: at, y: top, w: 10, h: high }, text, { kind: 'dim' });
        return kit.stepper(id, { x: at + 10, y: top, w: sideW, h: high }, value, {
            min: 1,
            max: Math.max(1, max),
            name: text === 'W' ? 'Tiles across' : 'Tiles down',
            tip: 'Or drag with Shift over the sheet',
            disabled,
        });
    };
    const tallX = sizes.x + 10 + sideW + kit.size.group;
    const wide = side('mapStampW', sizes.x, 'W', now.w, cols - (now.tile % cols));
    const tall = side('mapStampH', tallX, 'H', now.h, sheetRows() - Math.floor(now.tile / cols));
    if (wide.changed || tall.changed) ask.size = { w: wide.value, h: tall.value };

    top += step;
    kit.label(kit.formRow(paneRow(body, top), 'Flags', LABEL_W), flagText(now));

    top += step;
    const cells = {
        x: body.x + LABEL_W,
        y: top,
        w: Math.floor((body.w - LABEL_W) / RECENT_CELL) * RECENT_CELL,
        h: RECENT_CELL,
    };
    kit.label({ x: body.x, y: top, w: LABEL_W, h: RECENT_CELL }, 'Recent', { kind: 'dim' });
    const used = recentTiles().slice(0, cells.w / RECENT_CELL);
    const press = kit.control('mapRecent', cells, {
        name: used.length > 0 ? 'Painted with lately' : 'Tiles you paint with are kept here',
        disabled,
    });
    const under = ui.cell(cells, RECENT_CELL, RECENT_CELL, { count: used.length });
    kit.fill(cells, kit.theme.back);
    used.forEach((item, idx) => {
        const cell = {
            x: cells.x + idx * RECENT_CELL,
            y: cells.y,
            w: RECENT_CELL,
            h: RECENT_CELL,
        };
        drawTilePic(item, cell);
        if (sameTile(item, now)) kit.edge(cell, kit.theme.text);
        else if (press.hover && under && under.index === idx) kit.edge(cell, kit.theme.textDim);
    });
    if (press.pressed && under && !typing) ask.again = used[under.index];

    const edit = 'EDIT IN SPRITES';
    const foot = { ...footRow(body), w: kit.buttonW(edit) };
    if (kit.button('mapEditTile', foot, edit, { disabled }).pressed) ask.edit = true;
    return ask;
}

/** Draw the stepper of the view's zoom, over its corner; gives the zoom it changes to, or null. */
export function drawZoomBox(shell: Shell, max: number, disabled: boolean): number | null {
    const { zoomBox } = shell;
    const wide = kit.stepperW(1);
    const top = zoomBox.y + 2;

    kit.fill(zoomBox, kit.theme.panel);
    kit.label({ x: zoomBox.x + kit.size.inner, y: top, w: 40, h: kit.size.ctrl }, 'Zoom', {
        kind: 'dim',
    });
    const zoom = kit.stepper(
        'mapZoom',
        { x: zoomBox.x + zoomBox.w - 2 - wide, y: top, w: wide, h: kit.size.ctrl },
        st.mapZoom,
        { min: 1, max, name: 'Zoom of the map', key: '-/=', disabled },
    );
    return zoom.changed ? zoom.value : null;
}
