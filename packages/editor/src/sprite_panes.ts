// ─── The PALETTE and SPRITE panes ────────────────────────────────────────────
//
// What these panes of the sprite tab show, and the presses on them. A press
// that only changes how a pane looks is done here; one that changes the
// project or the sprite chosen is given back, for sprite_editor.ts to do with
// its undo history.

import { FIXED_BLACK, FIXED_WHITE, TAB_SPRITES } from './config.js';
import { st } from './state.js';
import { FLAGS, flagLabel } from './flags.js';
import { tileH, tileW } from './helpers.js';
import { beginContent, endContent } from './layout.js';
import type { Shell } from './layout.js';
import { colorHex } from './palette.js';
import { columnPane, foldW } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { paneRow, titleRight } from './pane_layout.js';
import { sheetCols, sheetRows } from './sheet_strip.js';
import { nextBlock, prevBlock, rowsOn } from './sprite_frames.js';
import { SWATCH_NAMES, blocks, paletteView, palGrid, swatchSize } from './sprite_layout.js';
import { ICONS } from './icons.js';
import * as kit from '../../sdk/uikit/index.js';
import { usesOf } from './uses_page.js';

/** Between two swatches. */
const SWATCH_GAP = 2;

/** The width of the labels of the SPRITE pane's rows. */
const LABEL_W = 48;

/** The most tiles a block of sprites is across, and down. */
export const BLOCK_MAX = 4;

/** The buttons of the flags: how many are in a row, and the room between two. */
const FLAG_COLS = 4;
const FLAG_GAP = 3;
/** What the hatch of a flag that some tiles have keeps at each side of its text. */
const HATCH_W = 7;

/** Every other pixel, the pattern of a thing that is half so. */
const HATCH = 0xa5a5;

/** The bar of the palette as updatePalette last had it. */
let thumb: DithrRect | null = null;

// ─── PALETTE ─────────────────────────────────────────────────────────────────

/** Scroll the palette with the wheel or its bar, and keep it within its rows. */
export function scrollPalette(shell: Shell): void {
    const view = paletteView(shell);
    if (view.pal.h <= 0) return;
    const res = ui.scroll('sprPalScroll', view.pal, st.sprPalScrollY, {
        size: view.vis,
        content: view.rows,
        step: 1,
        bar: view.bar,
        minThumb: 8,
    });
    st.sprPalScrollY = res.pos;
    ({ thumb } = res);
}

/** Show colour `col` in the palette, scrolled as little as that takes. */
export function showColour(shell: Shell, col: number): void {
    const { pal, vis, max } = paletteView(shell);
    if (pal.h <= 0) return;
    const row = Math.floor(col / palGrid().cols);
    let first = Math.min(st.sprPalScrollY, max);
    if (row < first) first = row;
    if (row >= first + vis) first = row - vis + 1;
    st.sprPalScrollY = first;
}

/** The colour whose swatch the pointer is on, or null. */
export function swatchAt(shell: Shell): number | null {
    const { cols, cellW, cellH } = palGrid();
    const cell = ui.cell(paletteView(shell).pal, cellW, cellH, {
        firstRow: st.sprPalScrollY,
        cols,
        count: dev.paletteSize(),
    });
    return cell ? cell.index : null;
}

/** Black or white, whichever shows on a colour of the project's. */
function inkOn(rgb: number): number {
    const lum = ((rgb >> 16) & 255) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114;
    return lum > 128000 ? FIXED_BLACK : FIXED_WHITE;
}

/** What a colour's swatch says after its number: the buttons that draw in it. */
function buttonsOf(col: number): string {
    return `${col === st.sprCol ? 'L' : ''}${col === st.sprColR ? 'R' : ''}`;
}

