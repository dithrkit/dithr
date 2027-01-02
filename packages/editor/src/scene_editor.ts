// ─── The 3D tab ──────────────────────────────────────────────────────────────
//
// Places blocks in the parts of a scene, takes them away, and paints the sides
// they have. The left button works with the tool chosen; the right one takes a
// block away, or picks the tile up, where it is pressed, and turns the view when
// it is dragged. The engine has the scene that is edited (dev.d.ts).

import { command } from './commands.js';
import { TAB_SCENE, TAB_SPRITES } from './config.js';
import { justOpened } from './fold.js';
import { drawFolded } from './fold_pane.js';
import { clamp, modKey, status, statusError } from './helpers.js';
import { drawFooterText, hint, hintOver } from './hint.js';
import { ICONS } from './icons.js';
import { bodyRect, inRect } from './layout.js';
import type { Shell } from './layout.js';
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
    TOOL_TILE,
    takeBlock,
    takeTile,
    tileInHand,
    tileOf,
    turnShape,
} from './scene_blocks.js';
import {
    saveSceneToDisk,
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
} from './scene_history.js';
import { sceneShell } from './scene_layout.js';
import { askNewScene, askPartSize } from './scene_new.js';
import { drawBlockPane, drawLevelBox, drawPartsPane, drawScenesPane } from './scene_panes.js';
import type { PartsAsk } from './scene_panes.js';
import {
    aimCamera,
    axisOf,
    drawSceneView,
    faceAt,
    fitScene,
    glideCamera,
    gridLevel,
    panCamera,
    partChosen,
    partsChanged,
    pointOn,
    resetCamera,
    sceneParts,
    spotAt,
    turnCamera,
    zoomCamera,
} from './scene_view.js';
import type { Face, Pointed, Vec } from './scene_view.js';
import {
    closeSheetView,
    drawSheetPane,
    drawStrip,
    drawStripHover,
    isEmptySprite,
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
import { showTab } from './shell.js';
import { showSprite } from './sprite_editor.js';
import { st } from './state.js';
import { redo, undo } from './stroke_history.js';
import { isUnloaded } from './unloaded.js';
import * as kit from '../../sdk/uikit/index.js';

/** The tools, in the order of their numbers in scene_blocks.ts. */
const SCENE_TOOLS = [
    { id: 'block', icon: ICONS.block, name: 'Block', key: 'B', tip: 'Place blocks' },
    { id: 'tile', icon: ICONS.pen, name: 'Tile', key: 'P', tip: 'Paint a side of a block' },
    { id: 'erase', icon: ICONS.eraser, name: 'Erase', key: 'E', tip: 'Take blocks away' },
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
    /** The side it paints. */
    side: number;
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

/** What the pointer is on, for the tests. */
export function pointedAt(): Pointed {
    return pointed;
}

/** Whether a press on the view goes on. */
export function sceneDrawing(): boolean {
    return stroke !== null;
}

/** Put the tab to rest: it is left, or the help lies over it. */
export function restScene(): void {
    endStroke();
    drag = null;
    rightDown = false;
    pointed = { spot: null, face: null, takes: false };
}

// ─── What the tools do ───────────────────────────────────────────────────────

/** Put the block that is drawn with in a cell of a part, by a point in it. What is there stays. */
function placeBlock(part: number, at: Vec): void {
    if (dev.sceneCell(...at)?.blocks.some((block) => block !== 0)) return;
    const cell = dev.sceneCell(...at, part);
    if (!cell) return;
    if (cell.blocks.some((block) => block !== 0)) return;
    const block = dev.sceneBlock(st.sceneShape, st.sceneTiles, cell.turn);
    if (block === 0 || !(putBlocks(cell, [block]) || cell.blocks[0] === block)) {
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

/** Paint the side of a block with the tile chosen. */
function paintSide(face: Face): void {
    const { cell, hit } = face;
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
    } else {
        const block = blockOf(face);
        if (!block) return;
        takeBlock(block);
        st.sceneTool = TOOL_BLOCK;
        status('Picked up the block');
    }
    showChosen(sceneShell());
}

// ─── A press that goes on ────────────────────────────────────────────────────

/** End the stroke that goes on: it is one step back. */
function endStroke(): void {
    stroke = null;
    settleScene();
}

/** Begin a stroke of a tool where the pointer is. */
function beginStroke(tool: number, px: number, py: number): void {
    const from: Pick<Stroke, 'lastX' | 'lastY' | 'last' | 'tool' | 'history'> = {
        lastX: px,
        lastY: py,
        last: null,
        tool,
        history: historyNumber(),
    };
    if (tool === TOOL_BLOCK) {
        // Nobody would see it, or what to press to take it away again
        if (st.sceneTiles.every((tile) => tile === 0 || isEmptySprite(tile - 1))) {
            status(`Tile ${tileInHand() - 1} is empty: choose one on the sheet that is drawn`);
            return;
        }
        const spot = spotAt(px, py);
        if (typeof spot === 'string') {
            if (spot) status(spot);
            return;
        }
        const { axis, plane, part, low } = spot;
        stroke = { ...from, part, axis, plane, middle: low[axis] + 0.5, side: -1 };
    } else {
        const face = faceAt(px, py);
        if (!face) return;
        if (!face.cell) {
            status('A loose face cannot be changed here yet');
            return;
        }
        const { hit, part, low, size } = face;
        const { axis } = axisOf(hit.side);
        const plane = [hit.x, hit.y, hit.z][axis];
        stroke = { ...from, part, axis, plane, middle: low[axis] + size / 2, side: hit.side };
        // What was pressed itself, which on a slope is not where its cell's side is
        if (tool === TOOL_ERASE) eraseBlock(part, [hit.cx, hit.cy, hit.cz]);
    }
    st.scenePart = stroke.part;
}

/** Work on every cell from where the stroke was to where the pointer is, in its layer. */
function strokeCells(now: Stroke, px: number, py: number): void {
    const to = pointOn(px, py, now.axis, now.plane);
    if (!to) return;
    const one = (now.axis + 1) % 3;
    const two = (now.axis + 2) % 3;
    // Half a cell at a time takes half-size cubes away one by one
    const grain = now.tool === TOOL_ERASE ? 2 : 1;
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
        if (now.tool === TOOL_BLOCK) placeBlock(now.part, at);
        else if (!first) eraseBlock(now.part, at);
    });
}

/** Paint every side that faces the way the first did, from where the pointer was to where it is. */
function strokeSides(now: Stroke, px: number, py: number): void {
    const steps = Math.ceil(Math.hypot(px - now.lastX, py - now.lastY) / STEP_PX);
    for (let step = steps === 0 ? 0 : 1; step <= steps; step++) {
        const part = steps === 0 ? 1 : step / steps;
        const face = faceAt(
            Math.round(now.lastX + (px - now.lastX) * part),
            Math.round(now.lastY + (py - now.lastY) * part),
        );
        if (face && face.hit.side === now.side) paintSide(face);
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
    if (stroke.tool === TOOL_TILE) strokeSides(stroke, px, py);
    else strokeCells(stroke, px, py);
    stroke.lastX = px;
    stroke.lastY = py;
}

/** Give up the stroke that goes on: what it did is taken back. */
function dropStroke(): void {
    stroke = null;
    dropPending();
}

// ─── The sheet ───────────────────────────────────────────────────────────────

/** Where the tab has scrolled the sheet to. */
const stripAt: StripScroll = { x: 0, y: 0 };

/** Scroll the sheet to show the tile that is drawn with. */
function showChosen(shell: Shell): void {
    const tile = tileInHand();
    if (tile > 0) showInStrip(shell, stripAt, tile - 1);
}

/** Take the mouse for the sheet: a press chooses a tile. True when one was chosen. */
function pickFromStrip(shell: Shell, scroll: StripScroll): boolean {
    const { press, cell } = updateStrip('sceneTiles', shell, scroll);
    if (!press.pressed || !cell) return false;
    if (st.sceneTool === TOOL_ERASE) st.sceneTool = TOOL_BLOCK;
    takeTile(cell.index + 1);
    return true;
}

/** Outline the tiles that are drawn with on the sheet. */
function drawStripMarks(shell: Shell, scroll: StripScroll): void {
    const cols = sheetCols();
    if (cols <= 0) return;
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

/** Show the tile that is drawn with on the Sprites tab. */
function editTile(): void {
    const tile = tileInHand();
    if (tile <= 0) return;
    showTab(TAB_SPRITES);
    showSprite(tile - 1, 1, 1);
}

// ─── What the panes ask for ──────────────────────────────────────────────────

function doParts(ask: PartsAsk): void {
    endStroke();
    if (ask.kind === 'size') {
        askPartSize();
        return;
    }
    const part = sceneParts()[ask.at];
    if (!part) return;
    if (ask.kind === 'choose') st.scenePart = ask.at;
    else scene.show(part.name, ask.kind === 'show');
    partsChanged();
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
            id: 'light',
            icon: ICONS.lamp,
            name: 'Light',
            key: 'L',
            tip: "The scene's sun, sky and lamps, all in white",
            on: st.sceneLight,
        },
    ];
}

/** Do what a press on the rail asked for. */
function pressRail(id: string): void {
    const tool = SCENE_TOOLS.findIndex((item) => item.id === id);
    if (tool >= 0) {
        endStroke();
        st.sceneTool = tool;
    } else if (id === 'grid') st.sceneGrid = !st.sceneGrid;
    else st.sceneLight = !st.sceneLight;
}

/** Undo, or redo. */
function stepHistory(step: typeof undo): void {
    endStroke();
    if (!step(sceneHist, applySceneOp)) return;
    partsChanged();
    sceneChanged();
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
    if (st.sceneTool === TOOL_ERASE) return 'Click: take a block away';
    return 'Click: place a block  Right-click: take one away  Alt+click: pick up';
}

/** Take the mouse for the view: the tools, and the drags that turn and move it. */
function updateView(shell: Shell, shift: boolean): void {
    const { view, levelBox } = shell;
    const px = mouse.x();
    const py = mouse.y();
    const over = inRect(view, px, py) && !inRect(levelBox, px, py);
    const going = stroke !== null || drag !== null || rightDown;
    const mine = !busy && (over || going);
    const left = mine ? ui.press('sceneView', view) : NO_PRESS;
    const right = mine ? ui.press('sceneView', view, mouse.RIGHT) : NO_PRESS;
    const middle = mine ? ui.press('sceneView', view, mouse.MIDDLE) : NO_PRESS;
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    const space = !busy && key.btn(key.SPACE);

    aimCamera();
    pointed = { spot: null, face: null, takes: false };
    trouble = '';

    // ── The view, turned and moved ──
    if (right.pressed && !stroke) rightDown = true;
    const spaced = space && left.held && !stroke;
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
    if (left.pressed && over && !space && !rightDown) {
        if (alt) pickUp(faceAt(px, py));
        else beginStroke(st.sceneTool, px, py);
    }
    if (stroke) {
        if (left.held) goOn(view, px, py);
        else endStroke();
        return;
    }
    if (!over || mouse.btn(mouse.LEFT)) return;

    // ── What the next press would do ──
    if (st.sceneTool === TOOL_BLOCK && !alt) {
        const spot = spotAt(px, py);
        if (typeof spot === 'string') trouble = spot;
        else pointed = { spot, face: null, takes: false };
    } else {
        const face = faceAt(px, py);
        pointed = { spot: null, face, takes: st.sceneTool === TOOL_ERASE && !alt };
    }
}

/** A click of the right button: take a block away, or pick up the tile of a side. */
function rightClick(px: number, py: number): void {
    const face = faceAt(px, py);
    if (st.sceneTool === TOOL_TILE) {
        pickUp(face);
        return;
    }
    if (!face?.cell) return;
    st.scenePart = face.part;
    eraseBlock(face.part, [face.hit.cx, face.hit.cy, face.hit.cz]);
    settleScene();
}

/** Update the 3D tab: call once a frame while it shows. */
export function updateSceneEditor(): void {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const menuOpen = kit.overlayOpen();

    busy = kit.typing() || menuOpen;
    // With no scene there is only a button, pressed where it is drawn
    if (!sceneShown() && !showLoadedScene()) return;

    // ── The sheet view (Tab): the sheet alone; a tile chosen there closes it ──
    if (tapped(key.TAB) && !ctrl) {
        endStroke();
        if (sheetViewOpen()) closeSheetView();
        else openSheetView(Math.max(0, tileInHand() - 1));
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
    hintOver(levelBox, 'PageUp and PageDown: the grid higher, lower');
    hintOver(shell.partsPane, 'Click: choose  Dot: show or hide');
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
    if (trouble) hintOver(view, trouble);

    // ── The sheet ──
    if (!busy && !stroke) pickFromStrip(shell, stripAt);

    // ── Undo (Ctrl+Z), redo (Ctrl+Y or Ctrl+Shift+Z) ──
    if ((ctrl && tapped(key.Z) && !shift) || command('undo')) stepHistory(undo);
    if ((ctrl && (tapped(key.Y) || (shift && tapped(key.Z)))) || command('redo')) {
        stepHistory(redo);
    }

    // ── The tools, the switches and the panes ──
    if (!ctrl && !shift) {
        if (tapped(key.B)) pressRail('block');
        if (tapped(key.P)) pressRail('tile');
        if (tapped(key.E)) pressRail('erase');
        if (tapped(key.G)) pressRail('grid');
        if (tapped(key.L)) pressRail('light');
        if (tapped(key.R) && !turnShape()) status('A cube is the same from every side');
    }
    if (tapped(key.PAGEUP)) st.sceneLevel = gridLevel() + 1;
    if (tapped(key.PAGEDOWN)) st.sceneLevel = gridLevel() - 1;
    st.sceneLevel = gridLevel();
    const step = (ctrl && tapped(key.DOWN) ? 1 : 0) - (ctrl && tapped(key.UP) ? 1 : 0);
    if (step !== 0 && sceneParts()[st.scenePart + step]) {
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
    const parts = [
        name(sceneName()),
        name(partChosen()?.name ?? ''),
        SCENE_TOOLS[st.sceneTool].name,
    ];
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
    const shell = sceneShell();
    const { scenesPane, partsPane, sheetPane, blockPane, leftShut, rightShut } = shell;

    // ── The view first: the level's box lies over it ──
    drawSceneView(shell.view, pointed);
    const levelAsk = drawLevelBox(shell, covered);

    // ── The panes; what they ask for is done after the drawing ──
    drawFolded(leftShut, { tab: TAB_SCENE, side: 'left' }, { disabled: covered });
    drawFolded(rightShut, { tab: TAB_SCENE, side: 'right' }, { disabled: covered });
    const sceneAsk = scenesPane.h > 0 ? drawScenesPane(scenesPane, covered) : null;
    const partsAsk = partsPane.h > 0 ? drawPartsPane(partsPane, scenesPane.h <= 0, covered) : null;
    const tools = SCENE_TOOLS.map((item, at) => ({ ...item, on: at === st.sceneTool }));
    const railAsk = drawRail('sceneTools', shell.rail, tools, railSwitches(), covered);
    if (sheetPane.h > 0) drawSheetPane('sceneSheet', shell, TAB_SCENE, covered);
    const edit = blockPane.h > 0 && drawBlockPane(blockPane, covered);

    drawStrip(shell, stripAt);
    drawStripMarks(shell, stripAt);
    drawFooter(shell.footer);
    if (!covered && !kit.blocked() && !kit.overlayOpen()) drawStripHover(shell, stripAt);

    if (levelAsk.level !== undefined) st.sceneLevel = levelAsk.level;
    if (levelAsk.fit) fitScene();
    if (railAsk !== null) pressRail(railAsk);
    if (partsAsk !== null) doParts(partsAsk);
    if (sceneAsk === 'new') askNewScene();
    else if (sceneAsk !== null) showScene(sceneAsk);
    if (edit) editTile();
}
