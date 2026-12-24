// The title: the seal burns with blue fire in the dark, and the name of the game stands over it.
// menus.ts draws what can be chosen under it.

import { fillEllipse, view } from './arena';
import {
    BLUES,
    FLAMES,
    FLAME_FRAMES,
    LOGO,
    NAME_COLS,
    PIECES,
    COL_RUNE,
    COL_SLATE,
    COL_STONE,
    COL_STONE_DARK,
    COL_BLACK,
} from './sheet';

/** The middle of the seal, from the top of all that the title draws, and how high all of that is. */
const SEAL_AT = 140;
const HIGH = 246;
/** The flames stand on an ellipse, half so wide and so high. */
const RIM = { w: 119, h: 66 };
const FLAME_COUNT = 40;
/** Seconds a picture of a flame lasts. */
const FLICKER = 0.08;
/** Seconds until the fire has run round the seal, until the name begins to burn in, and that it takes. */
const CATCHES = 0.9;
const BURNS_AT = 0.7;
const BURNS = 0.8;
const SPARKS = 26;

/** A flame on the rim: where its foot is from the middle, its size in FLAMES, and what it began with. */
interface Tongue {
    x: number;
    y: number;
    size: number;
    ahead: number;
    /** When it catches fire, as a share of CATCHES. */
    lit: number;
}
/** The large ones behind the seal, those at its sides, and the small ones in front. */
const tongues: Tongue[][] = [[], [], []];
for (let i = 0; i < FLAME_COUNT; i++) {
    const at = (i / FLAME_COUNT) * 2 * Math.PI + 0.12;
    const side = Math.sin(at);
    const size = side < -0.2 ? 0 : side < 0.5 ? 1 : 2;
    tongues[size].push({
        x: math.flr(Math.cos(at) * RIM.w),
        y: math.flr(side * RIM.h) + 5,
        size,
        ahead: (i * 7) % FLAME_FRAMES,
        // From the front round both sides to the back
        lit: (1 - side) / 2,
    });
}

/** The name in one line, and in two for a window that is too narrow, as on a phone held upright. */
const ONE_LINE = [{ x: 0, y: 0, parts: [{ from: 0, to: LOGO.w, top: 0, foot: LOGO.h }] }];
/** How much higher the first of two lines stands. */
const LINE_UP = 54;
/** Between the two lines the head of the k stands over the end of the e. */
const [CUT_LEFT, CUT_RIGHT, CUT_Y] = [127, 131, 20];
const TWO_LINES = [
    {
        x: 82,
        y: -LINE_UP,
        parts: [
            { from: 0, to: CUT_LEFT, top: 0, foot: LOGO.h },
            { from: CUT_LEFT, to: CUT_RIGHT, top: CUT_Y, foot: LOGO.h },
        ],
    },
    {
        x: -61,
        y: 0,
        parts: [
            { from: CUT_LEFT, to: CUT_RIGHT, top: 0, foot: CUT_Y },
            { from: CUT_RIGHT, to: LOGO.w, top: 0, foot: LOGO.h },
        ],
    },
];

function isNarrow(): boolean {
    return view.w < LOGO.w + 8;
}

/** The top of what the title draws: all of it is in the middle of the window. */
function top(): number {
    const more = isNarrow() ? LINE_UP : 0;
    return math.flr((view.h - HIGH - more) / 2) + more;
}

/** Where the row of choices is, by its middle line. */
export function choicesY(): number {
    return top() + HIGH - 14;
}

/** Draw the seal in its fire. `clock` is the seconds since the title came. */
export function drawBurningSeal(clock: number): void {
    const x = math.flr(view.w / 2);
    const y = top() + SEAL_AT;
    gfx.cls(0);
    drawGlow(x, y, math.min(1, clock / CATCHES));

    // The stone is darker than in the arena, and its lines burn
    const { sx, sy, w, h } = PIECES.seal;
    gfx.pal(COL_BLACK, BLUES[math.flr(clock * 5) % 6 === 0 ? 1 : 2]);
    gfx.pal(COL_STONE, COL_STONE_DARK);
    gfx.pal(COL_STONE_DARK, COL_SLATE);
    gfx.pal(COL_SLATE, 9);
    gfx.pal(COL_RUNE, BLUES[4]);
    gfx.sspr(sx, sy, w, h, x - 117, y - 65, w, h);
    gfx.pal();

    drawSparks(x, y, clock);
    for (const group of tongues) drawFire(group, x, y, clock);
}

