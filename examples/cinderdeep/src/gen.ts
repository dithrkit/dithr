// Making a floor. Rooms grow out from one another, as in Brogue: each new room is
// tried against a wall of the dungeon so far, with its door in that wall, and kept
// if it fits in solid rock. Then a few walls are opened where two parts of the
// floor lie close together but far apart to walk, so that there are loops to
// lose a chaser in. The stairs are set into walls, the way down far from the way up.

import {
    DIRS8,
    F_SOLID,
    Floor,
    FLOORS,
    H,
    idx,
    inside,
    Point,
    T_BONES,
    T_DOOR,
    T_DOWN,
    T_EXIT,
    T_FLOOR,
    T_GRASS,
    T_GRASS2,
    T_PEBBLE,
    T_RUBBLE,
    T_UP,
    T_WALL,
    tileHas,
    W,
} from './level';
import { Rng } from './rng';

type Cells = Point[];

const DIRS4: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
];

export function makeFloor(depth: number, rng: Rng): Floor {
    const tiles = new Uint8Array(W * H).fill(T_WALL);

    // The first room, in the middle third
    const first = roomShape(depth, rng);
    const fb = bounds(first);
    const ox =
        rng.range(Math.floor(W / 3), Math.floor((2 * W) / 3)) - Math.floor((fb.x0 + fb.x1) / 2);
    const oy =
        rng.range(Math.floor(H / 3), Math.floor((2 * H) / 3)) - Math.floor((fb.y0 + fb.y1) / 2);
    for (const c of first) {
        const x = c.x + ox;
        const y = c.y + oy;
        if (x >= 1 && y >= 1 && x < W - 1 && y < H - 1) tiles[idx(x, y)] = T_FLOOR;
    }

    let rooms = 1;
    const target = 40 + depth * 2;
    for (let attempt = 0; attempt < 6000 && rooms < target; attempt++) {
        if (attachRoom(tiles, depth, rng)) rooms++;
    }

    addLoops(tiles, rng, 3 + Math.floor(depth / 2));
    decorate(tiles, rng);

    const up = stairsSite(tiles, rng, null);
    tiles[idx(up.x, up.y)] = depth === 1 ? T_EXIT : T_UP;
    let down: Point | null = null;
    if (depth < FLOORS) {
        down = stairsSite(tiles, rng, up);
        tiles[idx(down.x, down.y)] = T_DOWN;
    }

    return { depth, tiles, seen: new Uint8Array(W * H), up, down, monsters: [], items: [] };
}

// ---------------------------------------------------------------------
// Room shapes, in cells around 0, 0
// ---------------------------------------------------------------------

function roomShape(depth: number, rng: Rng): Cells {
    const roll = rng.next();
    // Caves grow more common further down
    if (roll < 0.1 + depth * 0.03) return caveShape(rng);
    if (roll < 0.45) return rectShape(rng.range(3, 9), rng.range(3, 6));
    if (roll < 0.65) return crossShape(rng);
    if (roll < 0.8) return circleShape(rng.range(2, 4));
    return rectShape(rng.range(4, 11), rng.range(2, 4));
}

function rectShape(w: number, h: number): Cells {
    const cells: Cells = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push({ x, y });
    return cells;
}

function crossShape(rng: Rng): Cells {
    const w = rng.range(5, 11);
    const h = rng.range(2, 3);
    const w2 = rng.range(2, 3);
    const h2 = rng.range(4, 7);
    const set = new Set<string>();
    const cells: Cells = [];
    const add = (x: number, y: number) => {
        const k = `${x},${y}`;
        if (!set.has(k)) {
            set.add(k);
            cells.push({ x, y });
        }
    };
    const midX = Math.floor(w / 2) - Math.floor(w2 / 2);
    const midY = Math.floor(h2 / 2) - Math.floor(h / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) add(x, y + midY);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) add(x + midX, y);
    return cells;
}

function circleShape(r: number): Cells {
    const cells: Cells = [];
    for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) cells.push({ x, y });
    }
    return cells;
}