/** Draw the swatches: those of the two buttons have outlines. */
function drawSwatches(shell: Shell): void {
    const { pal, bar, rows, vis, max } = paletteView(shell);
    const { cols, cellW, cellH } = palGrid();
    const count = dev.paletteSize();
    const colours = dev.palette();
    const first = Math.min(st.sprPalScrollY, max);
    const wide = cellW - SWATCH_GAP;
    const tall = cellH - SWATCH_GAP;
    const numbers = kit.textW(`${count - 1}`) + 4 <= wide;
    const place = (col: number): DithrRect => ({
        x: pal.x + (col % cols) * cellW,
        y: pal.y + (Math.floor(col / cols) - first) * cellH,
        w: wide,
        h: tall,
    });
    const shows = (col: number) => col >= first * cols && col < (first + vis) * cols;

    beginContent(pal);
    for (let col = first * cols; col < count && shows(col); col++) {
        const at = place(col);
        gfx.rectfill(at.x, at.y, at.x + at.w - 1, at.y + at.h - 1, col);
    }
    endContent();

    // The pane between the swatches and after the last one
    for (let at = 1; at <= cols; at++) {
        const left = pal.x + at * cellW - SWATCH_GAP;
        kit.fill({ x: left, y: pal.y, w: SWATCH_GAP, h: pal.h }, kit.theme.panel);
    }
    for (let at = 1; at <= vis; at++) {
        const top = pal.y + at * cellH - SWATCH_GAP;
        kit.fill({ x: pal.x, y: top, w: pal.w, h: SWATCH_GAP }, kit.theme.panel);
    }
    if (count % cols !== 0 && shows(count)) {
        const rest = place(count);
        kit.fill({ x: rest.x, y: rest.y, w: pal.x + pal.w - rest.x, h: cellH }, kit.theme.panel);
    }

    // Colour 0 is the one a sprite is seen through at
    if (shows(0)) drawClear(place(0));
    for (let col = first * cols; numbers && col < count && shows(col); col++) {
        const at = place(col);
        const both = `${col} ${buttonsOf(col)}`;
        const text = kit.textW(both) + 4 <= wide ? both : `${col}`;
        kit.print(text, at.x + 2, at.y + 2, inkOn(colours[col] ?? 0));
    }

    const ring = (col: number, outer: number) => {
        if (!shows(col)) return;
        const at = place(col);
        kit.edge({ x: at.x - 1, y: at.y - 1, w: at.w + 2, h: at.h + 2 }, outer);
        kit.edge(at, kit.theme.back);
    };
    ring(st.sprColR, kit.theme.textDim);
    ring(st.sprCol, kit.theme.text);

    if (rows > vis) {
        kit.fill(bar, kit.theme.raised);
        if (thumb) kit.fill(thumb, kit.theme.held);
    }
}

/** The checks over colour 0's swatch, at its right end: the number and the button have the left. */
function drawClear(at: DithrRect): void {
    const side = 3;
    const across = Math.floor(at.w / 3 / side);
    const left = at.x + at.w - across * side;
    for (let row = 0; row * side < at.h; row++) {
        for (let col = 0; col < across; col++) {
            const tall = Math.min(side, at.h - row * side);
            const ink = (row + col) % 2 === 0 ? kit.theme.held : kit.theme.raised;
            kit.fill({ x: left + col * side, y: at.y + row * side, w: side, h: tall }, ink);
        }
    }
}

/** What a press on PALETTE asks for. All but the swap are of the left button's colour. */
export type PaletteAsk = 'edit' | 'add' | 'remove' | 'swap';

/**
 * Draw PALETTE: the swatches, the colours of the two buttons and what can be done with them.
 * Gives what a press asks for.
 */
