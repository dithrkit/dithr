// Where each piece is in sprites.hex, and the ramps of palette.hex, each from dark to light.

/** The colours, as numbers of the palette. */
export const RAMP = {
    space: [1, 2, 3, 4, 5, 6, 7],
    sea: [8, 9, 10, 11, 12, 13],
    cream: [14, 15, 16, 17, 18],
    fire: [19, 20, 21, 22, 23],
    lamp: [24, 25, 26, 27],
    steel: [28, 29, 30, 31, 32, 33],
    cyan: [34, 35, 36],
    sun: [37, 38, 39],
} as const;

/** Behind words and outside the ships. */
export const INK = RAMP.space[0];
export const WHITE = RAMP.cream[4];
/** The next letter to type. */
export const NEXT = RAMP.sun[2];

/** A piece of the sheet. Its frames are side by side, and midX and midY are what it turns up at. */
export interface Piece {
    x: number;
    y: number;
    w: number;
    h: number;
    midX: number;
    midY: number;
    frames: number;
}

export const PIECES = {
    sky: { x: 0, y: 0, w: 512, h: 352, midX: 0, midY: 0, frames: 1 },
    planet: { x: 512, y: 0, w: 185, h: 185, midX: 92, midY: 92, frames: 1 },
    moon: { x: 704, y: 0, w: 24, h: 24, midX: 12, midY: 12, frames: 1 },
    hero: { x: 736, y: 0, w: 64, h: 52, midX: 26, midY: 26, frames: 1 },
    scout: { x: 800, y: 0, w: 40, h: 34, midX: 22, midY: 17, frames: 1 },
    mine: { x: 840, y: 0, w: 36, h: 36, midX: 18, midY: 18, frames: 1 },
    heroFire: { x: 736, y: 56, w: 20, h: 7, midX: 20, midY: 3, frames: 3 },
    foeFire: { x: 800, y: 56, w: 14, h: 7, midX: 0, midY: 3, frames: 3 },
    shot: { x: 850, y: 56, w: 20, h: 7, midX: 15, midY: 3, frames: 1 },
    flash: { x: 872, y: 56, w: 18, h: 15, midX: 6, midY: 7, frames: 1 },
    container: { x: 736, y: 72, w: 17, h: 27, midX: 1, midY: 13, frames: 1 },
    containerNext: { x: 756, y: 72, w: 17, h: 27, midX: 1, midY: 13, frames: 1 },
    containerMiss: { x: 776, y: 72, w: 17, h: 27, midX: 1, midY: 13, frames: 1 },
    wreck: { x: 796, y: 72, w: 17, h: 27, midX: 1, midY: 13, frames: 1 },
    tug: { x: 816, y: 72, w: 36, h: 32, midX: 1, midY: 16, frames: 1 },
    spark: { x: 512, y: 192, w: 40, h: 40, midX: 20, midY: 20, frames: 5 },
    burst: { x: 512, y: 232, w: 72, h: 72, midX: 36, midY: 36, frames: 5 },
    hit: { x: 512, y: 304, w: 72, h: 72, midX: 36, midY: 36, frames: 5 },
    mothership: { x: 0, y: 352, w: 368, h: 158, midX: 2, midY: 79, frames: 1 },
    plate: { x: 384, y: 360, w: 30, h: 22, midX: 15, midY: 11, frames: 3 },
    world: { x: 384, y: 392, w: 40, h: 40, midX: 20, midY: 20, frames: 8 },
    flagship: { x: 712, y: 392, w: 64, h: 40, midX: 32, midY: 20, frames: 1 },
    heroSmall: { x: 784, y: 392, w: 30, h: 24, midX: 13, midY: 12, frames: 1 },
} as const;

/** Draw a piece with its middle at a place. */
export function drawPiece(piece: Piece, x: number, y: number, frame = 0): void {
    const { w, h } = piece;
    const left = math.flr(x) - piece.midX;
    gfx.sspr(piece.x + frame * w, piece.y, w, h, left, math.flr(y) - piece.midY, w, h);
}
