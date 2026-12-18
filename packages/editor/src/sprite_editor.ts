// ─── Sprite editor ───────────────────────────────────────────────────────────
//
// PALETTE at the left, the tool rail (rail.ts), the CANVAS, the SHEET and the SPRITE at the right,
// ANIMATION and PREVIEW along the foot: sprite_layout.ts has their rects,
// sprite_panes.ts and sprite_anim.ts draw them. Here are the canvas and its
// tools, the undo history, and everything that changes the sheet.

import { writeText } from './fileio.js';
import { drawStatus, hint, hintOver } from './hint.js';
import { files, sheetIsHex } from './project.js';
import { st } from './state.js';
import { pushAsset } from './live.js';
import {
    CW,
    CH,
    FG,
    FOOTBG,
    FOOTFG,
    GRIDC,
    UI_BLACK,
    UI_PINK,
    UI_RED,
    TABHOV,
    UI_LIGHT_GREY,
    textMid,
} from './config.js';
import { clamp, modKey, status, tileW, tileH, MOD_NAME } from './helpers.js';
import { refuseSave } from './unloaded.js';
import { DIGITS, printPrompt, promptField } from './prompt.js';
import { screenRect, inRect, fillRect, beginContent, endContent, clipRect } from './layout.js';
import type { Shell } from './layout.js';
import { command } from './commands.js';
import { drawRail } from './rail.js';
import { ICONS } from './toolbar.js';
import {
    closeSheetView,
    drawSheetPane,
    drawStrip,
    drawStripHover,
    openSheetView,
    sheetCols as stripCols,
    sheetRows as stripRows,
    sheetViewOpen,
    sheetViewShell,
    viewScroll,
    outlineInStrip,
    showInStrip,
    updateStrip,
} from './sheet_strip.js';
import type { StripScroll } from './sheet_strip.js';
import {
    drawAnimation,
    drawPreview,
    fitAnim,
    setAnimEnd,
    stepAnim,
    toggleAnim,
} from './sprite_anim.js';
import { fitBlock, nextBlock, prevBlock, rowsOn } from './sprite_frames.js';
import { blocks, paletteView, spriteShell } from './sprite_layout.js';
import {
    BLOCK_MAX,
    blockSprites,
    drawPalettePane,
    drawSpritePane,
    scrollPalette,
    showColour,
    shownFlag,
    swatchAt,
} from './sprite_panes.js';
import type { PartFlag } from './sprite_panes.js';
import { createHistory, record, commit, undo, redo } from './stroke_history.js';
import type { StrokeHistory } from './stroke_history.js';
import {
    MAX_COLORS,
    addColor,
    colorHex,
    parseColor,
    removeColor,
    renumber,
    setColor,
} from './palette.js';
import * as kit from './uikit/index.js';

// ─── Sprite op type ──────────────────────────────────────────────────────────

/** A pixel of the sheet changed from one colour to another; or a flag set or cleared. */
interface SpriteOp {
    x: number;
    y: number;
    /** The op is of this flag: `x` is the sprite, `prev` and `next` are 0 or 1. */
    flag?: number;
    prev: number;
    next: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** The tools of the rail, in the order of their numbers. */
const SPR_TOOLS = [
    { id: 'pen', icon: ICONS.pen, name: 'Pen', key: 'B' },
    { id: 'eraser', icon: ICONS.eraser, name: 'Eraser', key: 'E' },
    { id: 'fill', icon: ICONS.fill, name: 'Fill', key: 'F' },
    { id: 'rect', icon: ICONS.rect, name: 'Rectangle', key: 'R' },
    { id: 'line', icon: ICONS.line, name: 'Line', key: 'L' },
    { id: 'circle', icon: ICONS.circle, name: 'Circle', key: 'O' },
    { id: 'select', icon: ICONS.select, name: 'Select', key: 'S' },
];

/** Set after the colour chosen changes, for the palette to scroll to it once it is laid out. */
let revealColour = false;

/** The hex digits a colour prompt takes. */
const HEX_DIGITS = '0123456789abcdefABCDEF';

// Tool indices
const TOOL_PEN = 0;
const TOOL_ERA = 1;
const TOOL_FILL = 2;
const TOOL_RECT = 3;
const TOOL_LINE = 4;
const TOOL_CIRC = 5;
const TOOL_SEL = 6;

// Multi-tile size presets: [w,h] in tiles
const SIZE_PRESETS = [
    [1, 1],
    [2, 1],
    [1, 2],
    [2, 2],
    [3, 1],
    [1, 3],
    [3, 3],
];

/**
 * The most pixel edits the undo history keeps in all. An edit is an object of
 * about 100 bytes, so this is some 10 MB of the 64 MB heap: a few fills of a
 * big sheet fit, many do not. The newest stroke is kept even if it is over.
 */
const SPR_HIST_MAX_OPS = 100000;

const sprHist: StrokeHistory<SpriteOp> = createHistory<SpriteOp>(100, SPR_HIST_MAX_OPS);

/** Where the floating selection was lifted from, to put it back if it is cancelled. */
interface LiftSource {
    base: { x: number; y: number };
    rect: { x0: number; y0: number; x1: number; y1: number };
    pixels: number[];
    /** The stroke of the lift: it is in the history or still being drawn. */
    stroke: SpriteOp[];
}
let liftSource: LiftSource | null = null;

/** Forget every undo and redo step and any floating selection, as the sheet was loaded again. */
export function clearSpriteHistory(): void {
    sprHist.undoStack = [];
    sprHist.redoStack = [];
    sprHist.pending = [];
    st.sprSelFloat = null;
    st.sprSelDrag = null;
    st.sprSelRect = null;
    liftSource = null;
}

/** Whether a selection floats above the sheet, which has a hole where it was lifted from. */
export function spritesFloating(): boolean {
    return st.sprSelFloat !== null;
}

/**
 * Take a floating selection back to where it was lifted from, and its lift out
 * of the history: Ctrl+Z then returns to before the lift, not to a sheet with
 * the selection both there and floating. A float with no known source is just
 * dropped. True if there was a float.
 */
function cancelFloat(): boolean {
    if (!st.sprSelFloat) return false;
    const src = liftSource;
    liftSource = null;
    st.sprSelFloat = null;
    st.sprSelDrag = null;
    if (!src) return true;
    const w = src.rect.x1 - src.rect.x0 + 1;
    for (let i = 0; i < src.pixels.length; i++) {
        const sx = src.base.x + src.rect.x0 + (i % w);
        const sy = src.base.y + src.rect.y0 + Math.floor(i / w);
        gfx.sset(sx, sy, src.pixels[i]);
    }
    if (sprHist.pending === src.stroke) sprHist.pending = [];
    else if (sprHist.undoStack[sprHist.undoStack.length - 1] === src.stroke)
        sprHist.undoStack.pop();
    st.sprSelRect = { ...src.rect };
    st.sprDirty = true;
    pushAsset('sheet');
    return true;
}

/** Undo the stroke being drawn, which is not yet in the history. */
function revertStroke() {
    const { pending } = sprHist;
    if (pending.length === 0) return;
    for (let i = pending.length - 1; i >= 0; i--) {
        gfx.sset(pending[i].x, pending[i].y, pending[i].prev);
    }
    sprHist.pending = [];
    pushAsset('sheet');
}

/**
 * Put a floating selection back in the sheet and commit the stroke in
 * progress, so that the sheet as it is drawn is the sheet that is saved.
 * Before the sheet is saved on quit, Play or leaving the tab.
 */
export function settleSprites(): void {
    const cols = Math.floor(gfx.sheetW() / tileW());
    if (st.sprSelFloat && cols > 0) {
        const { tw, th } = canvasTileSize();
        stampFloat(selBase(cols), tw, th);
    }
    st.sprSelFloat = null;
    st.sprSelDrag = null;
    liftSource = null;
    if (sprHist.pending.length > 0) sprCommit();
}

/** Take an op of the history back; gives the op that puts it in again. */
function revertOp(op: SpriteOp): SpriteOp {
    if (op.flag === undefined) {
        gfx.sset(op.x, op.y, op.prev);
        st.sprDirty = true;
    } else {
        writeFlag(op.x, op.flag, op.prev);
        st.flagsDirty = true;
    }
    return { ...op, prev: op.next, next: op.prev };
}

/** Give the game the sheet and the flags as an undo or a redo left them. */
function pushEdited(): void {
    if (st.sprDirty) pushAsset('sheet');
    if (st.flagsDirty) pushAsset('flags');
}

/** Set one flag of a sprite to 0 or 1. */
function writeFlag(index: number, flag: number, value: number): void {
    const others = gfx.fget(index) & ~(1 << flag);
    gfx.fset(index, others | (value << flag));
}

/** Set or clear a flag on every sprite of the block chosen. */
function setFlag(flag: number, on: boolean): void {
    settleSprites();
    for (const x of blockSprites()) {
        const prev = (gfx.fget(x) >> flag) & 1;
        const next = on ? 1 : 0;
        if (prev === next) continue;
        record(sprHist, { x, y: 0, flag, prev, next });
        writeFlag(x, flag, next);
    }
    commit(sprHist);
    st.flagsDirty = true;
    pushAsset('flags');
}

function sprCommit() {
    commit(sprHist);
    st.sprDirty = true;
    pushAsset('sheet');
}

// ─── Dither patterns (4×4 bitmasks, MSB-first row order) ─────────────────────
// Each entry is a 16-bit mask: bit 15 = (0,0), bit 14 = (1,0), ... bit 0 = (3,3)
// 1 = draw, 0 = skip.
const DITHER_PATTERNS = [
    0xffff, // 0: solid (no dither)
    0xaaaa, // 1: 50% checkerboard
    0x8888, // 2: 25% dots
    0xa5a5, // 3: cross-hatch
    0xedb7, // 4: 75% inverse checker
];
const DITHER_NAMES = ['OFF', '50%', '25%', 'X', '75%'];

/** The next dither pattern. */
function nextDither(): void {
    st.sprDither = (st.sprDither + 1) % DITHER_PATTERNS.length;
    status(`Dither: ${DITHER_NAMES[st.sprDither]}`);
}

/** The switches of the rail. */
function railSwitches() {
    return [
        {
            id: 'filled',
            icon: ICONS.filled,
            name: 'Filled shapes',
            key: 'G',
            tip: 'Rectangles and circles are filled',
            on: st.sprFilled,
        },
        {
            id: 'dither',
            icon: ICONS.dither,
            name: 'Dither pattern',
            key: 'D',
            tip: `It is ${DITHER_NAMES[st.sprDither]}. A press goes to the next.`,
            on: st.sprDither > 0,
        },
        {
            id: 'mirrorX',
            icon: ICONS.mirrorX,
            name: 'Mirror left and right',
            key: 'Shift+X',
            on: st.sprMirrorX,
        },
        {
            id: 'mirrorY',
            icon: ICONS.mirrorY,
            name: 'Mirror up and down',
            key: 'Shift+Y',
            on: st.sprMirrorY,
        },
    ];
}

/** Do what a button of the rail does. */
function pressRail(id: string): void {
    const tool = SPR_TOOLS.findIndex((item) => item.id === id);
    if (tool >= 0) st.sprTool = tool;
    if (id === 'filled') st.sprFilled = !st.sprFilled;
    if (id === 'dither') nextDither();
    if (id === 'mirrorX') st.sprMirrorX = !st.sprMirrorX;
    if (id === 'mirrorY') st.sprMirrorY = !st.sprMirrorY;
}

// Pre-computed 4×4 dither lookup tables (one per pattern).
// DITHER_LUT[pattern][row & 3][col & 3] → 0 or 1.
const DITHER_LUT = DITHER_PATTERNS.map((mask) => {
    const tbl = [];
    for (let y = 0; y < 4; y++) {
        const row = [];
        for (let x = 0; x < 4; x++) {
            row.push((mask >> (15 - (y * 4 + x))) & 1);
        }
        tbl.push(row);
    }
    return tbl;
});

// Returns true if the pixel at (px,py) should be drawn for the current dither pattern.
function ditherCheck(px: number, py: number) {
    return DITHER_LUT[st.sprDither][py & 3][px & 3];
}

// ─── Geometry helpers ────────────────────────────────────────────────────────

// Bresenham line: calls plot(x,y) for each pixel
function bresenhamLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    plot: (x: number, y: number) => void,
) {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
        plot(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            x0 += sx;
        }
        if (e2 < dx) {
            err += dx;
            y0 += sy;
        }
    }
}

