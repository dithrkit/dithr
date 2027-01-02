// ─── The 3D tab ──────────────────────────────────────────────────────────────
//
// Places blocks in the parts of a scene, takes them away, and paints the sides
// they have; selects many of them (scene_select.ts); moves the parts, and the
// objects that stand among them. The left button works with the tool chosen;
// the right one takes a block away, or picks the tile up, where it is pressed, and turns the view when
// it is dragged. The engine has the scene that is edited (dev.d.ts).

import { command } from './commands.js';
import { TAB_SCENE, TAB_SPRITES } from './config.js';
import { justOpened } from './fold.js';
import { drawFolded } from './fold_pane.js';
import { MOD_NAME, clamp, modKey, status, statusError } from './helpers.js';
import { drawFooterText, hint, hintOver } from './hint.js';
import { ICONS } from './icons.js';
import { bodyRect, inRect } from './layout.js';
import type { Shell } from './layout.js';
import { drawFlagLine, flagLine } from './map_flags.js';
import { askPointer } from './pointer.js';
import { files } from './project.js';
import { drawRail } from './rail.js';
import type { RailButton } from './rail.js';
import { plotLine } from './raster.js';
import {
    SIDES_ALL,
    SIDES_AROUND,
    SIDES_TOP,
    SIDES_UNDER,
    TOOL_BLOCK,
    TOOL_ERASE,
    TOOL_FLAT,
    TOOL_OBJECT,
    TOOL_PART,
    TOOL_SELECT,
    TOOL_TILE,
    takeBlock,
    takeTile,
    tileInHand,
    tileOf,
    turnShape,
} from './scene_blocks.js';
import type { FlatSpot } from './scene_flat_shape.js';
import {
    chooseFlat,
    coversPixel,
    deleteFlat,
    eraseFlat,
    flatAt,
    flatChosen,
    flatSpot,
    flatTrouble,
    flatUnder,
    grabFlat,
    nextOutlines,
    outlinesOf,
    paintFlat,
    placeFlat,
    takeFlat,
    turnFlat,
    turnNextFlat,
} from './scene_flats.js';
import { drawFlatPane, drawObjectPane, drawPartPane, drawSelectPane } from './scene_forms.js';
import type { PartAsk, SelectAsk } from './scene_forms.js';
import {
    SCENE_NAME_MAX,
    deleteScene,
    duplicateScene,
    renameScene,
    saveSceneToDisk,
    sceneFile,
    sceneName,
    sceneShown,
    showLoadedScene,
    showScene,
} from './scene_files.js';
import {
    applySceneOp,
    dropPending,
    historyNumber,
    putBlocks,
    sceneChanged,
    sceneHist,
    settleScene,
    specOf,
} from './scene_history.js';
import { sceneShell } from './scene_layout.js';
import { dropMove, goMove, moving } from './scene_move.js';
import { askNewPart, askNewScene, askPartSize } from './scene_new.js';
import {
    addObject,
    changeObject,
    chooseObject,
    deleteObject,
    drawObjectMarks,
    objectChosen,
    objectUnder,
    objectsRead,
    sceneObjects,
    showObject,
    takeObject,
} from './scene_objects.js';
import {
    drawBlockPane,
    drawLevelBox,
    drawObjectsPane,
    drawPartsPane,
    drawScenesPane,
} from './scene_panes.js';
import type { PartsAsk, ScenesAsk } from './scene_panes.js';
import {
    addPlace,
    besidePlace,
    choosePart,
    copyPart,
    deletePart,
    drawPartMarks,
    placeChosen,
    removePlace,
    standPart,
    takePart,
    turnPlace,
} from './scene_parts.js';
import {
    clearSelected,
    copySelected,
    cutSelected,
    drawSelected,
    dropSelect,
    dropSelection,
    endSelect,
    fillSelected,
    goSelect,
    handEmpty,
    paintSelected,
    pasteAt,
    pressSelect,
    selectAll,
    selectedBox,
    selecting,
    selection,
    turnSelected,
} from './scene_select.js';
import {
    ABOVE,
    aimCamera,
    axisOf,
    camera,
    cellAt,
    drawOutline,
    drawSceneView,
    faceAt,
    fitScene,
    forgetCamera,
    glideCamera,
    gridLevel,
    isAbove,
    levelTo,
    panCamera,
    partChosen,
    partsChanged,
    pointOn,
    pointsOf,
    resetCamera,
    sceneParts,
    spotAt,
    standAt,
    turnCamera,
    zoomCamera,
} from './scene_view.js';
import type { Face, Pointed, Vec } from './scene_view.js';
import { drawWalkBox, endWalk, restWalk, startWalk, updateWalk, walking } from './scene_walk.js';
import {
    closeSheetView,
    drawSheetPane,
    drawStrip,
    drawStripHover,
    openSheetView,
    outlineInStrip,
    sheetCols,
    sheetViewOpen,
    sheetViewShell,
    showInStrip,
    updateStrip,
    viewScroll,
} from './sheet_strip.js';
import type { StripScroll } from './sheet_strip.js';
import { drawSkyPane, drawSunMark } from './scene_sky.js';
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import { redo, undo } from './stroke_history.js';
import { askName, askSure } from './tab_ask.js';
import { isUnloaded } from './unloaded.js';
import * as kit from '../../sdk/uikit/index.js';

/** The tools, in the order of their numbers in scene_blocks.ts. */
const SCENE_TOOLS = [
    { id: 'block', icon: ICONS.block, name: 'Block', key: 'B', tip: 'Place blocks' },
    { id: 'tile', icon: ICONS.pen, name: 'Tile', key: 'P', tip: 'Paint a side of a block' },
    { id: 'erase', icon: ICONS.eraser, name: 'Erase', key: 'E', tip: 'Take blocks away' },
    { id: 'part', icon: ICONS.part, name: 'Part', key: 'M', tip: 'Move, turn and name parts' },
    {
        id: 'object',
        icon: ICONS.object,
        name: 'Object',
        key: 'O',
        tip: 'Place objects and lamps, and set the sun',
    },
    {
        id: 'select',
        icon: ICONS.select,
        name: 'Select',
        key: 'S',
        tip: 'Move, copy, fill or paint many blocks',
    },
    {
        id: 'flat',
        icon: ICONS.flat,
        name: 'Flat',
        key: 'T',
        tip: 'Stand a flat tile on the ground, or hang it on a wall',
    },
];

