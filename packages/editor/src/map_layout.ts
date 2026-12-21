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

import { TAB_H, TAB_MAP } from './config.js';
import { foldKey } from './fold.js';
import { tileH, tileW } from './helpers.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { GAP, paneNode, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import { railW } from './rail.js';
import { sheetColumn, sheetNode, sheetPaneKey } from './sheet_strip.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The width of MAPS and LAYERS, and the most it is dragged to. */
const SIDE_W = 150;
const SIDE_MAX_W = 340;

/** The buttons of the rail, as many as MAP_TOOLS and railSwitches() of map_editor.ts have. */
const RAIL_TOOLS = 6;
const RAIL_SWITCHES = 4;

/** The TILE pane's height: the tile, the size, the flags, the recent ones and the button. */
const TILE_H = 132;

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

/** Whether all of the map shows in the view as it is scrolled. */
function allInView(view: DithrRect): boolean {
    return (
        st.mapCamX === 0 &&
        st.mapCamY === 0 &&
        map.width() * tileW() * st.mapZoom <= view.w &&
        map.height() * tileH() * st.mapZoom <= view.h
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

/**
 * The map tab's rects. The panes are `mapsPane`, `layersPane`, `sheetPane` and
 * `tilePane`; folded away, the first two are the strip `leftShut`, and the
 * others `rightShut`. Between them are the `rail` and the `view`, over which lie `zoomBox` and
 * `miniPane`, with the `minimap` in it, unless the whole map is in view.
 */
export function mapShell(): Shell {
    const bare = shellWith({ w: 0, h: 0 });
    const mini = miniSize(bodyRect().h - 2 * GAP);

    // Over the view, the minimap takes no room from anything
    if (mini.w === 0 || (allInView(bare.view) && !dragged)) return bare;
    return shellWith(mini);
}

/** The tab's rects with a minimap of a size; none when that is nothing. */
function shellWith(mini: { w: number; h: number }): Shell {
    const room = bodyRect().h - 2 * GAP;
    const noMaps = room - GAP < 2 * MIN_LIST_H;
    const noTile = room - GAP - TILE_H < MIN_SHEET_H;
    const rail = railW(room, RAIL_TOOLS, RAIL_SWITCHES);
    const miniW = Math.max(mini.w, kit.textW('MINIMAP')) + 2 * kit.size.inner;
    const zoomW = kit.textW('Zoom') + kit.size.gap + kit.stepperW(1) + kit.size.inner + 2;
    const key = `map:${foldKey(TAB_MAP)}:${widthKey(TAB_MAP)}:${noMaps}:${noTile}:${rail}:${mini.w}x${mini.h}:${sheetPaneKey()}`;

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
                        id: 'view',
                        basis: 0,
                        grow: 1,
                        children: [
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
                            { id: 'tilePane', h: TILE_H, hidden: noTile },
                        ],
                    }),
                ],
            },
            footNode(),
        ],
    }));
}
