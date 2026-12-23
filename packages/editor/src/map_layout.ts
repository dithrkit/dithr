// ─── The map tab's layout ────────────────────────────────────────────────────
//
// MAPS over LAYERS at the left, which fold away together, the tool rail, the
// view of the map, and SHEET over TILE at the right. The zoom and the minimap
// lie over the view's right corners. The rects here are the panes and the rows
// inside them; each pane draws its own title.
//
// On a narrow screen one of the side columns is folded away to a strip
// (fold.ts). The screen is never less than 480 high, but the panel can be
// dragged up over most of it. What has no room then is left out, from the least used:
// MAPS, TILE, and the minimap.

import { MAP_ZOOM_LEAST, MAP_ZOOM_MAX, TAB_H, TAB_MAP } from './config.js';
import { foldKey } from './fold.js';
import { tileH, tileW } from './helpers.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import { isObjectLayer } from './map_history.js';
import type { Shell } from './layout.js';
import { GAP, paneNode, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import { railW } from './rail.js';
import { sheetColumn, sheetNode, sheetPaneKey } from './sheet_strip.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The width of MAPS and LAYERS, and the most it is dragged to. */
const SIDE_W = 150;
const SIDE_MAX_W = 340;

/** The buttons of the rail, as many as MAP_TOOLS and railSwitches() of map_editor.ts have. */
const RAIL_TOOLS = 6;
const RAIL_SWITCHES = 5;

/** The TILE pane's height: the tile, the size, the flags, the recent ones and the button. */
const TILE_H = 132;
/** How tall OBJECT is, in its place on a layer of objects: with room for four properties. */
const OBJECT_H = 208;

/** The least MAPS and LAYERS are tall before MAPS goes, and the sheet before TILE does. */
const MIN_LIST_H = 84;
const MIN_SHEET_H = 70;

/** The most the minimap is across and down, and the most pixels a side a tile has on it. */
const MINI_W = 96;
const MINI_H = 60;
const MINI_TILE = 4;

/** Between the view's edge and what lies over its corners. */
const FLOAT = 4;

/** The least of the view that is left above the minimap, for it to show. */
const MIN_OVER_MINI = 60;

defineColumns(TAB_MAP, {
    left: { id: () => 'maps', start: () => SIDE_W, min: () => SIDE_W, max: SIDE_MAX_W },
    right: sheetColumn,
    // A project with no map shows no columns, so it has no edges to drag
    rect: (side) =>
        map.width() === 0
            ? ui.rect(0, 0, 0, 0)
            : mapShell()[side === 'left' ? 'leftCol' : 'rightCol'],
});

/** The minimap is dragged on: it stays until that ends. */
let dragged = false;

/** Note whether the minimap is dragged on. */
export function holdMinimap(held: boolean): void {
    dragged = held;
}

/**
 * The zooms the view steps through, smallest first: the tile halved down to an
 * eighth, as far as it is still a pixel or more, then the whole zooms.
 */
export function zoomRungs(): number[] {
    const least = Math.min(tileW(), tileH());
    const rungs: number[] = [];
    for (let zoom = MAP_ZOOM_LEAST; zoom < 1; zoom *= 2) {
        if (least * zoom >= 1) rungs.push(zoom);
    }
    for (let zoom = 1; zoom <= MAP_ZOOM_MAX; zoom++) rungs.push(zoom);
    return rungs;
}

/** The size of a tile on screen at a zoom: below 1, in whole pixels, at least one. */
export function zoomTile(zoom: number): { w: number; h: number } {
    if (zoom >= 1) return { w: tileW() * zoom, h: tileH() * zoom };
    return {
        w: Math.max(1, Math.floor(tileW() * zoom)),
        h: Math.max(1, Math.floor(tileH() * zoom)),
    };
}

/**
 * The size of a tile at which the whole map just shows in `view`, in the shape
 * of the cart's tile and no larger than the view's most zoom makes it. Below
 * the tile's own size its pixels are left out. null when the map does not
 * fit even with a tile a pixel either way.
 */
export function fitTile(view: DithrRect): { w: number; h: number } | null {
    const tw = tileW();
    const th = tileH();
    const cols = map.width();
    const rows = map.height();
    if (cols <= 0 || rows <= 0) return null;
    const w = Math.min(
        Math.floor(view.w / cols),
        Math.floor((view.h * tw) / (rows * th)),
        tw * MAP_ZOOM_MAX,
    );
    const h = Math.floor((w * th) / tw);
    // A tile wider than tall can come to no pixels down before it does across
    return w < 1 || h < 1 ? null : { w, h };
}

/** The size of a tile on screen in `view`: at the zoom, or the one that fits the map. */
export function shownTile(view: DithrRect): { w: number; h: number } {
    const fit = st.mapFit ? fitTile(view) : null;
    // A map that no longer fits is shown at the smallest zoom
    return fit ?? zoomTile(st.mapFit ? zoomRungs()[0] : st.mapZoom);
}

/** Whether all of the map shows in the view as it is scrolled. */
function allInView(view: DithrRect): boolean {
    const tile = shownTile(view);
    return (
        st.mapCamX === 0 &&
        st.mapCamY === 0 &&
        map.width() * tile.w <= view.w &&
        map.height() * tile.h <= view.h
    );
}

/** The size of the minimap: the whole map in its shape, or nothing when it does not show. */
function miniSize(viewH: number): { w: number; h: number } {
    const wide = map.width();
    const tall = map.height();

    if (!st.mapMinimap || wide <= 0 || tall <= 0) return { w: 0, h: 0 };
    const scale = Math.min(MINI_W / wide, MINI_H / tall, MINI_TILE);
    const mini = {
        w: Math.max(Math.floor(wide * scale), 8),
        h: Math.max(Math.floor(tall * scale), 6),
    };
    return viewH - mini.h - kit.size.title - kit.size.inner < MIN_OVER_MINI ? { w: 0, h: 0 } : mini;
}

/** The width the line of the flags shown may have: the view's, less the minimap's pane. */
export function flagRoom(shell: Shell): number {
    return shell.view.w - (shell.miniPane.w > 0 ? shell.miniPane.w + kit.size.gap : 0);
}

/**
 * The map tab's rects. The panes are `mapsPane`, `layersPane`, `sheetPane` and
 * `tilePane`; folded away, the first two are the strip `leftShut`, and the
 * others `rightShut`. Between them are the `rail` and the `view`, over which lie `zoomBox` and
 * `miniPane`, with the `minimap` in it, unless the whole map is in view.
 */
export function mapShell(): Shell {
    const full = shellWith({ w: 0, h: 0 }, 0);
    const inset = fitInset(full);
    const bare = inset > 0 ? shellWith({ w: 0, h: 0 }, inset) : full;
    const mini = miniSize(bodyRect().h - 2 * GAP);

    // Over the view, the minimap takes no room from anything
    if (mini.w === 0 || (allInView(bare.view) && !dragged)) return bare;
    return shellWith(mini, inset);
}

/**
 * How far down the view starts while the map is fitted: under the zoom's box,
 * when the map would otherwise have its corner behind it, where its tiles
 * could be neither seen nor painted. 0 when the map ends before the box, and
 * when the room that takes would leave the map not fitting at all.
 */
function fitInset(full: Shell): number {
    const { view, zoomBox } = full;
    const fit = st.mapFit ? fitTile(view) : null;
    const inset = zoomBox.y + zoomBox.h + FLOAT - view.y;

    if (!fit || map.width() * fit.w <= zoomBox.x - FLOAT - view.x) return 0;
    return fitTile({ ...view, y: view.y + inset, h: view.h - inset }) ? inset : 0;
}

/**
 * The tab's rects with a minimap of a size, none when that is nothing, and the
 * view starting `inset` pixels down, which leaves the zoom's box a row of its own.
 */
function shellWith(mini: { w: number; h: number }, inset: number): Shell {
    const room = bodyRect().h - 2 * GAP;
    const noMaps = room - GAP < 2 * MIN_LIST_H;
    const noTile = room - GAP - TILE_H < MIN_SHEET_H;
    // OBJECT is taller than TILE where the sheet can spare the room
    const paneH =
        isObjectLayer(st.mapLayer) && room - GAP - OBJECT_H >= MIN_SHEET_H ? OBJECT_H : TILE_H;
    const rail = railW(room, RAIL_TOOLS, RAIL_SWITCHES);
    const miniW = Math.max(mini.w, kit.textW('MINIMAP')) + 2 * kit.size.inner;
    const zoomW =
        kit.textW('Zoom') +
        2 * kit.size.gap +
        kit.buttonW('FIT') +
        kit.stepperW(4) +
        kit.size.inner +
        2;
    const key = `map:${foldKey(TAB_MAP)}:${widthKey(TAB_MAP)}:${noMaps}:${noTile}:${paneH}:${rail}:${mini.w}x${mini.h}:${inset}:${sheetPaneKey()}`;

    return screenLayout(key, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            {
                dir: 'row',
                basis: 0,
                grow: 1,
                pad: GAP,
                gap: GAP,
                children: [
                    ...sideNodes(TAB_MAP, 'left', {
                        dir: 'col',
                        w: columnW(TAB_MAP, 'left'),
                        gap: GAP,
                        children: [
                            { id: 'mapsPane', basis: 0, grow: 1, hidden: noMaps },
                            { id: 'layersPane', basis: 0, grow: 1 },
                        ],
                    }),
                    { id: 'rail', w: rail },
                    {
                        dir: 'col',
                        basis: 0,
                        grow: 1,
                        children: [
                            { h: inset, hidden: inset === 0 },
                            { id: 'view', basis: 0, grow: 1 },
                            {
                                id: 'zoomBox',
                                position: 'absolute',
                                right: FLOAT,
                                top: FLOAT,
                                w: zoomW,
                                h: kit.size.ctrl + 4,
                            },
                            {
                                id: 'miniPane',
                                position: 'absolute',
                                right: FLOAT,
                                bottom: FLOAT,
                                w: miniW,
                                h: kit.size.title + mini.h + kit.size.inner,
                                pad: [kit.size.title, 0, 0, (miniW - mini.w) >> 1],
                                hidden: mini.w === 0,
                                children: [{ id: 'minimap', w: mini.w, h: mini.h }],
                            },
                        ],
                    },
                    ...sideNodes(TAB_MAP, 'right', {
                        dir: 'col',
                        w: columnW(TAB_MAP, 'right'),
                        gap: GAP,
                        children: [
                            paneNode('sheetPane', [sheetNode()], { basis: 0, grow: 1 }),
                            { id: 'tilePane', h: paneH, hidden: noTile },
                        ],
                    }),
                ],
            },
            footNode(),
        ],
    }));
}