/** ...and in the order they are in on the rail. */
const RAIL_ORDER = [
    TOOL_BLOCK,
    TOOL_FLAT,
    TOOL_TILE,
    TOOL_ERASE,
    TOOL_SELECT,
    TOOL_PART,
    TOOL_OBJECT,
];

/** How far the right button is dragged before it turns the view, in pixels. */
const DRAG_PX = 3;

/** How far apart the places are that a drag over the view is followed at, in pixels. */
const STEP_PX = 4;

/** The most cells that a drag goes on in one frame: a place on the horizon is further. */
const MOST_CELLS = 96;

/** Pixels that Shift and an arrow turn the view by, a frame. */
const KEY_TURN = 6;

/** Whether the keys are another's: a field is typed in, or a pop-up is open. */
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

/** What goes on while the left button is held: in one layer of cells, along the face it began on. */
interface Stroke {
    tool: number;
    /** The history it is a part of: see historyNumber(). */
    history: number;
    part: number;
    axis: number;
    /** Where the face is that it began on, and the middle of what it works on, along the axis. */
    plane: number;
    middle: number;
    /** How many steps it goes in to a cell: 2 for half-size cubes, one by one. */
    grain: number;
    /** The side it paints: -1 for flat tiles, and then it takes only those away too. */
    side: number;
    /** Where the first flat tile of a row was placed. */
    flat: FlatSpot | null;
    /** The flat tiles it took away, by their corners: what was behind them stays. */
    gone: Vec[][];
    /** Where it was last: on the face, and on the screen. */
    last: Vec | null;
    lastX: number;
    lastY: number;
}

let stroke: Stroke | null = null;

/** The press that turns or moves the view: its button, how far it has gone, and whether it does yet. */
let drag: { x: number; y: number; on: boolean } | null = null;
/** The right button went down on the view, and has not dragged it. */
let rightDown = false;

/** What the pointer is on, for the drawing; and why nothing can be placed there. */
let pointed: Pointed = { spot: null, face: null, takes: false };
let trouble = '';
/** The object it is on, with the Object tool; -1 for none. */
let objectOver = -1;

/** What the pointer is on, for the tests. */
export function pointedAt(): Pointed {
    return pointed;
}

/** Whether a press on the view goes on. */
export function sceneDrawing(): boolean {
    return stroke !== null || moving() || selecting();
}

/** Put the tab to rest: it is left, or the help lies over it. */
export function restScene(): void {
    endStroke();
    restWalk();
    drag = null;
    rightDown = false;
    objectOver = -1;
    pointed = { spot: null, face: null, takes: false };
}

// ─── What the tools do ───────────────────────────────────────────────────────

/** The blocks of a cell as those of its half-size cubes; null for one with a whole block. */
function inHalves({ blocks }: DevSceneCell): number[] | null {
    if (blocks.length > 1) return blocks;
    return blocks[0] === 0 ? new Array<number>(8).fill(0) : null;
}

/** Put the block that is drawn with in a cell of a part, by a point in it. What is there stays. */
function placeBlock(part: number, at: Vec): void {
    const half = st.sceneHalf;
    const taken = ({ blocks, half: one }: DevSceneCell): boolean =>
        half && one >= 0 ? blocks[one] !== 0 : blocks.some((block) => block !== 0);
    const cell = dev.sceneCell(...at, part);
    if (!cell || taken(cell)) return;
    // Nor over what another part has there, which may be small cubes only
    const others = (half ? [at] : pointsOf(at)).map((point) => dev.sceneCell(...point));
    if (others.some((other) => other && taken(other))) return;
    const block = dev.sceneBlock(st.sceneShape, st.sceneTiles, cell.turn);
    const blocks = half
        ? inHalves(cell)?.map((was, idx) => (idx === cell.corner ? block : was))
        : [block];
    if (block === 0 || !blocks || !putBlocks(cell, blocks)) {
        statusError('The scene has no room for another kind of block');
    }
}

/** Take away the block at a point of a part: of half-size cubes, the one there. */
function eraseBlock(part: number, at: Vec): void {
    const cell = dev.sceneCell(...at, part);
    if (!cell) return;
    const left = cell.blocks.map((block, idx) => (idx === Math.max(0, cell.half) ? 0 : block));
    putBlocks(cell, left.some((block) => block !== 0) ? left : [0]);
}

/** The block a face is of, as it is in the scene; null for a loose face. */
function blockOf(face: Face): DevSceneBlock | null {
    const { cell } = face;
    return cell && dev.sceneBlockAt(cell.blocks[Math.max(0, cell.half)], cell.turn);
}

/** Paint the side of a block with the tile chosen, or a flat tile. */
function paintSide(face: Face): void {
    const { cell, hit } = face;
    const flat = flatAt(face);
    if (flat) paintFlat(flat);
    const block = blockOf(face);
    if (!cell || !block) return;
    const tiles = block.tiles.map((tile, side) => (side === hit.side ? st.sceneTile : tile));
    const made = dev.sceneBlock(block.shape, tiles, cell.turn);
    if (made === 0) {
        statusError('The scene has no room for another kind of block');
        return;
    }
    const at = Math.max(0, cell.half);
    putBlocks(
        cell,
        cell.blocks.map((old, idx) => (idx === at ? made : old)),
    );
}

/** Take the block under the pointer to draw with, or with the Tile tool the tile of the side. */
function pickUp(face: Face | null): void {
    if (!face) return;
    if (st.sceneTool === TOOL_TILE) {
        if (face.hit.tile === 0) return;
        st.sceneTile = face.hit.tile;
        status(`Picked up tile ${st.sceneTile - 1}`);
    } else if (face.flat) {
        const flat = flatAt(face);
        if (!flat) return;
        takeFlat(flat);
        st.sceneTool = TOOL_FLAT;
        status('Picked up the flat tile');
    } else {
        const block = blockOf(face);
        if (!block) return;
        takeBlock(block, face.size < 1);
        st.sceneTool = TOOL_BLOCK;
        status('Picked up the block');
    }
    showChosen(sceneShell());
}

// ─── A press that goes on ────────────────────────────────────────────────────

/** End the stroke that goes on: it is one step back. */
function endStroke(): void {
    stroke = null;
    dropMove();
    endSelect();
    settleScene();
}

