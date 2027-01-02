// ─── The 3D tab's layout ─────────────────────────────────────────────────────
//
// As the map tab: SCENES over PARTS at the left, which fold away together, the
// tool rail, the view, and SHEET over BLOCK or TILE at the right. The level of
// the grid and FIT lie over the view's upper right corner.

import { TAB_H, TAB_SCENE } from './config.js';
import { foldKey } from './fold.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { GAP, paneNode, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import { railW } from './rail.js';
import { TOOL_OBJECT, TOOL_PART, TOOL_SELECT } from './scene_blocks.js';
import { sceneShown } from './scene_files.js';
import { walkBoxW } from './scene_walk.js';
import { sheetColumn, sheetNode, sheetPaneKey } from './sheet_strip.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The width of SCENES and PARTS, and the most it is dragged to. */
const SIDE_W = 150;
const SIDE_MAX_W = 340;

/** The buttons of the rail: as many as SCENE_TOOLS and railSwitches() of scene_editor.ts have. */
const RAIL_TOOLS = 7;
const RAIL_SWITCHES = 3;

/** The rows of BLOCK, over the one at its foot. */
const BLOCK_ROWS = 4;

/** The rows of PART, in the place of BLOCK with the Part tool, where there is room. */
const PART_ROWS = 5;

/** The rows of SELECT, with those of BLOCK under its own, where there is room. */
const SELECT_ROWS = 7;

/** How tall OBJECT is, in the place of BLOCK with the Object tool: with room for two properties. */
const OBJECT_H = 226;
/** ...and where there is no room for that: with its light, but not its properties. */
const OBJECT_LOW_H = 152;

/** The least SCENES and PARTS are tall before SCENES goes, and the sheet before BLOCK does. */
const MIN_LIST_H = 84;
const MIN_SHEET_H = 70;

/** Between the view's edge and what lies over its corner. */
const FLOAT = 4;

defineColumns(TAB_SCENE, {
    left: { id: () => 'scenes', start: () => SIDE_W, min: () => SIDE_W, max: SIDE_MAX_W },
    right: sheetColumn,
    // A project with no scene shows no columns, so it has no edges to drag
    rect: (side) =>
        sceneShown() ? sceneShell()[side === 'left' ? 'leftCol' : 'rightCol'] : ui.rect(0, 0, 0, 0),
});

/** What lies over the view's upper right corner. */
const overView = (id: string, wide: number): DithrUiNode => ({
    id,
    position: 'absolute',
    right: FLOAT,
    top: FLOAT,
    w: wide,
    h: kit.size.ctrl + 4,
});

/** The tab while somebody walks through the scene: what is not named here has no size. */
function walkShell(): Shell {
    const wide = walkBoxW();
    const gone = [
        'leftCol',
        'scenesPane',
        'partsPane',
        'leftShut',
        'rail',
        'levelBox',
        'rightCol',
        'sheetPane',
        'strip',
        'blockPane',
        'rightShut',
    ];
    return screenLayout(`sceneWalk:${wide}`, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            {
                dir: 'col',
                basis: 0,
                grow: 1,
                pad: GAP,
                children: [
                    { id: 'view', basis: 0, grow: 1 },
                    overView('walkBox', wide),
                    ...gone.map((id) => ({ id, hidden: true })),
                ],
            },
            footNode(),
        ],
    }));
}

/**
 * The 3D tab's rects. The panes are `scenesPane`, `partsPane`, `sheetPane` and
 * `blockPane`; folded away, the first two are the strip `leftShut`, and the
 * others `rightShut`. Between them are the `rail` and the `view`, over which
 * lies `levelBox`. While somebody walks through the scene there is only the view, under `walkBox`.
 */
export function sceneShell(): Shell {
    if (st.sceneWalker) return walkShell();
    const room = bodyRect().h - 2 * GAP;
    const tall = (rows: number): number =>
        kit.size.title + rows * (kit.size.ctrl + kit.size.gap) + kit.size.ctrl + kit.size.pad;
    const low = tall(BLOCK_ROWS);
    // OBJECT is taller than BLOCK where the sheet can spare the room
    const fits = (high: number): boolean => room - GAP - high >= MIN_SHEET_H;
    const objectH = fits(OBJECT_H) ? OBJECT_H : fits(OBJECT_LOW_H) ? OBJECT_LOW_H : low;
    const partH = fits(tall(PART_ROWS)) ? tall(PART_ROWS) : low;
    const selectH = fits(tall(SELECT_ROWS)) ? tall(SELECT_ROWS) : low;
    const byTool: Record<number, number> = {
        [TOOL_OBJECT]: objectH,
        [TOOL_PART]: partH,
        [TOOL_SELECT]: selectH,
    };
    const blockH = byTool[st.sceneTool] ?? low;
    const noScenes = room - GAP < 2 * MIN_LIST_H;
    const noBlock = room - GAP - blockH < MIN_SHEET_H;
    const rail = railW(room, RAIL_TOOLS, RAIL_SWITCHES);
    const levelW =
        kit.textW('Level') +
        3 * kit.size.gap +
        kit.stepperW(2) +
        kit.buttonW('FIT') +
        kit.size.inner +
        2;
    const key = `scene:${foldKey(TAB_SCENE)}:${widthKey(TAB_SCENE)}:${noScenes}:${noBlock}:${blockH}:${rail}:${levelW}:${sheetPaneKey()}`;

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
                    ...sideNodes(TAB_SCENE, 'left', {
                        dir: 'col',
                        w: columnW(TAB_SCENE, 'left'),
                        gap: GAP,
                        children: [
                            { id: 'scenesPane', basis: 0, grow: 1, hidden: noScenes },
                            { id: 'partsPane', basis: 0, grow: 2 },
                        ],
                    }),
                    { id: 'rail', w: rail },
                    {
                        dir: 'col',
                        basis: 0,
                        grow: 1,
                        children: [{ id: 'view', basis: 0, grow: 1 }, overView('levelBox', levelW)],
                    },
                    ...sideNodes(TAB_SCENE, 'right', {
                        dir: 'col',
                        w: columnW(TAB_SCENE, 'right'),
                        gap: GAP,
                        children: [
                            paneNode('sheetPane', [sheetNode()], { basis: 0, grow: 1 }),
                            { id: 'blockPane', h: blockH, hidden: noBlock },
                        ],
                    }),
                ],
            },
            footNode(),
        ],
    }));
}
