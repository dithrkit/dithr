// Walking: which steps are allowed, and distance maps for travelling to a cell and for
// exploring. A distance map counts steps from its goals over the cells the player
// knows; the player walks downhill on it, one step a turn.

import { game } from './game';
import {
    DIRS8,
    F_DEEP,
    F_DOOR,
    F_OPAQUE,
    F_SOLID,
    F_STAIRS,
    Floor,
    H,
    idx,
    inside,
    Point,
    tileAt,
    tileFlags,
    tileHas,
    W,
    ways,
} from './level';

export const UNREACHED = 30000;

/**
 * Whether a step from x, y by dx, dy is allowed. As in Brogue, a diagonal step may not cut
 * the corner of a wall, nor go into or out of a doorway.
 */
export function canStep(floor: Floor, x: number, y: number, dx: number, dy: number): boolean {
    const to = tileAt(floor, x + dx, y + dy);
    if (!inside(x + dx, y + dy) || tileHas(to, F_SOLID)) return false;
    if (dx !== 0 && dy !== 0) {
        if (tileHas(tileAt(floor, x + dx, y), F_SOLID)) return false;
        if (tileHas(tileAt(floor, x, y + dy), F_SOLID)) return false;
        if (tileHas(to, F_DOOR) || tileHas(tileAt(floor, x, y), F_DOOR)) return false;
    }
    return true;
}

/** Like canStep, for what the player remembers of a floor rather than what it is. */
function canStepKnown(floor: Floor, x: number, y: number, dx: number, dy: number): boolean {
    const nx = x + dx;
    const ny = y + dy;
    if (!inside(nx, ny) || floor.seen[idx(nx, ny)] === 0) return false;
    return canStep(floor, x, y, dx, dy);
}

// The ways into each cell of a floor: a bit for each of DIRS8 from which a step into the cell is
// allowed, all worked out at once. Walking asks after thousands of steps each turn, and QuickJS
// takes far longer over canStep for each than over a bit. Stairs are never walked back from, as
// they take the player away; `dry` leaves out deep water as well.
const into = new Uint8Array(W * H);
const dry = new Uint8Array(W * H);
let waysOf: Uint8Array | null = null;
let waysVersion = -1;

// How far apart in a floor's arrays a cell and each of its neighbours are, by a set of bits
const NEXT: number[][] = [];
for (let bits = 0; bits < 256; bits++) {
    NEXT.push(DIRS8.filter((_, d) => (bits & (1 << d)) !== 0).map(([dx, dy]) => dy * W + dx));
}

function findWays(floor: Floor): void {
    if (waysOf === floor.tiles && waysVersion === ways.version) return;
    waysOf = floor.tiles;
    waysVersion = ways.version;
    into.fill(0);
    dry.fill(0);
    const solid = 1 << F_SOLID;
    const door = 1 << F_DOOR;
    const flags = Uint16Array.from(floor.tiles, (t) => tileFlags[t]);
    // The same as canStep from each neighbour. The cells along a floor's edge are all rock, so
    // that an open cell has all eight
    for (let i = W + 1; i < W * H - W - 1; i++) {
        const here = flags[i];
        if ((here & solid) !== 0) continue;
        for (let d = 0; d < 8; d++) {
            const [dx, dy] = DIRS8[d];
            const from = flags[i + dy * W + dx];
            if ((from & (1 << F_STAIRS)) !== 0) continue;
            if (dx !== 0 && dy !== 0) {
                if (((flags[i + dx] | flags[i + dy * W]) & solid) !== 0) continue;
                if (((from | here) & door) !== 0) continue;
            }
            into[i] |= 1 << d;
            if ((from & (1 << F_DEEP)) === 0) dry[i] |= 1 << d;
        }
    }
}

// The cells a distance map still has to walk back from
const queue = new Uint16Array(W * H);

/** Put the goals of a distance map in the queue. Returns how many there are. */
function begin(dist: Uint16Array, goals: number[]): number {
    let end = 0;
    for (const g of goals) {
        if (dist[g] === 0) continue;
        dist[g] = 0;
        queue[end++] = g;
    }
    return end;
}

/**
 * Steps to the nearest goal from the cells the player knows; UNREACHED where none can be
 * reached. It goes no further from the goals than the player is, which is all that downhill
 * asks about. Travel keeps out of deep water the player remembers, and of fire and gas they see,
 * but for the cell they stand in, so that they can travel out of it.
 */
