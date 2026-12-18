// ─── Tool buttons ────────────────────────────────────────────────────────────
//
// A toolbar is a row of small icon buttons: the tools of a tab, its switches
// and its one-key actions, so that they can be found and used without knowing
// the keys. A button names itself and its key in a tip when the pointer rests
// on it.
//
// The icons are 12 by 12 and one colour, drawn here in code: the editor has no
// sprite sheet of its own, and its palette is fixed.

import { CH, CW, FG, GUTFG, PANELBG, SELBG, SEPC, TABHOV } from './config.js';
import { clamp } from './helpers.js';
import { fillRect, screenRect } from './layout.js';

/** Width and height of an icon. */
const ICON = 12;

/** Width and height of a button: its icon and two pixels around it. */
export const TOOL_BTN = ICON + 4;

/** The space between two groups of a toolbar. */
const GROUP_GAP = 4;

/** An icon as rows of lit pixels: [x, y, length]. */
type Icon = number[][];

/** A button of a toolbar. */
export interface ToolButton {
    /** Names the button in its toolbar: its press is `<toolbar>:<id>`. */
    id: string;
    icon: Icon;
    /** What the tip says: the button's name and its key. */
    tip: string;
}

/** A toolbar's buttons from left to right; null is the gap between two groups. */
export type Toolbar = (ToolButton | null)[];

/** The tip of the button under the pointer: its text, its box and the button's press id. */
export interface ToolTip {
    id: string;
    text: string;
    box: DithrRect;
}

/** The tip as it was last drawn, or null when the pointer is on no button. */
export let toolTip: ToolTip | null = null;

/** The button under the pointer this frame, with where its tip opens when not above it. */
let hovered: { id: string; text: string; rect: DithrRect; tipY: number | null } | null = null;

/** An icon from its picture: `#` is a lit pixel. */
function icon(...rows: string[]): Icon {
    const runs: Icon = [];
    for (let y = 0; y < rows.length; y++) {
        let x = 0;
        while (x < rows[y].length) {
            if (rows[y][x] !== '#') {
                x++;
                continue;
            }
            let end = x;
            while (end < rows[y].length && rows[y][end] === '#') end++;
            runs.push([x, y, end - x]);
            x = end;
        }
    }
    return runs;
}

/** An icon turned over its diagonal: what was across is down. */
function turned(...rows: string[]): Icon {
    const out: string[] = [];
    for (let x = 0; x < rows[0].length; x++) {
        out.push(rows.map((row) => row[x]).join(''));
    }
    return icon(...out);
}

/** An icon turned left to right. */
function mirrored(...rows: string[]): Icon {
    return icon(...rows.map((row) => row.split('').reverse().join('')));
}

const UNDO = [
    '............',
    '....#.......',
    '...##.......',
    '..########..',
    '.##########.',
    '..###....##.',
    '...##....##.',
    '....#....##.',
    '.........##.',
    '.........##.',
    '....######..',
    '....#####...',
];

const MIRROR = [
    '.....##.....',
    '.....##.....',
    '............',
    '...#.##.#...',
    '..##.##.##..',
    '.###....###.',
    '.###....###.',
    '..##.##.##..',
    '...#.##.#...',
    '............',
    '.....##.....',
    '.....##.....',
];

const FLIP = [
    '............',
    '....#..#....',
    '...##..##...',
    '..###..#.#..',
    '.####..#..#.',
    '#####..#...#',
    '#####..#...#',
    '.####..#..#.',
    '..###..#.#..',
    '...##..##...',
    '....#..#....',
    '............',
];

