// Light and dark. A room with an object of the type `dark` over it is drawn black but for
// what its lights reach: the apprentice's own sight, the grave lantern, the sconces lit.
// gfx.relight lays it over the room, with an edge of blocks of 6 by 6 pixels, in five steps from
// clear to black: the three between are patterns of both.
//
// A light that `wards` is one the Gloom will not come near.

import { view } from './room';
import { clipStage, ROOM_H, stage } from './screen';

export interface Light {
    /** The middle of the light, in pixels of the map. */
    x: number;
    y: number;
    /** How far it reaches, in pixels. */
    r: number;
    wards: boolean;
}

const BLOCK = 6;
/** How far out, as a share of a light's reach, each step from the dark to the light ends. */
const RINGS = [0.93, 0.82, 0.7, 0.55];
/** The ring in which a thing counts as lit. */
const LIT = 0.7;
/** How much of a light's reach a creature of the dark keeps out of. */
const WARD = 0.75;

let lights: Light[] = [];

/** Say what lights there are: call each frame, before anything asks about them. */
export function setLights(now: Light[]): void {
    lights = now;
}

/** The light that wards a pixel of the map, if one does. */
export function wardAt(x: number, y: number): Light | null {
    for (const light of lights) {
        if (light.wards && math.dist(x, y, light.x, light.y) < light.r * WARD) return light;
    }
    return null;
}

/** Whether any light reaches a pixel of the map. */
export function litAt(x: number, y: number): boolean {
    return lights.some((light) => math.dist(x, y, light.x, light.y) < light.r * LIT);
}

/** Say what the dark makes of each colour, which is black. Call it once, when the game starts. */
export function initShades(): void {
    const table = new Uint8Array(2 * 256);
    for (let colour = 0; colour < 256; colour++) table[256 + colour] = colour;
    gfx.shades(table, 2);
}

/** Lay the dark over a room of the map. Call it with the camera on the room in view. */
export function drawDarkness(room: DithrRect): void {
    const x = room.x - math.flr(view.x);
    const y = room.y - math.flr(view.y) + stage.hud;
    const from = Math.max(x, 0);
    const to = Math.min(x + room.w, stage.w);
    const top = Math.max(y, stage.hud);
    const foot = Math.min(y + room.h, stage.hud + ROOM_H);
    if (from >= to || top >= foot) return;

    clipStage(from, top, to - from, foot - top);
    gfx.relight(lights, RINGS, BLOCK);
    clipStage(0, stage.hud, stage.w, ROOM_H);
}
