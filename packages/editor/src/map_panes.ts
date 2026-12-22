// ─── The MAPS, LAYERS and TILE panes ─────────────────────────────────────────
//
// What these panes of the map tab show, and the presses on them. What a press
// asks for is given back, for map_editor.ts to do once everything is drawn.

import { TAB_MAP } from './config.js';
import { columnPane } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { flagList } from './flags.js';
import { MOD_NAME, tileH, tileW } from './helpers.js';
import { beginContent, endContent } from './layout.js';
import type { Shell } from './layout.js';
import { startRow } from './levels.js';
import { mapRoom, mapsLoaded, shownSlot } from './map_files.js';
import { isLayerVisible, isObjectLayer } from './map_history.js';
import { layerRoom } from './map_layers.js';
import { OBJECT_TEXT_MAX, chosenObject, objectKey } from './map_objects.js';
import { drawProps, propsHeight, typeList } from './object_form.js';
import type { ObjectFields } from './map_objects.js';
import { canFit, mapScale, scaleAt, zoomAfter } from './map_view.js';
import { brushCell, brushOf, recentTiles, sameTile, tileToSpr } from './map_tiles.js';
import type { Brush } from './map_tiles.js';
import { paneRow } from './pane_layout.js';
import { files } from './project.js';
import { sheetCols, sheetRows } from './sheet_strip.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';
import { usesOf } from './uses_page.js';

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

/** The flag of the map the game starts on. */
const FLAG = [
    [0, 0, 5],
    [0, 1, 6],
    [0, 2, 5],
    [0, 3, 1],
    [0, 4, 1],
    [0, 5, 1],
    [0, 6, 1],
];
const FLAG_W = 6;

