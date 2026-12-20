// Walking: which steps are allowed, and distance maps for travelling to a cell and for
// exploring. A distance map counts steps from its goals over the cells the player
// knows; the player walks downhill on it, one step a turn.

import {
    DIRS8,
    F_DOOR,
    F_SOLID,
    F_STAIRS,
    Floor,
    H,
    idx,
    inside,
    Point,
    tileAt,
    tileHas,
    W,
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

/** Steps to the nearest goal from every known cell; UNREACHED where none can be reached. */
export function distanceMap(floor: Floor, goals: number[]): Uint16Array {
    const dist = new Uint16Array(W * H).fill(UNREACHED);
    const queue: number[] = [];
    for (const g of goals) {
        dist[g] = 0;
        queue.push(g);
    }
    for (let head = 0; head < queue.length; head++) {
        const c = queue[head];
        const x = c % W;
        const y = Math.floor(c / W);
        for (const [dx, dy] of DIRS8) {
            // Walking back from a goal: a step from the neighbour into this cell
            const nx = x + dx;
            const ny = y + dy;
            if (!inside(nx, ny)) continue;
            const n = idx(nx, ny);
            if (dist[n] <= dist[c] + 1) continue;
            if (floor.seen[n] === 0 || !canStepKnown(floor, nx, ny, -dx, -dy)) continue;
            // Stairs take the player away: walk onto them only when they are the goal
            if (tileHas(floor.tiles[n], F_STAIRS)) continue;
            dist[n] = dist[c] + 1;
            queue.push(n);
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
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            const t = floor.tiles[i];
            if (floor.seen[i] === 0 || tileHas(t, F_SOLID) || tileHas(t, F_STAIRS)) continue;
            for (const [dx, dy] of DIRS8) {
                const nx = x + dx;
                const ny = y + dy;
                if (inside(nx, ny) && floor.seen[idx(nx, ny)] === 0) {
                    goals.push(i);
                    break;
                }
            }
        }
    }
    return goals;
}