/** Where the block that is drawn with goes, or why nowhere: what would be hidden is not placed. */
function blockSpot(px: number, py: number): ReturnType<typeof spotAt> {
    const spot = spotAt(px, py);
    return typeof spot !== 'string' && isAbove(spot.low[1]) ? ABOVE : spot;
}

/** Begin a stroke of a tool where the pointer is. */
function beginStroke(tool: number, px: number, py: number): void {
    const from: Omit<Stroke, 'part' | 'axis' | 'plane' | 'middle' | 'grain' | 'side'> = {
        lastX: px,
        lastY: py,
        last: null,
        tool,
        history: historyNumber(),
        flat: null,
        gone: [],
    };
    if (tool === TOOL_BLOCK) {
        // Nobody would see it, or what to press to take it away again
        if (handEmpty()) return;
        const spot = blockSpot(px, py);
        if (typeof spot === 'string') {
            if (spot) status(spot);
            return;
        }
        const { axis, plane, part, low, size } = spot;
        const middle = low[axis] + size / 2;
        stroke = { ...from, part, axis, plane, middle, grain: 1 / size, side: -1 };
    } else {
        const face = faceAt(px, py);
        if (!face) return;
        const { hit, part, low, size } = face;
        const { axis } = axisOf(hit.side);
        const plane = [hit.x, hit.y, hit.z][axis];
        const middle = low[axis] + size / 2;
        stroke = { ...from, part, axis, plane, middle, grain: 2, side: hit.side };
        // What was pressed itself, which on a slope is not where its cell's side is
        if (tool === TOOL_ERASE && face.cell) eraseBlock(part, [hit.cx, hit.cy, hit.cz]);
    }
    st.scenePart = stroke.part;
}

/** A press of the Flat tool: it takes the flat tile there, or begins a row of them. */
function pressFlat(px: number, py: number, over: boolean, up: boolean): void {
    const there = over ? null : flatUnder(px, py);
    if (there) {
        grabFlat(there, px, py, up);
        showChosen(sceneShell());
        return;
    }
    chooseFlat(null);
    const spot = flatTrouble() || flatSpot(px, py);
    if (typeof spot === 'string') {
        if (spot) status(spot);
        return;
    }
    st.scenePlace = spot.place;
    stroke = {
        tool: TOOL_FLAT,
        history: historyNumber(),
        part: st.scenePart,
        axis: spot.axis,
        plane: spot.at[spot.axis],
        middle: spot.low[spot.axis] + 0.5,
        grain: 1,
        side: -1,
        flat: spot,
        gone: [],
        last: null,
        lastX: px,
        lastY: py,
    };
}

/** Work on every cell from where the stroke was to where the pointer is, in its layer. */
function strokeCells(now: Stroke, px: number, py: number): void {
    const to = pointOn(px, py, now.axis, now.plane);
    if (!to) return;
    const one = (now.axis + 1) % 3;
    const two = (now.axis + 2) % 3;
    const { grain } = now;
    const from = now.last ?? to;
    const cell = (at: number): number => Math.floor(at * grain);
    const far = Math.max(Math.abs(to[one] - from[one]), Math.abs(to[two] - from[two]));
    const start = far * grain > MOST_CELLS ? to : from;
    const first = now.last === null;
    now.last = to;
    plotLine(cell(start[one]), cell(start[two]), cell(to[one]), cell(to[two]), (across, along) => {
        const at: Vec = [0, 0, 0];
        at[now.axis] = now.middle;
        at[one] = (across + 0.5) / grain;
        at[two] = (along + 0.5) / grain;
        // Up a wall it ends where that is cut off
        if (isAbove(at[1])) return;
        if (now.flat) {
            const { low } = now.flat;
            placeFlat(now.flat, at.map((value, axis) => Math.floor(value) - low[axis]) as Vec);
        } else if (now.tool === TOOL_BLOCK) placeBlock(now.part, at);
        else if (!first) eraseBlock(now.part, at);
    });
}

/**
 * Paint every side that faces the way the first did, from where the pointer was to where it is; or
 * paint the flat tiles there, or take them away.
 */
function strokeSides(now: Stroke, px: number, py: number): void {
    const steps = Math.ceil(Math.hypot(px - now.lastX, py - now.lastY) / STEP_PX);
    for (let step = steps === 0 ? 0 : 1; step <= steps; step++) {
        const part = steps === 0 ? 1 : step / steps;
        const atX = Math.round(now.lastX + (px - now.lastX) * part);
        const atY = Math.round(now.lastY + (py - now.lastY) * part);
        const face = faceAt(atX, atY);
        if (!face || face.hit.side !== now.side) continue;
        if (now.tool === TOOL_TILE) {
            paintSide(face);
            continue;
        }
        const flat = flatAt(face);
        if (!flat || now.gone.some((corners) => coversPixel(corners, atX, atY))) continue;
        now.gone.push(...outlinesOf(flat));
        eraseFlat(flat);
    }
}

/** Go on with the stroke. */
function goOn(view: DithrRect, mouseX: number, mouseY: number): void {
    if (!stroke) return;
    // The scene was loaded again under it: what it began on is gone
    if (stroke.history !== historyNumber()) {
        stroke = null;
        return;
    }
    // Past the edge of the view it goes on along that edge: nobody sees what is under a pane
    const px = clamp(mouseX, view.x, view.x + view.w - 1);
    const py = clamp(mouseY, view.y, view.y + view.h - 1);
    const bySide = stroke.tool === TOOL_TILE || (stroke.tool === TOOL_ERASE && stroke.side < 0);
    if (bySide) strokeSides(stroke, px, py);
    else strokeCells(stroke, px, py);
    stroke.lastX = px;
    stroke.lastY = py;
}

/** Give up the stroke that goes on: what it did is taken back. */
function dropStroke(): void {
    // With nothing going on, no object is chosen from now on, and no block selected
    if (!sceneDrawing() && st.sceneTool === TOOL_OBJECT) chooseObject(-1);
    if (!sceneDrawing() && st.sceneTool === TOOL_SELECT) dropSelection();
    if (!sceneDrawing() && st.sceneTool === TOOL_FLAT) chooseFlat(null);
    stroke = null;
    dropMove();
    dropPending();
    dropSelect();
    partsChanged();
    objectsRead();
}

