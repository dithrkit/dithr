// ─── Tool buttons ────────────────────────────────────────────────────────────
//
// A toolbar is a row of small icon buttons: the tools of a tab, its switches
// and its one-key actions, so that they can be found and used without knowing
// the keys. A button names itself and its key in a tip when the pointer rests
// on it.
//
// The icons are 12 by 12 and one colour, drawn here in code: the editor has no
// sprite sheet of its own, and its palette is fixed.

import { CH, CW, FG, GUTFG, PANELBG, SELBG, SEPC, TABHOV, textMid } from './config.js';
import { hint } from './hint.js';
import { clamp } from './helpers.js';
import { fillRect, screenRect } from './layout.js';

/** Width and height of an icon. */
const ICON = 12;

/** Width and height of a button: its icon and two pixels around it. */
export const TOOL_BTN = ICON + 4;

/** The space between two groups of a toolbar. */
const GROUP_GAP = 4;

/** The space between two rows of a toolbar. */
const ROW_GAP = 1;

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

/** A row's width: its groups and the gaps between them. */
function rowW(row: ToolButton[][]): number {
    let width = (row.length - 1) * GROUP_GAP;
    for (const group of row) width += group.length * TOOL_BTN;
    return width;
}

/** The groups in `count` rows, in order, split so that the widest row is as narrow as can be. */
function evenRows(groups: ToolButton[][], count: number): ToolButton[][][] {
    if (count <= 1 || groups.length <= 1) return [groups];
    let best: ToolButton[][][] = [];
    let bestW = Infinity;
    for (let first = 1; first <= groups.length - (count - 1); first++) {
        const rows = [groups.slice(0, first), ...evenRows(groups.slice(first), count - 1)];
        const width = Math.max(...rows.map(rowW));
        if (width < bestW) {
            best = rows;
            bestW = width;
        }
    }
    return best;
}

/**
 * The rows a toolbar takes in a width: one when its groups fit, or the
 * fewest that do, with the groups shared out evenly.
 */
function toolbarRows(bar: Toolbar, maxW: number): ToolButton[][][] {
    const groups: ToolButton[][] = [[]];
    for (const btn of bar) {
        if (btn) groups[groups.length - 1].push(btn);
        else groups.push([]);
    }
    for (let count = 1; count < groups.length; count++) {
        const rows = evenRows(groups, count);
        if (Math.max(...rows.map(rowW)) <= maxW) return rows;
    }
    return groups.map((group) => [group]);
}

/** The room a toolbar takes when it has `maxW` across: a row, or more when its groups do not fit. */
export function toolbarSize(bar: Toolbar, maxW = Infinity): { w: number; h: number } {
    const rows = toolbarRows(bar, maxW);
    return {
        w: Math.max(...rows.map(rowW)),
        h: rows.length * TOOL_BTN + (rows.length - 1) * ROW_GAP,
    };
}

/**
 * The rect of every button of a toolbar whose top-left corner is at `x`, `y`,
 * in the toolbar's order. Its rows are centred over one another.
 */
function buttonRects(
    bar: Toolbar,
    x: number,
    y: number,
    maxW: number,
): { btn: ToolButton; rect: DithrRect }[] {
    const out: { btn: ToolButton; rect: DithrRect }[] = [];
    const rows = toolbarRows(bar, maxW);
    const width = Math.max(...rows.map(rowW));
    let top = y;
    for (const row of rows) {
        let left = x + Math.floor((width - rowW(row)) / 2);
        for (const group of row) {
            for (const btn of group) {
                out.push({ btn, rect: { x: left, y: top, w: TOOL_BTN, h: TOOL_BTN } });
                left += TOOL_BTN;
            }
            left += GROUP_GAP;
        }
        top += TOOL_BTN + ROW_GAP;
    }
    return out;
}

/**
 * Take the mouse for the toolbar `id` whose top-left corner is at `x`, `y`,
 * with `maxW` across. The id of the button pressed this frame, or null. Ask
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
    maxW = Infinity,
): string | null {
    let hit: string | null = null;
    for (const { btn, rect } of buttonRects(bar, x, y, maxW)) {
        const pressId = `${id}:${btn.id}`;
        const press = ui.press(pressId, ui.rect(rect.x, rect.y, rect.w, rect.h));
        if (press.pressed) hit = btn.id;
        if (press.hover) hovered = { id: pressId, text: btn.tip, rect, tipY };
    }
    return hit;
}

/**
 * Draw the toolbar whose top-left corner is at `x`, `y`, with `maxW` across.
 * `lit` tells which buttons are on: the tool chosen and the switches set.
 */
export function drawToolbar(
    id: string,
    bar: Toolbar,
    x: number,
    y: number,
    lit: (button: string) => boolean,
    maxW = Infinity,
): void {
    for (const { btn, rect } of buttonRects(bar, x, y, maxW)) {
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

// ─── Steppers ────────────────────────────────────────────────────────────────
//
// A stepper is a number between a minus and a plus button: a value that the
// keys change can be changed with the mouse. Shift makes a click count ten.

/** What the tips of a stepper's two buttons say. */
export interface StepperTips {
    less: string;
    more: string;
}

/** The width of a stepper's number, `chars` characters wide. */
function stepperValueW(chars: number): number {
    return chars * CW + 5;
}

/** A stepper's width when its number is `chars` characters wide. */
export function stepperW(chars: number): number {
    return 2 * TOOL_BTN + stepperValueW(chars);
}

/**
 * Take the mouse for the stepper `id` at `x`, `y`: how far to step the
 * number, 0 when neither button was pressed. A click steps by 1, or by `big`
 * with Shift. The presses are `<id>:minus` and `<id>:plus`.
 */
export function updateStepper(
    id: string,
    x: number,
    y: number,
    chars: number,
    tips: StepperTips,
    tipY: number | null = null,
    big = 10,
): number {
    const less: Toolbar = [{ id: 'minus', icon: ICONS.minus, tip: tips.less }];
    const more: Toolbar = [{ id: 'plus', icon: ICONS.plus, tip: tips.more }];
    const by = key.btn(key.LSHIFT) || key.btn(key.RSHIFT) ? big : 1;
    let step = 0;
    if (updateToolbar(id, less, x, y, tipY)) step = -by;
    if (updateToolbar(id, more, x + TOOL_BTN + stepperValueW(chars), y, tipY)) step = by;
    if (big > 1 && hovered !== null && hovered.id.startsWith(`${id}:`)) {
        hint(`Shift+click: ${big}`);
    }
    return step;
}

/** Draw the stepper `id` at `x`, `y` with its number as `text`, at most `chars` characters. */
export function drawStepper(id: string, x: number, y: number, chars: number, text: string): void {
    const valueW = stepperValueW(chars);
    const box = { x: x + TOOL_BTN, y, w: valueW, h: TOOL_BTN };
    drawToolbar(id, [{ id: 'minus', icon: ICONS.minus, tip: '' }], x, y, () => false);
    drawToolbar(id, [{ id: 'plus', icon: ICONS.plus, tip: '' }], box.x + valueW, y, () => false);
    fillRect(box, PANELBG);
    gfx.line(box.x, box.y, box.x + box.w - 1, box.y, SEPC);
    gfx.line(box.x, box.y + box.h - 1, box.x + box.w - 1, box.y + box.h - 1, SEPC);
    gfx.print(
        text,
        box.x + Math.floor((valueW - text.length * CW) / 2) + 1,
        textMid(y, TOOL_BTN),
        FG,
    );
}

/** Forget the button under the pointer: for a frame that draws no tip. */
export function clearToolTip(): void {
    hovered = null;
    toolTip = null;
}