// A blob from a few rounds of cellular automaton, its largest connected part
function caveShape(rng: Rng): Cells {
    const cw = rng.range(8, 14);
    const ch = rng.range(6, 9);
    let open: boolean[] = [];
    for (let i = 0; i < cw * ch; i++) open.push(rng.chance(0.55));
    for (let round = 0; round < 4; round++) {
        const next: boolean[] = [];
        for (let y = 0; y < ch; y++) {
            for (let x = 0; x < cw; x++) {
                let walls = 0;
                for (const [dx, dy] of DIRS8) {
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || !open[ny * cw + nx]) walls++;
                }
                next.push(walls < 5);
            }
        }
        open = next;
    }
    // Keep the largest part
    const seen = new Uint8Array(cw * ch);
    let best: Cells = [];
    for (let i = 0; i < cw * ch; i++) {
        if (!open[i] || seen[i]) continue;
        const part: Cells = [];
        const stack = [i];
        seen[i] = 1;
        while (stack.length > 0) {
            const c = stack.pop();
            const x = c % cw;
            const y = Math.floor(c / cw);
            part.push({ x, y });
            for (const [dx, dy] of DIRS4) {
                const nx = x + dx;
                const ny = y + dy;
                const n = ny * cw + nx;
                if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && open[n] && !seen[n]) {
                    seen[n] = 1;
                    stack.push(n);
                }
            }
        }
        if (part.length > best.length) best = part;
    }
    return best.length >= 6 ? best : rectShape(4, 3);
}

function bounds(cells: Cells): { x0: number; y0: number; x1: number; y1: number } {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const c of cells) {
        x0 = Math.min(x0, c.x);
        y0 = Math.min(y0, c.y);
        x1 = Math.max(x1, c.x);
        y1 = Math.max(y1, c.y);
    }
    return { x0, y0, x1, y1 };
}

// ---------------------------------------------------------------------
// Growing the dungeon
// ---------------------------------------------------------------------

function attachRoom(tiles: Uint8Array, depth: number, rng: Rng): boolean {
    // A wall cell with floor on one side: the new room's door goes there, and the
    // room lies on the other side
    const wx = rng.range(1, W - 2);
    const wy = rng.range(1, H - 2);
    if (tiles[idx(wx, wy)] !== T_WALL) return false;
    let dir = -1;
    for (let d = 0; d < 4; d++) {
        const [dx, dy] = DIRS4[d];
        if (isOpen(tiles, wx - dx, wy - dy) && tiles[idx(wx + dx, wy + dy)] === T_WALL) {
            if (dir >= 0) return false;
            dir = d;
        }
    }
    if (dir < 0) return false;
    const [dx, dy] = DIRS4[dir];
    // A door in the side of a corridor or a room, not at a corner
    const sx = dy;
    const sy = dx;
    if (isOpen(tiles, wx + sx, wy + sy) || isOpen(tiles, wx - sx, wy - sy)) return false;

    const room = roomShape(depth, rng);
    const corridor = rng.chance(0.35) ? rng.range(2, 6) : 0;

    // The room's cells on its side that faces the door
    const edge = room.filter((c) => !room.some((o) => o.x === c.x - dx && o.y === c.y - dy));
    const entry = rng.pick(edge);

    // Place it: the door at the wall cell, a corridor (if any) after it, then the room
    const carved: Cells = [];
    for (let i = 1; i <= corridor; i++) carved.push({ x: wx + dx * i, y: wy + dy * i });
    const rx = wx + dx * (corridor + 1) - entry.x;
    const ry = wy + dy * (corridor + 1) - entry.y;
    for (const c of room) carved.push({ x: c.x + rx, y: c.y + ry });

    // Everything new must be in solid rock, a cell clear of what is already open
    const mine = new Set<number>(carved.map((c) => idx(c.x, c.y)));
    for (const c of carved) {
        if (c.x < 1 || c.y < 1 || c.x >= W - 1 || c.y >= H - 1) return false;
        for (const [ndx, ndy] of DIRS8) {
            const nx = c.x + ndx;
            const ny = c.y + ndy;
            if (nx === wx && ny === wy) continue;
            if (!mine.has(idx(nx, ny)) && isOpen(tiles, nx, ny)) return false;
        }
    }

    for (const c of carved) tiles[idx(c.x, c.y)] = T_FLOOR;
    tiles[idx(wx, wy)] = rng.chance(0.7) ? T_DOOR : T_FLOOR;
    return true;
}

function isOpen(tiles: Uint8Array, x: number, y: number): boolean {
    return inside(x, y) && tiles[idx(x, y)] !== T_WALL;
}

