// ─── Pieces of a part ────────────────────────────────────────────────────────
//
// What is in a box of a part's cells, as it is taken out, turned, laid over
// other cells and put back. The cells go along x first, then z, then y, and
// those of half-size cubes name a place in a list of eights (dev.d.ts).

import type { Vec } from './scene_view.js';

/** A box of cells: its lowest one, and how many it has each way. */
export interface CellBox {
    low: Vec;
    size: Vec;
}

/** Blocks in a box of cells. */
export interface Piece extends DevSceneBlocks {
    size: Vec;
}

/** In a cell: the rest of the number is a place in `halves`. */
const HALVES = 0x8000;
const IN_CELL = 8;

/** How many cells a box of a size has. */
export function cellCount([w, h, d]: Vec): number {
    return w * h * d;
}

/** The smallest box that two are in. */
export function around(one: CellBox, two: CellBox): CellBox {
    const low = one.low.map((at, axis) => Math.min(at, two.low[axis])) as Vec;
    const size = one.low.map(
        (at, axis) => Math.max(at + one.size[axis], two.low[axis] + two.size[axis]) - low[axis],
    ) as Vec;
    return { low, size };
}

/** Where a box is from the corner of another. */
function within(box: CellBox, outer: CellBox): CellBox {
    return { low: box.low.map((at, axis) => at - outer.low[axis]) as Vec, size: box.size };
}

/** All that is in a box of a part; null if it is not inside that. */
export function readPiece(part: number, { low, size }: CellBox): Piece | null {
    const blocks = dev.sceneBox(part, ...low, ...size);
    return blocks && { ...blocks, size };
}

/** Put a piece in a part in place of what is there; false if it cannot be there. */
export function writePiece(part: number, low: Vec, { size, cells, halves }: Piece): boolean {
    return dev.setSceneBox(part, ...low, ...size, cells, halves);
}

/** A piece with the same in every cell: a block, or eight half-size cubes. */
export function filled(size: Vec, blocks: readonly number[]): Piece {
    const small = blocks.length > 1;
    return {
        size,
        cells: new Uint16Array(cellCount(size)).fill(small ? HALVES : blocks[0]),
        halves: Uint16Array.from(small ? blocks : []),
    };
}

/** Go along the rows of a box in a piece: where each begins, and how many cells it has. */
function eachRow(
    { size: [w, h, d] }: Piece,
    { low: [x, y, z], size }: CellBox,
    take: (at: number, row: number) => void,
): void {
    for (let up = 0; up < size[1]; up++) {
        for (let deep = 0; deep < size[2]; deep++) {
            if (y + up < h && z + deep < d && x < w) {
                take(((y + up) * d + z + deep) * w + x, up * size[2] + deep);
            }
        }
    }
}

/** A box out of a piece, which has to be inside it. */
export function cutOut(from: Piece, box: CellBox): Piece {
    const cells = new Uint16Array(cellCount(box.size));
    const [wide] = box.size;
    eachRow(from, box, (at, row) => cells.set(from.cells.subarray(at, at + wide), row * wide));
    return { size: box.size, cells, halves: from.halves };
}

/** Empty a box of a piece. */
export function emptyOut(piece: Piece, box: CellBox): void {
    eachRow(piece, box, (at) => piece.cells.fill(0, at, at + box.size[0]));
}

/**
 * Lay a piece over another from a cell on. Where it has nothing, what is there stays. Of the
 * half-size cubes only those that a cell still has are kept, as there can be only so many.
 */
