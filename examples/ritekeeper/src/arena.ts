// The arena: its ground, what stands on it, and the camera over it.
//
// arena.json holds all of it, so it can be changed on the editor's MAP tab. Three layers of tiles
// are the ground. The objects of the layer `things` are the skull, stones and trees: an object's
// type is the name of a piece in sheet.ts.

import { settings } from './save';
import {
    COL_CYAN,
    COL_LIT,
    COL_LIT_NEAR,
    COL_RUNE,
    COL_RUNE_LIT,
    COL_SHADOW,
    PIECES,
    RUNES,
    type Piece,
} from './sheet';

const TILE = 16;
const TILE_LAYERS = 3;
/** How near the edges of the map one can walk, in pixels: the forest stands there. */
const EDGE = { left: 142, top: 132, right: 158, bottom: 72 };

/** A piece where it stands. `x` and `y` are the middle of its foot. */
interface Thing {
    piece: Piece;
    x: number;
    y: number;
}

/** What stands in the arena, and what lies flat on its ground. */
let standing: Thing[] = [];
let flat: Thing[] = [];
/** What can't be walked through: an ellipse, `rx` and `ry` half as wide and as high. */
interface Block {
    x: number;
    y: number;
    rx: number;
    ry: number;
}
/**
 * The blocks near each cell of the arena. Hundreds of monsters ask what is in their way, and most
 * cells hold nothing.
 */
let blocksNear: Block[][] = [];
const CELL = 32;
let cellCols = 0;
/** The largest `reach` that `walkBy` takes. */
const MOST_REACH = 16;

/** The size of the arena in pixels. */
export const arena = { w: 0, h: 0 };

/**
 * What the screen shows: its top left corner, in pixels of the arena, and its size. The game fills
 * its window (`scaleMode` in cart.json), so the size is 480x270 or more, or 270x480 for a phone held upright, and it can change any time.
 */
export const view = { x: 0, y: 0, w: 480, h: 270 };

/** One looks at the arena from above at a slant, so up and down is this much further than it looks. */
export const SLANT = 1.6;

/** Read the arena from its map, and return the middle of the seal, where the keeper starts. */
export function initArena(): { x: number; y: number } {
    arena.w = map.width() * TILE;
    arena.h = map.height() * TILE;
    standing = [];
    flat = [];
    let middle = { x: arena.w / 2, y: arena.h / 2 };

    for (const object of map.objects()) {
        const piece = PIECES[object.type];
        if (!piece) {
            sys.warn(
                `arena.json has a thing of the type "${object.type}", which is not in sheet.ts`,
            );
            continue;
        }
        const thing = { piece, x: object.x + piece.midX, y: object.y + piece.footY };
        if (object.type === 'seal') {
            flat.push(thing);
            middle = { x: object.x + piece.w / 2, y: object.y + piece.h / 2 };
        } else {
            standing.push(thing);
        }
    }

    cellCols = math.ceil(arena.w / CELL);
    blocksNear = Array.from({ length: cellCols * math.ceil(arena.h / CELL) }, () => []);
    for (const thing of standing) {
        for (const [x, y, rx, ry] of thing.piece.blocks ?? []) {
            addBlock({ x: thing.x + x, y: thing.y + y, rx, ry });
        }
    }
    return middle;
}

/** Note a block in every cell from which something could touch it. */
function addBlock(block: Block): void {
    const w = block.rx + MOST_REACH;
    const h = block.ry + MOST_REACH / 2;
    const right = math.min(math.flr((block.x + w) / CELL), cellCols - 1);
    const bottom = math.min(math.flr((block.y + h) / CELL), math.ceil(arena.h / CELL) - 1);
    for (let cy = math.max(0, math.flr((block.y - h) / CELL)); cy <= bottom; cy++) {
        for (let cx = math.max(0, math.flr((block.x - w) / CELL)); cx <= right; cx++) {
            blocksNear[cy * cellCols + cx].push(block);
        }
    }
}

/** Something that walks in the arena. `x` and `y` are where its feet are. */
export interface Walker {
    x: number;
    y: number;
}

/**
 * Walk something by a step, but not through what blocks the way or out of the arena. `reach` is
 * half its width. What blocks the way is an ellipse, so walking into one at a slant slides round it.
 */
