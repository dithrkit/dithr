// The light of the street lamps. What a lamp reaches is drawn once more in warmer colours, in
// three rings, each brighter than the one round it: turf, flagstones and gravestones alike.
// See LIT_FROM and LIT_TO for the colours.

import { view } from './room';
import { clipStage, ROOM_H, stage } from './screen';
import { LIT_FROM, LIT_TO } from './shades';
import { S_LAMP, TILE } from './sprites';
import { hourLayer, spriteAt, world } from './world';

/** Half the width and half the height of each ring, from the outer one in, in pixels. */
const RINGS = [
    [51, 27],
    [35, 18],
    [18, 9],
];
/** The rows of a ring are drawn in strips this tall: a whole number of them to a tile. */
const STRIP = 3;
/** How far a strip's ends stray from the ring's edge, so that it is not a drawn oval. */
const STRAY = 3;
/** From the lamp's tile to the middle of its light: its head hangs to the right of its post. */
const LIGHT_X = 14;
const LIGHT_Y = 12;

/** Something that lights the ground round it: the middle of its light, and how large against a lamp's. */
export interface Lamp {
    x: number;
    y: number;
    size: number;
}

/** Where the room is on the stage: its corner, and the part of the stage it shows in. */
export interface Frame {
    x: number;
    y: number;
    shows: DithrRect;
}

/** The room as it is played: under the status strip, as wide as the stage. */
export function playedFrame(): Frame {
    return { x: 0, y: stage.hud, shows: { x: 0, y: stage.hud, w: stage.w, h: ROOM_H } };
}

/** The lamps of the map, found the first time any light is drawn: they never move. */
let lamps: Lamp[] | null = null;

function findLamps(): Lamp[] {
    const found: Lamp[] = [];
    for (let cy = 0; cy < world.h; cy++) {
        for (let cx = 0; cx < world.w; cx++) {
            if (spriteAt(cx, cy, world.props) !== S_LAMP) continue;
            found.push({ x: cx * TILE + LIGHT_X, y: cy * TILE + LIGHT_Y, size: 1 });
        }
    }
    return found;
}

/** Draw the ground and what stands on it once more, in one ring of one lamp's light. */
function drawRing(lamp: Lamp, halfW: number, halfH: number, frame: Frame): void {
    const layers = [world.ground, world.props, hourLayer()];
    const top = math.flr((lamp.y - halfH) / STRIP) * STRIP;
    for (let y = top; y < lamp.y + halfH; y += STRIP) {
        const away = (y + STRIP / 2 - lamp.y) / halfH;
        if (Math.abs(away) >= 1) continue;
        const reach = halfW * Math.sqrt(1 - away * away);
        const row = y / STRIP;
        const left = math.flr(lamp.x - reach + ((row * 7) % 5) - STRAY + 1);
        const right = math.flr(lamp.x + reach + ((row * 11) % 5) - STRAY + 1);

        const { shows } = frame;
        const from = Math.max(left - math.flr(view.x) + frame.x, shows.x);
        const to = Math.min(right - math.flr(view.x) + frame.x, shows.x + shows.w);
        const above = Math.max(y - math.flr(view.y) + frame.y, shows.y);
        const below = Math.min(y - math.flr(view.y) + frame.y + STRIP, shows.y + shows.h);
        if (to <= from || below <= above) continue;
        clipStage(from, above, to - from, below - above);
        const cx = math.flr(left / TILE);
        const cy = math.flr(y / TILE);
        const cells = math.flr((right - 1) / TILE) - cx + 1;
        for (const layer of layers) {
            if (layer >= 0) map.draw(cx, cy, cx * TILE, cy * TILE, cells, 1, layer);
        }
    }
}

/** Light the ground round each lamp in sight, and round `more`. Call it with the camera on the room. */
export function drawLampLight(more: Lamp[], frame: Frame): void {
    lamps ??= findLamps();
    const [wide, tall] = RINGS[0];
    const seen = lamps
        .concat(more)
        .filter(
            (lamp) =>
                lamp.x + wide > view.x &&
                lamp.x - wide < view.x + frame.shows.w &&
                lamp.y + tall > view.y &&
                lamp.y - tall < view.y + frame.shows.y + frame.shows.h - frame.y,
        );
    if (seen.length === 0) return;

    for (let ring = 0; ring < RINGS.length; ring++) {
        LIT_FROM.forEach((colour, i) => gfx.pal(colour, LIT_TO[ring][i]));
        const [halfW, halfH] = RINGS[ring];
        for (const lamp of seen) drawRing(lamp, halfW * lamp.size, halfH * lamp.size, frame);
    }
    for (const colour of LIT_FROM) gfx.pal(colour, colour);
    const { x, y, w, h } = frame.shows;
    clipStage(x, y, w, h);
}