function drawGlow(x: number, y: number, part: number): void {
    for (const [wide, dots] of [
        [178, 0x8020],
        [152, 0xa0a0],
        [132, 0xa5a5],
    ]) {
        gfx.fillp(dots);
        const { w, h } = { w: wide * part, h: wide * 0.62 * part };
        if (w > 2) fillEllipse(x, y - 6, w, h, BLUES[0]);
    }
    gfx.fillp(0);
}

/** Draw flames as one fire: a colour of all of them at a time, from the darkest to the brightest. */
function drawFire(group: Tongue[], x: number, y: number, clock: number): void {
    const frame = math.flr(clock / FLICKER);
    for (const blue of BLUES) gfx.palt(blue, true);
    for (const blue of BLUES) {
        gfx.palt(blue, false);
        for (const { x: dx, y: dy, size, ahead, lit } of group) {
            if (clock < lit * CATCHES) continue;
            const { sx, sy, w, h } = FLAMES[size];
            const from = sx + ((frame + ahead) % FLAME_FRAMES) * w;
            gfx.sspr(from, sy, w, h, x + dx - w / 2, y + dy - h, w, h);
        }
        gfx.palt(blue, true);
    }
    gfx.palt();
}

/** Sparks fly up from the fire. */
function drawSparks(x: number, y: number, clock: number): void {
    if (clock < CATCHES) return;
    for (let i = 0; i < SPARKS; i++) {
        const life = clock * (0.22 + (i % 5) * 0.03) + i * 0.618;
        const part = life % 1;
        const at = (i * 2.4 + math.flr(life) * 1.7) % (2 * Math.PI);
        const px = x + Math.cos(at) * RIM.w + Math.sin(life * 9 + i) * 4;
        const py = y + Math.sin(at) * RIM.h - 24 - part * 90;
        gfx.pset(px, py, part < 0.35 ? BLUES[3] : part < 0.7 ? BLUES[2] : BLUES[1]);
    }
}

/** Draw the name of the game. At first it burns in, from its foot to its top. */
export function drawLogo(clock: number): void {
    const part = math.clamp((clock - BURNS_AT) / BURNS, 0, 1);
    if (part === 0) return;
    const { h } = LOGO;
    const from = math.flr(h * (1 - part));
    drawName(from, h);
    if (part === 1) return;
    // The line that burns
    for (const [rows, blue] of [
        [7, BLUES[2]],
        [4, BLUES[4]],
    ]) {
        for (const col of NAME_COLS) gfx.pal(col, blue);
        drawName(from, math.min(from + rows, h));
    }
    gfx.pal();
}

/** Draw the rows of the name between two heights, in each of its lines. */
function drawName(from: number, to: number): void {
    const left = math.flr((view.w - LOGO.w) / 2);
    for (const line of isNarrow() ? TWO_LINES : ONE_LINE) {
        for (const part of line.parts) {
            const y = math.max(from, part.top);
            const w = part.to - part.from;
            const h = math.min(to, part.foot) - y;
            if (h <= 0) continue;
            const x = left + line.x + part.from;
            gfx.sspr(LOGO.sx + part.from, LOGO.sy + y, w, h, x, top() + line.y + y, w, h);
        }
    }
}

/** Draw the little flame that marks a choice, by the middle of its foot. */
export function drawMark(x: number, y: number, clock: number): void {
    const { sx, sy, w, h } = FLAMES[3];
    const frame = math.flr(clock / FLICKER) % FLAME_FRAMES;
    gfx.sspr(sx + frame * w, sy, w, h, x - 4, y - h, w, h);
}