export function walkBy(who: Walker, stepX: number, stepY: number, reach: number): void {
    const { x, y } = who;
    who.x += stepX;
    who.y += stepY;

    // Out of one block can be into its neighbour, so it takes a few goes to settle between two
    let goes = 4;
    while (goes > 0 && pushOut(who, reach)) goes--;
    if (goes === 0) {
        // Wedged between them: stay
        who.x = x;
        who.y = y;
    }
    who.x = math.clamp(who.x, EDGE.left, arena.w - EDGE.right);
    who.y = math.clamp(who.y, EDGE.top, arena.h - EDGE.bottom);
}

/** Whether a place is outside what the keeper can reach: in the forest round the arena. */
export function inForest(x: number, y: number): boolean {
    return x < EDGE.left || y < EDGE.top || x > arena.w - EDGE.right || y > arena.h - EDGE.bottom;
}

/** Move something to the nearest edge of each block it is in, and return whether it was in any. */
export function pushOut(who: Walker, reach: number): boolean {
    let moved = false;
    const cell = math.flr(who.y / CELL) * cellCols + math.flr(who.x / CELL);
    for (const block of blocksNear[cell] ?? []) {
        const rx = block.rx + reach;
        const ry = block.ry + reach / 2;
        const dx = (who.x - block.x) / rx;
        const dy = (who.y - block.y) / ry;
        const far = dx * dx + dy * dy;
        if (far >= 0.9999) continue;
        moved = true;
        const out = far > 0 ? 1 / Math.sqrt(far) : 1;
        who.x = block.x + dx * out * rx;
        who.y = far > 0 ? block.y + dy * out * ry : block.y + ry;
    }
    return moved;
}

/** How strong the picture shakes, in pixels, for how long still, and how far it is off its place. */
const shake = { strength: 0, left: 0, x: 0, y: 0 };
/** Seconds a shake takes to end. */
const SHAKES = 0.4;

/** Shake the picture, by so many pixels at first. */
export function shakeView(strength: number): void {
    if (!settings.shake) return;
    shake.strength = strength;
    shake.left = SHAKES;
}

export function updateShake(dt: number): void {
    shake.left = math.max(0, shake.left - dt);
    const most = shake.strength * (shake.left / SHAKES);
    shake.x = math.flr(math.rndRange(-most, most) + 0.5);
    shake.y = math.flr(math.rndRange(-most, most) + 0.5);
}

/** Put the camera over a place, as near as the edges of the arena let it. */
export function lookAt(x: number, y: number): void {
    view.w = sys.width();
    view.h = sys.height();
    // Whole pixels, so that the keeper and the ground move by the same step
    const left = math.flr(x) - math.flr(view.w / 2) + shake.x;
    const top = math.flr(y) - 10 - math.flr(view.h / 2) + shake.y;
    view.x = math.clamp(left, 0, arena.w - view.w);
    view.y = math.clamp(top, 0, arena.h - view.h);
}

/** Draw the ground, and what lies flat on it. */
export function drawGround(): void {
    const cx = math.flr(view.x / TILE);
    const cy = math.flr(view.y / TILE);
    const cols = math.ceil(view.w / TILE) + 1;
    const rows = math.ceil(view.h / TILE) + 1;
    for (let layer = 0; layer < TILE_LAYERS; layer++) {
        map.draw(cx, cy, cx * TILE, cy * TILE, cols, rows, layer);
    }
    for (const { piece, x, y } of flat) {
        if (inView(piece, x, y)) {
            const { sx, sy, w, h } = piece;
            gfx.sspr(sx, sy, w, h, x - piece.midX, y - piece.footY, w, h);
        }
    }
}

/** Draw the seal again with one of its colours in another one. */
export function drawSealIn(from: number, to: number): void {
    gfx.pal(from, to);
    for (const { piece, x, y } of flat) {
        const { sx, sy, w, h } = piece;
        gfx.sspr(sx, sy, w, h, x - piece.midX, y - piece.footY, w, h);
    }
    gfx.pal();
}

/** The pixels of the seal in a colour, each with how far it is from the rim to the middle, from 0 to 1. */
export function readSeal(col: number): { x: number; y: number; far: number }[] {
    const found: { x: number; y: number; far: number }[] = [];
    for (const { piece, x, y } of flat) {
        const { sx, sy, w, h } = piece;
        for (let at = 0; at < w * h; at++) {
            const px = at % w;
            const py = math.flr(at / w);
            if (gfx.sget(sx + px, sy + py) !== col) continue;
            const dx = (px - w / 2) / (w / 2);
            const dy = (py - h / 2) / (h / 2);
            const far = math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
            found.push({ x: x - piece.midX + px, y: y - piece.footY + py, far });
        }
    }
    return found;
}

