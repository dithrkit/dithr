// Where things are in sprites.hex, and the colours of palette.hex the code draws with.
//
// The sheet has two parts. Its first 16 rows of 16x16 sprites have numbers: the ground, which the
// map names, small things, and the creatures, which `gfx.spr` can draw facing either way. Every
// creature is there twice, the second time in one colour, for the moment it is hit. Below are the large
// pieces that stand in the arena, and the keeper from 16 sides, which `gfx.sspr` draws by their place
// in pixels.

export const COL_BLACK = 1;
/** The colour of a shadow on the ground, also the joints between the paving stones. */
export const COL_SHADOW = 4;
/** The empty part of a bar or a slot, and what a card lies on. */
export const COL_EMPTY = 3;
export const COL_LIT = 7;
export const COL_LIT_NEAR = 8;
export const COL_STONE = 12;
export const COL_PALE = 14;
/** The runes: as they are cut in the stone, and lit. */
export const COL_RUNE = 20;
export const COL_RUNE_LIT = 34;
export const COL_SLATE = 10;
export const COL_STONE_DARK = 11;
export const COL_MOSS = 16;
export const COL_GREEN = 18;
/** The dark of a shade, which is also that of the leaves. */
export const COL_SHADE = 19;
export const COL_VIOLET = 21;
export const COL_EMBER = 23;
export const COL_ORANGE = 24;
export const COL_FLAME = 25;
export const COL_CREAM = 26;
export const COL_RED = 31;
export const COL_TEAL = 32;
export const COL_CYAN = 33;
/** Old paper: its ink, the brown of its edges, the darker and the plain paper, and the brightest. */
export const COL_INK = 35;
export const COL_PAPER_EDGE = 36;
export const COL_PAPER_DARK = 37;
export const PAPERS = [COL_PAPER_EDGE, COL_PAPER_DARK, 38, 39];
/** The blue fire, from its dark edge to its middle, and the stone of the name on the title. */
export const BLUES = [40, 41, 42, 43, 44];
export const COL_NAME = 45;
export const COL_NAME_DARK = 46;
/** All the colours of that name but its dark outline. */
export const NAME_COLS = [45, 46, 47, 19, 20, 21, 27];

/** Sprites from one row of the sheet to the next. */
export const SHEET_COLS = 64;
// Sprite numbers
export const SHADOW = 512;
export const ORB = 513;
export const ORB_BIG = 514;
export const HEART = 515;
/** The icons of the upgrades. */
export const ICON_LANTERN = 516;
export const ICON_EMBERS = 517;
export const ICON_WISPS = 518;
export const ICON_FLINT = 519;
export const ICON_WICK = 520;
export const ICON_LENS = 521;
export const ICON_HEAL = 522;
export const ICON_THORNS = 527;
export const ICON_BELL = 528;
export const ICON_OIL = 529;
export const ICON_BOOTS = 530;
export const ICON_HEARTWOOD = 531;
export const ICON_LODESTONE = 532;
export const WALKER = 768;
export const HURLER = 776;
export const FLYER = 832;
/** The brutes, 2 sprites wide and high, and the elder one in its own colours. */
export const BRUTE = 896;
export const ELDER = 640;
/** What an elder leaves. */
export const CHEST = 541;
/** From a sprite of a creature to the same one in a single colour. */
export const FLASH = 32;

/** Frames of an animation, side by side: the first one's sprite, how many, and seconds each. */
export interface Frames {
    first: number;
    count: number;
    time: number;
    /** How many sprites a frame is wide and high, if more than 1. */
    wide?: number;
}

export const WISP: Frames = { first: 523, count: 2, time: 0.14 };
/** What a hurler throws. */
export const POD: Frames = { first: 525, count: 2, time: 0.09 };
/** A spike that breaks out of the ground, from its tip to all of it. */
export const THORN: Frames = { first: 533, count: 3, time: 0.05 };
/** A flask of oil in the air, and a flame of what was in it. */
export const FLASK: Frames = { first: 536, count: 2, time: 0.1 };
export const FLAME: Frames = { first: 538, count: 3, time: 0.12 };

/** The sprite of an animation that goes round, some seconds after its start. */
export function loopFrame(frames: Frames, clock: number): number {
    return frames.first + (math.flr(clock / frames.time) % frames.count) * (frames.wide ?? 1);
}

/** The sprite of an animation that ends with its last frame. */
export function lastFrame(frames: Frames, clock: number): number {
    const frame = math.min(frames.count - 1, math.flr(clock / frames.time));
    return frames.first + frame * (frames.wide ?? 1);
}

/** Something large that stands in the arena, by the type of its object in arena.json. */
export interface Piece {
    /** Its rectangle of the sheet, in pixels. */
    sx: number;
    sy: number;
    w: number;
    h: number;
    /** Where it stands: the middle of its foot, from its top left corner. */
    midX: number;
    footY: number;
    /**
     * What can't be walked through: ellipses, each by its middle from the foot, half its width and
     * half its height. None if left out.
     */
    blocks?: [x: number, y: number, rx: number, ry: number][];
    /** Half the width of its shadow. */
    shadow?: number;
}