/** The icons, by what they stand for. */
export const ICONS = {
    pen: icon(
        '........##..',
        '.......#..#.',
        '......#....#',
        '.....#....#.',
        '....#....#..',
        '...#....#...',
        '..#....#....',
        '.##...#.....',
        '.#.#.#......',
        '.#..#.......',
        '.###........',
        '............',
    ),
    eraser: icon(
        '............',
        '............',
        '......#####.',
        '.....#....##',
        '....#....#.#',
        '...#....#..#',
        '..######..#.',
        '..######.#..',
        '..#######...',
        '..######....',
        '............',
        '............',
    ),
    fill: icon(
        '............',
        '.....#......',
        '....#.#.....',
        '...#...#....',
        '..#.....#...',
        '.#.......#..',
        '#########.#.',
        '.#######..#.',
        '..#####..###',
        '...###...###',
        '....#.....#.',
        '............',
    ),
    rect: icon(
        '............',
        '############',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '############',
        '............',
    ),
    line: icon(
        '............',
        '..........##',
        '.........##.',
        '........##..',
        '.......##...',
        '......##....',
        '.....##.....',
        '....##......',
        '...##.......',
        '..##........',
        '.##.........',
        '............',
    ),
    circle: icon(
        '....####....',
        '..##....##..',
        '.#........#.',
        '.#........#.',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '.#........#.',
        '.#........#.',
        '..##....##..',
        '....####....',
    ),
    select: icon(
        '##.##..##.##',
        '#..........#',
        '............',
        '#..........#',
        '#..........#',
        '............',
        '............',
        '#..........#',
        '#..........#',
        '............',
        '#..........#',
        '##.##..##.##',
    ),
    filled: icon(
        '....####....',
        '..########..',
        '.##########.',
        '.##########.',
        '############',
        '############',
        '############',
        '############',
        '.##########.',
        '.##########.',
        '..########..',
        '....####....',
    ),
    dither: icon(
        '##..##..##..',
        '##..##..##..',
        '..##..##..##',
        '..##..##..##',
        '##..##..##..',
        '##..##..##..',
        '..##..##..##',
        '..##..##..##',
        '##..##..##..',
        '##..##..##..',
        '..##..##..##',
        '..##..##..##',
    ),
    undo: icon(...UNDO),
    redo: mirrored(...UNDO),
    save: icon(
        '###########.',
        '#.#.....#.##',
        '#.#.....#..#',
        '#.#.....#..#',
        '#.#######..#',
        '#..........#',
        '#..........#',
        '#.########.#',
        '#.#......#.#',
        '#.#......#.#',
        '#.#......#.#',
        '############',
    ),
    stop: icon(
        '............',
        '............',
        '..########..',
        '..########..',
        '..########..',
        '..########..',
        '..########..',
        '..########..',
        '..########..',
        '..########..',
        '............',
        '............',
    ),
    hash: icon(
        '............',
        '............',
        '....#..#....',
        '....#..#....',
        '..########..',
        '....#..#....',
        '....#..#....',
        '..########..',
        '....#..#....',
        '....#..#....',
        '............',
        '............',
    ),
    bin: icon(
        '............',
        '.....##.....',
        '..########..',
        '............',
        '...######...',
        '...#.##.#...',
        '...#.##.#...',
        '...#.##.#...',
        '...#.##.#...',
        '...######...',
        '............',
        '............',
    ),
    minus: icon(
        '............',
        '............',
        '............',
        '............',
        '............',
        '..########..',
        '..########..',
        '............',
        '............',
        '............',
        '............',
        '............',
    ),
    plus: icon(
        '............',
        '............',
        '.....##.....',
        '.....##.....',
        '.....##.....',
        '..########..',
        '..########..',
        '.....##.....',
        '.....##.....',
        '.....##.....',
        '............',
        '............',
    ),
    mirrorX: icon(...MIRROR),
    mirrorY: turned(...MIRROR),
    flipH: icon(...FLIP),
    flipV: turned(...FLIP),
    rotate: icon(
        '....#####...',
        '..##.....#.#',
        '.#........##',
        '.#.......###',
        '#...........',
        '#...........',
        '#..........#',
        '#..........#',
        '.#........#.',
        '.#........#.',
        '..##....##..',
        '....####....',
    ),
    size: icon(
        '#####..#####',
        '#...#..#...#',
        '#...#..#...#',
        '#...#..#...#',
        '#####..#####',
        '............',
        '............',
        '#####..#####',
        '#...#..#...#',
        '#...#..#...#',
        '#...#..#...#',
        '#####..#####',
    ),
    play: icon(
        '............',
        '..##........',
        '..####......',
        '..######....',
        '..########..',
        '..##########',
        '..##########',
        '..########..',
        '..######....',
        '..####......',
        '..##........',
        '............',
    ),
    object: icon(
        '.....##.....',
        '....####....',
        '...##..##...',
        '..##....##..',
        '.##..##..##.',
        '##..####..##',
        '##..####..##',
        '.##..##..##.',
        '..##....##..',
        '...##..##...',
        '....####....',
        '.....##.....',
    ),
    grid: icon(
        '...#....#...',
        '...#....#...',
        '...#....#...',
        '############',
        '...#....#...',
        '...#....#...',
        '...#....#...',
        '...#....#...',
        '############',
        '...#....#...',
        '...#....#...',
        '...#....#...',
    ),
    speaker: icon(
        '............',
        '.....#......',
        '....##...#..',
        '...###.#..#.',
        '.#####..#.#.',
        '.#####..#.#.',
        '.#####..#.#.',
        '.#####..#.#.',
        '...###.#..#.',
        '....##...#..',
        '.....#......',
        '............',
    ),
    repeat: icon(
        '............',
        '....####.#..',
        '...#....##..',
        '..#....###..',
        '..#.........',
        '............',
        '.........#..',
        '.........#..',
        '..###....#..',
        '..##....#...',
        '..#.####....',
        '............',
    ),
    ghost: icon(
        '.....##.....',
        '...##..##...',
        '.##......##.',
        '#..........#',
        '.##......##.',
        '...##..##...',
        '.##..##..##.',
        '#..........#',
        '.##......##.',
        '...##..##...',
        '.....##.....',
        '............',
    ),
    autoTile: icon(
        '.....##.....',
        '.....##.....',
        '....####....',
        '....####....',
        '..########..',
        '############',
        '############',
        '..########..',
        '....####....',
        '....####....',
        '.....##.....',
        '.....##.....',
    ),
    minimap: icon(
        '############',
        '#..........#',
        '#..........#',
        '#..........#',
        '#..........#',
        '#....#######',
        '#....#.....#',
        '#....#.....#',
        '#....#.....#',
        '#....#.....#',
        '#....#.....#',
        '############',
    ),
};