// Midpoint circle: calls plot(x,y) for each pixel on the outline
function midpointCircle(cx: number, cy: number, r: number, plot: (x: number, y: number) => void) {
    if (r <= 0) {
        plot(cx, cy);
        return;
    }
    let x = r;
    let y = 0;
    let d = 1 - r;
    while (x >= y) {
        plot(cx + x, cy + y);
        plot(cx - x, cy + y);
        plot(cx + x, cy - y);
        plot(cx - x, cy - y);
        plot(cx + y, cy + x);
        plot(cx - y, cy + x);
        plot(cx + y, cy - x);
        plot(cx - y, cy - x);
        y++;
        if (d <= 0) {
            d += 2 * y + 1;
        } else {
            x--;
            d += 2 * (y - x) + 1;
        }
    }
}

// Filled midpoint circle
function midpointCircleFill(
    cx: number,
    cy: number,
    r: number,
    plot: (x: number, y: number) => void,
) {
    if (r <= 0) {
        plot(cx, cy);
        return;
    }
    let x = r;
    let y = 0;
    let d = 1 - r;
    function hline(x0: number, x1: number, yy: number) {
        for (let i = x0; i <= x1; i++) plot(i, yy);
    }
    while (x >= y) {
        hline(cx - x, cx + x, cy + y);
        hline(cx - x, cx + x, cy - y);
        hline(cx - y, cx + y, cy + x);
        hline(cx - y, cx + y, cy - x);
        y++;
        if (d <= 0) {
            d += 2 * y + 1;
        } else {
            x--;
            d += 2 * (y - x) + 1;
        }
    }
}

// Get the effective canvas dimensions in pixels (multi-tile aware)
function canvasTileSize() {
    return { tw: st.sprSizeW * tileW(), th: st.sprSizeH * tileH() };
}

// Get base pixel coords in sheet for the current selection
function selBase(sheetCols: number) {
    const selCol = st.sprSel % sheetCols;
    const selRow = Math.floor(st.sprSel / sheetCols);
    return { x: selCol * tileW(), y: selRow * tileH() };
}

// ─── The sprite chosen ───────────────────────────────────────────────────────

/** Forget the selection and the shapes begun on the canvas, which is to show something else. */
function clearMarks(): void {
    st.sprSelRect = null;
    clearAnchors();
}

/** Forget the shape or the selection being dragged out. */
function clearAnchors(): void {
    st.sprSelAnchor = null;
    st.sprRectAnchor = null;
    st.sprLineAnchor = null;
    st.sprCircAnchor = null;
}

/** End the press on the canvas with nothing more drawn: a prompt or another tab has the mouse. */
function dropPress(): void {
    hold = null;
    late = null;
    clearAnchors();
}

/** Put the sprites down as another tab is shown. */
export function leaveSprites(): void {
    settleSprites();
    dropPress();
}

/** Choose the block of sprites at `index`, kept on the sheet, and show it there. */
function chooseSprite(index: number): void {
    const next = fitBlock(index, blocks());
    if (next !== st.sprSel) {
        settleSprites();
        clearMarks();
        st.sprSel = next;
    }
    showSelected(spriteShell());
}

/** Choose how many tiles a block is across and down. */
function setBlock(w: number, h: number): void {
    const wide = clamp(w, 1, Math.max(1, stripCols()));
    const tall = clamp(h, 1, Math.max(1, stripRows()));
    if (wide === st.sprSizeW && tall === st.sprSizeH) return;
    settleSprites();
    clearMarks();
    st.sprSizeW = wide;
    st.sprSizeH = tall;
    st.sprSel = fitBlock(st.sprSel, blocks());
    fitAnim();
    // The canvas fits the new block
    st.sprZoom = 0;
    st.sprPanX = 0;
    st.sprPanY = 0;
    showSelected(spriteShell());
}

/** Show the block of `w` by `h` sprites from `index` on, as far as a block goes, for the map tab. */
export function showSprite(index: number, w: number, h: number): void {
    setBlock(Math.min(w, BLOCK_MAX), Math.min(h, BLOCK_MAX));
    chooseSprite(index);
}

/** Keep what is chosen on the sheet, which may have been loaded again smaller. */
function fitToSheet(): void {
    setBlock(st.sprSizeW, st.sprSizeH);
    if (fitBlock(st.sprSel, blocks()) !== st.sprSel) chooseSprite(st.sprSel);
    fitAnim();
}

/** Where the sprite tab has scrolled the sheet to, read from and written back to the state. */
function stripScroll(): StripScroll {
    return { x: st.sprScrollX, y: st.sprScrollY };
}

function keepStripScroll(scroll: StripScroll): void {
    st.sprScrollX = scroll.x;
    st.sprScrollY = scroll.y;
}

/**
 * Take the mouse for the sheet of a layout, scrolled to `scroll`: a
 * click chooses the sprite under it, or the multi-tile block it lies in.
 * True when a sprite was chosen.
 */
function pickFromStrip(shell: Shell, scroll: StripScroll): boolean {
    const sheet = updateStrip('sprGrid', shell, scroll);
    if (!sheet.press.pressed || !sheet.cell) return false;
    // Snap the sprite to the top-left of its multi-tile block on the sheet
    const cols = stripCols();
    const gx = Math.max(0, Math.min(sheet.cell.col, cols - st.sprSizeW));
    const gy = Math.max(0, Math.min(sheet.cell.row, stripRows() - st.sprSizeH));
    const idx = (gy - (gy % st.sprSizeH)) * cols + (gx - (gx % st.sprSizeW));
    if (idx !== st.sprSel) {
        settleSprites();
        clearMarks();
        st.sprSel = idx;
    }
    return true;
}

/** Scroll the sheet to show the sprite chosen. */
function showSelected(shell: Shell): void {
    const scroll = stripScroll();
    showInStrip(shell, scroll, st.sprSel, st.sprSizeW, st.sprSizeH);
    keepStripScroll(scroll);
}

// ─── Shared layout computation ───────────────────────────────────────────────

function computeLayout() {
    const { canvas } = spriteShell();
    const sw = gfx.sheetW();
    const sh = gfx.sheetH();
    const sheetCols = Math.floor(sw / tileW());
    const sheetRows = Math.floor(sh / tileH());
    const sprCount = sheetCols * sheetRows;
    const { tw: cw, th: ch } = canvasTileSize();

    // The sprite fits, and is centred in, the canvas
    const autoZoom = Math.max(1, Math.floor(Math.min((canvas.w - 2) / cw, (canvas.h - 2) / ch)));
    const zoom = st.sprZoom > 0 ? st.sprZoom : autoZoom;
    const canvasPixW = zoom * cw;
    const canvasPixH = zoom * ch;
    const canvasOx = canvas.x + Math.floor((canvas.w - canvasPixW) / 2) + st.sprPanX;
    const canvasOy = canvas.y + Math.floor((canvas.h - canvasPixH) / 2) + st.sprPanY;

    return {
        sw,
        sh,
        sheetCols,
        sheetRows,
        sprCount,
        cw,
        ch,
        autoZoom,
        zoom,
        canvasPixW,
        canvasPixH,
        canvasOx,
        canvasOy,
    };
}

/** Zoom the canvas by `by` steps, with what is at `pivotX`, `pivotY` of it staying there. */
function zoomCanvas(by: number, pivotX: number, pivotY: number): void {
    const { zoom, autoZoom, canvasOx, canvasOy } = computeLayout();
    // A panel dragged up changes the limits: a zoom past them stays until it is changed
    const least = Math.min(zoom, Math.max(1, Math.floor(autoZoom / 4)));
    const next = clamp(zoom + by, least, Math.max(zoom, autoZoom * 4));
    if (next === zoom) return;
    const { tw, th } = canvasTileSize();
    const atX = (pivotX - canvasOx) / zoom;
    const atY = (pivotY - canvasOy) / zoom;
    // The canvas stays centred, so that half of what it grows goes to each side
    st.sprPanX = Math.round(st.sprPanX + (atX - tw / 2) * (zoom - next));
    st.sprPanY = Math.round(st.sprPanY + (atY - th / 2) * (zoom - next));
    st.sprZoom = next;
}