export const PIECES: Record<string, Piece> = {
    skull: {
        sx: 0,
        sy: 256,
        w: 162,
        h: 149,
        midX: 81,
        footY: 147,
        // The head. The antlers hang in the air, so one can walk behind them
        blocks: [[2, -31, 33, 42]],
        shadow: 44,
    },
    seal: { sx: 162, sy: 256, w: 235, h: 131, midX: 117, footY: 127 },
    tree2: {
        sx: 397,
        sy: 256,
        w: 125,
        h: 126,
        midX: 62,
        footY: 123,
        blocks: [[0, 0, 20, 6]],
        shadow: 20,
    },
    tree1: {
        sx: 522,
        sy: 256,
        w: 137,
        h: 124,
        midX: 66,
        footY: 121,
        blocks: [[0, 0, 9, 5]],
        shadow: 20,
    },
    antler: {
        sx: 659,
        sy: 256,
        w: 68,
        h: 92,
        midX: 14,
        footY: 90,
        blocks: [[0, 0, 15, 5]],
        shadow: 18,
    },
    thicket2: { sx: 727, sy: 256, w: 149, h: 62, midX: 72, footY: 57 },
    thicket1: { sx: 876, sy: 256, w: 145, h: 59, midX: 76, footY: 54 },
    rib1: { sx: 0, sy: 405, w: 28, h: 42, midX: 14, footY: 41, blocks: [[0, 0, 6, 3]], shadow: 9 },
    rib2: { sx: 28, sy: 405, w: 24, h: 42, midX: 12, footY: 35, blocks: [[0, 0, 6, 3]], shadow: 8 },
    stone1: {
        sx: 52,
        sy: 405,
        w: 14,
        h: 34,
        midX: 7,
        footY: 33,
        blocks: [[0, 0, 8, 4]],
        shadow: 10,
    },
    stone4: {
        sx: 66,
        sy: 405,
        w: 14,
        h: 31,
        midX: 7,
        footY: 30,
        blocks: [[0, 0, 7, 4]],
        shadow: 9,
    },
    rib3: { sx: 80, sy: 405, w: 20, h: 30, midX: 10, footY: 28, blocks: [[0, 0, 5, 3]], shadow: 7 },
    stone2: {
        sx: 100,
        sy: 405,
        w: 14,
        h: 27,
        midX: 7,
        footY: 26,
        blocks: [[0, 0, 7, 4]],
        shadow: 9,
    },
    stone3: {
        sx: 114,
        sy: 405,
        w: 11,
        h: 25,
        midX: 5,
        footY: 24,
        blocks: [[0, 0, 6, 4]],
        shadow: 8,
    },
    rib4: { sx: 125, sy: 405, w: 16, h: 23, midX: 8, footY: 20, blocks: [[0, 0, 4, 3]], shadow: 6 },
    rib5: { sx: 141, sy: 405, w: 17, h: 23, midX: 8, footY: 22, blocks: [[0, 0, 5, 3]], shadow: 7 },
    rock2: {
        sx: 158,
        sy: 405,
        w: 31,
        h: 15,
        midX: 15,
        footY: 13,
        blocks: [[0, 0, 15, 5]],
        shadow: 17,
    },
    fallen: {
        sx: 189,
        sy: 405,
        w: 37,
        h: 14,
        midX: 18,
        footY: 13,
        blocks: [[0, 0, 18, 5]],
        shadow: 19,
    },
    rock1: {
        sx: 226,
        sy: 405,
        w: 20,
        h: 11,
        midX: 10,
        footY: 10,
        blocks: [[0, 0, 10, 4]],
        shadow: 11,
    },
};

/** A rectangle of the sheet, in pixels. */
interface Part {
    sx: number;
    sy: number;
    w: number;
    h: number;
}
/** The scroll at the end of a run, as its roll and the paper between two of them. */
export const ROLL: Part = { sx: 0, sy: 447, w: 268, h: 17 };
export const PAPER: Part = { sx: 272, sy: 447, w: 244, h: 146 };
/** The page of an upgrade, and the middle of its circle, where the icon lies. */
export const PAGE: Part = { sx: 520, sy: 447, w: 124, h: 148 };
export const PAGE_ICON = { x: 62, y: 46 };

/** The name of the game on the title. */
export const LOGO: Part = { sx: 660, sy: 348, w: 299, h: 90 };
/** Flames of blue fire by their size, each with its frames side by side, and one to mark a choice. */
export const FLAMES: Part[] = [
    { sx: 660, sy: 439, w: 32, h: 60 },
    { sx: 660, sy: 499, w: 28, h: 42 },
    { sx: 660, sy: 541, w: 24, h: 27 },
    { sx: 660, sy: 568, w: 9, h: 13 },
];
export const FLAME_FRAMES = 10;

/**
 * The keeper's cells: their size, the top of the first row, and how many are in a row. They stand in
 * groups of `views`, one for each way to face; keeper.ts says which is which.
 */
export const KEEPER = { top: 608, w: 16, h: 32, cols: 64, views: 16 };

/**
 * The stag's cells: their size, the top of the first row, how many are in a row, and where its feet are
 * in one that faces right. All `frames` face right first, and then left.
 */
export const STAG = { top: 736, w: 96, h: 88, cols: 10, frames: 15, footX: 40, footY: 84 };

/** Where the runes of the seal are in its piece: the top left of each, 5x5 pixels, from the top. */
export const RUNES: [x: number, y: number][] = [
    [115, 8],
    [173, 19],
    [209, 46],
    [209, 80],
    [173, 107],
    [115, 118],
    [57, 107],
    [21, 80],
    [21, 46],
    [57, 19],
];