/** A press of the Part or the Object tool: it takes what is there, and a drag moves that. */
function takeThing(px: number, py: number, shift: boolean, alt: boolean): void {
    const isPart = st.sceneTool === TOOL_PART;
    if (shift) {
        const at = standAt(px, py);
        if (typeof at === 'string') {
            status(at || 'Nothing to stand on: press the grid or a block');
        } else if (isPart) standPart(at);
        else addObject([at[0] + 0.5, at[1], at[2] + 0.5], specOf(st.sceneObject));
        return;
    }
    if (isPart) {
        const face = faceAt(px, py);
        if (face) takePart(face, px, py, alt);
    } else takeObject(px, py, alt);
}

// ─── The sheet ───────────────────────────────────────────────────────────────

/** Where the tab has scrolled the sheet to. */
const stripAt: StripScroll = { x: 0, y: 0 };

/** The tile that is drawn with, or with the Object tool that of the object chosen; 0 for none. */
function chosenTile(): number {
    if (st.sceneTool === TOOL_FLAT) return st.sceneFlatTile.tile;
    return st.sceneTool === TOOL_OBJECT ? (objectChosen()?.tile ?? 0) : tileInHand();
}

/** Scroll the sheet to show the tile that is drawn with. */
function showChosen(shell: Shell): void {
    const tile = chosenTile();
    if (tile > 0) showInStrip(shell, stripAt, tile - 1);
}

/** The tile that a picture of several is taken from, by a drag over the sheet; -1 for no drag. */
let pictureFrom = -1;

/** Take the mouse for the sheet: a press chooses a tile. True when one was chosen. */
function pickFromStrip(shell: Shell, scroll: StripScroll): boolean {
    const { press, cell } = updateStrip('sceneTiles', shell, scroll);
    const taken = pictureFrom >= 0 && !press.held;
    if (!press.held) pictureFrom = -1;
    const forFlat = st.sceneTool === TOOL_FLAT;
    if (forFlat || st.sceneTool === TOOL_OBJECT) {
        // A drag takes a picture of several tiles
        const user = forFlat || objectChosen();
        if (press.pressed && cell && !user) {
            status('Choose an object first: the tile is its picture');
        }
        if (taken || !cell || !user) return taken;
        if (press.pressed) pictureFrom = cell.index;
        if (pictureFrom < 0) return false;
        const cols = sheetCols();
        const col = Math.min(cell.col, pictureFrom % cols);
        const row = Math.min(cell.row, Math.floor(pictureFrom / cols));
        const to = {
            tile: row * cols + col + 1,
            w: Math.abs(cell.col - (pictureFrom % cols)) + 1,
            h: Math.abs(cell.row - Math.floor(pictureFrom / cols)) + 1,
        };
        if (forFlat) {
            // It is for the next one: the Tile tool paints one that is there
            if (press.pressed) chooseFlat(null);
            st.sceneFlatTile = to;
            return false;
        }
        const now = objectChosen();
        if (now && (now.tile !== to.tile || now.w !== to.w || now.h !== to.h)) changeObject(to);
        // Chosen once the button is up: the sheet alone stays open for the drag
        return false;
    }
    if (!press.pressed || !cell) return false;
    if (st.sceneTool !== TOOL_TILE && st.sceneTool !== TOOL_SELECT) st.sceneTool = TOOL_BLOCK;
    takeTile(cell.index + 1);
    return true;
}

/** Outline the tiles that are drawn with on the sheet. */
function drawStripMarks(shell: Shell, scroll: StripScroll): void {
    const cols = sheetCols();
    if (cols <= 0 || st.sceneTool === TOOL_PART) return;
    if (st.sceneTool === TOOL_OBJECT || st.sceneTool === TOOL_FLAT) {
        const obj = st.sceneTool === TOOL_FLAT ? st.sceneFlatTile : objectChosen();
        if (!obj || obj.tile <= 0) return;
        const at = obj.tile - 1;
        const wide = Math.min(obj.w, cols - (at % cols));
        const row = Math.floor(at / cols);
        outlineInStrip(shell, scroll, at % cols, row, wide, obj.h, kit.theme.text);
        return;
    }
    const mark = (tile: number, col: number): void => {
        if (tile <= 0) return;
        outlineInStrip(shell, scroll, (tile - 1) % cols, Math.floor((tile - 1) / cols), 1, 1, col);
    };
    if (st.sceneTool !== TOOL_TILE) {
        for (const sides of [SIDES_UNDER, SIDES_AROUND, SIDES_TOP]) {
            mark(tileOf(sides), kit.theme.textOff);
        }
    }
    if (st.sceneTool === TOOL_TILE || st.sceneSides !== SIDES_ALL) {
        mark(tileInHand(), kit.theme.text);
    } else mark(tileOf(SIDES_TOP), kit.theme.text);
}

/** Show the tile that is drawn with on the Sprites tab, or the picture of the object chosen. */
function editTile(): void {
    const flat = st.sceneTool === TOOL_FLAT ? st.sceneFlatTile : null;
    const obj = st.sceneTool === TOOL_OBJECT ? objectChosen() : flat;
    const tile = chosenTile();
    if (tile <= 0) return;
    showTab(TAB_SPRITES);
    showSprite(tile - 1, obj?.w ?? 1, obj?.h ?? 1);
}

// ─── What the panes ask for ──────────────────────────────────────────────────

function doScenes(ask: ScenesAsk): void {
    endStroke();
    const name = sceneName();
    const path = sceneFile();
    if (typeof ask === 'number') showScene(ask);
    else if (ask === 'new') askNewScene();
    else if (ask === 'rename') {
        askName('RENAME SCENE', name, SCENE_NAME_MAX, (text) => renameScene(path, text));
    } else if (ask === 'duplicate') duplicateScene();
    else {
        askSure(
            `Delete the scene ${name} and its file ${path}? They cannot be brought back.`,
            () => {
                if (deleteScene(path)) forgetCamera(path);
            },
        );
    }
}

function doParts(ask: PartsAsk): void {
    endStroke();
    if (ask.kind === 'size' || ask.kind === 'new') {
        (ask.kind === 'new' ? askNewPart : askPartSize)();
        return;
    }
    if (ask.kind === 'newObject') {
        newObject();
        return;
    }
    if (ask.kind === 'object') {
        chooseObject(ask.at);
        showObject(ask.at, sceneShell().view);
        return;
    }
    const part = sceneParts()[ask.at];
    if (!part) return;
    if (ask.kind === 'choose') {
        choosePart(ask.at);
        if (!part.hidden) levelTo(part.bottom);
    } else scene.show(part.name, ask.kind === 'show');
    partsChanged();
}

