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
export const LEAF = 15;
export const LIGHT_GREEN = 16;
export const WATER = 18;
export const LIGHT_WATER = 19;
export const DARK_GREEN = 13;
export const DARK_RED = 21;
export const RED = 22;
export const ORANGE_RED = 23;
export const ORANGE = 24;
export const YELLOW = 25;
export const PALE_YELLOW = 26;
export const DARK_PURPLE = 27;
export const PURPLE = 28;

// The ground's own colours, from 32 on
export const SHADOW = 32;
const GLITTER = 47;
const WATER_SHINE = 46;
const FIRST_GLOW = 56;
// The top of the rock, which away from a light is one with what the player has never seen
const ROCK = 38;
const ROCK_2 = 39;
/** The colour of the unseen: the rock's, further off than close to a light. */
export const UNSEEN = 102;

// For the title: the last of the Ember's light on the dark, the fire from dark to light, and what
// a spark goes through
export const TITLE_DARK = ROCK;
export const UNLIT = 32;
export const NIGHT_GLOW = 85;
export const FIRE = [56, 57, 58, 59, 60];
export const SPARK_COLOURS = [60, 59, 59, 58, 58, 57, 56];

/**
 * The first 64 colours of palette.hex, as they are close to a light: the 32 of the figures, the
 * items and the writing, then those of the ground.
 */
const BASE_RGB = [
    // Night, stone, white
    0x000000, 0x0b0d17, 0x1a1c2c, 0x2b2f45, 0x3f4560, 0x5d667e, 0x8a92a6, 0xc8ccd8, 0xf4f4f0,
    // Browns, greens, water
    0x2a1d17, 0x4e3426, 0x7a5236, 0xb07d4e, 0x1d3a24, 0x2f6a35, 0x5aa03e, 0x9fd35a, 0x10294a,
    0x1f5592, 0x3a8fd0, 0x8fd8f0,
    // Reds to yellow, purples, skin
    0x4a0f14, 0x8e1c1c, 0xd8452a, 0xf08a2a, 0xffd04a, 0xfff2a8, 0x3b1f4e, 0x6e3a8a, 0xb06ad0,
    0xe0a888, 0x7d2048,
    // Shadow, then flagstones from their joints to their edges
    0x1a1216, 0x2a2026, 0x43353a, 0x4c3c3f, 0x5b4848, 0x735a52,
    // The top of the rock, near black, and its rim
    0x0c0a10, 0x15111a, 0x2a212b, 0x6b4a42,
    // Water, deep to shore, and three that take turns to shine
    0x0c1a26, 0x12283a, 0x1d3f52, 0x2c5564, 0x4d8086, 0x1d3f53, 0x1d3f54, 0x1d3f55,
    // Pale grass
    0x2f3a30, 0x4c6340, 0x8a9a58,
    // Bone
    0x7c6c5a, 0xb8a684, 0xe6d8b0,
    // Fire: the same in any light
    0x6a1c14, 0xb43c18, 0xee7a24, 0xffbe4a, 0xfff2c0,
    // The face of a wall, from its joints to its upper edge. The first is the flagstones' joint
    0x372a32, 0x574341, 0x80604e,
];

/**
 * The looks a floor can have. Each gives the ground its own colours: shadow, five of the floor,
 * four of the rock's top, then three of a wall's face. The title is drawn in the fortress's,
 * which are those in palette.hex.
 */
export const SLATE_HALLS = 0;
export const FORTRESS = 1;
export const BASALT = 2;
const LOOKS: (number[] | null)[] = [
    [
        0x0f1418, 0x1b2227, 0x2b3437, 0x363f42, 0x444e50, 0x5a6666, 0x090b0e, 0x0f1316, 0x1e2729,
        0x44534f, 0x2a3337, 0x465154, 0x6c7876,
    ],
    null,
    [
        0x120d15, 0x1d1720, 0x312a35, 0x3e3542, 0x4e4251, 0x65566a, 0x0b080d, 0x130e16, 0x251d29,
        0x553f4c, 0x2c2431, 0x483b4a, 0x6d5768,
    ],
];

/** The palette is four banks of 64: close to a light, further off, at its edge, and in the dark. */
export const BANK = 64;
export const LEVELS = 4;
/** The creatures use any colour of a bank. */
export const FIGURE_COLOURS = BANK;

/** What a colour of the first bank is, as red, green and blue, at a level of light. */
export function litColour(
    index: number,
    level: number,
    warmth = 0,
    look = FORTRESS,
): [number, number, number] {
    // The ground's own: 32 to 41, then 61 to 63
    const own = index >= 61 ? index - 51 : index >= SHADOW && index < 42 ? index - SHADOW : -1;
    const c = LOOKS[look]?.[own] ?? BASE_RGB[index];
    let r = (c >> 16) & 255;
    let g = (c >> 8) & 255;
    let b = c & 255;
    if (index === 0) return [0, 0, 0];
    if (level > 0 && index === ROCK) return [9, 8, 13];
    if (level > 0 && index === ROCK_2) return [12, 11, 17];
    // The Ember warms all but the water, which must still be told apart
    const water = (index >= 17 && index <= 20) || (index >= 42 && index < 50);
    if (warmth > 0 && !water) {
        r =
            r +
            (index < 32 ? 24 : index < ROCK || index > ROCK_2 ? 10 : 2) * warmth +
            r * 0.12 * warmth;
        g = g * (1 - 0.04 * warmth);
        b = b * (1 - 0.3 * warmth);
    }
    const glow = index >= FIRST_GLOW && index < FIRST_GLOW + 5;
    if (level > 0 && !(glow && level < LEVELS - 1)) {
        const light = r * 0.3 + g * 0.55 + b * 0.15;
        if (level === 1) [r, g, b] = [r * 0.58 + 1, g * 0.58 + 2, b * 0.7 + 7];
        if (level === 2)
            [r, g, b] = [
                r * 0.14 + light * 0.18 + 5,
                g * 0.14 + light * 0.19 + 6,
                b * 0.18 + light * 0.32 + 13,
            ];
        if (level === 3) [r, g, b] = [light * 0.17 + 7, light * 0.18 + 7, light * 0.29 + 13];
    }
    return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v)))) as [
        number,
        number,
        number,
    ];
}

/**
 * Set the palette for a look, and a part of the way, `t` from 0 to 1, to a warmer one: the
 * Ember's glow.
 */
export function setPalette(look: number, t: number): void {
    for (let level = 0; level < LEVELS; level++) {
        for (let i = 1; i < BANK; i++) {
            const [r, g, b] = litColour(i, level, t, look);
            gfx.palSet(level * BANK + i, (r << 16) | (g << 8) | b);
        }
    }
}

/**
 * Draw from now on in a level of light, from 0, close to it, to 3, in the dark. gfx.pal() ends
 * it. The water's glitter moves on with `phase`.
 */
export function setLight(level: number, phase = 0): void {
    const bank = level * BANK;
    for (let c = 1; c < BANK; c++) gfx.pal(c, c + bank);
    if (level < LEVELS - 1) gfx.pal(GLITTER + (phase % 3), WATER_SHINE + bank);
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
