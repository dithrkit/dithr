// ─── The SCENES, PARTS and BLOCK panes ───────────────────────────────────────
//
// What these panes of the 3D tab show, and the presses on them. What a press
// asks for is given back, for scene_editor.ts to do once everything is drawn.

import { TAB_SCENE } from './config.js';
import { columnPane } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { flagList } from './flags.js';
import { MOD_NAME, tileH, tileW } from './helpers.js';
import { ICONS } from './icons.js';
import { beginContent, endContent } from './layout.js';
import type { Shell } from './layout.js';
import { paneRow } from './pane_layout.js';
import {
    SIDES_AROUND,
    SIDES_TOP,
    SIDES_UNDER,
    TOOL_TILE,
    chooseKind,
    shapeKind,
    shapeText,
    shapeTurns,
    tileInHand,
    tileOf,
    turnShape,
} from './scene_blocks.js';
import { sceneName, sceneNames, sceneRoom, sceneSlot } from './scene_files.js';
import { sceneObjects } from './scene_objects.js';
import { gridLevel, levelRange, sceneParts } from './scene_view.js';
import { sheetCols } from './sheet_strip.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The room for the mark at the left of a row: the arrow of the scene shown, a part's dot. */
const MARK_W = 12;

const ARROW = [
    [0, 0, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 2],
    [0, 4, 1],
];

/** The dot of a part that shows, and of one that is hidden. */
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

/** The sun, for the row of the sky in the list of objects. */
const SKY = [
    [3, 0, 1],
    [1, 1, 1],
    [5, 1, 1],
    [2, 2, 3],
    [0, 3, 1],
    [2, 3, 3],
    [6, 3, 1],
    [2, 4, 3],
    [1, 5, 1],
    [5, 5, 1],
    [3, 6, 1],
];

/** The column of SCENES and PARTS. */
const LEFT: Column = { tab: TAB_SCENE, side: 'left' };

/** The width of the labels of BLOCK's rows. */
export const LABEL_W = 40;

/** Draw a row of a list: its text, and `note` dim at its right. */
function drawRow(rect: DithrRect, text: string, note: string, chosen: boolean, off: boolean): void {
    const noteW = kit.textW(note);
    const right = rect.x + rect.w - kit.size.gap;
    const col = chosen ? kit.theme.onText : off ? kit.theme.textOff : kit.theme.text;
    const textX = rect.x + MARK_W;

    kit.label({ ...rect, x: textX, w: right - noteW - textX - 4 }, text, { col });
    kit.label({ ...rect, x: right - noteW, w: noteW }, note, {
        kind: 'dim',
        col: chosen ? kit.theme.onText : undefined,
    });
}

/** Where the list of a pane goes, over a row of buttons. */
function listRect(body: DithrRect): DithrRect {
    return { ...body, h: body.h - kit.size.ctrl - kit.size.gap };
}

/** The row of buttons at the foot of a pane. */
export function footRow(body: DithrRect): DithrRect {
    return paneRow(body, body.y + body.h - kit.size.ctrl);
}

// ─── SCENES ──────────────────────────────────────────────────────────────────

/** What a press on SCENES asks for: a scene to show by its slot, or something of the one shown. */
export type ScenesAsk = number | 'new' | 'rename' | 'duplicate' | 'delete';

/** Draw SCENES: the scenes of the project. null when nothing was pressed. */
export function drawScenesPane(rect: DithrRect, disabled: boolean): ScenesAsk | null {
    const names = sceneNames();
    const full = !sceneRoom();
    const { body, picked } = columnPane('scenes', rect, 'SCENES', LEFT, {
        disabled,
        menu: [
            { label: 'Rename…' },
            { label: 'Duplicate', disabled: full },
            'line',
            { label: 'Delete…' },
        ],
    });
    let asked: ScenesAsk | null = null;
    if (picked === 0) asked = 'rename';
    if (picked === 1) asked = 'duplicate';
    if (picked === 3) asked = 'delete';
    const list = kit.list(
        'sceneList',
        listRect(body),
        names.length,
        sceneSlot(),
        (row, at, state) => {
            if (state.chosen) {
                kit.drawRuns(ARROW, at.x + 4, at.y + ((at.h - 5) >> 1), kit.theme.onText);
            }
            // A file cart.json lists that is not a scene: PROBLEMS and the log say why
            drawRow(at, names[row] ?? '(not loaded)', '', state.chosen, names[row] === null);
        },
        { disabled },
    );
    // Not by presses on one that could not be shown
    if (list.opened && list.chosen === sceneSlot()) asked = 'rename';
    else if (list.changed) asked = list.chosen;
    // The arrows are the view's, not the list's
    if (kit.focus() === 'sceneList') kit.setFocus(null);

    const add = kit.button('sceneAdd', { ...footRow(body), w: kit.buttonW('+ NEW') }, '+ NEW', {
        name: 'New scene',
        tip: full ? 'The project has as many scenes as a cart can' : 'Add a scene to the project',
        disabled: disabled || full,
    });
    return add.pressed ? 'new' : asked;
}