/** Add an object on what is in the middle of the view, or else on the grid there. */
function newObject(): void {
    const { view } = sceneShell();
    const at = standAt(view.x + (view.w >> 1), view.y + (view.h >> 1));
    const cam = camera();
    const mid: Vec = [Math.floor(cam.x), gridLevel(), Math.floor(cam.z)];
    const [x, y, z] = typeof at === 'string' ? mid : at;
    addObject([x + 0.5, y, z + 0.5], null);
}

/** Do what a press on PART asked for. */
function doPart(ask: PartAsk): void {
    endStroke();
    if (ask === 'copy') copyPart();
    else if (ask === 'delete') deletePart();
    else if (ask === 'unplace') removePlace();
    else {
        const part = partChosen();
        const place = part?.places[placeChosen()] ?? [0, 0, 0, 0];
        if (part) addPlace(besidePlace(part, place));
    }
}

/** Do what a press on SELECT asked for, or a key. */
function doSelected(ask: SelectAsk | 'cut' | 'all'): void {
    endStroke();
    if (ask === 'fill') fillSelected();
    else if (ask === 'paint') paintSelected();
    else if (ask === 'turn') turnSelected();
    else if (ask === 'copy') copySelected();
    else if (ask === 'cut') cutSelected();
    else if (ask === 'all') selectAll();
    else if (ask === 'clear') clearSelected();
    else {
        const { view } = sceneShell();
        aimCamera();
        pasteAt(spotOn(view.x + (view.w >> 1), view.y + (view.h >> 1)));
    }
}

/** Where a whole block goes for a press on a pixel: what is pasted is made of those. */
function spotOn(px: number, py: number): ReturnType<typeof spotAt> {
    const tool = st.sceneTool;
    st.sceneTool = TOOL_SELECT;
    const spot = spotAt(px, py);
    st.sceneTool = tool;
    return spot;
}

/** The keys of the blocks selected. */
function selectByKeys(ctrl: boolean, shift: boolean, view: DithrRect): void {
    if (!ctrl || shift) return;
    if (tapped(key.V)) {
        const over = inRect(view, mouse.x(), mouse.y());
        if (over) {
            endStroke();
            aimCamera();
            pasteAt(spotOn(mouse.x(), mouse.y()));
        } else doSelected('paste');
    }
    if (tapped(key.A)) doSelected('all');
    if (st.sceneTool !== TOOL_SELECT) return;
    if (tapped(key.C)) doSelected('copy');
    if (tapped(key.X)) doSelected('cut');
}

/** Delete what the tool has chosen. */
function deleteThing(): void {
    if (st.sceneTool === TOOL_SELECT) {
        if (selection()) doSelected('clear');
        return;
    }
    if (st.sceneTool === TOOL_FLAT) {
        endStroke();
        deleteFlat();
        return;
    }
    if (st.sceneTool !== TOOL_PART && st.sceneTool !== TOOL_OBJECT) return;
    endStroke();
    if (st.sceneTool === TOOL_PART) deletePart();
    else deleteObject();
}

/** The switches of the rail. */
function railSwitches(): RailButton[] {
    return [
        {
            id: 'grid',
            icon: ICONS.grid,
            name: 'Grid',
            key: 'G',
            tip: 'The cells of the part chosen, at a level: blocks can stand on it',
            on: st.sceneGrid,
        },
        {
            id: 'above',
            icon: ICONS.above,
            name: 'Hide above',
            key: 'H',
            tip: 'Nothing above the level shows, as to build in a house under its roof',
            on: st.sceneCut,
        },
        {
            id: 'flags',
            icon: ICONS.flags,
            name: 'Flags',
            key: 'Shift+F',
            does: 'Show what has a flag, or not',
            tip: 'Mark the blocks and flat tiles that have a flag: what is solid, say',
            on: st.sceneFlags,
        },
        {
            id: 'light',
            icon: ICONS.lamp,
            name: 'Light',
            key: 'L',
            tip: "The scene's sun, sky and lamps: in white, and in the game's own colors once you RUN it",
            on: st.sceneLight,
        },
        {
            id: 'walk',
            icon: ICONS.walk,
            name: 'Walk',
            key: 'W',
            tip: 'See the scene from in it, as a player does',
            on: false,
        },
    ];
}

/** Do what a press on the rail asked for. */
function pressRail(id: string): void {
    const tool = SCENE_TOOLS.findIndex((item) => item.id === id);
    if (tool >= 0) {
        endStroke();
        st.sceneTool = tool;
    } else if (id === 'walk') {
        endStroke();
        startWalk(null);
    } else if (id === 'grid') st.sceneGrid = !st.sceneGrid;
    else if (id === 'above') {
        endStroke();
        st.sceneCut = !st.sceneCut;
    } else if (id === 'flags') st.sceneFlags = !st.sceneFlags;
    else st.sceneLight = !st.sceneLight;
}

/** Undo, or redo. */
function stepHistory(step: typeof undo): void {
    endStroke();
    if (!step(sceneHist, applySceneOp)) return;
    partsChanged();
    objectsRead();
    sceneChanged();
}

/** Undo (Ctrl+Z), and redo (Ctrl+Y or Ctrl+Shift+Z). */
function historyByKeys(ctrl: boolean, shift: boolean): void {
    if ((ctrl && tapped(key.Z) && !shift) || command('undo')) stepHistory(undo);
    if ((ctrl && (tapped(key.Y) || (shift && tapped(key.Z)))) || command('redo')) {
        stepHistory(redo);
    }
}

// ─── Update ──────────────────────────────────────────────────────────────────

/** Turn or move the view by a drag that goes on. */
function dragView(press: DithrUiPress, pan: boolean): void {
    if (!drag || press.pressed) drag = { x: 0, y: 0, on: false };
    if (Math.abs(press.dragX) + Math.abs(press.dragY) > DRAG_PX) drag.on = true;
    if (!drag.on) return;
    askPointer('move');
    (pan ? panCamera : turnCamera)(press.dragX - drag.x, press.dragY - drag.y);
    drag.x = press.dragX;
    drag.y = press.dragY;
}

