// What is where on the sprite sheet, the sprite flags, and the palette's colours.

/** A tile and a sprite are 8 pixels square. Large things are several sprites side by side. */
export const TILE = 8;

// Sprites, counted along the sheet's rows of 16
export const S_DUG_HOLE = 7;
export const S_WEEDS_CUT = 9;
/** The four gravestones, in a row on the sheet. */
export const S_STONE_FIRST = 16;
export const S_STONE_LAST = 19;
export const S_SPADE_STUCK = 20;
export const S_SPADE_V = 21;
export const S_SPADE_H = 22;
export const S_FLAME = 23;
export const S_FLAME_OUT = 24;
export const S_PLAYER_DOWN = 32;
export const S_PLAYER_UP = 34;
export const S_PLAYER_SIDE = 36;
export const S_NAME_PLATE = 157;

// What the night raises
export const S_RISEN_MOUND = 100;
export const S_RISEN_RISE = 101;
export const S_RISEN = 103;
export const S_BAT = 105;
export const S_SHADE = 107;
export const S_POOF = 109;
export const S_SPIT = 111;
export const S_PALL_FRONT = 116;
export const S_PALL_BACK = 118;
export const S_PALL_SIDE = 120;
export const S_GROTESQUE = 122;
export const S_GROTESQUE_OPEN = 123;
export const S_HOLE = 124;
export const S_HAND_V = 125;
export const S_ARM_V = 126;
export const S_HAND_H = 127;
export const S_ARM_H = 132;

// Sprite flags, as cart.json names them
export const FLAG_SOLID = 0;
export const FLAG_DIG = 1;
export const FLAG_CUT = 2;
export const FLAG_GRAVE = 3;
/** What can be walked on where the ground cannot: a jetty over water. */
export const FLAG_BRIDGE = 4;

// Colours (palette indices)
export const COL_NIGHT = 1;
export const COL_DEEP_NAVY = 2;
export const COL_NAVY = 3;
export const COL_SLATE = 4;
export const COL_GREY_BLUE = 5;
export const COL_LIGHT_SLATE = 6;
export const COL_PALE = 7;
export const COL_WHITE = 8;
export const COL_BLOOD = 22;
export const COL_RED = 23;
export const COL_AMBER = 25;
export const COL_PALE_FLAME = 26;
export const COL_MIST = 20;
export const COL_SKIN = 30;
export const COL_SPECTRAL = 31;