export function layOver(onto: Piece, { size, cells, halves }: Piece, low: Vec): void {
    const moved = onto.halves.length / IN_CELL;
    const [wide] = size;
    // Wider than a cell: for now there may be more half-size cubes than a cell can name
    const all = Uint32Array.from(onto.cells);
    eachRow(onto, { low, size }, (at, row) => {
        for (let x = 0; x < wide; x++) {
            const cell = cells[row * wide + x];
            if (cell !== 0) all[at + x] = cell >= HALVES ? cell + moved : cell;
        }
    });
    const places = new Map<number, number>();
    for (const cell of all) {
        if (cell >= HALVES && !places.has(cell)) places.set(cell, places.size);
    }
    const kept = new Uint16Array(places.size * IN_CELL);
    places.forEach((to, cell) => {
        const own = cell - HALVES - moved;
        const from = own >= 0 ? halves : onto.halves;
        const first = (own >= 0 ? own : cell - HALVES) * IN_CELL;
        kept.set(from.subarray(first, first + IN_CELL), to * IN_CELL);
    });
    onto.cells = Uint16Array.from(all, (cell) =>
        cell >= HALVES ? HALVES + (places.get(cell) ?? 0) : cell,
    );
    onto.halves = kept;
}

/** A piece with other blocks for its own. `to` gives 0 for a block that cannot be had: null then. */
export function withBlocks(piece: Piece, to: (block: number) => number): Piece | null {
    const known = new Map<number, number>([[0, 0]]);
    let missing = false;
    const other = (block: number): number => {
        let now = known.get(block);
        if (now === undefined) {
            now = to(block);
            known.set(block, now);
            if (now === 0) missing = true;
        }
        return now;
    };
    // Of its halves, those that no cell has may be of blocks that are gone
    const used = new Set<number>();
    const cells = piece.cells.map((cell) => {
        if (cell < HALVES) return other(cell);
        used.add(cell - HALVES);
        return cell;
    });
    const halves = piece.halves.map((block, at) =>
        used.has(Math.floor(at / IN_CELL)) ? other(block) : 0,
    );
    return missing ? null : { size: piece.size, cells, halves };
}

/** A piece turned some quarters to the left; null if the scene has no room for its blocks as they are then. */
export function turnedPiece(piece: Piece, quarters: number): Piece | null {
    let now = piece;
    for (let turn = 0; turn < (quarters & 3); turn++) {
        const [w, h, d] = now.size;
        const cells = new Uint16Array(now.cells.length);
        now.cells.forEach((cell, at) => {
            const x = at % w;
            const z = Math.floor(at / w) % d;
            const y = Math.floor(at / (w * d));
            cells[(y * w + (w - 1 - x)) * d + z] = cell;
        });
        const halves = new Uint16Array(now.halves.length);
        now.halves.forEach((block, at) => {
            // In a cell the last two bits are the same: to the right, and to the front
            const half = at & 7;
            halves[at - half + ((half & 4) | ((1 - (half & 1)) << 1) | ((half >> 1) & 1))] = block;
        });
        now = { size: [d, h, w], cells, halves };
    }
    if (now === piece) return piece;
    return withBlocks(now, (block) => {
        const look = dev.sceneBlockAt(block, quarters);
        return look ? dev.sceneBlock(look.shape, look.tiles) : 0;
    });
}

/** Whether two pieces of a size have the same blocks. */
export function samePiece(one: Piece, two: Piece): boolean {
    const blocksOf = ({ cells, halves }: Piece, at: number): number[] => {
        const cell = cells[at];
        if (cell < HALVES) return [cell];
        const from = (cell - HALVES) * IN_CELL;
        return [...halves.subarray(from, from + IN_CELL)];
    };
    return one.cells.every((cell, at) => {
        if (cell < HALVES || two.cells[at] < HALVES) return cell === two.cells[at];
        return blocksOf(one, at).join() === blocksOf(two, at).join();
    });
}

/** How many cells of a piece have something in them. */
export function blocksIn({ cells }: Piece): number {
    return cells.reduce((sum, cell) => sum + (cell === 0 ? 0 : 1), 0);
}

/** What a piece that is laid somewhere changes: the box round it, and what it is then, over `base`. */
export function laidOver(
    base: Piece,
    hole: CellBox | null,
    piece: Piece,
    low: Vec,
    touched: CellBox | null,
): { box: CellBox; now: Piece } {
    let box: CellBox = { low, size: piece.size };
    if (hole) box = around(box, hole);
    if (touched) box = around(box, touched);
    const now = cutOut(base, box);
    if (hole) emptyOut(now, within(hole, box));
    layOver(now, piece, within({ low, size: piece.size }, box).low);
    return { box, now };
}