// ─── The mouse on the canvas ─────────────────────────────────────────────────

/** The press on the canvas that goes on: the button it began with, and whether it picks colours. */
let hold: { right: boolean; pick: boolean } | null = null;

/** The button that went down as the other came up: its press begins a frame later. */
let late: { right: boolean } | null = null;

/** The colour that the press draws in. */
let ink = 0;

/**
 * The left or the right button on the canvas. The one that went down first
 * has it until it comes up, and the other does nothing. With Alt the press
 * picks colours up. `held` and `pressed` are of a press that draws.
 */
function canvasPress(canvas: DithrRect): { held: boolean; pressed: boolean } {
    const left = ui.press('sprCanvas', canvas);
    const right = ui.press('sprCanvas', canvas, mouse.RIGHT);
    const pick = key.btn(key.LALT) || key.btn(key.RALT);
    let pressed = false;

    if (hold && !(hold.right ? right : left).held) {
        // It came up: the tools have this frame to end what they were drawing in its colour
        hold = null;
        late = left.pressed || right.pressed ? { right: !left.pressed } : null;
        return { held: false, pressed: false };
    }
    if (!hold) {
        const first = left.pressed || right.pressed ? { right: !left.pressed } : late;
        late = null;
        if (first && (first.right ? right : left).held) {
            hold = { right: first.right, pick };
            pressed = !pick;
            ink = hold.right ? st.sprColR : st.sprCol;
        }
    }
    // The palette may have shrunk on disk since
    ink = Math.min(ink, dev.paletteSize() - 1);
    return { held: hold !== null && !hold.pick, pressed };
}

// ─── Per-tool handlers ───────────────────────────────────────────────────────

function handlePenEraser(mBtn: boolean, symSet: (x: number, y: number, col: number) => void) {
    if ((st.sprTool === TOOL_PEN || st.sprTool === TOOL_ERA) && mBtn && st.sprHoverX >= 0) {
        const newCol = st.sprTool === TOOL_PEN ? ink : 0;
        if (
            st.sprLastPenX >= 0 &&
            (st.sprLastPenX !== st.sprHoverX || st.sprLastPenY !== st.sprHoverY)
        ) {
            bresenhamLine(st.sprLastPenX, st.sprLastPenY, st.sprHoverX, st.sprHoverY, (px, py) => {
                symSet(px, py, newCol);
            });
        } else {
            symSet(st.sprHoverX, st.sprHoverY, newCol);
        }
        st.sprLastPenX = st.sprHoverX;
        st.sprLastPenY = st.sprHoverY;
    }
    if (!mBtn) {
        st.sprLastPenX = -1;
        st.sprLastPenY = -1;
    }
}

function dedupPendingStroke(mBtn: boolean) {
    if (!mBtn && sprHist.pending.length > 0) {
        const seen: Record<string, number> = {};
        const deduped: SpriteOp[] = [];
        for (let i = sprHist.pending.length - 1; i >= 0; i--) {
            const op = sprHist.pending[i];
            const k = `${op.x},${op.y}`;
            if (seen[k] === undefined) {
                seen[k] = deduped.length;
                deduped.push(op);
            } else {
                deduped[seen[k]].prev = op.prev;
            }
        }
        deduped.reverse();
        sprHist.pending = [];
        for (let i = 0; i < deduped.length; i++) {
            if (deduped[i].prev !== deduped[i].next) sprHist.pending.push(deduped[i]);
        }
    }
}

function handleFill(mPress: boolean, base: { x: number; y: number }, cw: number, ch: number) {
    if (st.sprTool === TOOL_FILL && mPress && st.sprHoverX >= 0) {
        const target = gfx.sget(base.x + st.sprHoverX, base.y + st.sprHoverY);
        if (target !== ink) {
            floodFill(base.x, base.y, cw, ch, st.sprHoverX, st.sprHoverY, target, ink);
            sprCommit();
        }
    }
}

function handleRect(
    mBtn: boolean,
    mPress: boolean,
    symSet: (x: number, y: number, col: number) => void,
) {
    if (st.sprTool !== TOOL_RECT) return;
    if (mPress && st.sprHoverX >= 0) {
        st.sprRectAnchor = { x: st.sprHoverX, y: st.sprHoverY };
    }
    if (!mBtn && st.sprRectAnchor) {
        if (st.sprHoverX >= 0) {
            plotRect(
                st.sprRectAnchor.x,
                st.sprRectAnchor.y,
                st.sprHoverX,
                st.sprHoverY,
                ink,
                st.sprFilled,
                symSet,
            );
            sprCommit();
        } else {
            status('Shape cancelled', 1);
        }
        st.sprRectAnchor = null;
    }
}

function handleLine(
    mBtn: boolean,
    mPress: boolean,
    cw: number,
    ch: number,
    symSet: (x: number, y: number, col: number) => void,
) {
    if (st.sprTool !== TOOL_LINE) return;
    if (mPress && st.sprHoverX >= 0) {
        st.sprLineAnchor = { x: st.sprHoverX, y: st.sprHoverY };
    }
    if (!mBtn && st.sprLineAnchor) {
        if (st.sprHoverX >= 0) {
            bresenhamLine(
                st.sprLineAnchor.x,
                st.sprLineAnchor.y,
                st.sprHoverX,
                st.sprHoverY,
                (px, py) => {
                    if (px >= 0 && px < cw && py >= 0 && py < ch) {
                        symSet(px, py, ink);
                    }
                },
            );
            sprCommit();
        } else {
            status('Shape cancelled', 1);
        }
        st.sprLineAnchor = null;
    }
}

function handleCircle(
    mBtn: boolean,
    mPress: boolean,
    cw: number,
    ch: number,
    symSet: (x: number, y: number, col: number) => void,
) {
    if (st.sprTool !== TOOL_CIRC) return;
    if (mPress && st.sprHoverX >= 0) {
        st.sprCircAnchor = { x: st.sprHoverX, y: st.sprHoverY };
    }
    if (!mBtn && st.sprCircAnchor) {
        if (st.sprHoverX >= 0) {
            const cdx = st.sprHoverX - st.sprCircAnchor.x;
            const cdy = st.sprHoverY - st.sprCircAnchor.y;
            const r = Math.round(Math.sqrt(cdx * cdx + cdy * cdy));
            const circFn = st.sprFilled ? midpointCircleFill : midpointCircle;
            circFn(st.sprCircAnchor.x, st.sprCircAnchor.y, r, (px, py) => {
                if (px >= 0 && px < cw && py >= 0 && py < ch) {
                    symSet(px, py, ink);
                }
            });
            sprCommit();
        } else {
            status('Shape cancelled', 1);
        }
        st.sprCircAnchor = null;
    }
}

function handleSelection(
    mBtn: boolean,
    mPress: boolean,
    base: { x: number; y: number },
    cw: number,
    ch: number,
) {
    if (st.sprTool !== TOOL_SEL) return;
    if (mPress && st.sprHoverX >= 0) {
        if (st.sprSelFloat) {
            const fx = st.sprHoverX - st.sprSelFloat.x;
            const fy = st.sprHoverY - st.sprSelFloat.y;
            if (fx >= 0 && fx < st.sprSelFloat.w && fy >= 0 && fy < st.sprSelFloat.h) {
                st.sprSelDrag = {
                    ox: st.sprHoverX - st.sprSelFloat.x,
                    oy: st.sprHoverY - st.sprSelFloat.y,
                };
            } else {
                stampFloat(base, cw, ch);
                st.sprSelRect = null;
                st.sprSelFloat = null;
                st.sprSelAnchor = { x: st.sprHoverX, y: st.sprHoverY };
            }
        } else if (st.sprSelRect) {
            const sr = st.sprSelRect;
            if (
                st.sprHoverX >= sr.x0 &&
                st.sprHoverX <= sr.x1 &&
                st.sprHoverY >= sr.y0 &&
                st.sprHoverY <= sr.y1
            ) {
                liftSelection(base, sr, cw, ch);
                st.sprSelDrag = { ox: st.sprHoverX - sr.x0, oy: st.sprHoverY - sr.y0 };
            } else {
                st.sprSelRect = null;
                st.sprSelAnchor = { x: st.sprHoverX, y: st.sprHoverY };
            }
        } else {
            st.sprSelAnchor = { x: st.sprHoverX, y: st.sprHoverY };
        }
    }
    if (mBtn && st.sprSelFloat && st.sprSelDrag && st.sprHoverX >= 0) {
        st.sprSelFloat.x = st.sprHoverX - st.sprSelDrag.ox;
        st.sprSelFloat.y = st.sprHoverY - st.sprSelDrag.oy;
    }
    if (!mBtn && st.sprSelAnchor && !st.sprSelFloat) {
        if (st.sprHoverX >= 0) {
            const rx0 = Math.min(st.sprSelAnchor.x, st.sprHoverX);
            const ry0 = Math.min(st.sprSelAnchor.y, st.sprHoverY);
            const rx1 = Math.max(st.sprSelAnchor.x, st.sprHoverX);
            const ry1 = Math.max(st.sprSelAnchor.y, st.sprHoverY);
            if (rx1 >= rx0 || ry1 >= ry0) {
                st.sprSelRect = { x0: rx0, y0: ry0, x1: rx1, y1: ry1 };
            }
        }
        st.sprSelAnchor = null;
    }
    if (!mBtn) st.sprSelDrag = null;
}

/**
 * Save the sprite sheet in its own format, hex or PNG. quiet: say so only if
 * it fails, as autosave does. path: write a copy there instead.
 */
export function saveSheetToDisk(quiet = false, path = files.sheet): boolean {
    if (refuseSave(path)) return false;
    const ok = sheetIsHex() ? writeText(path, gfx.sheetData()) : gfx.exportPNG(path);
    if (ok && path === files.sheet) st.sprDirty = false;
    if (!quiet || !ok) status(ok ? 'Sprites saved' : `Could not save ${path}`);
    return ok;
}

/** Save the sprite flags; as saveSheetToDisk. */
export function saveFlagsToDisk(quiet = false, path = files.flags): boolean {
    if (refuseSave(path)) return false;
    const ok = writeText(path, gfx.flagsData());
    if (ok && path === files.flags) st.flagsDirty = false;
    if (!quiet || !ok) status(ok ? 'Flags saved' : `Could not save ${path}`);
    return ok;
}

