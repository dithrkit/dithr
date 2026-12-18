// ─── The sprite tab's layout ─────────────────────────────────────────────────
//
// PALETTE at the left, the tool rail, the CANVAS beside it, SHEET over SPRITE at the right,
// and ANIMATION and PREVIEW along the foot, which fold away together. The
// rects here are the panes and the rows inside them; each pane draws its own
// title.
//
// The screen is never smaller than 960 by 500, but the panel can be dragged
// up over most of it. What has no room then is left out, from the least
// used: the animation folds, then SPRITE goes.

import { st } from './state.js';
import { TAB_H } from './config.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { railW } from './rail.js';
import { SHEET_PANE_W, sheetCols, sheetNode, sheetPaneKey, sheetRows } from './sheet_strip.js';
import type { SheetBlocks } from './sprite_frames.js';
import * as kit from './uikit/index.js';

/** Between two panes, and around them all. */
const GAP = 4;

/** The PALETTE pane's width: four of its largest swatches, the bar and the margins. */
const PALETTE_W = 171;

/** The PREVIEW pane's width. */
const PREVIEW_W = 166;

/** The buttons of the rail, as many as SPR_TOOLS and railSwitches() of sprite_editor.ts have. */
const RAIL_TOOLS = 7;
const RAIL_SWITCHES = 4;

/** ANIMATION and PREVIEW: their height, and folded away. */
const ANIM_H = 88;
const ANIM_SHUT_H = kit.size.title;

/** The SPRITE pane's height: its title, number, size, and the flags with the line under them. */
const SPRITE_H = 112;

/** The least the canvas keeps before the animation folds, and the sheet before SPRITE goes. */
const MIN_MAIN_H = 200;
const MIN_SHEET_H = 70;

/** The palette's swatches: their names, how many are in a row and how large each is. */
const SWATCHES = [
    { cols: 8, cellW: 19, cellH: 14 },
    { cols: 6, cellW: 25, cellH: 20 },
    { cols: 4, cellW: 38, cellH: 26 },
];
export const SWATCH_NAMES = ['S', 'M', 'L'];

/** The most colours each size of swatch is chosen for until a size is picked. */
const SWATCH_AUTO = [Infinity, 96, 48];

/** The sheet and the size of block chosen, as blocks are counted by. */
export function blocks(): SheetBlocks {
    return { cols: sheetCols(), rows: sheetRows(), w: st.sprSizeW, h: st.sprSizeH };
}

/** The size of swatch in use, as a place in SWATCH_NAMES: the one picked, or one the palette suits. */
export function swatchSize(): number {
    if (st.sprSwatch > 0) return Math.min(st.sprSwatch, SWATCHES.length) - 1;
    const count = dev.paletteSize();
    return count <= SWATCH_AUTO[2] ? 2 : count <= SWATCH_AUTO[1] ? 1 : 0;
}

/** The palette's grid: swatches a row, and a swatch's width and height with the gap after it. */
export function palGrid(): { cols: number; cellW: number; cellH: number } {
    return SWATCHES[swatchSize()];
}

/** The palette as it is laid out: whole rows, and the bar beside them. */
export interface PaletteView {
    /** The swatches that show. */
    pal: DithrRect;
    bar: DithrRect;
    /** Rows in all, rows that show, and the furthest first row. */
    rows: number;
    vis: number;
    max: number;
}

/** Where the palette's swatches are in the PALETTE pane. */
export function paletteView(shell: Shell): PaletteView {
    const { palRoom } = shell;
    const grid = palGrid();
    const rows = Math.ceil(dev.paletteSize() / grid.cols);
    const vis = Math.min(rows, Math.max(1, Math.floor(palRoom.h / grid.cellH)));
    const pal = { x: palRoom.x, y: palRoom.y, w: grid.cols * grid.cellW, h: vis * grid.cellH };
    const bar = {
        x: palRoom.x + palRoom.w - kit.size.bar,
        y: palRoom.y,
        w: kit.size.bar,
        h: pal.h,
    };
    return { pal, bar, rows, vis, max: rows - vis };
}

/** Whether ANIMATION and PREVIEW show only their titles: folded, or with no room for more. */
export function animFolded(): boolean {
    return st.animShut || bodyRect().h - 3 * GAP - ANIM_H < MIN_MAIN_H;
}

/** A pane as a node: its title, then what is inside it, within its margins. */
function paneNode(id: string, inside: DithrUiNode[], rest: DithrUiNode): DithrUiNode {
    return {
        id,
        dir: 'col',
        pad: [kit.size.title, kit.size.inner, kit.size.inner, kit.size.inner],
        children: inside,
        ...rest,
    };
}

/**
 * The sprite tab's rects. The panes are `palPane`, `canvasPane`, `sheetPane`,
 * `spritePane`, `animPane` and `previewPane`, and the `rail` is between two.
 * In them: `palRoom` for the swatches, `colour` for the colours on the two
 * mouse buttons and `colourBar` for the pane's buttons;
 * the `canvas`; the sheet's own (sheetNode).
 */
export function spriteShell(): Shell {
    const animH = animFolded() ? ANIM_SHUT_H : ANIM_H;
    const sideH = bodyRect().h - 3 * GAP - animH;
    const noSprite = sideH - GAP - SPRITE_H < MIN_SHEET_H;
    const row = kit.size.ctrl;
    const rail = railW(sideH, RAIL_TOOLS, RAIL_SWITCHES);

    return screenLayout(`sprites:${animH}:${noSprite}:${rail}:${sheetPaneKey()}`, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            {
                dir: 'col',
                grow: 1,
                pad: GAP,
                gap: GAP,
                children: [
                    {
                        dir: 'row',
                        basis: 0,
                        grow: 1,
                        gap: GAP,
                        children: [
                            paneNode(
                                'palPane',
                                [
                                    { id: 'palRoom', basis: 0, grow: 1 },
                                    { h: kit.size.inner },
                                    { id: 'colour', h: row },
                                    { h: GAP },
                                    { id: 'colourBar', h: row },
                                ],
                                { w: PALETTE_W },
                            ),
                            { id: 'rail', w: rail },
                            paneNode('canvasPane', [{ id: 'canvas', basis: 0, grow: 1 }], {
                                basis: 0,
                                grow: 1,
                            }),
                            {
                                dir: 'col',
                                w: SHEET_PANE_W,
                                gap: GAP,
                                children: [
                                    paneNode('sheetPane', [sheetNode()], { basis: 0, grow: 1 }),
                                    { id: 'spritePane', h: SPRITE_H, hidden: noSprite },
                                ],
                            },
                        ],
                    },
                    {
                        dir: 'row',
                        h: animH,
                        gap: GAP,
                        children: [
                            { id: 'animPane', basis: 0, grow: 1 },
                            { id: 'previewPane', w: PREVIEW_W },
                        ],
                    },
                ],
            },
            footNode(),
        ],
    }));
}

/** A row of controls in a pane, as tall as a control. */
export function paneRow(body: DithrRect, top: number): DithrRect {
    return { x: body.x, y: top, w: body.w, h: kit.size.ctrl };
}