// ─── PARTS ───────────────────────────────────────────────────────────────────

/** What a press on PARTS asks for; `at` is a part's number. */
export type PartsAsk =
    | { kind: 'choose' | 'show' | 'hide'; at: number }
    | { kind: 'size' }
    | { kind: 'new' }
    | { kind: 'object'; at: number }
    | { kind: 'newObject' };

/**
 * Draw PARTS: the parts of the scene shown, in the order of its file. `alone`
 * says that SCENES does not show above it: the arrow that folds the column is
 * then in this title.
 */
export function drawPartsPane(rect: DithrRect, alone: boolean, disabled: boolean): PartsAsk | null {
    const parts = sceneParts();
    const title = `PARTS · ${sceneName()}`;
    const { body } = alone
        ? columnPane('sceneParts', rect, title, LEFT, { disabled })
        : kit.pane('sceneParts', rect, title, { disabled });
    let asked: PartsAsk | null = null;
    const list = kit.list(
        'scenePartList',
        listRect(body),
        parts.length,
        st.scenePart,
        (row, box, state) => {
            const part = parts[row];
            const dot = { x: box.x, y: box.y, w: MARK_W, h: box.h };
            const res = kit.control(`scenePartDot:${row}`, dot, {
                name: part.hidden ? 'Show the part' : 'Hide the part',
                tip: 'Here only: the game shows it',
                disabled,
            });
            if (res.pressed) asked = { kind: part.hidden ? 'show' : 'hide', at: row };
            kit.drawRuns(
                part.hidden ? RING : DOT,
                dot.x + 3,
                dot.y + ((dot.h - 5) >> 1),
                state.chosen || res.hover ? kit.theme.onText : kit.theme.textDim,
            );
            const size = `${part.w}x${part.h}x${part.d}`;
            drawRow(box, part.name, size, state.chosen, part.hidden);
        },
        { disabled },
    );
    if (list.changed) asked = { kind: 'choose', at: list.chosen };
    if (kit.focus() === 'scenePartList') kit.setFocus(null);

    const foot = footRow(body);
    const add = kit.button('scenePartAdd', { ...foot, w: kit.buttonW('+ NEW') }, '+ NEW', {
        name: 'New part',
        tip: 'An empty box for blocks, with a name that your code can move or hide it by',
        disabled,
    });
    if (add.pressed) asked = { kind: 'new' };
    const size = kit.button(
        'scenePartSize',
        {
            ...foot,
            x: foot.x + kit.buttonW('+ NEW') + kit.size.gap,
            w: kit.buttonW('SIZE…'),
        },
        'SIZE…',
        {
            name: 'Size of the part',
            tip: 'How many cells it is wide, high and deep: blocks go only inside that',
            disabled: disabled || parts.length === 0,
        },
    );
    if (size.pressed) asked = { kind: 'size' };
    return asked;
}