/** Save the sprite sheet and its flags. */
export function saveSpritesToDisk(quiet = false) {
    settleSprites();
    const ok = saveSheetToDisk(true) && saveFlagsToDisk(true);
    if (!quiet || !ok) status(ok ? 'Sprites saved' : 'Sprite save failed');
}

// ─── Palette editing ─────────────────────────────────────────────────────────
//
// PALETTE's buttons: one types a new value for the colour chosen, one adds a
// colour, and its menu removes this one, asking which takes its place.

/** Add a copy of the current colour to the palette, and open it to edit at once. */
function addColourCopy() {
    if (dev.paletteSize() >= MAX_COLORS) {
        status(`A palette holds ${MAX_COLORS} colours at most`);
        return;
    }
    const added = addColor(dev.palette()[st.sprCol] ?? 0);
    if (added < 0) {
        status('Could not add a colour');
        return;
    }
    st.sprCol = added;
    // The palette may lay out anew for one more colour: it scrolls to it after that
    revealColour = true;
    openColorEdit();
}

/** Give each button the other's colour. */
function swapColours(): void {
    [st.sprCol, st.sprColR] = [st.sprColR, st.sprCol];
    revealColour = true;
}

/** Type a new RGB value for the current colour. */
function openColorEdit() {
    st.sprPalEdit = true;
    st.sprPalEditTxt = colorHex(dev.palette()[st.sprCol] ?? 0);
}

/** Ask which colour replaces the current colour, before removing it. */
function openColorRemove() {
    if (st.sprCol <= 0 || st.sprCol >= dev.paletteSize()) return;
    st.sprPalRemove = { index: st.sprCol, replacement: st.sprCol - 1 };
}

/** Remove the colour asked about, renumbering what the editor holds as the sheet was. */
function confirmColorRemove() {
    const rm = st.sprPalRemove;
    st.sprPalRemove = null;
    if (!rm) return;
    const { index, replacement } = rm;
    if (!removeColor(index, replacement)) {
        status(`Could not remove colour ${index}`);
        return;
    }
    const map = (col: number) => renumber(col, index, replacement);
    for (const stroke of [...sprHist.undoStack, ...sprHist.redoStack, sprHist.pending]) {
        for (const op of stroke) {
            if (op.flag !== undefined) continue;
            op.prev = map(op.prev);
            op.next = map(op.next);
        }
    }
    if (liftSource) liftSource.pixels = liftSource.pixels.map(map);
    if (st.sprClipboard) st.sprClipboard.pixels = st.sprClipboard.pixels.map(map);
    if (st.sprSelFloat) st.sprSelFloat.pixels = st.sprSelFloat.pixels.map(map);
    st.sprCol = map(st.sprCol);
    st.sprColR = map(st.sprColR);
    status(`Removed colour ${index}`);
}

/** The colour edit prompt: Enter sets the colour, Escape cancels. */
function updateColorEdit() {
    const field = promptField('sprPalEdit', st.sprPalEditTxt, { allow: HEX_DIGITS, max: 6 });
    st.sprPalEditTxt = field.text;
    if (field.submitted) {
        const rgb = parseColor(st.sprPalEditTxt);
        if (rgb === null) {
            status('A colour is six hex digits: rrggbb');
            return;
        }
        if (!setColor(st.sprCol, rgb)) status(`Could not change colour ${st.sprCol}`);
        st.sprPalEdit = false;
    }
    if (field.cancelled) st.sprPalEdit = false;
}

/** The remove question: a palette click picks the replacement; Enter removes, Escape cancels. */
function updateColorRemove(shell: Shell) {
    const rm = st.sprPalRemove!;
    const size = dev.paletteSize();
    // The palette changed on disk under the question
    if (rm.index >= size || rm.replacement >= size) {
        st.sprPalRemove = null;
        return;
    }
    const picked = swatchAt(shell);
    if (ui.press('sprPal', paletteView(shell).pal).pressed && picked !== null) {
        if (picked !== rm.index) rm.replacement = picked;
    }
    scrollPalette(shell);
    if (key.btnp(key.ESCAPE)) st.sprPalRemove = null;
    else if (key.btnp(key.ENTER)) confirmColorRemove();
}

/** Which colour numbers change when colour idx of size is removed. */
function renumberNote(idx: number, size: number): string {
    const last = size - 1;
    if (idx >= last) return 'No other colour changes number.';
    if (idx + 1 === last) return `Colour ${last} becomes ${last - 1}.`;
    return `Colours ${idx + 1}-${last} become ${idx}-${last - 1}.`;
}