/** Draw a row of a list: its text, and `note` dim at its right. `left` is where the text starts. */
function drawRow(
    rect: DithrRect,
    text: string,
    note: string,
    chosen: boolean,
    off = false,
    flag = false,
): void {
    const flagW = flag ? FLAG_W + kit.size.pad : 0;
    const noteW = kit.textW(note) + flagW;
    const right = rect.x + rect.w - kit.size.gap;
    const col = chosen ? kit.theme.onText : off ? kit.theme.textOff : kit.theme.text;

    kit.label(
        { x: rect.x + MARK_W, y: rect.y, w: right - noteW - rect.x - MARK_W - 4, h: rect.h },
        text,
        { col },
    );
    if (flag) {
        const top = rect.y + ((rect.h - FLAG.length) >> 1);
        kit.drawRuns(FLAG, right - noteW, top, chosen ? kit.theme.onText : kit.theme.ok);
    }
    kit.label({ x: right - noteW + flagW, y: rect.y, w: noteW - flagW, h: rect.h }, note, {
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

/** The column of MAPS and LAYERS. */
const LEFT: Column = { tab: TAB_MAP, side: 'left' };

/** What a press on MAPS asks for: a map to show by its slot, or something of the one shown. */
export type MapsAsk = number | 'new' | 'settings' | 'rename' | 'duplicate' | 'delete';

/** Draw MAPS: the project's maps and their sizes. */
export function drawMapsPane(rect: DithrRect, disabled: boolean): MapsAsk | null {
    const levels = map.list();
    const shown = shownSlot();
    const start = startRow();
    const rows = Math.max(levels.length, files.maps.length);
    const full = !mapRoom();
    let asked: MapsAsk | null = null;

    const pane = columnPane('mapMaps', rect, 'MAPS', LEFT, {
        disabled,
        menu: [
            { label: 'Rename…' },
            { label: 'Duplicate', disabled: full },
            'line',
            { label: 'Delete…', disabled: mapsLoaded() < 2 },
        ],
    });
    if (pane.picked === 0) asked = 'rename';
    if (pane.picked === 1) asked = 'duplicate';
    if (pane.picked === 3) asked = 'delete';

    const list = kit.list(
        'mapList',
        listRect(pane.body),
        rows,
        shown,
        (row, at, state) => {
            // With one map there is nothing to tell apart
            const starts = rows > 1 && row === start;
            if (levels[row] === undefined) {
                // A file cart.json lists that is not a map: PROBLEMS and the log say why
                drawRow(at, '(not loaded)', '', state.chosen, true, starts);
                return;
            }
            if (state.chosen) {
                kit.drawRuns(ARROW, at.x + 4, at.y + ((at.h - 5) >> 1), kit.theme.onText);
            }
            drawRow(
                at,
                levels[row],
                `${map.width(row)}x${map.height(row)}`,
                state.chosen,
                false,
                starts,
            );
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
            does: 'Name, size and start of the map',
            tip: 'Its name, its size, and whether the game starts on it',
            disabled,
        },
    );
    if (add.pressed) asked = 'new';
    if (setting.pressed) asked = 'settings';
    return asked;
}

// ─── LAYERS ──────────────────────────────────────────────────────────────────

/** What a press on LAYERS asks for; `at` is a layer's index, as the map numbers them. */
export type LayersAsk =
    | { kind: 'choose' | 'show' | 'hide'; at: number }
    | { kind: 'move'; from: number; to: number }
    | { kind: 'tiles' | 'objects' | 'rename' | 'duplicate' | 'delete' };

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

    const opts: kit.PaneOpts = {
        disabled,
        menu: [
            { label: 'Rename…', key: 'F2', does: 'Rename the layer' },
            {
                label: 'Duplicate',
                key: `${MOD_NAME}+D`,
                does: 'Duplicate the layer',
                disabled: full,
            },
            { label: 'Move up', disabled: at >= count - 1 },
            { label: 'Move down', disabled: at <= 0 },
            'line',
            { label: 'Delete…', disabled: count < 2 },
        ],
    };
    const title = `LAYERS · ${map.current()}`;
    const pane = alone
        ? columnPane('mapLayers', rect, title, LEFT, opts)
        : kit.pane('mapLayers', rect, title, opts);
    if (pane.picked === 0) asked = { kind: 'rename' };
    if (pane.picked === 1) asked = { kind: 'duplicate' };
    if (pane.picked === 2) asked = { kind: 'move', from: at, to: at + 1 };
    if (pane.picked === 3) asked = { kind: 'move', from: at, to: at - 1 };
    if (pane.picked === 5) asked = { kind: 'delete' };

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
        [
            { label: 'Tile layer' },
            { label: 'Object layer', key: `${MOD_NAME}+Shift+O`, does: 'A new object layer' },
        ],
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
    /** The size of the left button's stamp, in tiles. */
    size?: { w: number; h: number };
    /** A tile or stamp painted with lately, to choose again; for the right button with `right`. */
    again?: Brush;
    right?: boolean;
    /** Swap what the two buttons paint. */
    swap?: boolean;
    /** The right button is to erase. */
    emptyRight?: boolean;
    /** Show the tile in the sprite tab. */
    edit?: boolean;
}

/** Draw what a button paints fitted into `cell`, in its middle. */
function drawTilePic(used: Brush, cell: DithrRect): void {
    const cols = sheetCols();
    const srcW = used.w * tileW();
    const srcH = used.h * tileH();
    const fit = Math.min(cell.w / srcW, cell.h / srcH);
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    const wide = Math.max(1, Math.floor(srcW * scale));
    const tall = Math.max(1, Math.floor(srcH * scale));
    const x = cell.x + ((cell.w - wide) >> 1);
    const y = cell.y + ((cell.h - tall) >> 1);
    const draw = (spr: number, w: number, h: number, at: DithrRect) => {
        const srcX = (spr % cols) * tileW();
        const srcY = Math.floor(spr / cols) * tileH();
        gfx.sspr(srcX, srcY, w * tileW(), h * tileH(), at.x, at.y, at.w, at.h);
    };

    beginContent({ x, y, w: wide, h: tall });
    if (!used.cells) draw(used.tile, used.w, used.h, { x, y, w: wide, h: tall });
    // Of a large stamp no more tiles are drawn than there are pixels
    const stepX = Math.max(1, Math.ceil(used.w / wide));
    const stepY = Math.max(1, Math.ceil(used.h / tall));
    for (let row = 0; used.cells && row < used.h; row += stepY) {
        for (let col = 0; col < used.w; col += stepX) {
            const spr = tileToSpr(brushCell(used, col, row));
            if (spr < 0) continue;
            const left = Math.floor((col * wide) / used.w);
            const top = Math.floor((row * tall) / used.h);
            draw(spr, 1, 1, {
                x: x + left,
                y: y + top,
                w: Math.max(1, Math.floor(((col + 1) * wide) / used.w) - left),
                h: Math.max(1, Math.floor(((row + 1) * tall) / used.h) - top),
            });
        }
    }
    endContent();
}

/** The flags that a tile of the block has, as a line of text. */
export function flagText(used: Brush | null): string {
    let any = 0;
    let every = 0xffff;

    if (!used) return 'none';
    for (let row = 0; row < used.h; row++) {
        for (let col = 0; col < used.w; col++) {
            const spr = tileToSpr(brushCell(used, col, row));
            if (spr < 0) continue;
            const flags = gfx.fget(spr);
            any |= flags;
            every &= flags;
        }
    }
    return flagList(any, 'none') + (any === every ? '' : '  (not on every tile)');
}

/** What a button paints in a few letters. */
function brushName(side: string, used: Brush | null): string {
    if (!used) return `${side} empty`;
    return used.w * used.h > 1 ? `${side} ${used.w}x${used.h}` : `${side} tile ${used.tile}`;
}

/** Draw TILE: what each button paints, the left one's size and flags, and the tiles used lately. */
export function drawTilePane(rect: DithrRect, disabled: boolean): TileAsk {
    const { body } = kit.pane('mapTile', rect, 'TILE');
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const left = brushOf(false);
    const right = brushOf(true);
    // The size is of a block of the sheet, from its first tile on
    const block = left && !left.cells ? left : null;
    const now = block ?? { tile: 0, w: left?.w ?? 1, h: left?.h ?? 1 };
    const cols = sheetCols();
    const ask: TileAsk = {};
    // The press that ends the typing of a size chooses nothing: the size is this tile's
    const typing = kit.typing();
    let top = body.y;

    const line = kit.formRow(paneRow(body, top), 'Tile', LABEL_W);
    const well = (x: number, used: Brush | null) => {
        const box = { x, y: top, w: high, h: high };
        kit.fill(box, kit.theme.back);
        if (used) drawTilePic(used, { x: x + 1, y: top + 1, w: high - 2, h: high - 2 });
        kit.edge(box, kit.theme.held);
        return box;
    };
    const nameW = kit.textW('R tile 999') + 2;
    const name = (x: number, text: string) =>
        kit.label({ x, y: top, w: nameW, h: high }, text, { kind: 'plain' });
    well(line.x, left);
    name(line.x + high + 4, brushName('L', left));
    const rightX = line.x + high + 4 + nameW;
    const empty = kit.control(
        'mapTileR',
        { x: rightX, y: top, w: high, h: high },
        {
            name: right ? 'Empty R' : 'R is empty',
            tip: 'With no tile the right button erases',
            disabled: disabled || !right,
        },
    );
    well(rightX, right);
    name(rightX + high + 4, brushName('R', right));
    if (empty.pressed) ask.emptyRight = true;
    const swapW = kit.buttonW('SWAP');
    const swapAt = { x: body.x + body.w - swapW, y: top, w: swapW, h: high };
    const swap = kit.button('mapTileSwap', swapAt, 'SWAP', {
        name: 'Swap L and R',
        key: 'X',
        tip: 'The left mouse button paints L, the right one R',
        disabled,
    });
    if (swap.pressed) ask.swap = true;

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
            disabled: disabled || !block,
        });
    };
    const tallX = sizes.x + 10 + sideW + kit.size.group;
    const wide = side('mapStampW', sizes.x, 'W', now.w, cols - (now.tile % cols));
    const tall = side('mapStampH', tallX, 'H', now.h, sheetRows() - Math.floor(now.tile / cols));
    if (wide.changed || tall.changed) ask.size = { w: wide.value, h: tall.value };

    top += step;
    kit.label(kit.formRow(paneRow(body, top), 'Flags', LABEL_W), flagText(left));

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
        if (sameTile(item, left)) kit.edge(cell, kit.theme.text);
        else if (press.hover && under && under.index === idx) kit.edge(cell, kit.theme.textDim);
    });
    const other =
        disabled || kit.blocked() ? false : ui.press('mapRecent', cells, mouse.RIGHT).pressed;
    if ((press.pressed || other) && under && !typing) {
        ask.again = used[under.index];
        ask.right = !press.pressed;
    }

    const edit = 'EDIT IN SPRITES';
    const foot = { ...footRow(body), w: kit.buttonW(edit) };
    const editOpts: kit.ButtonOpts = {
        name: 'Edit the tile',
        key: `${MOD_NAME}+E`,
        does: 'The tile on the Sprites tab',
        disabled: disabled || !left,
    };
    if (kit.button('mapEditTile', foot, edit, editOpts).pressed) ask.edit = true;
    const usesAt = { ...foot, x: foot.x + foot.w + kit.size.gap, w: kit.buttonW('USES') };
    const uses = kit.button('mapTileUses', usesAt, 'USES', {
        name: 'Where the tile is used',
        tip: 'The cells of the maps that have it, and the lines of the code that draw it',
        disabled: disabled || !left,
    });
    if (uses.pressed && left) {
        // Tiles picked from the map are not one block of the sheet
        const { w, h } = left.cells ? { w: 1, h: 1 } : left;
        usesOf({ kind: 'sprite', index: left.tile, w, h });
    }
    return ask;
}