/** Draw OBJECTS, in the place of PARTS with the Object tool: the sky and the sun, then those of the scene shown. */
export function drawObjectsPane(
    rect: DithrRect,
    alone: boolean,
    disabled: boolean,
): PartsAsk | null {
    const objects = sceneObjects();
    const title = `OBJECTS · ${sceneName()}`;
    const { body } = alone
        ? columnPane('sceneObjects', rect, title, LEFT, { disabled })
        : kit.pane('sceneObjects', rect, title, { disabled });
    let asked: PartsAsk | null = null;
    const list = kit.list(
        'sceneObjectList',
        listRect(body),
        objects.length + 1,
        st.sceneObject + 1,
        (row, box, state) => {
            if (row === 0) {
                const col = state.chosen ? kit.theme.onText : kit.theme.focus;
                kit.drawRuns(SKY, box.x + 2, box.y + ((box.h - 7) >> 1), col);
                drawRow(box, 'Sky and sun', '', state.chosen, false);
                return;
            }
            const { name, type, light } = objects[row - 1];
            // A lamp's dot is lit
            kit.drawRuns(
                light > 0 ? DOT : RING,
                box.x + 3,
                box.y + ((box.h - 5) >> 1),
                state.chosen ? kit.theme.onText : light > 0 ? kit.theme.focus : kit.theme.textDim,
            );
            drawRow(box, name || '(no name)', type, state.chosen, name === '');
        },
        { disabled },
    );
    if (list.changed) asked = { kind: 'object', at: list.chosen - 1 };
    if (kit.focus() === 'sceneObjectList') kit.setFocus(null);

    const add = kit.button(
        'sceneObjectAdd',
        { ...footRow(body), w: kit.buttonW('+ NEW') },
        '+ NEW',
        {
            name: 'New object',
            tip: 'In the middle of the view. Or press with Shift where it goes',
            disabled,
        },
    );
    if (add.pressed) asked = { kind: 'newObject' };
    return asked;
}

// ─── The level of the grid ───────────────────────────────────────────────────

/** What a press on the box over the view asks for. */
export interface LevelAsk {
    fit?: boolean;
    level?: number;
}

/** Draw the box over the view: the level of the grid, and FIT. */
export function drawLevelBox({ levelBox }: Shell, disabled: boolean): LevelAsk {
    const range = levelRange();
    const [low, high] = range ?? [0, 0];
    const fitW = kit.buttonW('FIT');
    const wide = kit.stepperW(2);
    const row = { ...levelBox, y: levelBox.y + 2, h: kit.size.ctrl };
    const fitX = levelBox.x + levelBox.w - 2 - fitW;
    const ask: LevelAsk = {};

    kit.fill(levelBox, kit.theme.panel);
    kit.label({ ...row, x: levelBox.x + kit.size.inner, w: 40 }, 'Level', { kind: 'dim' });
    const level = kit.stepper(
        'sceneLevel',
        { ...row, x: fitX - 2 * kit.size.gap - wide, w: wide },
        gridLevel(),
        {
            min: low,
            max: high,
            name: 'Level of the grid',
            key: 'PageDown and PageUp',
            does: 'The grid lower · higher',
            tip: 'How high the grid lies: blocks can stand on it. H hides what is above',
            disabled: disabled || !(st.sceneGrid || st.sceneCut) || !range,
        },
    );
    if (level.changed) ask.level = level.value;
    const fit = kit.button('sceneFit', { ...row, x: fitX, w: fitW }, 'FIT', {
        name: 'Fit the scene',
        key: '0',
        tip: 'Show all of the scene, from this side',
        disabled,
    });
    if (fit.pressed) ask.fit = true;
    return ask;
}

// ─── BLOCK and TILE ──────────────────────────────────────────────────────────

/** Draw a tile of the sheet in a small box; an empty one for no tile. */
export function drawWell(x: number, y: number, tile: number, lit: boolean): void {
    const side = kit.size.ctrl;
    const box = { x, y, w: side, h: side };
    const cols = sheetCols();

    kit.fill(box, kit.theme.back);
    if (tile > 0 && cols > 0) {
        const spr = tile - 1;
        const most = Math.max(tileW(), tileH());
        const wide = Math.max(1, Math.floor(((side - 2) * tileW()) / most));
        const tall = Math.max(1, Math.floor(((side - 2) * tileH()) / most));
        const at = { x: x + ((side - wide) >> 1), y: y + ((side - tall) >> 1), w: wide, h: tall };
        beginContent(at);
        gfx.sspr(
            (spr % cols) * tileW(),
            Math.floor(spr / cols) * tileH(),
            tileW(),
            tileH(),
            at.x,
            at.y,
            wide,
            tall,
        );
        endContent();
    }
    kit.edge(box, lit ? kit.theme.focus : kit.theme.held);
}

/** What a tile is called: its sprite. */
export function tileText(tile: number): string {
    return tile > 0 ? `tile ${tile - 1}` : 'none';
}