export function drawPalettePane(shell: Shell, disabled: boolean): PaletteAsk | null {
    const { palPane, colour, colourBar } = shell;
    const count = dev.paletteSize();
    const high = kit.size.ctrl;
    let asked: PaletteAsk | null = null;

    const column: Column = { tab: TAB_SPRITES, side: 'left' };
    columnPane('sprPalette', palPane, 'PALETTE', column, { disabled });
    const sizes = titleRight(palPane, kit.choiceW(SWATCH_NAMES), foldW(column));
    const countX = palPane.x + kit.size.inner + kit.textW('PALETTE') + kit.size.gap + 2;
    kit.label({ x: countX, y: palPane.y, w: sizes.x - countX, h: kit.size.title }, `${count}`, {
        kind: 'dim',
    });
    const size = kit.choice('sprPalSize', sizes, SWATCH_NAMES, swatchSize(), {
        tips: ['Small swatches', 'Middle swatches', 'Large swatches'],
        disabled,
    });
    if (size.changed) {
        st.sprSwatch = size.value + 1;
        showColour(shell, st.sprCol);
    }
    drawSwatches(shell);

    // The colour of each button: the left one's with its value
    const well = (x: number, col: number) => {
        const box = { x, y: colour.y, w: high, h: high };
        beginContent(box, col);
        endContent();
        if (col === 0) drawClear(box);
        kit.edge(box, kit.theme.held);
    };
    const words = (x: number, wide: number, text: string, dim = false) =>
        kit.label({ x, y: colour.y, w: wide, h: high }, text, { kind: dim ? 'dim' : 'plain' });
    const numberW = kit.textW('L 255');
    const textX = colour.x + high + kit.size.gap;
    const rightX = colour.x + colour.w - numberW;
    well(colour.x, st.sprCol);
    words(textX, numberW, `L ${st.sprCol}`);
    words(
        textX + numberW + 2,
        kit.textW('#rrggbb'),
        `#${colorHex(dev.palette()[st.sprCol] ?? 0)}`,
        true,
    );
    well(rightX - kit.size.gap - high, st.sprColR);
    words(rightX, numberW, `R ${st.sprColR}`);

    let left = colourBar.x;
    const place = (wide: number) => {
        const rect = { x: left, y: colourBar.y, w: wide, h: high };
        left += wide + kit.size.gap;
        return rect;
    };
    const edit = kit.button('sprColour:edit', place(kit.buttonW('EDIT')), 'EDIT', {
        tip: 'Type the color as rrggbb',
        disabled,
    });
    const add = kit.button('sprColour:add', place(kit.buttonW('+ NEW')), '+ NEW', {
        tip: 'Add a copy of this color, and change it',
        disabled,
    });
    const more = kit.menuButton(
        'sprColour:more',
        place(high),
        '',
        [{ label: 'Delete the color…', disabled: st.sprCol === 0 }],
        { icon: kit.DOTS_ICON, name: 'More', disabled },
    );
    const swapW = kit.buttonW('SWAP');
    const swapAt = { x: colourBar.x + colourBar.w - swapW, y: colourBar.y, w: swapW, h: high };
    const swap = kit.button('sprColour:swap', swapAt, 'SWAP', {
        name: 'Swap L and R',
        key: 'X',
        tip: 'The left mouse button draws in L, the right one in R',
        disabled,
    });
    if (swap.pressed) asked = 'swap';
    if (edit.pressed) asked = 'edit';
    if (add.pressed) asked = 'add';
    if (more.picked === 0) asked = 'remove';
    return asked;
}

// ─── SPRITE ──────────────────────────────────────────────────────────────────

/** What a press on the SPRITE pane asks for. */
export interface SpriteAsk {
    /** The sprite to choose. */
    sprite?: number;
    /** The size of the block to choose, in tiles. */
    block?: { w: number; h: number };
    turn?: 'flipH' | 'flipV' | 'rotate';
    /** A flag to set or clear on every sprite of the block. */
    flag?: { bit: number; on: boolean };
    /** To name the flags. */
    names?: boolean;
}

/** The sprites of the block chosen. */
export function blockSprites(): number[] {
    const cols = sheetCols();
    const list: number[] = [];
    for (let row = 0; row < st.sprSizeH; row++) {
        for (let col = 0; col < st.sprSizeW; col++) list.push(st.sprSel + row * cols + col);
    }
    return list;
}

/** A flag that some tiles of the block have and others do not. */
export interface PartFlag {
    flag: number;
    /** The sprites that have it. */
    on: number[];
}

/**
 * The flag to show on the canvas: the one whose button the pointer is on, or
 * the first that only some tiles of the block have. Null when there is none.
 * Call it after the pane is drawn.
 */