/** The remove question, centred on the canvas. */
function drawColorRemove(canvas: DithrRect, covered: boolean) {
    const rm = st.sprPalRemove;
    if (!rm) return;
    const lines = [
        `Remove colour ${rm.index}`,
        `Its pixels become colour ${rm.replacement}:`,
        'click a colour in the palette to change it.',
        renumberNote(rm.index, dev.paletteSize()),
        'Code that uses colour numbers is not changed.',
    ];
    const w = 48 * CW;
    const h = (lines.length + 2) * (CH + 2) + 6;
    const box = ui.rect(
        canvas.x + Math.floor((canvas.w - w) / 2),
        canvas.y + Math.floor((canvas.h - h) / 2),
        w,
        h,
    );
    fillRect(box, FOOTBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    const tx = box.x + CW + 2;
    let ty = box.y + 4;
    for (let i = 0; i < lines.length; i++) {
        gfx.print(lines[i], tx, ty, i === 0 || i === 3 ? FG : UI_LIGHT_GREY);
        if (i === 1) {
            // The replacement colour, as the project's palette shows it
            const sx = tx + lines[i].length * CW + 2;
            gfx.rect(sx - 1, ty - 1, sx + CH - 1, ty + CH - 1, FG);
            beginContent({ x: sx, y: ty, w: CH - 1, h: CH - 1 }, rm.replacement);
            endContent();
        }
        ty += CH + 2;
    }

    // Two buttons along the bottom
    const removeText = ' Enter: remove ';
    const cancelText = ' Esc: cancel ';
    const by = box.y + box.h - CH - 4;
    const removeRect = ui.rect(tx, by - 1, removeText.length * CW, CH + 1);
    const cancelW = cancelText.length * CW;
    const cancelRect = ui.rect(box.x + box.w - CW - 2 - cancelW, by - 1, cancelW, CH + 1);
    // What lies over the tab has the mouse
    if (covered) {
        gfx.print(removeText, removeRect.x, by, FG);
        gfx.print(cancelText, cancelRect.x, by, FG);
        return;
    }
    const removeBtn = ui.press('sprPalRemoveOk', removeRect);
    const cancelBtn = ui.press('sprPalRemoveCancel', cancelRect);
    if (removeBtn.hover) fillRect(removeRect, TABHOV);
    if (cancelBtn.hover) fillRect(cancelRect, TABHOV);
    gfx.print(removeText, removeRect.x, by, FG);
    gfx.print(cancelText, cancelRect.x, by, FG);
    if (removeBtn.pressed) confirmColorRemove();
    else if (cancelBtn.pressed) st.sprPalRemove = null;
}

// ─── Update ──────────────────────────────────────────────────────────────────

export function updateSpriteEditor(dt: number) {
    const shell = spriteShell();
    const { canvas } = shell;
    const { pal } = paletteView(shell);
    const ctrl = modKey();
    // While a number is typed into a pane, or its menu is open, the keys are its
    // own, and the press that ends it neither paints nor chooses a sprite
    const menuOpen = kit.overlayOpen();
    const busy = kit.typing() || menuOpen;
    const tapped = (code: number) => !busy && key.btnp(code);
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    fitToSheet();
    stepAnim(dt);

    const mx = mouse.x();
    const my = mouse.y();
    const wheel = mouse.wheel();

    const sw = gfx.sheetW();
    const sh = gfx.sheetH();
    if (sw === 0 || sh === 0) return; // no spritesheet loaded
    if (sw < tileW() || sh < tileH()) return; // not one sprite on it

    // ── The sheet view (Tab): the strip alone; a sprite chosen there closes it ──
    // It is asked before the panels under it, so that its presses are its own
    if (tapped(key.TAB) && !ctrl && !st.sprGoto && !st.sprPalEdit && !st.sprPalRemove) {
        if (sheetViewOpen()) {
            closeSheetView();
        } else {
            // The pointer may be hidden over the canvas
            if (st.sprHoverX >= 0) mouse.show();
            st.sprHoverX = -1;
            st.sprHoverY = -1;
            openSheetView(st.sprSel, st.sprSizeW, st.sprSizeH);
        }
    }
    if (sheetViewOpen()) {
        if (tapped(key.ESCAPE)) {
            closeSheetView();
        } else if (pickFromStrip(sheetViewShell(), viewScroll)) {
            closeSheetView();
            showSelected(spriteShell());
        }
        hint('Click: choose  Tab or Esc: close');
        return;
    }

    const palSize = dev.paletteSize();
    if (st.sprCol >= palSize) {
        // The palette shrank on disk: a prompt open for the colour no longer applies
        st.sprCol = palSize - 1;
        st.sprPalEdit = false;
    }
    if (st.sprColR >= palSize) st.sprColR = 0;

    // A press belongs to the panel it starts on: a stroke keeps going when the
    // pointer leaves the canvas, and a drag from another panel does not paint.
    // Neither is a press on the remove question, which lies on the canvas
    const asking = st.sprGoto || st.sprPalEdit || st.sprPalRemove !== null;
    if (busy || asking) dropPress();
    const draw = busy || asking ? null : canvasPress(canvas);
    const mBtn = draw !== null && draw.held;
    const mPress = draw !== null && draw.pressed;

    let sheetCols = Math.floor(sw / tileW());
    const sprCount = sheetCols * Math.floor(sh / tileH());

    // ── Sprite goto input (N to open, Enter to confirm, Escape to cancel) ──
    if (st.sprGoto) {
        const field = promptField('sprGoto', st.sprGotoTxt, { allow: DIGITS });

        st.sprGotoTxt = field.text;
        if (field.submitted) {
            const n = parseInt(st.sprGotoTxt, 10);
            if (n >= 0 && n < sprCount) {
                chooseSprite(n);
            }
            st.sprGoto = false;
            st.sprGotoTxt = '';
        }
        if (field.cancelled) {
            st.sprGoto = false;
            st.sprGotoTxt = '';
        }
        return; // block all other sprite editor input while goto is active
    }

    // ── Palette editing: a colour's prompt or the remove question takes all input ──
    if (revealColour) {
        revealColour = false;
        showColour(shell, st.sprCol);
    }
    if (st.sprPalEdit) {
        updateColorEdit();
        return;
    }
    if (st.sprPalRemove) {
        updateColorRemove(shell);
        return;
    }
    if (tapped(key.N) && !ctrl && !shift) {
        st.sprGoto = true;
        st.sprGotoTxt = '';
    }

    // ── Zoom: the wheel over the canvas, at the pointer; - and =, at its middle ──
    const inCanvas = inRect(canvas, mx, my);
    if (inCanvas && wheel !== 0 && !st.sprPanning && !busy) zoomCanvas(wheel, mx, my);
    if (!ctrl && !shift) {
        const midX = canvas.x + canvas.w / 2;
        const midY = canvas.y + canvas.h / 2;
        if (tapped(key.MINUS)) zoomCanvas(-1, midX, midY);
        if (tapped(key.EQUALS)) zoomCanvas(1, midX, midY);
    }

    // ── Middle-click pan ──
    if (ui.press('sprCanvas', canvas, mouse.MIDDLE).held) {
        if (!st.sprPanning) st.sprPanning = true;
        st.sprPanX += mouse.dx();
        st.sprPanY += mouse.dy();
    } else {
        st.sprPanning = false;
    }

    // ── Reset view (HOME key) ──
    if (tapped(key.HOME) && !ctrl) {
        st.sprZoom = 0;
        st.sprPanX = 0;
        st.sprPanY = 0;
    }

    const lay = computeLayout();
    sheetCols = lay.sheetCols;
    const { cw, ch, zoom, canvasPixW, canvasPixH, canvasOx, canvasOy } = lay;

    // ── Sheet strip: scroll, zoom, click to select a sprite ──
    const scroll = stripScroll();
    if (!busy) pickFromStrip(shell, scroll);
    keepStripScroll(scroll);

    const base = selBase(sheetCols);

    // Track hover pixel and toggle system cursor
    const wasHovering = st.sprHoverX >= 0;
    st.sprHoverX = -1;
    st.sprHoverY = -1;
    // ── Hints: what the pointer can do where it is ──
    hintOver(pal, 'Click: the colour on L  Right-click: on R');
    hintOver(shell.strip, `Click: choose  ${MOD_NAME}+wheel: zoom  Tab: whole sheet`);

    const pixel =
        busy || !inCanvas
            ? null
            : ui.cell(ui.rect(canvasOx, canvasOy, canvasPixW, canvasPixH), zoom);
    if (pixel) {
        st.sprHoverX = pixel.col;
        st.sprHoverY = pixel.row;
        if (!wasHovering) mouse.hide();
        hint('Alt+click: pick colour  Wheel: zoom  Middle-drag: pan');
    } else if (wasHovering) {
        mouse.show();
    }

    // ── Symmetry-aware pixel setter ──
    function symSet(px: number, py: number, col: number) {
        const coords = [[px, py]];
        if (st.sprMirrorX) coords.push([cw - 1 - px, py]);
        if (st.sprMirrorY) coords.push([px, ch - 1 - py]);
        if (st.sprMirrorX && st.sprMirrorY) coords.push([cw - 1 - px, ch - 1 - py]);
        for (let i = 0; i < coords.length; i++) {
            const cx2 = coords[i][0];
            const cy2 = coords[i][1];
            if (cx2 >= 0 && cx2 < cw && cy2 >= 0 && cy2 < ch) {
                if (!ditherCheck(cx2, cy2)) continue;
                const sx = base.x + cx2;
                const sy = base.y + cy2;
                const prev = gfx.sget(sx, sy);
                if (prev !== col) {
                    record(sprHist, { x: sx, y: sy, prev, next: col });
                    gfx.sset(sx, sy, col);
                }
            }
        }
    }

    // ── Tool dispatch; the select tool is the left button's ──
    handlePenEraser(mBtn, symSet);
    dedupPendingStroke(mBtn);
    handleFill(mPress, base, cw, ch);
    handleRect(mBtn, mPress, symSet);
    handleLine(mBtn, mPress, cw, ch, symSet);
    handleCircle(mBtn, mPress, cw, ch, symSet);
    const selects = hold === null || !hold.right;
    handleSelection(mBtn && selects, mPress && selects, base, cw, ch);

    // Clear selection when switching away from sel tool
    if (st.sprTool !== TOOL_SEL && (st.sprSelRect || st.sprSelFloat)) {
        if (st.sprSelFloat) stampFloat(base, cw, ch);
        st.sprSelRect = null;
        st.sprSelFloat = null;
    }

    // Escape cancels in-progress shape drags and pending strokes
    if (tapped(key.ESCAPE)) {
        clearAnchors();
        if (st.sprSelFloat) {
            stampFloat(base, cw, ch);
            st.sprSelFloat = null;
        }
        st.sprSelRect = null;
        // The stroke in progress is undone, not kept without a way back
        revertStroke();
    }

    // Commit stroke on mouse release; the game sees a stroke as it is drawn
    if (!mBtn && sprHist.pending.length > 0) {
        sprCommit();
    } else if (sprHist.pending.length > 0) {
        pushAsset('sheet');
    }

    // Undo (Ctrl+Z)
    const wantUndo = (ctrl && tapped(key.Z) && !shift) || command('undo');
    const wantRedo = (ctrl && (tapped(key.Y) || (shift && tapped(key.Z)))) || command('redo');
    if (wantUndo && st.sprSelFloat) {
        cancelFloat();
    } else if (wantUndo) {
        // With nothing to undo the project is as it was: it is not saved again
        if (undo(sprHist, revertOp)) pushEdited();
    }

    // Redo (Ctrl+Y or Ctrl+Shift+Z)
    if (wantRedo && st.sprSelFloat) {
        cancelFloat();
    } else if (wantRedo && redo(sprHist, revertOp)) {
        pushEdited();
    }

    // Save sprite sheet to disk (Ctrl+S)
    if ((ctrl && key.btnp(key.S)) || command('save')) {
        saveSpritesToDisk();
    }

    // Export sprite sheet as PNG (Ctrl+Shift+E)
    if (ctrl && shift && tapped(key.E) && !refuseSave('spritesheet.png')) {
        const ok = gfx.exportPNG('spritesheet.png');
        status(ok ? 'Exported spritesheet.png' : 'Export failed');
    }

    // ── Palette: a press chooses its button's colour, the wheel scrolls ──
    const picked = swatchAt(shell);
    if (!menuOpen) {
        const left = ui.press('sprPal', pal).pressed;
        const right = ui.press('sprPal', pal, mouse.RIGHT).pressed;
        if (left && picked !== null) st.sprCol = picked;
        if (right && picked !== null) st.sprColR = picked;
    }
    if (!menuOpen) scrollPalette(shell);

    // ── Tool switch (keyboard) ──
    if (tapped(key.B)) st.sprTool = TOOL_PEN;
    if (tapped(key.E)) st.sprTool = TOOL_ERA;
    if (tapped(key.F) && !ctrl) st.sprTool = TOOL_FILL;
    if (tapped(key.R) && !ctrl && !shift) st.sprTool = TOOL_RECT;
    if (tapped(key.L) && !ctrl) st.sprTool = TOOL_LINE;
    if (tapped(key.O) && !ctrl) st.sprTool = TOOL_CIRC;
    if (tapped(key.S) && !ctrl) st.sprTool = TOOL_SEL;

    // Its switches: G filled shapes, D the dither pattern, Shift+X and Shift+Y mirrors
    if (tapped(key.G) && !ctrl && !shift) pressRail('filled');
    if (tapped(key.D) && !ctrl && !shift) pressRail('dither');
    if (shift && !ctrl && tapped(key.X)) pressRail('mirrorX');
    if (shift && !ctrl && tapped(key.Y)) pressRail('mirrorY');

    // ── Palette number shortcuts (1-9 → col 1-9, 0 → col 0) ──
    const numKeys = [
        key.NUM0,
        key.NUM1,
        key.NUM2,
        key.NUM3,
        key.NUM4,
        key.NUM5,
        key.NUM6,
        key.NUM7,
        key.NUM8,
        key.NUM9,
    ];
    if (!ctrl && !shift) {
        for (let i = 0; i < 10; i++) {
            if (tapped(numKeys[i]) && i < palSize) {
                st.sprCol = i;
                break;
            }
        }
    }

    // The colour before and after, with , and .; X swaps the colours of the two buttons
    if (!ctrl && !shift) {
        if (tapped(key.COMMA)) {
            st.sprCol = (st.sprCol + palSize - 1) % palSize;
            showColour(shell, st.sprCol);
        }
        if (tapped(key.PERIOD)) {
            st.sprCol = (st.sprCol + 1) % palSize;
            showColour(shell, st.sprCol);
        }
        if (tapped(key.X)) swapColours();
    }

    // Alt and a press pick a colour up from the canvas, for the button pressed
    if (hold && hold.pick && st.sprHoverX >= 0) {
        const under = gfx.sget(base.x + st.sprHoverX, base.y + st.sprHoverY);
        if (hold.right) st.sprColR = under;
        else st.sprCol = under;
        showColour(shell, under);
    }

    // ── Sprite navigation: the arrow keys go a block along, or a row of blocks ──
    if (!ctrl && !shift) {
        const sheet = blocks();
        if (tapped(key.LEFT)) chooseSprite(prevBlock(st.sprSel, sheet));
        if (tapped(key.RIGHT)) chooseSprite(nextBlock(st.sprSel, sheet));
        if (tapped(key.UP)) chooseSprite(rowsOn(st.sprSel, -1, sheet));
        if (tapped(key.DOWN)) chooseSprite(rowsOn(st.sprSel, 1, sheet));
    }

    // ── The next size of block (M key) ──
    if (tapped(key.M) && !ctrl) {
        const cur = SIZE_PRESETS.findIndex(([w, h]) => w === st.sprSizeW && h === st.sprSizeH);
        const [w, h] = SIZE_PRESETS[(cur + 1) % SIZE_PRESETS.length];
        setBlock(w, h);
    }

    // ── Transforms (Shift+H: flip H, Shift+V: flip V, Shift+R: rotate 90°) ──
    if (shift && !ctrl && tapped(key.H)) turnSprite('flipH');
    if (shift && !ctrl && tapped(key.V)) turnSprite('flipV');
    if (shift && !ctrl && tapped(key.R)) turnSprite('rotate');

    // ── Shift/nudge pixels (Shift+Arrow) ──
    if (shift && !ctrl) {
        if (tapped(key.LEFT)) nudgePixels(base, cw, ch, -1, 0);
        if (tapped(key.RIGHT)) nudgePixels(base, cw, ch, 1, 0);
        if (tapped(key.UP)) nudgePixels(base, cw, ch, 0, -1);
        if (tapped(key.DOWN)) nudgePixels(base, cw, ch, 0, 1);
    }

    // ── Clear sprite (Delete) ──
    if (tapped(key.DELETE) && !ctrl) {
        clearSprite(base, cw, ch);
    }

    // ── Copy sprite (Ctrl+C) ──
    if (ctrl && tapped(key.C)) {
        copySprite(base, cw, ch);
    }

    // ── Paste sprite (Ctrl+V) ──
    if (ctrl && tapped(key.V)) {
        pasteSprite(base, cw, ch);
    }

    // ── Animation: Space plays and stops, as P does, A sets its first frame, Shift+A its last ──
    if ((tapped(key.SPACE) || tapped(key.P)) && !ctrl && !shift) toggleAnim();
    if (tapped(key.A) && !ctrl && !st.sprAnimPlay) setAnimEnd(shift);
    // Its frames a second, with [ and ]
    if (tapped(key.LBRACKET) && !ctrl) st.sprAnimFps = Math.max(1, st.sprAnimFps - 1);
    if (tapped(key.RBRACKET) && !ctrl) st.sprAnimFps = Math.min(60, st.sprAnimFps + 1);
}

// ── Flood fill helper ──
function floodFill(
    baseX: number,
    baseY: number,
    tileW: number,
    tileH: number,
    startX: number,
    startY: number,
    target: number,
    fill: number,
) {
    const stack = [startX + startY * tileW];
    const visited = new Uint8Array(tileW * tileH);
    while (stack.length > 0) {
        const idx = stack.pop();
        if (visited[idx]) continue;
        visited[idx] = 1;
        const px = idx % tileW;
        const py = Math.floor(idx / tileW);
        const sx = baseX + px;
        const sy = baseY + py;
        if (gfx.sget(sx, sy) !== target) continue;
        // Always explore neighbours for flood extent, but only paint if dither allows
        if (ditherCheck(px, py)) {
            record(sprHist, { x: sx, y: sy, prev: target, next: fill });
            gfx.sset(sx, sy, fill);
        }
        if (px > 0) stack.push(px - 1 + py * tileW);
        if (px < tileW - 1) stack.push(px + 1 + py * tileW);
        if (py > 0) stack.push(px + (py - 1) * tileW);
        if (py < tileH - 1) stack.push(px + (py + 1) * tileW);
    }
}

// ── Rectangle outline helper ──
function plotRect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    col: number,
    filled: boolean,
    plotFn: (x: number, y: number, col: number) => void,
) {
    const rx0 = Math.min(x0, x1);
    const ry0 = Math.min(y0, y1);
    const rx1 = Math.max(x0, x1);
    const ry1 = Math.max(y0, y1);
    for (let py = ry0; py <= ry1; py++) {
        for (let px = rx0; px <= rx1; px++) {
            if (!filled && px !== rx0 && px !== rx1 && py !== ry0 && py !== ry1) continue;
            plotFn(px, py, col);
        }
    }
}