// ─── OBJECT ──────────────────────────────────────────────────────────────────

/** What a press on OBJECT, or the typing in it, asks for. */
export interface ObjectAsk {
    fields?: ObjectFields;
    remove?: boolean;
}

/** The furthest an object is from the map's corner, and the most it is across, in pixels. */
const OBJECT_MIN = -9999;
const OBJECT_MAX = 99999;

/** Draw OBJECT, in the place of TILE on an object layer: the object chosen. */
export function drawObjectPane(rect: DithrRect, disabled: boolean): ObjectAsk {
    const obj = chosenObject();
    const { body } = kit.pane('mapObject', rect, 'OBJECT');
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const ask: ObjectAsk = {};
    let top = body.y;

    if (!obj) {
        const lines = [
            'None chosen. Press one on the map to',
            'choose it, or drag over an empty place',
            'to draw a new one.',
        ];
        for (const line of lines) {
            kit.label({ ...body, y: top, h: kit.size.line }, line, { kind: 'dim' });
            top += kit.size.line;
        }
        return ask;
    }
    const text = (id: string, label: string, field: 'name' | 'type', hint: string) => {
        let at = kit.formRow(paneRow(body, top), label, LABEL_W);
        if (field === 'type') {
            // The types the cart's other objects have, to take one of
            const types = typeList(at, obj.type, disabled);
            at = types.field;
            if (types.picked !== null) ask.fields = { ...ask.fields, type: types.picked };
        }
        const res = kit.textField(id, at, obj[field], { max: OBJECT_TEXT_MAX, hint, disabled });
        if (res.changed) ask.fields = { ...ask.fields, [field]: res.text };
        top += step;
    };
    text('mapObjName', 'Name', 'name', 'what map.object() finds it by');
    text('mapObjType', 'Type', 'type', 'a kind, such as door');

    const sideW = kit.stepperW(5);
    const number = (id: string, x: number, label: string, field: 'x' | 'y' | 'w' | 'h') => {
        kit.label({ x, y: top, w: 10, h: high }, label, { kind: 'dim' });
        const res = kit.stepper(
            id,
            { x: x + 10, y: top, w: sideW, h: high },
            Math.round(obj[field]),
            {
                min: field === 'x' || field === 'y' ? OBJECT_MIN : 0,
                max: OBJECT_MAX,
                big: field === 'x' || field === 'w' ? tileW() : tileH(),
                name: { x: 'Left', y: 'Top', w: 'Width', h: 'Height' }[field],
                tip: 'In pixels of the map',
                live: true,
                disabled,
            },
        );
        if (res.changed) ask.fields = { ...ask.fields, [field]: res.value };
    };
    const second = body.x + LABEL_W + 10 + sideW + kit.size.group;
    kit.formRow(paneRow(body, top), 'Place', LABEL_W);
    number('mapObjX', body.x + LABEL_W, 'X', 'x');
    number('mapObjY', second, 'Y', 'y');
    top += step;
    kit.formRow(paneRow(body, top), 'Size', LABEL_W);
    number('mapObjW', body.x + LABEL_W, 'W', 'w');
    number('mapObjH', second, 'H', 'h');
    top += step;

    const foot = { ...footRow(body), w: kit.buttonW('DELETE') };
    // What else it has, between its size and the foot
    const propsRect = { x: body.x, y: top, w: body.w, h: foot.y - kit.size.gap - top };
    const fits = propsRect.h >= propsHeight(0);
    if (fits) {
        const props = drawProps(propsRect, objectKey(), obj, disabled);
        if (props) ask.fields = { ...ask.fields, props };
    }
    const gone = kit.button('mapObjDelete', foot, 'DELETE', {
        kind: 'danger',
        name: 'Delete the object',
        key: 'Delete',
        disabled,
    });
    if (gone.pressed) ask.remove = true;
    // In a pane too low for them, its properties are counted
    const count = Object.keys(obj.props ?? {}).length;
    if (!fits && count > 0) {
        const at = foot.x + foot.w + kit.size.group;
        const note = `${count} ${count === 1 ? 'property' : 'properties'}`;
        kit.label({ x: at, y: foot.y, w: body.x + body.w - at, h: high }, note, { kind: 'dim' });
    }
    return ask;
}