/** The rect of every button of a toolbar whose top-left corner is at `x`, `y`, in its order. */
function buttonRects(bar: Toolbar, x: number, y: number): { btn: ToolButton; rect: DithrRect }[] {
    const out: { btn: ToolButton; rect: DithrRect }[] = [];
    let left = x;
    for (const btn of bar) {
        if (btn) out.push({ btn, rect: { x: left, y, w: TOOL_BTN, h: TOOL_BTN } });
        left += btn ? TOOL_BTN : GROUP_GAP;
    }
    return out;
}

/**
 * Take the mouse for the toolbar `id` whose top-left corner is at `x`, `y`.
 * The id of the button pressed this frame, or null. Ask
 * before the panel the toolbar lies on, so that a press on a button is the
 * button's. The tip of the button under the pointer opens above it, or with
 * its top at `tipY` when that is given.
 */
export function updateToolbar(
    id: string,
    bar: Toolbar,
    x: number,
    y: number,
    tipY: number | null = null,
): string | null {
    let hit: string | null = null;
    for (const { btn, rect } of buttonRects(bar, x, y)) {
        const pressId = `${id}:${btn.id}`;
        const press = ui.press(pressId, ui.rect(rect.x, rect.y, rect.w, rect.h));
        if (press.pressed) hit = btn.id;
        if (press.hover) hovered = { id: pressId, text: btn.tip, rect, tipY };
    }
    return hit;
}

/**
 * Draw the toolbar whose top-left corner is at `x`, `y`.
 * `lit` tells which buttons are on: the tool chosen and the switches set.
 */
export function drawToolbar(
    id: string,
    bar: Toolbar,
    x: number,
    y: number,
    lit: (button: string) => boolean,
): void {
    for (const { btn, rect } of buttonRects(bar, x, y)) {
        const on = lit(btn.id);
        const hover = hovered !== null && hovered.id === `${id}:${btn.id}`;
        fillRect(rect, on ? SELBG : hover ? TABHOV : PANELBG);
        gfx.rect(rect.x, rect.y, rect.x + rect.w - 1, rect.y + rect.h - 1, on ? FG : SEPC);
        for (const [runX, runY, len] of btn.icon) {
            const px = rect.x + 2 + runX;
            const py = rect.y + 2 + runY;
            gfx.line(px, py, px + len - 1, py, on || hover ? FG : GUTFG);
        }
    }
}

/**
 * Draw the tip of the button under the pointer, within the tab area. Call it
 * last, so that it lies over the tab, and every frame: it forgets the button
 * for the next one.
 */
export function drawToolTip(): void {
    toolTip = null;
    if (!hovered) return;
    const { id, text, rect, tipY } = hovered;
    hovered = null;
    // No tip under a drag
    if (mouse.btn(mouse.LEFT) || mouse.btn(mouse.RIGHT) || mouse.btn(mouse.MIDDLE)) return;
    const screen = screenRect();
    const boxW = text.length * CW + 5;
    const boxH = CH + 4;
    const box = {
        x: clamp(rect.x, screen.x + 1, Math.max(screen.x + 1, screen.x + screen.w - boxW - 1)),
        y: tipY ?? rect.y - boxH - 1,
        w: boxW,
        h: boxH,
    };
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    gfx.print(text, box.x + 3, box.y + 2, FG);
    toolTip = { id, text, box };
}

/** Forget the button under the pointer: for a frame that draws no tip. */
export function clearToolTip(): void {
    hovered = null;
    toolTip = null;
}