// ─── Selection/marquee helpers ───────────────────────────────────────────────

function liftSelection(
    base: { x: number; y: number },
    sr: { x0: number; y0: number; x1: number; y1: number },
    _cw: number,
    _ch: number,
) {
    const w = sr.x1 - sr.x0 + 1;
    const h = sr.y1 - sr.y0 + 1;
    const pixels: number[] = [];
    // The lift's ops go to the stroke in progress, which is told apart from the rest by identity
    liftSource = { base: { ...base }, rect: { ...sr }, pixels, stroke: sprHist.pending };
    for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
            const sx = base.x + sr.x0 + px;
            const sy = base.y + sr.y0 + py;
            pixels.push(gfx.sget(sx, sy));
            // Clear original area
            const prev = gfx.sget(sx, sy);
            if (prev !== 0) {
                record(sprHist, { x: sx, y: sy, prev, next: 0 });
                gfx.sset(sx, sy, 0);
            }
        }
    }
    st.sprSelFloat = { x: sr.x0, y: sr.y0, w, h, pixels: pixels.slice() };
    st.sprSelRect = null;
}

function stampFloat(base: { x: number; y: number }, cw: number, ch: number) {
    if (!st.sprSelFloat) return;
    const f = st.sprSelFloat;
    for (let py = 0; py < f.h; py++) {
        for (let px = 0; px < f.w; px++) {
            const dx = f.x + px;
            const dy = f.y + py;
            if (dx >= 0 && dx < cw && dy >= 0 && dy < ch) {
                const col = f.pixels[py * f.w + px];
                if (col !== 0) {
                    const sx = base.x + dx;
                    const sy = base.y + dy;
                    const prev = gfx.sget(sx, sy);
                    if (prev !== col) {
                        record(sprHist, { x: sx, y: sy, prev, next: col });
                        gfx.sset(sx, sy, col);
                    }
                }
            }
        }
    }
    sprCommit();
}

// ─── Transform helpers ──────────────────────────────────────────────────────

function readPixels(base: { x: number; y: number }, cw: number, ch: number) {
    const pixels = [];
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            pixels.push(gfx.sget(base.x + px, base.y + py));
        }
    }
    return pixels;
}

function writePixel(sx: number, sy: number, newCol: number) {
    const prev = gfx.sget(sx, sy);
    if (prev !== newCol) {
        record(sprHist, { x: sx, y: sy, prev, next: newCol });
        gfx.sset(sx, sy, newCol);
    }
}

function transformFlipH(base: { x: number; y: number }, cw: number, ch: number) {
    const pixels = readPixels(base, cw, ch);
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            writePixel(base.x + px, base.y + py, pixels[py * cw + (cw - 1 - px)]);
        }
    }
    sprCommit();
}

function transformFlipV(base: { x: number; y: number }, cw: number, ch: number) {
    const pixels = readPixels(base, cw, ch);
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            writePixel(base.x + px, base.y + py, pixels[(ch - 1 - py) * cw + px]);
        }
    }
    sprCommit();
}

function transformRotate90(base: { x: number; y: number }, cw: number, ch: number) {
    // Rotate 90° clockwise: new(x,y) = old(y, cw-1-x)
    const pixels = readPixels(base, cw, ch);
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            writePixel(base.x + px, base.y + py, pixels[(cw - 1 - px) * cw + py]);
        }
    }
    sprCommit();
}

/** Flip the block chosen, or rotate it when it is square. */
function turnSprite(turn: 'flipH' | 'flipV' | 'rotate'): void {
    const { tw, th } = canvasTileSize();
    const base = selBase(stripCols());
    settleSprites();
    if (turn === 'flipH') transformFlipH(base, tw, th);
    else if (turn === 'flipV') transformFlipV(base, tw, th);
    else if (tw === th) transformRotate90(base, tw, th);
    else status('Rotate requires square selection');
}

// ─── Shift/nudge with wrapping ──────────────────────────────────────────────

function nudgePixels(
    base: { x: number; y: number },
    cw: number,
    ch: number,
    dx: number,
    dy: number,
) {
    settleSprites();
    const pixels = readPixels(base, cw, ch);
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            const srcX = (((px - dx) % cw) + cw) % cw;
            const srcY = (((py - dy) % ch) + ch) % ch;
            writePixel(base.x + px, base.y + py, pixels[srcY * cw + srcX]);
        }
    }
    sprCommit();
}

// ─── Clear sprite ───────────────────────────────────────────────────────────

function clearSprite(base: { x: number; y: number }, cw: number, ch: number) {
    settleSprites();
    let anyChanged = false;
    for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
            const sx = base.x + px;
            const sy = base.y + py;
            const prev = gfx.sget(sx, sy);
            if (prev !== 0) {
                record(sprHist, { x: sx, y: sy, prev, next: 0 });
                gfx.sset(sx, sy, 0);
                anyChanged = true;
            }
        }
    }
    if (anyChanged) sprCommit();
}

// ─── Copy / Paste ───────────────────────────────────────────────────────────

function copySprite(base: { x: number; y: number }, cw: number, ch: number) {
    st.sprClipboard = { w: cw, h: ch, pixels: readPixels(base, cw, ch) };
}

function pasteSprite(base: { x: number; y: number }, cw: number, ch: number) {
    if (!st.sprClipboard) return;
    settleSprites();
    const clip = st.sprClipboard;
    const pw = Math.min(clip.w, cw);
    const ph = Math.min(clip.h, ch);
    let anyChanged = false;
    for (let py = 0; py < ph; py++) {
        for (let px = 0; px < pw; px++) {
            const sx = base.x + px;
            const sy = base.y + py;
            const prev = gfx.sget(sx, sy);
            const newCol = clip.pixels[py * clip.w + px];
            if (prev !== newCol) {
                record(sprHist, { x: sx, y: sy, prev, next: newCol });
                gfx.sset(sx, sy, newCol);
                anyChanged = true;
            }
        }
    }
    if (anyChanged) sprCommit();
}

// ─── Tool cursor icons ──────────────────────────────────────────────────────
// Each icon is drawn as a small pixel pattern offset from the mouse position.
// Drawn last so it appears on top of everything.

