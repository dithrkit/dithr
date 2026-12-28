// ─── The FONT tab's layout ───────────────────────────────────────────────────
//
// FONTS over FONT at the left, the tool rail, the CANVAS beside it, LETTERS
// over LETTER at the right, and along the foot TRY IT and IN YOUR GAME. The
// rects here are the panes; each draws its own title. Where things are on the
// canvas is in font_view.ts.
//
// On a narrow screen one of the side columns is folded away to a strip
// (fold.ts). The screen is never less than 480 high, but the panel can be
// dragged up over most of it. What has no room then is left out, from the least
// used: the foot, then LETTER and FONT.

import { TAB_FONT, TAB_H } from './config.js';
import { foldKey } from './fold.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { GAP, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import { railW } from './rail.js';
import * as kit from '../../sdk/uikit/index.js';

/** The widths of the two side columns: LETTERS has twelve letters across. */
const SIDE_W = 171;
const RIGHT_W = 276;

/** The most that they are dragged to. */
const SIDE_MAX_W = 340;
const RIGHT_MAX_W = 520;

/** The letters in a row of LETTERS, and its rows. */
export const GRID_COLS = 12;
export const GRID_ROWS = 8;

/** How tall a letter's place in LETTERS is, at least and at most. */
const CELL_MIN = 12;
const CELL_MAX = 28;

/** The buttons of the rail, as many as FONT_TOOLS and railSwitches() of font_editor.ts have. */
const RAIL_TOOLS = 6;
const RAIL_SWITCHES = 3;

/** A row of controls, with the space below it. */
const ROW_H = kit.size.ctrl + kit.size.gap;

const FONT_H = kit.size.title + 7 * ROW_H + kit.size.inner;
const LETTER_H = kit.size.title + 3 * ROW_H + kit.size.line + kit.size.inner;
const TRY_H = 88;

/** The least FONTS and LETTERS have before the pane under each goes, and the canvas before the foot does. */
const MIN_LIST_H = 60;
const MIN_GRID_H = kit.size.title + GRID_ROWS * CELL_MIN + ROW_H + kit.size.inner;
const MIN_MAIN_H = 200;

/** The rects the tab had last. */
let shown: Shell = {};

/**
 * The FONT tab's rects: the panes `fontsPane`, `fontPane`, `canvasPane`,
 * `lettersPane`, `letterPane`, `tryPane` and `gamePane`, and the `rail`. With
 * no font to show there are `fontsPane` and `nonePane` alone. A pane with no
 * room has no height, and a side folded away is the strip `leftShut` or
 * `rightShut`.
 */
export function fontShell(isShown: boolean): Shell {
    const room = bodyRect().h - 2 * GAP;
    const noFoot = room - GAP - TRY_H < MIN_MAIN_H;
    const high = noFoot ? room : room - GAP - TRY_H;
    const noFont = high - GAP - FONT_H < MIN_LIST_H;
    const noLetter = high - GAP - LETTER_H < MIN_GRID_H;
    const rail = railW(high, RAIL_TOOLS, RAIL_SWITCHES);
    const key = isShown
        ? `${foldKey(TAB_FONT)}:${widthKey(TAB_FONT)}:${noFoot}:${noFont}:${noLetter}:${rail}`
        : 'none';

    shown = screenLayout(`font:${key}`, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            isShown
                ? {
                      dir: 'col',
                      basis: 0,
                      grow: 1,
                      pad: GAP,
                      gap: GAP,
                      children: [
                          mainRow(noFont, noLetter, rail),
                          {
                              dir: 'row',
                              h: TRY_H,
                              gap: GAP,
                              hidden: noFoot,
                              children: [
                                  { id: 'tryPane', basis: 0, grow: 1 },
                                  { id: 'gamePane', w: columnW(TAB_FONT, 'right') },
                              ],
                          },
                      ],
                  }
                : {
                      dir: 'row',
                      basis: 0,
                      grow: 1,
                      pad: GAP,
                      gap: GAP,
                      children: [
                          { id: 'fontsPane', w: columnW(TAB_FONT, 'left') },
                          { id: 'nonePane', basis: 0, grow: 1 },
                      ],
                  },
            footNode(),
        ],
    }));
    return shown;
}

defineColumns(TAB_FONT, {
    left: { id: () => 'fonts', start: () => SIDE_W, min: () => SIDE_W, max: SIDE_MAX_W },
    right: { id: () => 'letters', start: () => RIGHT_W, min: () => RIGHT_W, max: RIGHT_MAX_W },
    rect: (side) => shown[side === 'left' ? 'leftCol' : 'rightCol'],
});

/** What is over the foot. */
function mainRow(noFont: boolean, noLetter: boolean, rail: number): DithrUiNode {
    return {
        dir: 'row',
        basis: 0,
        grow: 1,
        gap: GAP,
        children: [
            ...sideNodes(TAB_FONT, 'left', {
                dir: 'col',
                w: columnW(TAB_FONT, 'left'),
                gap: GAP,
                children: [
                    { id: 'fontsPane', basis: 0, grow: 1 },
                    { id: 'fontPane', h: FONT_H, hidden: noFont },
                ],
            }),
            { id: 'rail', w: rail },
            { id: 'canvasPane', basis: 0, grow: 1 },
            ...sideNodes(TAB_FONT, 'right', {
                dir: 'col',
                w: columnW(TAB_FONT, 'right'),
                gap: GAP,
                children: [
                    { id: 'lettersPane', basis: 0, grow: 1 },
                    { id: 'letterPane', h: LETTER_H, hidden: noLetter },
                ],
            }),
        ],
    };
}

/** The part of CANVAS that the letter is drawn in. */
export function canvasRect(pane: DithrRect): DithrRect {
    const { title } = kit.size;
    return { x: pane.x + 1, y: pane.y + title, w: pane.w - 2, h: Math.max(0, pane.h - title - 1) };
}

/** Whether LETTERS has room for + ADD… under its letters: with the panel dragged up it may not. */
export function hasFoot(pane: DithrRect): boolean {
    return pane.h >= MIN_GRID_H;
}

/**
 * The places of the letters in LETTERS: the first one's, and how far apart they are. With more
 * rows than the pane shows, `h` is that of those it does and there is a bar beside them.
 */
export function letterGrid(
    pane: DithrRect,
    rows = GRID_ROWS,
): DithrRect & { cellW: number; cellH: number } {
    const { title, inner } = kit.size;
    const w = pane.w - 2 * inner - (rows > GRID_ROWS ? kit.size.bar : 0);
    const foot = hasFoot(pane) ? ROW_H : 0;
    const room = Math.floor((pane.h - title - inner - foot) / GRID_ROWS);
    const cellW = Math.floor(w / GRID_COLS);
    const cellH = Math.max(CELL_MIN, Math.min(CELL_MAX, room));

    return {
        x: pane.x + inner,
        y: pane.y + title,
        w: cellW * GRID_COLS,
        h: cellH * GRID_ROWS,
        cellW,
        cellH,
    };
}