export function shownFlag(): PartFlag | null {
    const sprites = blockSprites();
    const having = (flag: number) => sprites.filter((index) => (gfx.fget(index) >> flag) & 1);
    const under = /^sprFlag:(\d+)$/.exec(kit.hovered() ?? '');

    if (sprites.length < 2) return null;
    if (under) {
        const flag = Number(under[1]);
        const on = having(flag);
        return on.length > 0 ? { flag, on } : null;
    }
    for (let flag = 0; flag < FLAGS; flag++) {
        const on = having(flag);
        if (on.length > 0 && on.length < sprites.length) return { flag, on };
    }
    return null;
}

/** The flags of the block, each with its name: on, off, or on for some of its sprites; and the line about those. */
function drawFlags(rect: DithrRect, disabled: boolean): SpriteAsk['flag'] {
    const sprites = blockSprites();
    const high = kit.size.ctrl;
    const gap = FLAG_GAP;
    const wide = Math.floor((rect.w - (FLAG_COLS - 1) * gap) / FLAG_COLS);
    let asked: SpriteAsk['flag'];
    let mixed = -1;
    let mixedOn = 0;

    for (let flag = 0; flag < FLAGS; flag++) {
        const on = sprites.filter((index) => (gfx.fget(index) >> flag) & 1).length;
        const some = on > 0 && on < sprites.length;
        const box = {
            x: rect.x + (flag % FLAG_COLS) * (wide + gap),
            y: rect.y + Math.floor(flag / FLAG_COLS) * (high + gap),
            w: wide,
            h: high,
        };
        const label = flagLabel(flag);
        const text = kit.cutText(label, wide - 2 * (some ? HATCH_W : 3));
        const res = kit.toggle(`sprFlag:${flag}`, box, text, on === sprites.length, {
            name: `Flag ${label}`,
            tip: some
                ? `On ${on} of the ${sprites.length} tiles. Press to set it on all.`
                : sprites.length > 1
                  ? 'Press to change it on every tile of the block'
                  : undefined,
            disabled,
        });
        if (some) {
            // Half on: the hatch is at the sides of the text
            const half = Math.floor((wide - kit.textW(text)) / 2) - 1;
            gfx.fillp(HATCH);
            kit.fill({ x: box.x, y: box.y, w: half, h: high }, kit.theme.on);
            kit.fill({ x: box.x + wide - half, y: box.y, w: half, h: high }, kit.theme.on);
            gfx.fillp(0);
            kit.edge(box, kit.theme.warning);
            if (mixed < 0) {
                mixed = flag;
                mixedOn = on;
            }
        }
        if (res.changed) asked = { bit: flag, on: res.value };
    }
    if (mixed < 0) return asked;

    const top = rect.y + (FLAGS / FLAG_COLS) * (high + gap) + 1;
    const label = 'MAKE SAME';
    const make = {
        x: rect.x + rect.w - kit.buttonW(label),
        y: top,
        w: kit.buttonW(label),
        h: high,
    };
    kit.label(
        { x: rect.x - LABEL_W, y: top, w: make.x - rect.x + LABEL_W - kit.size.gap, h: high },
        `Flag ${mixed} is on ${mixedOn} of ${sprites.length} tiles`,
        { kind: 'warning' },
    );
    const made = kit.button('sprFlagSame', make, label, {
        tip: `Set flag ${mixed} on every tile of the block`,
        disabled,
    });
    if (made.pressed) asked = { bit: mixed, on: true };
    return asked;
}

