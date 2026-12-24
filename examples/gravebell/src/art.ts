// Drawing figures. A figure is a block of sprites, side by side on the sheet.
//
// What stands is drawn from the back of the room to the front: a figure goes behind the top of
// a gravestone it stands behind, and before one it stands in front of.

import { view } from './room';
import { OVER_RISE } from './shades';
import { TILE } from './sprites';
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