export function distanceMap(floor: Floor, goals: number[]): Uint16Array {
    findWays(floor);
    const dist = new Uint16Array(W * H).fill(UNREACHED);
    const { seen, fire, caustic } = floor;
    const visible = game.visible;
    const player = idx(game.x, game.y);
    const deep = 1 << F_DEEP;
    let end = begin(dist, goals);
    for (let head = 0; head < end; head++) {
        const c = queue[head];
        if (c === player) break;
        if (seen[c] === 0) continue;
        const next = NEXT[into[c]];
        const steps = dist[c] + 1;
        for (let k = 0; k < next.length; k++) {
            const n = c + next[k];
            if (dist[n] !== UNREACHED || seen[n] === 0) continue;
            if (n !== player) {
                if ((tileFlags[seen[n]] & deep) !== 0) continue;
                if (visible[n] === 1 && (fire[n] > 0 || caustic[n] >= 1)) continue;
            }
            dist[n] = steps;
            queue[end++] = n;
        }
    }
    return dist;
}

/** The step down the map from x, y, or null at a goal or where nothing is reachable. */
export function downhill(floor: Floor, dist: Uint16Array, x: number, y: number): Point | null {
    const here = dist[idx(x, y)];
    let best = here;
    let bestDiagonal = true;
    let step: Point | null = null;
    for (const [dx, dy] of DIRS8) {
        if (!canStepKnown(floor, x, y, dx, dy)) continue;
        const d = dist[idx(x + dx, y + dy)];
        if (d >= here) continue;
        // Straight steps first, on a tie: they look less odd
        const diagonal = dx !== 0 && dy !== 0;
        if (d < best || (d === best && bestDiagonal && !diagonal)) {
            best = d;
            bestDiagonal = diagonal;
            step = { x: dx, y: dy };
        }
    }
    return step;
}

/** The cells from x, y to the goal of a distance map, for drawing a route. */
export function route(floor: Floor, dist: Uint16Array, x: number, y: number): Point[] {
    const cells: Point[] = [];
    let cx = x;
    let cy = y;
    for (let guard = 0; guard < W * H; guard++) {
        const step = downhill(floor, dist, cx, cy);
        if (step === null) break;
        cx += step.x;
        cy += step.y;
        cells.push({ x: cx, y: cy });
    }
    return cells;
}

/**
 * The cells still worth walking to: known cells that can be stood on, next to a cell
 * never seen.
 */
export function frontier(floor: Floor): number[] {
    const goals: number[] = [];
    const { seen, tiles } = floor;
    const shut = (1 << F_SOLID) | (1 << F_STAIRS) | (1 << F_DEEP);
    // The cells along a floor's edge are all rock
    for (let y = 1; y < H - 1; y++) {
        const end = y * W + W - 1;
        for (let i = y * W + 1; i < end; i++) {
            if (seen[i] === 0 || (tileFlags[tiles[i]] & shut) !== 0) continue;
            if (
                seen[i - 1] === 0 ||
                seen[i + 1] === 0 ||
                seen[i - W] === 0 ||
                seen[i + W] === 0 ||
                seen[i - W - 1] === 0 ||
                seen[i - W + 1] === 0 ||
                seen[i + W - 1] === 0 ||
                seen[i + W + 1] === 0
            )
                goals.push(i);
        }
    }
    return goals;
}

/**
 * Steps to the nearest goal over the floor as it is, not as the player knows it: for
 * monsters, who know their home. Stairs are walls to them, and none of them swims.
 */
export function floorDistanceMap(floor: Floor, goals: number[]): Uint16Array {
    findWays(floor);
    const dist = new Uint16Array(W * H).fill(UNREACHED);
    let end = begin(dist, goals);
    for (let head = 0; head < end; head++) {
        const c = queue[head];
        const next = NEXT[dry[c]];
        const steps = dist[c] + 1;
        for (let k = 0; k < next.length; k++) {
            const n = c + next[k];
            if (dist[n] !== UNREACHED) continue;
            dist[n] = steps;
            queue[end++] = n;
        }
    }
    return dist;
}

/** Whether nothing blocks a straight line between two cells, for shots and throws. */
export function clearLine(floor: Floor, x0: number, y0: number, x1: number, y1: number): boolean {
    return lineCells(x0, y0, x1, y1)
        .slice(0, -1)
        .every(
            (c) =>
                !tileHas(floor.tiles[idx(c.x, c.y)], F_SOLID) &&
                !tileHas(floor.tiles[idx(c.x, c.y)], F_OPAQUE),
        );
}

/** The cells of a line from x0, y0 to x1, y1, the first left out (Bresenham). */
export function lineCells(x0: number, y0: number, x1: number, y1: number): Point[] {
    const cells: Point[] = [];
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    while (x !== x1 || y !== y1) {
        const e2 = 2 * err;
        if (e2 >= dy) {
            err += dy;
            x += sx;
        }
        if (e2 <= dx) {
            err += dx;
            y += sy;
        }
        cells.push({ x, y });
    }
    return cells;
}