/** The keys that move the view: the arrows over the ground, with Shift about the scene. */
function moveByKeys(shift: boolean): void {
    const held = (code: number): number => (key.btn(code) ? 1 : 0);
    const right = held(key.RIGHT) - held(key.LEFT);
    const up = held(key.UP) - held(key.DOWN);
    if (right === 0 && up === 0) return;
    if (shift) turnCamera(-right * KEY_TURN, up * KEY_TURN);
    else glideCamera(right, up);
}

/** What the buttons do with the tool chosen. */
function buttonsText(): string {
    if (st.sceneTool === TOOL_TILE) return 'Click: paint a side  Right-click: pick up its tile';
    if (st.sceneTool === TOOL_ERASE) return 'Click: take a block or a flat tile away';
    if (st.sceneTool === TOOL_PART) {
        return 'Drag: move a part  Alt+drag: up, down  R: turn  Shift+click: stand it there too';
    }
    if (st.sceneTool === TOOL_OBJECT) {
        const what = objectChosen() ? 'a copy' : 'a new one';
        return `Drag: move an object  Alt+drag: up, down  Shift+click: ${what}`;
    }
    if (st.sceneTool === TOOL_SELECT) {
        return selection()
            ? 'Drag it: move  Alt+drag: up, down  R: turn  F: fill  Shift+click: as far as there'
            : 'Drag: select blocks  Ctrl+A: all of the part'.replace('Ctrl', MOD_NAME);
    }
    if (st.sceneTool === TOOL_FLAT) {
        return flatChosen()
            ? 'Drag: move it  Alt+drag: up, down  R: turn  Delete: take it away'
            : 'Click: place a flat tile, or choose one  R: turn  Right-click: take one away';
    }
    return 'Click: place a block  Right-click: take one away  Alt+click: pick up';
}

/** Whether a pixel is on the view, and not on what lies over its corners. */
function onView({ view, levelBox }: Shell, px: number, py: number): boolean {
    const line = flagLine(view, view.w, st.sceneFlags);
    return inRect(view, px, py) && !inRect(levelBox, px, py) && !inRect(line, px, py);
}

/** Take the mouse for the view: the tools, and the drags that turn and move it. */
function updateView(shell: Shell, shift: boolean): void {
    const { view } = shell;
    const px = mouse.x();
    const py = mouse.y();
    const over = onView(shell, px, py);
    const going = sceneDrawing() || drag !== null || rightDown;
    const mine = !busy && (over || going);
    const left = mine ? ui.press('sceneView', view) : NO_PRESS;
    const right = mine ? ui.press('sceneView', view, mouse.RIGHT) : NO_PRESS;
    const middle = mine ? ui.press('sceneView', view, mouse.MIDDLE) : NO_PRESS;
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    const space = !busy && key.btn(key.SPACE);

    aimCamera();
    pointed = { spot: null, face: null, takes: false };
    trouble = '';
    objectOver = -1;

    // ── The view, turned and moved ──
    if (right.pressed && !sceneDrawing()) rightDown = true;
    const spaced = space && left.held && !sceneDrawing();
    const turning = middle.held ? middle : spaced ? left : rightDown && right.held ? right : null;
    if (turning) {
        dragView(turning, shift);
        if (drag?.on) return;
    } else {
        // The right button came up where it went down: a click
        if (rightDown && !drag?.on && right.released && over) rightClick(px, py);
        drag = null;
        rightDown = false;
    }

    // ── The tool ──
    // (not while the right button is down: its click is yet to come)
    const taking = st.sceneTool === TOOL_PART || st.sceneTool === TOOL_OBJECT;
    if (left.pressed && over && !space && !rightDown) {
        if (taking) takeThing(px, py, shift, alt);
        else if (st.sceneTool === TOOL_SELECT) pressSelect(px, py, shift, alt);
        else if (st.sceneTool === TOOL_FLAT) pressFlat(px, py, shift, alt);
        else if (alt) pickUp(faceAt(px, py));
        else beginStroke(st.sceneTool, px, py);
    }
    if (stroke) {
        if (left.held) goOn(view, px, py);
        else endStroke();
        return;
    }
    if (selecting()) {
        if (left.held) {
            goSelect(
                clamp(px, view.x, view.x + view.w - 1),
                clamp(py, view.y, view.y + view.h - 1),
            );
        } else endStroke();
        return;
    }
    if (moving()) {
        askPointer('move');
        if (left.held) goMove(px, py);
        else endStroke();
        return;
    }
    if (!over || mouse.btn(mouse.LEFT)) return;

    // ── What the next press would do ──
    if (st.sceneTool === TOOL_BLOCK && !alt) {
        const spot = blockSpot(px, py);
        if (typeof spot === 'string') trouble = spot;
        else pointed = { spot, face: null, takes: false };
    } else if (taking && shift) {
        // A cell to stand in, as a block would
        const low = standAt(px, py);
        if (typeof low === 'string') trouble = low;
        else
            pointed = {
                spot: { low, size: 1, axis: 1, plane: low[1], part: -1, onGrid: false },
                face: null,
                takes: false,
            };
    } else if (st.sceneTool === TOOL_OBJECT) {
        objectOver = objectUnder(px, py);
    } else if (st.sceneTool === TOOL_SELECT) {
        pointed = { spot: cellAt(px, py), face: null, takes: false };
    } else if (st.sceneTool === TOOL_FLAT) {
        const there = shift ? null : flatUnder(px, py);
        const spot = there ? '' : flatTrouble() || flatSpot(px, py);
        pointed.outlines = there ? outlinesOf(there.flat) : [];
        if (typeof spot === 'string') trouble = spot;
        else pointed.outlines = nextOutlines(spot);
    } else {
        const face = faceAt(px, py);
        const flat = flatAt(face);
        pointed = { spot: null, face, takes: st.sceneTool === TOOL_ERASE && !alt };
        if (flat) pointed.outlines = outlinesOf(flat);
    }
}