/** Light the first runes of the seal, over its picture. */
export function drawRunes(count: number): void {
    for (const { piece, x, y } of flat) {
        gfx.pal(COL_RUNE, COL_RUNE_LIT);
        for (const [rx, ry] of RUNES.slice(0, count)) {
            const left = x - piece.midX + rx;
            const top = y - piece.footY + ry;
            gfx.fillp(0xa0a0);
            fillEllipse(left + 2, top + 2, 9, 6, COL_CYAN);
            gfx.fillp(0);
            gfx.sspr(piece.sx + rx, piece.sy + ry, 5, 5, left, top, 5, 5);
        }
        gfx.pal();
    }
}

/** Queue what stands in the arena between `gfx.dlBegin` and `gfx.dlEnd`, sorted by its foot. */
export function drawStanding(): void {
    for (const { piece, x, y } of standing) {
        if (!inView(piece, x, y)) continue;
        const { sx, sy, w, h } = piece;
        gfx.dlSspr(y, sx, sy, w, h, x - piece.midX, y - piece.footY, w, h);
    }
}

export function drawShadows(): void {
    for (const { piece, x, y } of standing) {
        if (piece.shadow && inView(piece, x, y)) {
            // The moon stands to the left, so a shadow lies a little to the right
            fillEllipse(x + piece.shadow / 4, y - 1, piece.shadow, piece.shadow / 4, COL_SHADOW);
        }
    }
}

function inView(piece: Piece, x: number, y: number): boolean {
    const left = x - piece.midX - view.x;
    const top = y - piece.footY - view.y;
    return left < view.w && top < view.h && left + piece.w > 0 && top + piece.h > 0;
}

/** Rings of light from the lantern: how wide each is, its colour, and its pattern of dots. */
const RINGS = [
    { rx: 62, ry: 36, col: COL_LIT, dots: 0x8020 },
    { rx: 50, ry: 29, col: COL_LIT, dots: 0xa0a0 },
    { rx: 36, ry: 21, col: COL_LIT, dots: 0xa5a5 },
    { rx: 22, ry: 12, col: COL_LIT_NEAR, dots: 0xa0a0 },
];

/**
 * The light of a lantern on the ground at a place. `flame` goes round with time, and it flickers.
 * `size` is 1, or less when it goes out.
 */
export function drawLight(x: number, y: number, flame: number, size: number): void {
    if (size < 0.1) return;
    const more = Math.sin(flame * 9) * Math.sin(flame * 5.3) * 1.5;
    for (const ring of RINGS) {
        gfx.fillp(ring.dots);
        fillEllipse(x, y, (ring.rx + more) * size, (ring.ry + more / 2) * size, ring.col);
    }
    gfx.fillp(0);
}

/** A filled ellipse, a line for each of its rows. */
export function fillEllipse(x: number, y: number, rx: number, ry: number, col: number): void {
    for (let row = -math.flr(ry); row <= ry; row++) {
        const half = rx * Math.sqrt(1 - (row * row) / (ry * ry));
        if (half >= 0.5) gfx.rectfill(x - half, y + row, x + half, y + row, col);
    }
}

/**
 * Fill what lies between two circles on the ground, by their radii. One looks at them from above at a
 * slant, so they are less high than wide.
 */
export function fillRing(x: number, y: number, outer: number, inner: number, col: number): void {
    const high = outer / SLANT;
    const hole = inner / SLANT;
    for (let row = -math.flr(high); row <= high; row++) {
        const half = outer * Math.sqrt(1 - (row * row) / (high * high));
        const none = math.abs(row) < hole ? inner * Math.sqrt(1 - (row * row) / (hole * hole)) : 0;
        if (none === 0) {
            gfx.rectfill(x - half, y + row, x + half, y + row, col);
            continue;
        }
        gfx.rectfill(x - half, y + row, x - none, y + row, col);
        gfx.rectfill(x + none, y + row, x + half, y + row, col);
    }
}

/** Draw a ring of cyan light that goes out over the ground. */
export function drawLightRing(x: number, y: number, radius: number): void {
    if (radius <= 8 || radius >= arena.w) return;
    gfx.fillp(0xa5a5);
    fillRing(x, y, radius, math.max(1, radius - 34), COL_CYAN);
    gfx.fillp(0);
    fillRing(x, y, radius, math.max(1, radius - 5), COL_RUNE_LIT);
}