// Open a wall between two parts of the floor that are far apart to walk
function addLoops(tiles: Uint8Array, rng: Rng, count: number): void {
    const sites: Point[] = [];
    for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
            if (tiles[idx(x, y)] !== T_WALL) continue;
            const across = isOpen(tiles, x - 1, y) && isOpen(tiles, x + 1, y);
            const down = isOpen(tiles, x, y - 1) && isOpen(tiles, x, y + 1);
            const sides = across ? !isOpen(tiles, x, y - 1) && !isOpen(tiles, x, y + 1) : false;
            const ends = down ? !isOpen(tiles, x - 1, y) && !isOpen(tiles, x + 1, y) : false;
            if (sides || ends) sites.push({ x, y });
        }
    }
    let made = 0;
    while (made < count && sites.length > 0) {
        const s = sites.splice(rng.int(sites.length), 1)[0];
        const horizontal = isOpen(tiles, s.x - 1, s.y);
        const a = horizontal ? { x: s.x - 1, y: s.y } : { x: s.x, y: s.y - 1 };
        const b = horizontal ? { x: s.x + 1, y: s.y } : { x: s.x, y: s.y + 1 };
        const dist = walkDistance(tiles, a, b);
        if (dist < 20) continue;
        tiles[idx(s.x, s.y)] = rng.chance(0.5) ? T_DOOR : T_FLOOR;
        made++;
    }
}

/** Steps from a to b over open cells, or Infinity. */
function walkDistance(tiles: Uint8Array, a: Point, b: Point): number {
    const dist = distancesFrom(tiles, a);
    const d = dist[idx(b.x, b.y)];
    return d < 0 ? Infinity : d;
}

function distancesFrom(tiles: Uint8Array, from: Point): Int16Array {
    const dist = new Int16Array(W * H).fill(-1);
    const queue = [idx(from.x, from.y)];
    dist[queue[0]] = 0;
    for (let head = 0; head < queue.length; head++) {
        const c = queue[head];
        const x = c % W;
        const y = Math.floor(c / W);
        for (const [dx, dy] of DIRS4) {
            const nx = x + dx;
            const ny = y + dy;
            if (!inside(nx, ny)) continue;
            const n = idx(nx, ny);
            if (dist[n] >= 0 || tileHas(tiles[n], F_SOLID)) continue;
            dist[n] = dist[c] + 1;
            queue.push(n);
        }
    }
    return dist;
}

// Grass in patches, and now and then a pebble, rubble or old bones
function decorate(tiles: Uint8Array, rng: Rng): void {
    const nx = rng.next() * 1000;
    const ny = rng.next() * 1000;
    const grassy = 0.2 + rng.next() * 0.25;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (tiles[i] !== T_FLOOR) continue;
            const n = math.noise2d(nx + x * 0.16, ny + y * 0.16);
            if (n > 1 - grassy * 2) tiles[i] = rng.chance(0.5) ? T_GRASS : T_GRASS2;
            else if (rng.chance(0.04)) tiles[i] = T_PEBBLE;
            else if (rng.chance(0.012)) tiles[i] = T_RUBBLE;
            else if (rng.chance(0.006)) tiles[i] = T_BONES;
        }
    }
}

// A wall cell with floor on exactly one side, set into a straight wall: stairs go
// there. Away from `other`, the farthest a fifth of the sites.
function stairsSite(tiles: Uint8Array, rng: Rng, other: Point | null): Point {
    const sites: Point[] = [];
    for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
            if (tiles[idx(x, y)] !== T_WALL) continue;
            let open = 0;
            let dir = -1;
            for (let d = 0; d < 4; d++) {
                const [dx, dy] = DIRS4[d];
                if (isOpen(tiles, x + dx, y + dy)) {
                    open++;
                    dir = d;
                }
            }
            if (open !== 1) continue;
            const [dx, dy] = DIRS4[dir];
            const front = tiles[idx(x + dx, y + dy)];
            if (front === T_DOOR) continue;
            // The cells beside the stairs, along the wall, are wall too
            if (tiles[idx(x + dy, y + dx)] !== T_WALL || tiles[idx(x - dy, y - dx)] !== T_WALL)
                continue;
            sites.push({ x, y });
        }
    }
    if (other === null) return rng.pick(sites);

    const front = DIRS4.map(([dx, dy]) => ({ x: other.x + dx, y: other.y + dy })).find((p) =>
        isOpen(tiles, p.x, p.y),
    );
    const dist = distancesFrom(tiles, front);
    const reach = (p: Point): number => {
        let best = -1;
        for (const [dx, dy] of DIRS4) {
            if (isOpen(tiles, p.x + dx, p.y + dy))
                best = Math.max(best, dist[idx(p.x + dx, p.y + dy)]);
        }
        return best;
    };
    const ranked = sites.filter((s) => reach(s) >= 0).sort((a, b) => reach(b) - reach(a));
    return ranked[rng.int(Math.max(1, Math.floor(ranked.length / 5)))];
}