/** A click of the right button: take a block away, or pick up the tile of a side. */
function rightClick(px: number, py: number): void {
    if (![TOOL_BLOCK, TOOL_TILE, TOOL_ERASE, TOOL_FLAT].includes(st.sceneTool)) return;
    const face = faceAt(px, py);
    if (st.sceneTool === TOOL_TILE) {
        pickUp(face);
        return;
    }
    const flat =
        st.sceneTool === TOOL_FLAT ? (flatUnder(px, py, true)?.flat ?? null) : flatAt(face);
    if (flat) {
        eraseFlat(flat);
        settleScene();
        return;
    }
    // With a flat tile in hand nobody means the wall behind it
    if (!face?.cell || st.sceneTool === TOOL_FLAT) return;
    st.scenePart = face.part;
    eraseBlock(face.part, [face.hit.cx, face.hit.cy, face.hit.cz]);
    settleScene();
}

/** Turn what the tool has in hand: the shape of the block, the part chosen, or the blocks selected. */
function turnIt(): void {
    if (st.sceneTool === TOOL_PART) {
        endStroke();
        turnPlace(1);
        settleScene();
    } else if (st.sceneTool === TOOL_SELECT && selection()) doSelected('turn');
    else if (st.sceneTool === TOOL_FLAT && flatChosen()) {
        endStroke();
        turnFlat();
    } else if (st.sceneTool === TOOL_FLAT) {
        const why = turnNextFlat();
        if (why) status(why);
    } else if (st.sceneTool === TOOL_OBJECT) status('The picture of an object turns to the camera');
    else if (!turnShape()) status('A cube is the same from every side');
}

/** Update the tab while somebody walks through the scene: there are no tools then. */
function walkOn(ctrl: boolean, shift: boolean, dt: number): void {
    const keys = !busy;
    if (tapped(key.ESCAPE)) {
        endWalk();
        return;
    }
    if (!ctrl && tapped(key.L)) st.sceneLight = !st.sceneLight;
    if (ctrl && tapped(key.S) && !shift) saveSceneToDisk();
    historyByKeys(ctrl, shift);
    pointed = { spot: null, face: null, takes: false };
    updateWalk(sceneShell(), keys, dt);
}

/** Update the 3D tab: call once a frame while it shows. */
export function updateSceneEditor(dt: number): void {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const menuOpen = kit.overlayOpen();

    busy = kit.typing() || menuOpen;
    // With no scene there is only a button, pressed where it is drawn
    if (!sceneShown() && !showLoadedScene()) return;

    if (walking()) {
        walkOn(ctrl, shift, dt);
        return;
    }

    // ── The sheet view (Tab): the sheet alone; a tile chosen there closes it ──
    if (tapped(key.TAB) && !ctrl) {
        endStroke();
        if (sheetViewOpen()) closeSheetView();
        else openSheetView(Math.max(0, chosenTile() - 1));
    }
    if (sheetViewOpen()) {
        if (tapped(key.ESCAPE)) closeSheetView();
        else if (pickFromStrip(sheetViewShell(), viewScroll)) {
            closeSheetView();
            showChosen(sceneShell());
        }
        hint('Click: choose  Tab or Esc: close');
        return;
    }
    const shell = sceneShell();
    const { view, levelBox } = shell;

    // A sheet that was folded away did not follow what was chosen
    if (justOpened(TAB_SCENE, 'right')) showChosen(shell);

    hintOver(view, `${buttonsText()}  Right-drag: turn  Shift+right-drag: move  Wheel: zoom`);
    hintOver(flagLine(view, view.w, st.sceneFlags), 'Click: choose the flags to show');
    hintOver(levelBox, 'PageUp and PageDown: the grid higher, lower  H: hide what is above');
    const listed =
        st.sceneTool === TOOL_OBJECT ? 'Click: choose' : 'Click: choose  Dot: show or hide';
    hintOver(shell.partsPane, listed);
    hintOver(shell.strip, 'Click: choose a tile  Tab: whole sheet');

    // ── Nearer and further ──
    const wheel = mouse.wheel();
    if (wheel !== 0 && !menuOpen && inRect(view, mouse.x(), mouse.y())) zoomCamera(wheel);
    if (tapped(key.MINUS) && !ctrl) zoomCamera(-2);
    if (tapped(key.EQUALS) && !ctrl) zoomCamera(2);
    if (tapped(key.NUM0) && !ctrl) fitScene();
    if (tapped(key.HOME)) resetCamera();
    if (!busy && !ctrl) moveByKeys(shift);

    if (tapped(key.ESCAPE)) dropStroke();
    updateView(shell, shift);
    // Once neither the mouse nor the keys are changing it, what was changed is one step back
    if (!sceneDrawing() && !mouse.btn(mouse.LEFT) && !kit.typing()) settleScene();
    if (tapped(key.DELETE)) deleteThing();
    if (trouble) hintOver(view, trouble);

    // ── The sheet ──
    if (!busy && !stroke) pickFromStrip(shell, stripAt);

    historyByKeys(ctrl, shift);

    // ── The tools, the switches and the panes ──
    if (!ctrl && shift && tapped(key.F)) pressRail('flags');
    if (!ctrl && !shift) {
        if (tapped(key.B)) pressRail('block');
        if (tapped(key.P)) pressRail('tile');
        if (tapped(key.E)) pressRail('erase');
        if (tapped(key.M)) pressRail('part');
        if (tapped(key.O)) pressRail('object');
        if (tapped(key.S)) pressRail('select');
        if (tapped(key.T)) pressRail('flat');
        if (tapped(key.F) && st.sceneTool === TOOL_SELECT && selection()) doSelected('fill');
        if (tapped(key.G)) pressRail('grid');
        if (tapped(key.H)) pressRail('above');
        if (tapped(key.L)) pressRail('light');
        if (tapped(key.W)) {
            const [px, py] = [mouse.x(), mouse.y()];
            endStroke();
            startWalk(onView(shell, px, py) ? [px, py] : null);
        }
        if (tapped(key.R)) turnIt();
    }
    selectByKeys(ctrl, shift, view);
    if (tapped(key.PAGEUP)) st.sceneLevel = gridLevel() + 1;
    if (tapped(key.PAGEDOWN)) st.sceneLevel = gridLevel() - 1;
    st.sceneLevel = gridLevel();
    const step = (ctrl && tapped(key.DOWN) ? 1 : 0) - (ctrl && tapped(key.UP) ? 1 : 0);
    if (step !== 0 && st.sceneTool === TOOL_OBJECT) {
        const at = st.sceneObject + step;
        // Before the first is the sky
        if (at === -1 || sceneObjects()[at]) doParts({ kind: 'object', at });
    } else if (step !== 0 && sceneParts()[st.scenePart + step]) {
        doParts({ kind: 'choose', at: st.scenePart + step });
    }
    if (ctrl && tapped(key.E) && !shift) editTile();
    if (ctrl && tapped(key.S) && !shift) {
        endStroke();
        saveSceneToDisk();
    }
}

