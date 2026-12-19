// ─── The canvas of the FONT tab ──────────────────────────────────────────────
//
// The letter as large as it fits, between the two beside it in the text of TRY
// IT; the edge that sets its width, with the gap after it; and the lines that
// go for the whole font. Here is where those are and how they are drawn. What
// the mouse does to them is in font_editor.ts.

import {
    UI_BLACK,
    UI_BLUE,
    UI_DARK_GREY,
    UI_GREEN,
    UI_LIGHT_GREY,
    UI_ORANGE,
    UI_PANEL,
    UI_PINK,
    UI_RAISED,
    UI_SHADE,
    UI_WHITE,
} from './config.js';
import { ITALIC, lettersOf, slantOf } from './fonts.js';
import type { Font, Letter, Style } from './fonts.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

// ─── A letter as it is, small ────────────────────────────────────────────────

/** The lit pixels of each letter in runs, [x, y, length], as they were last drawn. */
const runsOf = new WeakMap<Letter, number[][]>();

/** The lit pixels of a letter in runs along its rows: [x, y, length]. */
function letterRuns(letter: Letter): number[][] {
    const known = runsOf.get(letter);
    if (known) return known;
    const runs: number[][] = [];

    letter.rows.forEach((row, y) => {
        let rest = row >>> 0;
        let x = 0;
        while (rest !== 0) {
            const skip = Math.clz32(rest);
            x += skip;
            rest = (rest << skip) >>> 0;
            const len = Math.clz32(~rest >>> 0);
            runs.push([x, y, len]);
            x += len;
            rest = len >= 32 ? 0 : (rest << len) >>> 0;
        }
    });
    runsOf.set(letter, runs);
    return runs;
}

/** Draw a letter `zoom` times its size, in its first `cols` columns and inside `clip`. */
export function drawLetter(
    letter: Letter,
    cols: number,
    x: number,
    y: number,
    zoom: number,
    col: number,
    clip: DithrRect,
    lean: (row: number) => number = () => 0,
): void {
    for (const [from, row, len] of letterRuns(letter)) {
        const to = Math.min(from + len, cols);
        const shift = x + lean(row) * zoom;
        const left = Math.max(clip.x, shift + from * zoom);
        const top = Math.max(clip.y, y + row * zoom);
        const right = Math.min(clip.x + clip.w, shift + to * zoom) - 1;
        const foot = Math.min(clip.y + clip.h, y + (row + 1) * zoom) - 1;
        if (left <= right && top <= foot) gfx.rectfill(left, top, right, foot, col);
    }
}

// ─── Where things are ────────────────────────────────────────────────────────

/** Where a letter is on the canvas, and how large a pixel of it is shown. */
export interface FontBoard {
    rect: DithrRect;
    /** The corner of its first pixel. */
    x: number;
    y: number;
    zoom: number;
}

/** The largest that a pixel is shown, and the room left at either side and at the top and foot. */
const ZOOM_MAX = 32;
const SIDE_ROOM = 68;
const TOP_ROOM = 7;

/** Where a letter `width` wide is, in a font `height` high. */
export function fontBoard(rect: DithrRect, width: number, height: number): FontBoard {
    const zoom = Math.max(
        1,
        Math.min(
            ZOOM_MAX,
            Math.floor((rect.w - 2 * SIDE_ROOM) / width),
            Math.floor((rect.h - 2 * TOP_ROOM) / height),
        ),
    );
    return {
        rect,
        x: rect.x + ((rect.w - width * zoom) >> 1),
        y: rect.y + ((rect.h - height * zoom) >> 1),
        zoom,
    };
}

/** The pixel of the letter under a point: it may be outside it. */
export function pixelAt(board: FontBoard, x: number, y: number): { x: number; y: number } {
    return {
        x: Math.floor((x - board.x) / board.zoom),
        y: Math.floor((y - board.y) / board.zoom),
    };
}

/** The line between two pixels that is nearest to a point: 0 is before the first. */
export function lineAt(board: FontBoard, x: number, y: number): { col: number; row: number } {
    return {
        col: Math.round((x - board.x) / board.zoom),
        row: Math.round((y - board.y) / board.zoom),
    };
}

/** The lines across the canvas: those over and under the letters, and where the slant changes. */
export type LineName = 'capitals' | 'small' | 'baseline' | 'right' | 'left';

interface Line {
    name: LineName;
    text: string;
    row: number;
    col: number;
}

/** The lines shown with a style, from the top. */
function linesOf(font: Font, style: Style): Line[] {
    const { lines, italic, baseline } = font;

    if (style === ITALIC) {
        if (!italic) return [];
        return [
            { name: 'right', text: 'leans right', row: italic.right, col: UI_PINK },
            { name: 'left', text: 'leans left', row: italic.left, col: UI_PINK },
        ];
    }
    return [
        { name: 'capitals', text: 'capitals', row: lines.capitals, col: UI_BLUE },
        { name: 'small', text: 'small', row: lines.small, col: UI_BLUE },
        { name: 'baseline', text: 'baseline', row: baseline, col: UI_ORANGE },
    ];
}

/** The label of a line, which it is dragged by: it stands on the line, and `left` hangs from it. */
function labelRect(board: FontBoard, line: Line): DithrRect {
    const y = board.y + line.row * board.zoom;
    return {
        x: board.rect.x + 2,
        y: line.name === 'left' ? y + 1 : y - kit.size.line + 1,
        w: kit.textW(line.text) + 6,
        h: kit.size.line,
    };
}

/** The line whose label is under a point, or null. */
export function lineUnder(
    board: FontBoard,
    font: Font,
    style: Style,
    x: number,
    y: number,
): LineName | null {
    // The one drawn last lies over the others
    const found = linesOf(font, style)
        .reverse()
        .find((line) => {
            const at = labelRect(board, line);
            return x >= at.x && x < at.x + at.w && y >= at.y && y < at.y + at.h;
        });
    return found?.name ?? null;
}