/** Draw the SPRITE pane: the number, the size and the flags of the block chosen. */
export function drawSpritePane(rect: DithrRect, disabled: boolean): SpriteAsk {
    const { body } = kit.pane('sprSprite', rect, 'SPRITE');
    const high = kit.size.ctrl;
    const gap = kit.size.gap;
    const cols = sheetCols();
    const rows = sheetRows();
    const sheet = blocks();
    const ask: SpriteAsk = {};
    const last = Math.max(0, (rows - st.sprSizeH) * cols + cols - st.sprSizeW);
    let top = body.y;

    let row = kit.formRow(paneRow(body, top), 'Number', LABEL_W);
    const chars = Math.max(3, `${cols * rows - 1}`.length);
    const number = kit.stepper(
        'sprNumber',
        { x: row.x, y: top, w: kit.stepperW(chars), h: high },
        st.sprSel,
        {
            min: 0,
            max: last,
            move: (from, steps) => {
                if (Math.abs(steps) > 1) return rowsOn(from, Math.sign(steps), sheet);
                return steps > 0 ? nextBlock(from, sheet) : prevBlock(from, sheet);
            },
            name: 'Sprite',
            key: 'Arrows',
            does: 'The next sprite, that way',
            tip: 'With Shift, a row of them down the sheet',
            disabled,
        },
    );
    if (number.changed) ask.sprite = number.value;
    const uses = kit.button(
        'sprUses',
        { x: row.x + kit.stepperW(chars) + gap, y: top, w: kit.buttonW('USES'), h: high },
        'USES',
        {
            name: 'Where the sprite is used',
            tip: 'The cells of the maps that have it, and the lines of the code that draw it',
            disabled,
        },
    );
    if (uses.pressed) {
        usesOf({ kind: 'sprite', index: st.sprSel, w: st.sprSizeW, h: st.sprSizeH });
    }

    const square = st.sprSizeW * tileW() === st.sprSizeH * tileH();
    const turns = [
        { turn: 'flipH', icon: ICONS.flipH, name: 'Flip left to right', key: 'Shift+H' },
        { turn: 'flipV', icon: ICONS.flipV, name: 'Flip top to bottom', key: 'Shift+V' },
        { turn: 'rotate', icon: ICONS.rotate, name: 'Rotate', key: 'Shift+R' },
    ] as const;
    let left = body.x + body.w - turns.length * (high + 2) + 2;
    kit.label({ x: left - 30, y: top, w: 28, h: high }, 'Turn', { kind: 'dim' });
    for (const { turn, icon, name, key } of turns) {
        const off = turn === 'rotate' && !square;
        const res = kit.button(`sprTurn:${turn}`, { x: left, y: top, w: high, h: high }, '', {
            icon,
            name,
            key,
            tip: off ? 'Only a square block can be rotated' : undefined,
            disabled: disabled || off,
        });
        if (res.pressed) ask.turn = turn;
        left += high + 2;
    }

    top += high + gap;
    row = kit.formRow(paneRow(body, top), 'Size', LABEL_W);
    const sideW = kit.stepperW(1);
    const side = (id: string, x: number, value: number, most: number, name: string) =>
        kit.stepper(id, { x, y: top, w: sideW, h: high }, value, {
            min: 1,
            max: Math.max(1, Math.min(BLOCK_MAX, most)),
            name,
            key: 'M',
            does: 'The next block size',
            disabled,
        });
    let next = row.x;
    const named = (text: string) => {
        kit.label({ x: next, y: top, w: 10, h: high }, text, { kind: 'dim' });
        next += 10 + sideW + kit.size.inner;
        return next - sideW - kit.size.inner;
    };
    const wide = side('sprSizeW', named('W'), st.sprSizeW, cols, 'Tiles across');
    const tall = side('sprSizeH', named('H'), st.sprSizeH, rows, 'Tiles down');
    if (wide.changed || tall.changed) ask.block = { w: wide.value, h: tall.value };
    const pxX = next + 2;
    kit.label(
        { x: pxX, y: top, w: body.x + body.w - pxX, h: high },
        `${st.sprSizeW * tileW()}x${st.sprSizeH * tileH()} px`,
        { kind: 'dim' },
    );

    top += high + gap;
    row = kit.formRow(paneRow(body, top), 'Flags', LABEL_W);
    const names = kit.button(
        'sprFlagNames',
        { x: body.x, y: top + high + FLAG_GAP, w: kit.buttonW('NAMES…'), h: high },
        'NAMES…',
        { name: 'Name the flags', tip: 'What each of the 16 flags is for', disabled },
    );
    if (names.pressed) ask.names = true;
    ask.flag = drawFlags(row, disabled);
    return ask;
}