function drawToolCursor(mx: number, my: number) {
    const ox = mx + 3; // offset right of cursor
    const oy = my + 3; // offset below cursor
    const s = 2; // pixel scale factor

    // Collect icon pixel rects: {x0,y0,x1,y1}
    const rects: { x0: number; y0: number; x1: number; y1: number }[] = [];
    function sp(x: number, y: number) {
        rects.push({
            x0: ox + x * s,
            y0: oy + y * s,
            x1: ox + (x + 1) * s - 1,
            y1: oy + (y + 1) * s - 1,
        });
    }

    // Build icon shape
    if (st.sprTool === TOOL_PEN) {
        // Pen: diagonal pencil
        sp(1, 4);
        sp(2, 3);
        sp(3, 2);
        sp(4, 1);
        sp(5, 0);
    } else if (st.sprTool === TOOL_ERA) {
        // Eraser: block
        for (let ey = 0; ey <= 3; ey++) for (let ex = 0; ex <= 4; ex++) sp(ex, ey);
    } else if (st.sprTool === TOOL_FILL) {
        // Fill: paint bucket
        sp(2, 0);
        sp(1, 1);
        sp(3, 1);
        sp(0, 2);
        sp(1, 2);
        sp(2, 2);
        sp(3, 2);
        sp(1, 3);
        sp(2, 3);
        sp(3, 3);
        sp(4, 3);
        sp(2, 4);
        sp(3, 4);
        sp(4, 4);
        sp(3, 5);
    } else if (st.sprTool === TOOL_RECT) {
        // Rect: rectangle outline
        for (let i = 0; i <= 5; i++) {
            sp(i, 0);
            sp(i, 4);
        }
        for (let i = 1; i < 4; i++) {
            sp(0, i);
            sp(5, i);
        }
    } else if (st.sprTool === TOOL_LINE) {
        // Line: diagonal
        sp(0, 5);
        sp(1, 4);
        sp(2, 3);
        sp(3, 2);
        sp(4, 1);
        sp(5, 0);
    } else if (st.sprTool === TOOL_CIRC) {
        // Circle
        sp(2, 0);
        sp(3, 0);
        sp(1, 1);
        sp(4, 1);
        sp(0, 2);
        sp(5, 2);
        sp(0, 3);
        sp(5, 3);
        sp(1, 4);
        sp(4, 4);
        sp(2, 5);
        sp(3, 5);
    } else if (st.sprTool === TOOL_SEL) {
        // Selection: dashed rect
        sp(0, 0);
        sp(2, 0);
        sp(4, 0);
        sp(0, 1);
        sp(4, 1);
        sp(0, 2);
        sp(4, 2);
        sp(0, 3);
        sp(4, 3);
        sp(0, 4);
        sp(2, 4);
        sp(4, 4);
    }

    // Crosshair rects
    const cross = [
        { x0: mx - 1, y0: my, x1: mx + 1, y1: my },
        { x0: mx, y0: my - 1, x1: mx, y1: my + 1 },
    ];

    // Pass 1: black outline (expand each rect by 1px in all directions)
    for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        gfx.rectfill(r.x0 - 1, r.y0 - 1, r.x1 + 1, r.y1 + 1, UI_BLACK);
    }
    for (let i = 0; i < cross.length; i++) {
        const r = cross[i];
        gfx.rectfill(r.x0 - 1, r.y0 - 1, r.x1 + 1, r.y1 + 1, UI_BLACK);
    }

    // Pass 2: white foreground
    for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        gfx.rectfill(r.x0, r.y0, r.x1, r.y1, FG);
    }
    for (let i = 0; i < cross.length; i++) {
        const r = cross[i];
        gfx.rectfill(r.x0, r.y0, r.x1, r.y1, FG);
    }
}

// ─── Draw ────────────────────────────────────────────────────────────────────

// The rects of one colour that fillSpritePixels has open, by their first column: the last
// column, the colour and the first row. A rect is open while the rows below it repeat its run.
const openLast: number[] = [];
const openCol: number[] = [];
const openRow: number[] = [];

/**
 * Draw the pixels `x`, `y`, `w` by `h` of the sprite sheet as squares of `zoom` pixels from
 * `ox`, `oy`. A run of a colour along a row, repeated by the rows below, is one rectfill, so a
 * sprite of a few flat areas takes a few calls and not one for every pixel.
 */
function fillSpritePixels(
    x: number,
    y: number,
    w: number,
    h: number,
    ox: number,
    oy: number,
    zoom: number,
) {
    if (w <= 0 || h <= 0) return;
    const flush = (x0: number, row: number) => {
        gfx.rectfill(
            ox + x0 * zoom,
            oy + openRow[x0] * zoom,
            ox + (openLast[x0] + 1) * zoom - 1,
            oy + row * zoom - 1,
            openCol[x0],
        );
        openLast[x0] = -1;
    };
    for (let i = 0; i < w; i++) openLast[i] = -1;
    for (let py = 0; py < h; py++) {
        // The runs of this row; a run the rows above have open stays open
        const runs: number[] = [];
        let c = gfx.sget(x, y + py);
        let first = 0;
        for (let px = 1; px < w; px++) {
            const next = gfx.sget(x + px, y + py);
            if (next !== c) {
                runs.push(first, px - 1, c);
                first = px;
                c = next;
            }
        }
        runs.push(first, w - 1, c);
        // Close the open rects this row does not continue
        const kept: boolean[] = [];
        for (let i = 0; i < runs.length; i += 3) {
            const x0 = runs[i];
            if (openLast[x0] === runs[i + 1] && openCol[x0] === runs[i + 2]) kept[x0] = true;
        }
        for (let x0 = 0; x0 < w; x0++) {
            if (openLast[x0] >= 0 && !kept[x0]) flush(x0, py);
        }
        for (let i = 0; i < runs.length; i += 3) {
            const x0 = runs[i];
            if (kept[x0]) continue;
            openLast[x0] = runs[i + 1];
            openCol[x0] = runs[i + 2];
            openRow[x0] = py;
        }
    }
    for (let x0 = 0; x0 < w; x0++) {
        if (openLast[x0] >= 0) flush(x0, h);
    }
}

/** Outline the sprite chosen, a block of tiles, in the sheet of a layout. */
function outlineSelected(shell: Shell, scroll: StripScroll): void {
    const cols = stripCols();
    if (cols <= 0) return;
    outlineInStrip(
        shell,
        scroll,
        st.sprSel % cols,
        Math.floor(st.sprSel / cols),
        st.sprSizeW,
        st.sprSizeH,
    );
}

/** What the two buttons do with the tool chosen. */
function buttonsText(): string {
    const name = (col: number) => `colour ${col}`;
    if (st.sprTool === TOOL_SEL) return 'Drag: select, or move what is selected';
    if (st.sprTool === TOOL_ERA) return 'Left and right erase to colour 0';
    const verb = st.sprTool === TOOL_FILL ? 'fills with' : 'draws';
    return `Left ${verb} ${name(st.sprCol)} · Right ${verb} ${name(st.sprColR)}`;
}

/** The status bar: the tool, the sprite and the pixel under the pointer; what the buttons do. */
function drawFooter(footer: DithrRect, zoom: number): void {
    const textY = textMid(footer.y, footer.h);
    const parts = [SPR_TOOLS[st.sprTool].name, `sprite ${st.sprSel}`];
    if (st.sprHoverX >= 0) parts.push(`${st.sprHoverX},${st.sprHoverY}`);
    if (st.sprZoom > 0) parts.push(`zoom ${zoom}x`);
    if (st.sprDither > 0) parts.push(`pattern ${DITHER_NAMES[st.sprDither]}`);
    const text = parts.join(' · ');

    fillRect(footer, FOOTBG);
    kit.print(text, footer.x + CW, textY, FG);
    kit.print(buttonsText(), footer.x + kit.textW(text) + 3 * CW, textY, FOOTFG);
    // The status message, or the hint, at the right
    drawStatus(footer);
}

/** Outline the tiles of the block that have a flag that others do not, and say which it is. */
function drawFlagTiles(canvas: DithrRect, part: PartFlag, ox: number, oy: number, zoom: number) {
    const cols = stripCols();
    const wide = tileW() * zoom;
    const tall = tileH() * zoom;
    const count = part.on.length;
    const text = `${count === 1 ? 'the tile' : `the ${count} tiles`} with flag ${part.flag}`;
    const box = {
        x: canvas.x + canvas.w - kit.textW(text) - 18,
        y: canvas.y + canvas.h - kit.size.ctrl,
        w: kit.textW(text) + 18,
        h: kit.size.ctrl,
    };
    for (const index of part.on) {
        const col = (index % cols) - (st.sprSel % cols);
        const row = Math.floor(index / cols) - Math.floor(st.sprSel / cols);
        kit.edge({ x: ox + col * wide, y: oy + row * tall, w: wide, h: tall }, UI_PINK);
    }
    kit.fill(box, kit.theme.panel);
    kit.fill({ x: box.x + 4, y: box.y + 4, w: 6, h: 6 }, UI_PINK);
    kit.label({ x: box.x + 14, y: box.y, w: box.w - 14, h: box.h }, text);
}

/** What the canvas shows, for the right of its title. */
function canvasText(): string {
    const { tw, th } = canvasTileSize();
    const tiles = st.sprSizeW * st.sprSizeH > 1 ? `${st.sprSizeW}x${st.sprSizeH} tiles = ` : '';
    return `sprite ${st.sprSel} · ${tiles}${tw}x${th} px`;
}