/** The buttons of the shapes. */
const KINDS = [
    { icon: ICONS.block, name: 'Cube', tip: '' },
    { icon: ICONS.slope, name: 'Slope', tip: 'A roof or a ramp: R turns it' },
    { icon: ICONS.corner, name: 'Diagonal wall', tip: 'A corner is cut off it: R turns it' },
    { icon: ICONS.half, name: 'Small cube', tip: 'Half as large: eight of them fill a cell' },
];

/** The sides in BLOCK's row of tiles, and the label of each. */
const WELLS = [
    { sides: SIDES_TOP, label: 'Top' },
    { sides: SIDES_AROUND, label: 'Sides' },
    { sides: SIDES_UNDER, label: 'Under' },
];

/** The shape and the tiles of the block that is drawn with. */
export function drawBlockRows(body: DithrRect, top: number, disabled: boolean): void {
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const line = kit.formRow(paneRow(body, top), 'Shape', LABEL_W);
    let left = line.x;
    KINDS.forEach(({ icon, name, tip }, kind) => {
        const box = { x: left, y: top, w: high + 4, h: high };
        const opts = { icon, name, tip, on: kind === shapeKind(), disabled };
        if (kit.button(`sceneShape:${kind}`, box, '', opts).pressed) chooseKind(kind);
        left += box.w + 2;
    });
    left += kit.size.gap;
    const turnW = kit.buttonW('TURN');
    const turn = kit.button('sceneTurn', { x: left, y: top, w: turnW, h: high }, 'TURN', {
        name: 'Turn the shape',
        key: 'R',
        tip: 'A quarter to the left',
        disabled: disabled || !shapeTurns(),
    });
    if (turn.pressed) turnShape();
    top += step;
    kit.label(paneRow({ ...body, x: line.x, w: line.w }, top), shapeText(), { kind: 'dim' });

    top += step;
    const sides = kit.choice(
        'sceneSides',
        kit.formRow(paneRow(body, top), 'Paint', LABEL_W),
        ['ALL', 'TOP', 'SIDES', 'UNDER'],
        st.sceneSides,
        {
            name: 'What a tile of the sheet is for',
            tip: 'Then press a tile on the sheet',
            disabled,
        },
    );
    st.sceneSides = sides.value;
    top += step;
    const wide = Math.floor((body.w - LABEL_W) / WELLS.length);
    kit.formRow(paneRow(body, top), 'Tiles', LABEL_W);
    WELLS.forEach(({ sides: which, label }, at) => {
        const x = body.x + LABEL_W + at * wide;
        const box = { x, y: top, w: wide - kit.size.gap, h: high };
        const lit = st.sceneSides === which || st.sceneSides === 0;
        const res = kit.control(`sceneWell:${which}`, box, {
            name: `${label}: ${tileText(tileOf(which))}`,
            tip: 'Press it, then a tile on the sheet',
            disabled,
        });
        drawWell(x, top, tileOf(which), lit);
        kit.label({ x: x + high + 4, y: top, w: wide - high - 8, h: high }, label, {
            col: res.hover ? kit.theme.onText : kit.theme.text,
        });
        if (res.pressed) st.sceneSides = which;
    });
}

/** Draw BLOCK, or TILE with the tool that paints one side. True to show the tile on the Sprites tab. */
export function drawBlockPane(rect: DithrRect, disabled: boolean): boolean {
    const painting = st.sceneTool === TOOL_TILE;
    const { body } = kit.pane('sceneBlock', rect, painting ? 'TILE' : 'BLOCK');
    const high = kit.size.ctrl;
    const tile = tileInHand();

    if (painting) {
        const step = high + kit.size.gap;
        const line = kit.formRow(paneRow(body, body.y), 'Tile', LABEL_W);
        drawWell(line.x, body.y, tile, false);
        const textX = line.x + high + 4;
        kit.label({ ...line, x: textX, w: body.x + body.w - textX }, tileText(tile));
        const flags = tile > 0 ? flagList(gfx.fget(tile - 1), 'none') : 'none';
        kit.label(kit.formRow(paneRow(body, body.y + step), 'Flags', LABEL_W), flags);
    } else drawBlockRows(body, body.y, disabled);

    const edit = 'EDIT IN SPRITES';
    return kit.button('sceneEditTile', { ...footRow(body), w: kit.buttonW(edit) }, edit, {
        name: 'Edit the tile',
        key: `${MOD_NAME}+E`,
        does: 'The tile on the Sprites tab',
        disabled: disabled || tile === 0,
    }).pressed;
}
