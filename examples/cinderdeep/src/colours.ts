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