/** Whether a point is on the edge that sets the width: more of it is outside the letter than in. */
export function onEdge(board: FontBoard, cols: number, x: number): boolean {
    const edge = board.x + cols * board.zoom;
    return x >= edge - 2 && x <= edge + 6;
}

// ─── Drawing it ──────────────────────────────────────────────────────────────

/** A line of dashes across a rect. */
function dashes(rect: DithrRect, y: number, col: number): void {
    if (y < rect.y || y >= rect.y + rect.h) return;
    for (let x = rect.x; x < rect.x + rect.w; x += 6) {
        gfx.line(x, y, Math.min(x + 3, rect.x + rect.w - 1), y, col);
    }
}

/** The letters beside the one shown in the text of TRY IT, or `n` on either side. */
function besides(char: string): [string, string] {
    const at = st.fontTry.indexOf(char);
    if (at < 0) return ['n', 'n'];
    return [st.fontTry[at - 1] ?? ' ', st.fontTry[at + 1] ?? ' '];
}

/** What is drawn on the canvas. */
export interface Shown {
    font: Font;
    style: Style;
    char: string;
    letter: Letter;
    /** How many of its columns show. */
    cols: number;
    /** A letter to draw over, where this one is not drawn: the regular one under a bold one. */
    ghost: Letter | null;
    /** The pixel under the pointer, to light. */
    aim: { x: number; y: number } | null;
    /** The edge or the line under the pointer, or dragged. */
    lit: 'edge' | LineName | null;
}

/** Draw the canvas. */
export function drawCanvas(board: FontBoard, shown: Shown): void {
    const { rect, x, y, zoom } = board;
    const { font, style, letter, cols, ghost, lit } = shown;
    const letters = lettersOf(font, style);
    const lean = (row: number): number => (style === ITALIC ? slantOf(font, row) : 0);
    const wide = cols * zoom;
    const tall = font.height * zoom;

    kit.fill(rect, UI_BLACK);
    // The letters beside it, as far apart as they are in a game
    const [last, next] = besides(shown.char).map((char) => {
        const other = letters.get(char);
        return other && { letter: other, cols: font.mono || other.width };
    });
    if (last) {
        const left = x - (last.cols + font.gap) * zoom;
        drawLetter(last.letter, last.cols, left, y, zoom, UI_SHADE, rect, lean);
    }
    if (next) {
        const left = x + wide + font.gap * zoom;
        drawLetter(next.letter, next.cols, left, y, zoom, UI_SHADE, rect, lean);
    }

    kit.fill({ x, y, w: wide, h: tall }, UI_PANEL);
    if (zoom >= 4) {
        for (let col = 0; col <= cols; col++) {
            gfx.line(x + col * zoom, y, x + col * zoom, y + tall, UI_RAISED);
        }
        for (let row = 0; row <= font.height; row++) {
            gfx.line(x, y + row * zoom, x + wide, y + row * zoom, UI_RAISED);
        }
    }
    if (ghost) drawLetter(ghost, cols, x, y, zoom, UI_RAISED, rect);
    const inset = zoom >= 4 ? 1 : 0;
    if (inset) {
        // A pixel apart, so that they can be counted
        letterRuns(letter).forEach(([from, row, len]) => {
            for (let col = from; col < Math.min(from + len, cols); col++) {
                const left = x + (col + lean(row)) * zoom + 1;
                const top = y + row * zoom + 1;
                gfx.rectfill(left, top, left + zoom - 2, top + zoom - 2, UI_WHITE);
            }
        });
    } else drawLetter(letter, cols, x, y, zoom, UI_WHITE, rect, lean);
    if (shown.aim) {
        const { aim } = shown;
        const cell = { x: x + aim.x * zoom, y: y + aim.y * zoom, w: zoom + inset, h: zoom + inset };
        kit.edge(cell, UI_LIGHT_GREY);
    }

    for (const line of linesOf(font, style)) {
        const label = labelRect(board, line);
        const col = lit === line.name ? UI_WHITE : line.col;
        dashes(rect, y + line.row * zoom, col);
        kit.label({ ...label, x: label.x + 3 }, line.text, { col, cut: false });
    }
    drawEdge(board, cols, font.gap, lit === 'edge', style !== ITALIC);
}

/** Draw the edge that sets the width, with its handle, and where the gap after it ends. */
function drawEdge(
    board: FontBoard,
    cols: number,
    gap: number,
    isLit: boolean,
    isFree: boolean,
): void {
    const { rect, x, zoom } = board;
    const at = x + cols * zoom;
    const end = at + gap * zoom;
    const col = !isFree ? UI_DARK_GREY : isLit ? UI_WHITE : UI_GREEN;
    const top = rect.y + 2;
    const foot = rect.y + rect.h - 3;

    if (gap > 0 && end < rect.x + rect.w) {
        for (let dot = top; dot <= foot; dot += 4) gfx.pset(end, dot, UI_DARK_GREY);
    }
    kit.fill({ x: at, y: top, w: isFree ? 3 : 1, h: foot - top + 1 }, col);
    if (!isFree) return;
    const handle = { x: at - 2, y: rect.y + (rect.h >> 1) - 8, w: 7, h: 16 };
    kit.fill(handle, col);
    for (const bar of [2, 4]) {
        gfx.line(handle.x + bar, handle.y + 5, handle.x + bar, handle.y + 10, UI_BLACK);
    }
    kit.label({ x: at + 6, y: rect.y + 2, w: 60, h: kit.size.line }, 'width', { col, cut: false });
}
