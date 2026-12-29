// Light. The palette is four banks of 64 colours: the dungeon as it is close to a light, further
// off, at the light's edge, and in the dark of what is only remembered. What the player sees is
// drawn in the first bank's colours, and gfx.relight moves each pixel on to the bank of the light
// there. So a light has a round edge although sight goes by cells.

import { BANK } from './colours';

export interface Light {
    /** Its middle on the screen, and how far it reaches, in pixels. */
    x: number;
    y: number;
    r: number;
}

export const BRIGHT = 0;
export const MIDDLE = 1;
export const DIM = 2;
export const DARK = 3;

// How far out the bright and the middle light reach, as a share of the whole
const REACH = [0.5, 0.76];
// The same, from the middle light in, for gfx.relight
const RINGS = [...REACH].reverse();
// The edge of a light steps by this many pixels: large steps look better than a smooth circle
const STEP = 2;

/** How well lit a place on the screen is: BRIGHT, MIDDLE or DIM. */
export function lightAt(lights: Light[], x: number, y: number): number {
    let level = DIM;
    for (const light of lights) {
        const d = math.dist(x, y, light.x, light.y);
        while (level > BRIGHT && d < light.r * REACH[level - 1]) level--;
    }
    return level;
}

/** Say what each colour becomes in the light. Call it once, when the game starts. */
export function initShades(): void {
    const table = new Uint8Array((DIM + 1) * 256);
    for (let level = BRIGHT; level <= DIM; level++) {
        // The table begins with the dim light, and the palette with the bright. The colours of the dark
        // are the fourth bank's already, so they stay
        const row = (DIM - level) * 256;
        for (let col = 0; col < 256; col++) {
            table[row + col] = col > 0 && col < BANK ? col + level * BANK : col;
        }
    }
    gfx.shades(table, DIM + 1, 1, false);
}

/**
 * Light all that is drawn so far inside the clip: what is in the first bank's colours, and not
 * what is in the dark.
 */
export function lightSeen(lights: Light[]): void {
    gfx.relight(lights, RINGS, STEP);
}
