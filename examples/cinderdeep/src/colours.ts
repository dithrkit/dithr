// Palette indices, as in palette.hex

export const BLACK = 0;
export const NIGHT = 1;
export const NAVY = 2;
export const DARK_SLATE = 3;
export const SLATE = 4;
export const STONE = 5;
export const LIGHT_STONE = 6;
export const PALE = 7;
export const WHITE = 8;
export const BROWN = 10;
export const GREEN = 14;
export const LIGHT_GREEN = 16;
export const WATER = 18;
export const LIGHT_WATER = 19;
export const DARK_RED = 21;
export const RED = 22;
export const ORANGE_RED = 23;
export const ORANGE = 24;
export const YELLOW = 25;
export const PALE_YELLOW = 26;
export const PURPLE = 28;

/** The colours of palette.hex, to warm them while the Ember is carried. */
const BASE_RGB = [
    0x000000, 0x0b0d17, 0x1a1c2c, 0x2b2f45, 0x3f4560, 0x5d667e, 0x8a92a6, 0xc8ccd8, 0xf4f4f0,
    0x2a1d17, 0x4e3426, 0x7a5236, 0xb07d4e, 0x1d3a24, 0x2f6a35, 0x5aa03e, 0x9fd35a, 0x10294a,
    0x1f5592, 0x3a8fd0, 0x8fd8f0, 0x4a0f14, 0x8e1c1c, 0xd8452a, 0xf08a2a, 0xffd04a, 0xfff2a8,
    0x3b1f4e, 0x6e3a8a, 0xb06ad0, 0xe0a888, 0x7d2048,
];

/**
 * Set the palette a part of the way, `t` from 0 to 1, to a warmer one: greys and blues take on
 * the Ember's glow. The water keeps its blue, so that it can still be told apart.
 */
export function warmPalette(t: number): void {
    for (let i = 1; i < BASE_RGB.length; i++) {
        const c = BASE_RGB[i];
        let r = (c >> 16) & 255;
        let g = (c >> 8) & 255;
        let b = c & 255;
        if (i < 17 || i > 20) {
            r = Math.min(255, Math.round(r + (24 + r * 0.12) * t));
            g = Math.round(g * (1 - 0.04 * t));
            b = Math.round(b * (1 - 0.3 * t));
        }
        gfx.palSet(i, (r << 16) | (g << 8) | b);
    }
}

/**
 * The colour each colour becomes in a cell the player remembers but does not see: a dark
 * blue of about its brightness.
 */
export const MEMORY = [
    0, 1, 1, 1, 2, 3, 4, 4, 4, 2, 2, 3, 4, 2, 3, 4, 4, 2, 3, 4, 4, 2, 3, 3, 4, 4, 4, 2, 3, 4, 4, 3,
];

/** The colour each colour becomes a step darker, for cells beyond the lantern's light. */
export const DIM = [
    0, 1, 1, 2, 3, 4, 5, 6, 7, 9, 9, 10, 11, 13, 13, 14, 15, 17, 17, 18, 19, 21, 21, 22, 23, 24, 25,
    27, 27, 28, 12, 21,
];