// ─── Draw ────────────────────────────────────────────────────────────────────

/** The status bar: the scene, the part, the tool, and the cell pointed at. */
function drawFooter(footer: DithrRect): void {
    const name = (text: string) => kit.cutText(text, 20 * kit.charW());
    if (st.sceneWalker) {
        const [x, y, z] = st.sceneWalker.at.map((at) => at.toFixed(1));
        drawFooterText(footer, `${name(sceneName())} · Walk · x ${x}, y ${y}, z ${z}`);
        return;
    }
    const obj = st.sceneTool === TOOL_OBJECT ? objectChosen() : null;
    const thing = st.sceneTool === TOOL_OBJECT ? (obj?.name ?? 'sky and sun') : partChosen()?.name;
    const parts = [name(sceneName())];
    if (thing) parts.push(name(thing));
    parts.push(SCENE_TOOLS[st.sceneTool].name);
    const chosen = st.sceneTool === TOOL_SELECT ? selectedBox() : null;
    if (chosen) parts.push(chosen.box.size.join(' x '));
    const low = pointed.spot?.low ?? pointed.face?.low;
    if (low) parts.push(`x ${low[0]}, y ${low[1]}, z ${low[2]}`);
    drawFooterText(footer, parts.join(' · '));
}

/** Draw the tab of a project that has no scene, or none that could be loaded. */
function drawNoScene(covered: boolean): void {
    const broken = files.scenes.find(isUnloaded);
    const none = kit.emptyState(
        'sceneNone',
        bodyRect(),
        broken ? `${broken} could not be loaded` : 'This project has no 3D scene',
        {
            tone: broken ? 'error' : 'plain',
            detail: broken
                ? 'Mend the file, or make another scene.'
                : 'A scene is made of blocks, with the tiles of your sheet on their sides.',
            button: '+ NEW',
            name: 'New scene',
            tip: 'Add a scene to the project',
            disabled: covered,
        },
    );
    drawFooterText(sceneShell().footer, 'No scene');
    if (none.pressed) askNewScene();
}

/**
 * Draw the 3D tab. `covered` is true while something lies over it: its controls
 * are then drawn and take no press.
 */
export function drawSceneEditor(covered: boolean): void {
    if (!sceneShown()) {
        drawNoScene(covered);
        return;
    }
    if (sheetViewOpen()) {
        const sheet = sheetViewShell();
        drawStrip(sheet, viewScroll);
        drawStripMarks(sheet, viewScroll);
        drawFooter(sheet.footer);
        drawStripHover(sheet, viewScroll);
        return;
    }
    if (walking()) {
        const seen = sceneShell();
        drawSceneView(seen.view, pointed);
        drawFooter(seen.footer);
        drawWalkBox(seen, covered);
        return;
    }
    const shell = sceneShell();
    const { scenesPane, partsPane, sheetPane, blockPane, leftShut, rightShut } = shell;

    // ── The view first: the level's box lies over it ──
    const tool = st.sceneTool;
    drawSceneView(shell.view, pointed, () => {
        if (tool === TOOL_PART) drawPartMarks(pointed.face);
        else if (tool === TOOL_OBJECT) {
            drawObjectMarks(shell.view, objectOver);
            if (!objectChosen()) drawSunMark();
        } else if (tool === TOOL_SELECT) drawSelected();
        else if (tool === TOOL_FLAT) {
            const flat = flatChosen();
            const lines = flat ? outlinesOf(flat) : [];
            for (const corners of lines) drawOutline(corners, kit.theme.mark1);
        }
    });
    const levelAsk = drawLevelBox(shell, covered);
    drawFlagLine(shell.view, shell.view.w, covered, st.sceneFlags);

    // ── The panes; what they ask for is done after the drawing ──
    drawFolded(leftShut, { tab: TAB_SCENE, side: 'left' }, { disabled: covered });
    drawFolded(rightShut, { tab: TAB_SCENE, side: 'right' }, { disabled: covered });
    const sceneAsk = scenesPane.h > 0 ? drawScenesPane(scenesPane, covered) : null;
    const drawList = tool === TOOL_OBJECT ? drawObjectsPane : drawPartsPane;
    const partsAsk = partsPane.h > 0 ? drawList(partsPane, scenesPane.h <= 0, covered) : null;
    const tools = RAIL_ORDER.map((at) => ({ ...SCENE_TOOLS[at], on: at === st.sceneTool }));
    const railAsk = drawRail('sceneTools', shell.rail, tools, railSwitches(), covered);
    if (sheetPane.h > 0) drawSheetPane('sceneSheet', shell, TAB_SCENE, covered);
    let edit = false;
    let partAsk: PartAsk | null = null;
    let selectAsk: SelectAsk | null = null;
    let gone = false;
    if (blockPane.h > 0) {
        if (tool === TOOL_PART) partAsk = drawPartPane(blockPane, covered);
        else if (tool === TOOL_OBJECT && !objectChosen()) drawSkyPane(blockPane, covered);
        else if (tool === TOOL_OBJECT) gone = drawObjectPane(blockPane, covered);
        else if (tool === TOOL_SELECT) selectAsk = drawSelectPane(blockPane, covered);
        else if (tool === TOOL_FLAT) {
            const ask = drawFlatPane(blockPane, covered);
            edit = ask === 'edit';
            gone = ask === 'delete';
        } else edit = drawBlockPane(blockPane, covered);
    }

    drawStrip(shell, stripAt);
    drawStripMarks(shell, stripAt);
    drawFooter(shell.footer);
    if (!covered && !kit.blocked() && !kit.overlayOpen()) drawStripHover(shell, stripAt);

    if (levelAsk.level !== undefined) st.sceneLevel = levelAsk.level;
    if (levelAsk.fit) fitScene();
    if (railAsk !== null) pressRail(railAsk);
    if (partsAsk !== null) doParts(partsAsk);
    if (partAsk !== null) doPart(partAsk);
    if (selectAsk !== null) doSelected(selectAsk);
    if (gone) deleteThing();
    if (sceneAsk !== null) doScenes(sceneAsk);
    if (edit) editTile();
}