/** What FIT says when the map cannot all show. */
export const NO_FIT = 'The map is too large to show whole, even at a pixel a tile';

/** A tile's scale as the stepper shows it: to a tenth, or below 1 to a hundredth. */
function shownScale(scale: number): number {
    return scale >= 1 ? Math.round(scale * 10) / 10 : Math.round(scale * 100) / 100;
}

/** What the zoom's box asks for: the whole map in view, steps in or out, or a zoom that was typed. */
export interface ZoomAsk {
    fit?: boolean;
    steps?: number;
    to?: number;
}

/**
 * Draw FIT and the stepper of the view's zoom, over its corner; gives what
 * they ask for, or null. The stepper shows how many times its size a tile is,
 * which is not a whole number while the map is fitted or below zoom 1, and
 * steps through the fit on its way between the zoom's steps.
 */
export function drawZoomBox(shell: Shell, max: number, disabled: boolean): ZoomAsk | null {
    const { zoomBox } = shell;
    const wide = kit.stepperW(3);
    const fitW = kit.buttonW('FIT');
    const top = zoomBox.y + 2;
    const left = zoomBox.x + zoomBox.w - 2 - wide;
    const shown = shownScale(mapScale());
    const least = shownScale(Math.min(scaleAt(zoomAfter(-99)), mapScale()));
    const fits = canFit();
    let steps = 0;

    kit.fill(zoomBox, kit.theme.panel);
    kit.label({ x: zoomBox.x + kit.size.inner, y: top, w: 40, h: kit.size.ctrl }, 'Zoom', {
        kind: 'dim',
    });
    const fit = kit.button(
        'mapFit',
        { x: left - kit.size.gap - fitW, y: top, w: fitW, h: kit.size.ctrl },
        'FIT',
        {
            on: st.mapFit,
            name: 'Fit the map',
            key: '0',
            tip: fits ? 'Show the whole map, with its tiles as large as that lets them be' : NO_FIT,
            disabled: disabled || !fits,
        },
    );
    const zoom = kit.stepper('mapZoom', { x: left, y: top, w: wide, h: kit.size.ctrl }, shown, {
        min: least,
        max,
        // The steps are not all as long: the view says where each one goes
        move: (from, by) => {
            steps = by;
            return shownScale(scaleAt(zoomAfter(by)));
        },
        name: 'Zoom of the map',
        key: '- and =',
        does: 'Zoom the map out · in',
        disabled,
    });
    if (fit.pressed) return { fit: true };
    if (steps !== 0) return { steps };
    return zoom.changed ? { to: zoom.value } : null;
}
