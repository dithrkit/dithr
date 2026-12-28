// Drawing figures. A figure is a block of sprites, side by side on the sheet.
//
// What stands is drawn from the back of the room to the front: a figure goes behind the top of
// a gravestone it stands behind, and before one it stands in front of.

import { view } from './room';
import { OVER_RISE } from './shades';
import { COL_NIGHT, TILE } from './sprites';
import { spriteAt, world } from './world';

/** Draw a block of `w` by `h` sprites. */
export function drawArt(
    sprite: number,
    x: number,
    y: number,
    w: number,
    h: number,
    flipX = false,
    flipY = false,
): void {
    gfx.spr(sprite, x, y, w, h, flipX, flipY);
}

/** The stems of a thicket: its green in shade and in light, and its thorns. */
const STEM_SHADE = 96;
const STEM_LIT = 97;
const THORN = 60;
/** From one stem of a thicket to the next, and from one thorn of a stem to the next, in pixels. */
const STEM_STEP = 6;
const THORN_STEP = 7;

/** Where a stem is, `up` pixels above the ground: each winds in its own way, and leans inwards. */
function stemAt(stem: number, up: number, w: number): number {
    const home = 3 + stem * STEM_STEP;
    const lean = ((w / 2 - home) * up) / 160;
    return Math.round(home + lean + Math.sin(up / (5 + (stem % 3)) + stem * 2.4) * 4);
}

/**
 * Draw a thicket of black briar that climbs a wall, in pixels: stems that wind across each
 * other, the tallest in the middle, with the dark round each so that they stand apart.
 */
export function drawThicket(x: number, y: number, w: number, h: number): void {
    const stems = math.flr((w - 4) / STEM_STEP) + 1;
    const foot = y + h - 1;
    // Every other stem first, and then those that cross before them
    for (const first of [1, 0]) {
        for (let stem = first; stem < stems; stem += 2) {
            const off = Math.abs(stem / (stems - 1) - 0.5) * 2;
            const tall = math.flr(h * (1 - 0.45 * off * off)) - ((stem * 5) % 7);
            for (let up = -1; up <= tall; up++) {
                const left = x + stemAt(stem, Math.max(up, 0), w);
                gfx.line(left - 1, foot - up, left + 2, foot - up, COL_NIGHT);
            }
            for (let up = 0; up < tall; up++) {
                const left = x + stemAt(stem, up, w);
                gfx.pset(left, foot - up, STEM_LIT);
                gfx.pset(left + 1, foot - up, STEM_SHADE);
                if ((up + stem * 3) % THORN_STEP !== 0) continue;
                const side = (up + stem) % 2 === 0 ? -1 : 2;
                gfx.pset(left + side, foot - up, THORN);
                gfx.pset(left + side * 2 - (side > 0 ? 1 : 0), foot - up - 1, THORN);
            }
        }
    }
}

/** Something that stands on the ground: where its feet are, in pixels down the map. */
export interface Figure {
    foot: number;
    draw: () => void;
}

/** A tile of the layer `over`, and the foot of what it is the top of. */
interface Top {
    sprite: number;
    x: number;
    y: number;
    foot: number;
}

/** The tops in sight, by their feet, and where the view was when they were found. */
let tops: Top[] = [];
let seenFrom = '';

function findTops(): void {
    const left = math.flr(view.x / TILE);
    const top = math.flr(view.y / TILE);
    const from = `${world.name} ${left} ${top}`;
    if (from === seenFrom) return;
    seenFrom = from;
    tops = [];
    for (let cy = top; cy <= top + world.roomH; cy++) {
        for (let cx = left; cx <= left + world.roomW; cx++) {
            if (cx >= world.w || cy >= world.h) continue;
            const sprite = spriteAt(cx, cy, world.over);
            if (sprite < 0) continue;
            const foot = (cy + (OVER_RISE[sprite] ?? 1) + 1) * TILE;
            tops.push({ sprite, x: cx * TILE, y: cy * TILE, foot });
        }
    }
    tops.sort((a, b) => a.foot - b.foot);
}

/** Draw figures and the tops of what stands on the map, the farthest first. */
export function drawStanding(figures: Figure[]): void {
    findTops();
    figures.sort((a, b) => a.foot - b.foot);
    let next = 0;
    for (const figure of figures) {
        for (; next < tops.length && tops[next].foot <= figure.foot; next++) drawTop(tops[next]);
        figure.draw();
    }
    for (; next < tops.length; next++) drawTop(tops[next]);
}

function drawTop(top: Top): void {
    gfx.spr(top.sprite, top.x, top.y);
}
