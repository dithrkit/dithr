// The picture on the title screen: the knight holds up the Ember, and the Warden bends over them.
// It is made of pieces of the sheet, drawn in the dim banks of the palette too, so it is drawn as
// it is, in no other light. The cover is the same picture.

import { DARK_RED, FIRE, NIGHT_GLOW, SPARK_COLOURS, TITLE_DARK, UNLIT } from './colours';
import { hashCell } from './rng';

interface Piece {
    sx: number;
    sy: number;
    w: number;
    h: number;
    /** Where it goes in the picture, which is 480 wide with its middle at 240. */
    x: number;
    y: number;
}

const WARDEN: Piece = { sx: 0, sy: 480, w: 358, h: 212, x: 61, y: 50 };
const LEDGE: Piece = { sx: 0, sy: 846, w: 480, h: 27, x: 0, y: 243 };
// The first of three pictures side by side, as the cape blows, and of four in a square
const KNIGHT: Piece = { sx: 0, sy: 692, w: 104, h: 112, x: 176, y: 140 };
const EMBER: Piece = { sx: 432, sy: 480, w: 40, h: 56, x: 244, y: 117 };
const CAPE = [0, 1, 2, 1];

const LOGO = { sx: 0, sy: 804, w: 355, h: 42 };
// Where DEEP starts in the logo. A narrow screen has it on a line of its own
const LOGO_SPLIT = 211;

const MIDDLE = 240;
const LEDGE_TOP = 243;
/** From the name to the edge that the knight stands on. */
const FIGURES_TALL = 195;
const EMBER_X = 264;
const EMBER_Y = 150;

/** The rings of the Ember's light on the dark: how far each reaches, and its colour. */
const HALO: [number, number][] = [
    [158, UNLIT],
    [112, NIGHT_GLOW],
    [70, DARK_RED],
];
const SPARKS = 14;

function draw(p: Piece, ox: number, oy: number, frameX = 0, frameY = 0): void {
    const sx = p.sx + frameX * p.w;
    const sy = p.sy + frameY * p.h;
    gfx.sspr(sx, sy, p.w, p.h, ox + p.x, oy + p.y, p.w, p.h);
}

function isNarrow(screenW: number): boolean {
    return screenW < LOGO.w + 4;
}

/** How tall the picture is with the name over it, down to the edge the knight stands on. */
export function titleHeight(screenW: number): number {
    return (isNarrow(screenW) ? 2 : 1) * LOGO.h + FIGURES_TALL;
}

/** Draw the picture in the middle of the screen, `top` pixels down, `time` seconds in. */
export function drawTitlePicture(screenW: number, top: number, time: number): void {
    const ox = math.flr(screenW / 2) - MIDDLE;
    const oy = top + titleHeight(screenW) - LEDGE_TOP;
    const step = math.flr(time * 10);

    // The light flickers with the flame, a little at a time
    gfx.cls(TITLE_DARK);
    const flicker = hashCell(step, 0, 5) % 3;
    gfx.clip(0, 0, screenW, oy + LEDGE_TOP + 4);
    for (const [r, colour] of HALO) {
        gfx.circfill(ox + EMBER_X, oy + EMBER_Y, r + flicker, colour);
    }
    gfx.clip();

    // The Warden breathes, and its fire dies down as it breathes out
    const out = time % 4 > 2.6;
    if (out) for (let i = 2; i < FIRE.length; i++) gfx.pal(FIRE[i], FIRE[i - 1]);
    draw(WARDEN, ox, oy + (out ? 1 : 0));
    gfx.pal();

    draw(LEDGE, ox, oy);
    draw(EMBER, ox, oy, step % 2, math.flr(step / 2) % 2);
    drawSparks(ox + EMBER_X, oy + EMBER_Y - 20, time);
    draw(KNIGHT, ox, oy, CAPE[math.flr(time * 2.5) % CAPE.length]);
    drawLogo(screenW, top);
}

/** Sparks that rise from the Ember, each on its own way and starting again when it is out. */
function drawSparks(x: number, y: number, time: number): void {
    for (let i = 0; i < SPARKS; i++) {
        const h = hashCell(i, 1, 9);
        const life = 2.2 + (h % 7) * 0.35;
        const age = (time + (h % 97) * 0.31) % life;
        const t = age / life;
        const drift = ((h >>> 8) % 61) - 30;
        const sx = x + drift * t + Math.sin(age * 3 + i) * 3;
        const colour = SPARK_COLOURS[math.flr(t * SPARK_COLOURS.length)];
        gfx.pset(math.flr(sx), math.flr(y - t * (60 + (h % 50))), colour);
    }
}

function drawLogo(screenW: number, top: number): void {
    const { sx, sy, w, h } = LOGO;
    const line = (from: number, wide: number, y: number): void => {
        gfx.sspr(sx + from, sy, wide, h, math.flr((screenW - wide) / 2), y, wide, h);
    };
    if (isNarrow(screenW)) {
        line(0, LOGO_SPLIT, top);
        line(LOGO_SPLIT, w - LOGO_SPLIT, top + h);
    } else {
        line(0, w, top);
    }
}