/**
 * Draw the sprite tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawSpriteEditor(covered: boolean) {
    const sw = gfx.sheetW();
    const sh = gfx.sheetH();
    if (sw === 0 || sh === 0 || sw < tileW() || sh < tileH()) {
        gfx.print('No spritesheet loaded', 10, screenRect().h / 2, FG);
        return;
    }

    if (sheetViewOpen()) {
        const view = sheetViewShell();
        drawStrip(view, viewScroll);
        outlineSelected(view, viewScroll);
        drawStripHover(view, viewScroll);
        drawFooter(view.footer, computeLayout().zoom);
        return;
    }

    const shell = spriteShell();
    const { rail, canvasPane, canvas, spritePane, animPane, previewPane, footer } = shell;
    const asking = st.sprPalEdit || st.sprPalRemove !== null || st.sprGoto;
    const disabled = covered || asking;
    const lay = computeLayout();
    const { sheetCols } = lay;
    const { cw } = lay;
    const { ch } = lay;

    // ── The panes round the canvas; what they ask for is done after the drawing ──
    const colourAsk = drawPalettePane(shell, st.sprPalRemove?.replacement ?? null, disabled);
    drawSheetPane('sprSheet', shell, disabled);
    const spriteAsk = spritePane.h > 0 ? drawSpritePane(spritePane, disabled) : {};
    const part = spritePane.h > 0 ? shownFlag() : null;
    const frame = drawAnimation(animPane, disabled);
    drawPreview(previewPane, disabled);
    const tools = SPR_TOOLS.map((item, at) => ({ ...item, on: at === st.sprTool }));
    const railAsk = drawRail('sprTools', rail, tools, railSwitches(), disabled);

    kit.pane('sprCanvasPane', canvasPane, 'CANVAS');
    const about = canvasText();
    const aboutX = canvasPane.x + canvasPane.w - kit.size.inner - kit.textW(about);
    kit.label({ x: aboutX, y: canvasPane.y, w: kit.textW(about), h: kit.size.title }, about, {
        kind: 'dim',
    });

    // ── The sheet, with the sprite chosen outlined ──
    const scroll = stripScroll();
    drawStrip(shell, scroll);
    outlineSelected(shell, scroll);

    // ── Zoomed canvas ──
    const { zoom } = lay;
    const { canvasPixW } = lay;
    const { canvasPixH } = lay;
    const { canvasOx } = lay;
    const { canvasOy } = lay;

    // Clip canvas drawing to the canvas panel area
    gfx.clip(canvas.x, canvas.y, canvas.w, canvas.h);

    // Background
    gfx.rectfill(canvasOx - 1, canvasOy - 1, canvasOx + canvasPixW, canvasOy + canvasPixH, GRIDC);

    // The sprite's pixels, in the content layer
    const base = selBase(sheetCols);
    const pixels = { x: canvasOx, y: canvasOy, w: canvasPixW, h: canvasPixH };
    beginContent(clipRect(pixels, canvas));
    fillSpritePixels(base.x, base.y, cw, ch, canvasOx, canvasOy, zoom);
    if (st.sprTool === TOOL_SEL && st.sprSelFloat) {
        // The floating selection's pixels
        const f = st.sprSelFloat;
        for (let py = 0; py < f.h; py++) {
            for (let px = 0; px < f.w; px++) {
                const col = f.pixels[py * f.w + px];
                const dx = f.x + px;
                const dy = f.y + py;
                if (col !== 0 && dx >= 0 && dx < cw && dy >= 0 && dy < ch) {
                    gfx.rectfill(
                        canvasOx + dx * zoom,
                        canvasOy + dy * zoom,
                        canvasOx + (dx + 1) * zoom - 1,
                        canvasOy + (dy + 1) * zoom - 1,
                        col,
                    );
                }
            }
        }
    }
    endContent();

    // Grid lines
    for (let px = 0; px <= cw; px++) {
        const x = canvasOx + px * zoom;
        gfx.line(x, canvasOy, x, canvasOy + canvasPixH - 1, GRIDC);
    }
    for (let py = 0; py <= ch; py++) {
        const y = canvasOy + py * zoom;
        gfx.line(canvasOx, y, canvasOx + canvasPixW - 1, y, GRIDC);
    }

    // Tile boundary lines (for multi-tile)
    if (st.sprSizeW > 1 || st.sprSizeH > 1) {
        for (let tx = 1; tx < st.sprSizeW; tx++) {
            const x = canvasOx + tx * tileW() * zoom;
            gfx.line(x, canvasOy, x, canvasOy + canvasPixH - 1, FG);
        }
        for (let ty = 1; ty < st.sprSizeH; ty++) {
            const y = canvasOy + ty * tileH() * zoom;
            gfx.line(canvasOx, y, canvasOx + canvasPixW - 1, y, FG);
        }
    }

    if (part) drawFlagTiles(canvas, part, canvasOx, canvasOy, zoom);

    // Hover highlight
    if (st.sprHoverX >= 0) {
        const hx = canvasOx + st.sprHoverX * zoom;
        const hy = canvasOy + st.sprHoverY * zoom;
        gfx.rect(hx, hy, hx + zoom - 1, hy + zoom - 1, FG);

        // Tool cursor icon (drawn at mouse position)
        drawToolCursor(mouse.x(), mouse.y());
    }

    // Rectangle preview while dragging
    if (st.sprTool === TOOL_RECT && st.sprRectAnchor && st.sprHoverX >= 0) {
        const rx0 = Math.min(st.sprRectAnchor.x, st.sprHoverX);
        const ry0 = Math.min(st.sprRectAnchor.y, st.sprHoverY);
        const rx1 = Math.max(st.sprRectAnchor.x, st.sprHoverX);
        const ry1 = Math.max(st.sprRectAnchor.y, st.sprHoverY);
        gfx.rect(
            canvasOx + rx0 * zoom,
            canvasOy + ry0 * zoom,
            canvasOx + (rx1 + 1) * zoom - 1,
            canvasOy + (ry1 + 1) * zoom - 1,
            FG,
        );
    }

    // Line preview while dragging
    if (st.sprTool === TOOL_LINE && st.sprLineAnchor && st.sprHoverX >= 0) {
        gfx.line(
            canvasOx + st.sprLineAnchor.x * zoom + Math.floor(zoom / 2),
            canvasOy + st.sprLineAnchor.y * zoom + Math.floor(zoom / 2),
            canvasOx + st.sprHoverX * zoom + Math.floor(zoom / 2),
            canvasOy + st.sprHoverY * zoom + Math.floor(zoom / 2),
            FG,
        );
    }

    // Circle preview while dragging
    if (st.sprTool === TOOL_CIRC && st.sprCircAnchor && st.sprHoverX >= 0) {
        const cdx = st.sprHoverX - st.sprCircAnchor.x;
        const cdy = st.sprHoverY - st.sprCircAnchor.y;
        const r = Math.round(Math.sqrt(cdx * cdx + cdy * cdy));
        const centerScrX = canvasOx + st.sprCircAnchor.x * zoom + Math.floor(zoom / 2);
        const centerScrY = canvasOy + st.sprCircAnchor.y * zoom + Math.floor(zoom / 2);
        gfx.circ(centerScrX, centerScrY, r * zoom, FG);
    }

    // Selection tool marquee preview
    if (st.sprTool === TOOL_SEL) {
        // Selection marquee during drag
        if (st.sprSelAnchor && !st.sprSelFloat && st.sprHoverX >= 0) {
            const rx0 = Math.min(st.sprSelAnchor.x, st.sprHoverX);
            const ry0 = Math.min(st.sprSelAnchor.y, st.sprHoverY);
            const rx1 = Math.max(st.sprSelAnchor.x, st.sprHoverX);
            const ry1 = Math.max(st.sprSelAnchor.y, st.sprHoverY);
            gfx.rect(
                canvasOx + rx0 * zoom,
                canvasOy + ry0 * zoom,
                canvasOx + (rx1 + 1) * zoom - 1,
                canvasOy + (ry1 + 1) * zoom - 1,
                FG,
            );
        }
        // Committed selection rect (marching ants = dashed rect)
        if (st.sprSelRect) {
            const sr = st.sprSelRect;
            gfx.rect(
                canvasOx + sr.x0 * zoom,
                canvasOy + sr.y0 * zoom,
                canvasOx + (sr.x1 + 1) * zoom - 1,
                canvasOy + (sr.y1 + 1) * zoom - 1,
                FG,
            );
        }
        // Floating selection outline (its pixels are drawn with the canvas)
        if (st.sprSelFloat) {
            const f = st.sprSelFloat;
            gfx.rect(
                canvasOx + f.x * zoom,
                canvasOy + f.y * zoom,
                canvasOx + (f.x + f.w) * zoom - 1,
                canvasOy + (f.y + f.h) * zoom - 1,
                FG,
            );
        }
    }

    // Symmetry axis lines
    if (st.sprMirrorX) {
        const mx2 = canvasOx + Math.floor(cw / 2) * zoom;
        gfx.line(mx2, canvasOy, mx2, canvasOy + canvasPixH - 1, UI_RED);
    }
    if (st.sprMirrorY) {
        const my2 = canvasOy + Math.floor(ch / 2) * zoom;
        gfx.line(canvasOx, my2, canvasOx + canvasPixW - 1, my2, UI_RED);
    }

    // Reset clip after canvas drawing
    gfx.clip();

    // ── The sprite under the pointer in the sheet, enlarged ──
    if (!disabled) drawStripHover(shell, scroll);

    // ── Colour edit prompt and remove question ──
    if (st.sprPalEdit) {
        const editLabel = `Colour ${st.sprCol}: #`;
        // Room for six digits and the caret after them
        const { box, label } = ui.layout(canvas, {
            justify: 'center',
            align: 'center',
            children: [
                {
                    id: 'box',
                    top: -3,
                    pad: [3, CW + 2, 5, CW + 2],
                    children: [{ id: 'label', text: `${editLabel}rrggbb_` }],
                },
            ],
        });
        fillRect(box, FOOTBG);
        gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
        gfx.print(editLabel, label.x, label.y, FG);
        printPrompt('sprPalEdit', st.sprPalEditTxt, label.x + editLabel.length * CW, label.y, FG);
    }
    drawColorRemove(canvas, covered);

    // ── Goto sprite overlay ──
    if (st.sprGoto) {
        const goLabel = 'Go to sprite #: ';
        // The box leaves a cell for the caret after the last digit
        const goTxt = `${goLabel}${st.sprGotoTxt}_`;
        // A box that fits its text, centred on the canvas and raised 3 pixels
        const { box, label } = ui.layout(canvas, {
            justify: 'center',
            align: 'center',
            children: [
                {
                    id: 'box',
                    top: -3,
                    pad: [3, CW + 2, 5, CW + 2],
                    children: [{ id: 'label', text: goTxt }],
                },
            ],
        });
        fillRect(box, FOOTBG);
        gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
        gfx.print(goLabel, label.x, label.y, FG);
        printPrompt('sprGoto', st.sprGotoTxt, label.x + goLabel.length * CW, label.y, FG);
    }

    drawFooter(footer, zoom);

    // ── What the panes' presses asked for ──
    if (railAsk !== null) pressRail(railAsk);
    if (colourAsk === 'swap') swapColours();
    if (colourAsk === 'edit') openColorEdit();
    if (colourAsk === 'add') addColourCopy();
    if (colourAsk === 'remove') openColorRemove();
    if (spriteAsk.sprite !== undefined) chooseSprite(spriteAsk.sprite);
    if (spriteAsk.block) setBlock(spriteAsk.block.w, spriteAsk.block.h);
    if (spriteAsk.turn) turnSprite(spriteAsk.turn);
    if (spriteAsk.flag) setFlag(spriteAsk.flag.bit, spriteAsk.flag.on);
    if (frame !== null) chooseSprite(frame);
}
