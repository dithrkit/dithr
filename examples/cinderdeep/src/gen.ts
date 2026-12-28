// Making a floor. Rooms grow out from one another, as in Brogue: each new room is
// tried against a wall of the dungeon so far, with its door in that wall, and kept
// if it fits in solid rock. Then a few walls are opened where two parts of the
// floor lie close together but far apart to walk, so that there are loops to
// lose a chaser in. From the second floor down there may be lakes, placed only where
// they cut no part of the floor off from the rest, with shallows around them; deeper,
// vents that seep methane. The stairs are set into walls, the way down far from the way up.
// Half the floors between have a vault, a locked room set into the rock off a corridor.
// The last floor is drawn by hand: the Hearth Hall, where the Ember is.

import {
    DIRS8,
    F_SOLID,
    Floor,
    FLOORS,
    H,
    idx,
    inside,
    isDeep,
    Point,
    T_BONES,
    T_DEEP,
    T_DOOR,
    T_DOWN,
    T_EXIT,
    T_FLOOR,
    T_GRASS,
    T_GRASS2,
    T_PEBBLE,
    T_RUBBLE,
    T_SHALLOW,
    T_UP,
    T_VENT,
    T_ALTAR,
    T_HEARTH,
    T_VAULT_DOOR,
    T_VAULT_FLOOR,
    T_WALL,
    tileHas,
    Vault,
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
// The same, apart: QuickJS takes a pair apart slowly, and room fitting asks often
const DX4 = [0, 1, 0, -1];
const DY4 = [-1, 0, 1, 0];

// How many rooms are tried between two rests
const TRIES = 40;

/**
 * Makes a floor a little at a time: each call of next() does a small part, for one frame. The
 * work goes on in cells that all floors share, so finish or drop one floor before the next.
 */
export function* floorMaker(depth: number, rng: Rng): Generator<void, Floor, void> {
    if (depth === FLOORS) return hearthFloor(rng);
    const tiles = new Uint8Array(W * H).fill(T_WALL);

    // The first room, in the middle third
    const first = cells(roomShape(depth, rng));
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

    findClear(tiles);
    openCells = countOpen(tiles);
    let rooms = 1;
    const target = 40 + depth * 2;
    for (let attempt = 0; attempt < 6000 && rooms < target; attempt++) {
        if (attachRoom(tiles, depth, rng)) rooms++;
        if (attempt % TRIES === TRIES - 1) yield;
    }

    addLoops(tiles, rng, 3 + Math.floor(depth / 2));
    yield;
    decorate(tiles, rng);
    yield;
    yield* addLakes(tiles, depth, rng);
    yield;
    const vents = depth >= 3 && rng.chance(0.6) ? addVent(tiles, rng) : [];

    const up = stairsSite(tiles, rng, null);
    tiles[idx(up.x, up.y)] = depth === 1 ? T_EXIT : T_UP;
    yield;
    let down: Point | null = null;
    if (depth < FLOORS) {
        down = stairsSite(tiles, rng, up);
        tiles[idx(down.x, down.y)] = T_DOWN;
        yield;
    }
    const vault = depth >= 2 && rng.chance(0.5) ? addVault(tiles, rng) : null;

    return {
        depth,
        tiles,
        seen: new Uint8Array(W * H),
        up,
        down,
        monsters: [],
        items: [],
        fire: new Uint8Array(W * H),
        caustic: new Float32Array(W * H),
        methane: new Float32Array(W * H),
        vents,
        vault,
        hall: null,
        embers: null,
    };
}

// ---------------------------------------------------------------------
// The last floor
// ---------------------------------------------------------------------

// The Hearth Hall is on the right, with the hearth against its far wall. A channel of
// water runs across it, so that the way back from the hearth always goes through water.
const HEARTH_FLOOR = [
    '##################################################',
    '##################################################',
    '###..........####.;.;,.,;.;.######################',
    '###.,,.......####..;,.,;.;,.......################',
    '###.,,,.........+.;,.,;.;,...####.################',
    '###.,.....,..#######+############+################',
    '###......,,,.#######.########,,.,...---.........##',
    '###..........#######.########,,.....---.........##',
    '######+#############.########..#....-~-....#....##',
    '######.########.........#####.......-~-.........##',
    '######.########.........#####.......---..#....:.##',
    '##........#####..#...#..#####..#....---.....%:..##',
    '##........#####.........#####.......---.........##',
    '#<............+.............+.......---.......H.##',
    '##........#####.........#####.......---.........##',
    '##........#####.........#####.......---.....:%..##',
    '##........#####..#...#..#####..#....---.......:.##',
    '######.########.........#####.......---..#......##',
    '######.########.........#####.......-~-.........##',
    '######+#############.########..#....-~-....#....##',
    '###...........######+########,......---.........##',
    '###.%......:..##...........##,,.,...---.........##',
    '###......%....##...-----...######+################',
    '###............+...-~~~-..........################',
    '###..:......%.##...-----...#######################',
    '###...........##...........#######################',
    '##################################################',
    '##################################################',
];

const HEARTH_TILES: Record<string, number> = {
    '#': T_WALL,
    '.': T_FLOOR,
    ',': T_GRASS,
    ';': T_GRASS2,
    '-': T_SHALLOW,
    '~': T_DEEP,
    '+': T_DOOR,
    '<': T_UP,
    H: T_HEARTH,
    ':': T_RUBBLE,
    '%': T_BONES,
};

/** Where the Warden sleeps, before the hearth. */
export const WARDEN_SPOT: Point = { x: 44, y: 13 };

function hearthFloor(rng: Rng): Floor {
    const tiles = new Uint8Array(W * H);
    let up: Point = { x: 1, y: 1 };
    let hearth: Point = { x: 1, y: 1 };
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const c = HEARTH_FLOOR[y][x];
            let t = HEARTH_TILES[c];
            if (t === T_FLOOR && rng.chance(0.04)) t = T_PEBBLE;
            tiles[idx(x, y)] = t;
            if (c === '<') up = { x, y };
            if (c === 'H') hearth = { x, y };
        }
    }
    return {
        depth: FLOORS,
        tiles,
        seen: new Uint8Array(W * H),
        up,
        down: null,
        monsters: [],
        items: [],
        fire: new Uint8Array(W * H),
        caustic: new Float32Array(W * H),
        methane: new Float32Array(W * H),
        vents: [],
        vault: null,
        hall: { x0: 29, y0: 6, x1: 47, y1: 21 },
        embers: null,
        hearth,
    };
}

// ---------------------------------------------------------------------
// Room shapes, in cells around 0, 0
// ---------------------------------------------------------------------

/** A cave's size and starting cells, drawn before it is grown. */
interface CaveSeed {
    cw: number;
    ch: number;
    open: Uint8Array;
}

type Shape = Cells | CaveSeed;

function cells(shape: Shape): Cells {
    return Array.isArray(shape) ? shape : growCave(shape);
}

// The most cells a room and its corridor can carve: the biggest cave and corridor
const MOST_CARVED = 14 * 9 + 6;

function roomShape(depth: number, rng: Rng): Shape {
    const roll = rng.next();
    // Caves grow more common further down
    if (roll < 0.1 + depth * 0.03) return caveSeed(rng);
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
    const set = new Set<number>();
    const cells: Cells = [];
    const add = (x: number, y: number) => {
        const k = y * 64 + x;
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

function caveSeed(rng: Rng): CaveSeed {
    const cw = rng.range(8, 14);
    const ch = rng.range(6, 9);
    const open = new Uint8Array(cw * ch);
    for (let i = 0; i < cw * ch; i++) open[i] = rng.chance(0.55) ? 1 : 0;
    return { cw, ch, open };
}

// A blob from a few rounds of cellular automaton, its largest connected part
function growCave(seed: CaveSeed): Cells {
    const { cw, ch } = seed;
    // Grown in a grid with a border of rock, so that no cell needs a bounds check
    const pw = cw + 2;
    let grid = new Uint8Array(pw * (ch + 2));
    let next = new Uint8Array(pw * (ch + 2));
    for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) grid[(y + 1) * pw + x + 1] = seed.open[y * cw + x];
    }
    for (let round = 0; round < 4; round++) {
        for (let y = 1; y <= ch; y++) {
            for (let x = 1; x <= cw; x++) {
                const i = y * pw + x;
                const around =
                    grid[i - pw - 1] +
                    grid[i - pw] +
                    grid[i - pw + 1] +
                    grid[i - 1] +
                    grid[i + 1] +
                    grid[i + pw - 1] +
                    grid[i + pw] +
                    grid[i + pw + 1];
                // Fewer than 5 of the 8 neighbours rock
                next[i] = around > 3 ? 1 : 0;
            }
        }
        [grid, next] = [next, grid];
    }
    const open = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) open[y * cw + x] = grid[(y + 1) * pw + x + 1];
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

// The cells of the room being tried, marked with a number new for each try
const marks = new Uint32Array(W * H);
let stamp = 0;
// Cells of a room shape, by key(), marked the same way
const shapeMarks = new Uint32Array(128 * 128);
let shapeStamp = 0;
// 1 where a cell and its eight neighbours are all rock
const clear = new Uint8Array(W * H);
// How many cells of the floor being made are open
let openCells = 0;

function countOpen(tiles: Uint8Array): number {
    let n = 0;
    for (let i = 0; i < W * H; i++) if (tiles[i] !== T_WALL) n++;
    return n;
}

/** A cell of a room shape, as one number: shapes lie within 32 cells of 0, 0. */
function key(x: number, y: number): number {
    return (y + 32) * 128 + x + 32;
}

function findClear(tiles: Uint8Array): void {
    clear.fill(0);
    for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
            let rock = true;
            for (let ny = y - 1; ny <= y + 1 && rock; ny++) {
                for (let nx = x - 1; nx <= x + 1; nx++) {
                    if (tiles[ny * W + nx] !== T_WALL) {
                        rock = false;
                        break;
                    }
                }
            }
            if (rock) clear[y * W + x] = 1;
        }
    }
}

function unclear(x: number, y: number): void {
    for (let ny = Math.max(0, y - 1); ny <= Math.min(H - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(W - 1, x + 1); nx++)
            clear[ny * W + nx] = 0;
    }
}

/** Every cell around (x, y) is rock or part of the room being tried. */
function fits(tiles: Uint8Array, x: number, y: number): boolean {
    for (let ny = y - 1; ny <= y + 1; ny++) {
        for (let nx = x - 1; nx <= x + 1; nx++) {
            const n = ny * W + nx;
            if (marks[n] !== stamp && tiles[n] !== T_WALL) return false;
        }
    }
    return true;
}

function attachRoom(tiles: Uint8Array, depth: number, rng: Rng): boolean {
    // A wall cell with floor on one side: the new room's door goes there, and the
    // room lies on the other side
    const wx = rng.range(1, W - 2);
    const wy = rng.range(1, H - 2);
    if (tiles[idx(wx, wy)] !== T_WALL) return false;
    let dir = -1;
    for (let d = 0; d < 4; d++) {
        const ddx = DX4[d];
        const ddy = DY4[d];
        if (isOpen(tiles, wx - ddx, wy - ddy) && tiles[idx(wx + ddx, wy + ddy)] === T_WALL) {
            if (dir >= 0) return false;
            dir = d;
        }
    }
    if (dir < 0) return false;
    const dx = DX4[dir];
    const dy = DY4[dir];
    // A door in the side of a corridor or a room, not at a corner
    const sx = dy;
    const sy = dx;
    if (isOpen(tiles, wx + sx, wy + sy) || isOpen(tiles, wx - sx, wy - sy)) return false;

    const shape = roomShape(depth, rng);
    const corridor = rng.chance(0.35) ? rng.range(2, 6) : 0;
    const pick = rng.next();

    // Everything new must be in solid rock, a cell clear of what is already open.
    // The corridor, or the room's entry if there is none, starts next to the door.
    const inBounds = (x: number, y: number) => x >= 1 && y >= 1 && x < W - 1 && y < H - 1;
    const steps = Math.max(corridor, 1);
    if (!inBounds(wx + dx * steps, wy + dy * steps)) return false;
    // A room can take in open cells only by taking in the whole dungeon, which
    // stops being possible once that is bigger than any room. From then on a
    // cell that is not clear rules the room out, whatever its shape.
    const big = openCells > MOST_CARVED;
    if (big) {
        for (let i = 1; i <= steps; i++) if (!clear[(wy + dy * i) * W + wx + dx * i]) return false;
    }
    const room = cells(shape);

    // The room's cells on its side that faces the door
    shapeStamp++;
    for (const c of room) shapeMarks[key(c.x, c.y)] = shapeStamp;
    const edge = room.filter((c) => shapeMarks[key(c.x - dx, c.y - dy)] !== shapeStamp);
    const entry = edge[Math.floor(pick * edge.length)];

    // Place it: the door at the wall cell, a corridor (if any) after it, then the room
    const rx = wx + dx * (corridor + 1) - entry.x;
    const ry = wy + dy * (corridor + 1) - entry.y;

    let allClear = true;
    for (const c of room) {
        const x = c.x + rx;
        const y = c.y + ry;
        if (!inBounds(x, y)) return false;
        if (!clear[y * W + x]) allClear = false;
    }
    for (let i = 1; i <= corridor && allClear; i++) {
        if (!clear[(wy + dy * i) * W + wx + dx * i]) allClear = false;
    }
    if (!allClear) {
        if (big) return false;
        stamp++;
        for (let i = 1; i <= corridor; i++) marks[(wy + dy * i) * W + wx + dx * i] = stamp;
        for (const c of room) marks[(c.y + ry) * W + c.x + rx] = stamp;
        for (let i = 1; i <= corridor; i++)
            if (!fits(tiles, wx + dx * i, wy + dy * i)) return false;
        for (const c of room) if (!fits(tiles, c.x + rx, c.y + ry)) return false;
    }

    for (let i = 1; i <= corridor; i++) carve(tiles, wx + dx * i, wy + dy * i, T_FLOOR);
    for (const c of room) carve(tiles, c.x + rx, c.y + ry, T_FLOOR);
    carve(tiles, wx, wy, rng.chance(0.7) ? T_DOOR : T_FLOOR);
    return true;
}

function carve(tiles: Uint8Array, x: number, y: number, tile: number): void {
    const i = y * W + x;
    if (tiles[i] === T_WALL) openCells++;
    tiles[i] = tile;
    unclear(x, y);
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
        if (withinSteps(tiles, a, b, 20)) continue;
        tiles[idx(s.x, s.y)] = rng.chance(0.5) ? T_DOOR : T_FLOOR;
        made++;
    }
}

/** Whether b is fewer than `steps` steps from a over open cells. */
function withinSteps(tiles: Uint8Array, a: Point, b: Point, steps: number): boolean {
    stamp++;
    const goal = idx(b.x, b.y);
    let ring = [idx(a.x, a.y)];
    marks[ring[0]] = stamp;
    for (let d = 0; d < steps && ring.length > 0; d++) {
        const next: number[] = [];
        for (const c of ring) {
            if (c === goal) return true;
            const x = c % W;
            const y = Math.floor(c / W);
            for (let d = 0; d < 4; d++) {
                const nx = x + DX4[d];
                const ny = y + DY4[d];
                if (!inside(nx, ny)) continue;
                const n = idx(nx, ny);
                if (marks[n] === stamp || tileHas(tiles[n], F_SOLID)) continue;
                marks[n] = stamp;
                next.push(n);
            }
        }
        ring = next;
    }
    return false;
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

// ---------------------------------------------------------------------
// Lakes and vents
// ---------------------------------------------------------------------

/** Tiles a lake may cover: open floor, not doors or stairs. */
function lakeable(t: number): boolean {
    return (
        t === T_FLOOR ||
        t === T_GRASS ||
        t === T_GRASS2 ||
        t === T_PEBBLE ||
        t === T_RUBBLE ||
        t === T_BONES
    );
}

function* addLakes(tiles: Uint8Array, depth: number, rng: Rng): Generator<void, void, void> {
    if (depth < 2) return;
    const count = rng.range(depth >= 5 ? 1 : 0, 2);
    for (let n = 0; n < count; n++) {
        for (let tries = 0; tries < 30; tries++) {
            const cx = rng.range(3, W - 4);
            const cy = rng.range(3, H - 4);
            // A few circles run together
            const cells: number[] = [];
            const blobs = rng.range(2, 4);
            for (let b = 0; b < blobs; b++) {
                const bx = cx + rng.range(-3, 3);
                const by = cy + rng.range(-2, 2);
                const r = 1.5 + rng.next() * 1.8;
                for (let y = Math.floor(by - r); y <= by + r; y++) {
                    for (let x = Math.floor(bx - r); x <= bx + r; x++) {
                        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
                        if ((x - bx) ** 2 + (y - by) ** 2 > r * r) continue;
                        const i = idx(x, y);
                        if (lakeable(tiles[i]) && !cells.includes(i)) cells.push(i);
                    }
                }
            }
            if (cells.length < 8) continue;
            const before = cells.map((i) => tiles[i]);
            for (const i of cells) tiles[i] = T_DEEP;
            if (!connected(tiles)) {
                cells.forEach((i, k) => (tiles[i] = before[k]));
                yield;
                continue;
            }
            // Shallows around it
            for (let y = 1; y < H - 1; y++) {
                for (let x = 1; x < W - 1; x++) {
                    const i = idx(x, y);
                    if (!lakeable(tiles[i])) continue;
                    let nearDeep = false;
                    for (const [dx, dy] of DIRS8)
                        if (tiles[idx(x + dx, y + dy)] === T_DEEP) nearDeep = true;
                    if (nearDeep && rng.chance(0.85)) tiles[i] = T_SHALLOW;
                }
            }
            break;
        }
    }
}

/** Whether every cell that can be walked on can be walked to from every other. */
function connected(tiles: Uint8Array): boolean {
    const walkable = (i: number): boolean => !tileHas(tiles[i], F_SOLID) && !isDeep(tiles[i]);
    let start = -1;
    let total = 0;
    for (let i = 0; i < W * H; i++) {
        if (!walkable(i)) continue;
        total++;
        if (start < 0) start = i;
    }
    if (start < 0) return true;
    const seen = new Uint8Array(W * H);
    const queue = [start];
    seen[start] = 1;
    for (let head = 0; head < queue.length; head++) {
        const c = queue[head];
        const x = c % W;
        const y = Math.floor(c / W);
        for (const [dx, dy] of DIRS4) {
            const nx = x + dx;
            const ny = y + dy;
            if (!inside(nx, ny)) continue;
            const n = idx(nx, ny);
            if (seen[n] || !walkable(n)) continue;
            seen[n] = 1;
            queue.push(n);
        }
    }
    return queue.length === total;
}

// ---------------------------------------------------------------------
// Vaults
// ---------------------------------------------------------------------

/** How far into the rock a vault goes from its door, and how wide it is. */
const VAULT_DEEP = 3;
const VAULT_WIDE = 5;

/**
 * A vault: a room of 5 by 3 set into solid rock, its locked door in the wall of a corridor or
 * a room, with three altars along its far wall. It is made last, so that nothing else (a
 * loop, a lake, the stairs) opens into it.
 */
function addVault(tiles: Uint8Array, rng: Rng): Vault | null {
    findClear(tiles);
    const half = Math.floor(VAULT_WIDE / 2);
    for (let tries = 0; tries < 3000; tries++) {
        const wx = rng.range(1, W - 2);
        const wy = rng.range(1, H - 2);
        if (tiles[idx(wx, wy)] !== T_WALL) continue;
        // Open on one side only, onto plain floor
        let dir = -1;
        let sides = 0;
        for (let d = 0; d < 4; d++) {
            if (isOpen(tiles, wx - DX4[d], wy - DY4[d])) {
                sides++;
                dir = d;
            }
        }
        if (sides !== 1) continue;
        const dx = DX4[dir];
        const dy = DY4[dir];
        if (!lakeable(tiles[idx(wx - dx, wy - dy)])) continue;
        // Across the door
        const sx = dy;
        const sy = dx;
        let fits = true;
        for (let a = 1; a <= VAULT_DEEP && fits; a++) {
            for (let b = -half; b <= half; b++) {
                const x = wx + dx * a + sx * b;
                const y = wy + dy * a + sy * b;
                if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || !clear[idx(x, y)]) {
                    fits = false;
                    break;
                }
            }
        }
        if (!fits) continue;
        const altars: Point[] = [];
        for (let a = 1; a <= VAULT_DEEP; a++) {
            for (let b = -half; b <= half; b++) {
                const x = wx + dx * a + sx * b;
                const y = wy + dy * a + sy * b;
                const altar = a === VAULT_DEEP && b % 2 === 0;
                tiles[idx(x, y)] = altar ? T_ALTAR : T_VAULT_FLOOR;
                if (altar) altars.push({ x, y });
            }
        }
        tiles[idx(wx, wy)] = T_VAULT_DOOR;
        return { door: { x: wx, y: wy }, altars, caged: false };
    }
    return null;
}

/** A vent in the middle of a room, where methane will gather. */
function addVent(tiles: Uint8Array, rng: Rng): Point[] {
    for (let tries = 0; tries < 300; tries++) {
        const x = rng.range(2, W - 3);
        const y = rng.range(2, H - 3);
        if (tiles[idx(x, y)] !== T_FLOOR) continue;
        let open = true;
        for (const [dx, dy] of DIRS8) {
            const t = tiles[idx(x + dx, y + dy)];
            if (tileHas(t, F_SOLID) || t === T_DOOR || isDeep(t)) open = false;
        }
        if (!open) continue;
        tiles[idx(x, y)] = T_VENT;
        return [{ x, y }];
    }
    return [];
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
            if (front === T_DOOR || isDeep(front)) continue;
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
    const ranked = sites
        .map((site) => ({ site, far: reach(site) }))
        .filter((s) => s.far >= 0)
        .sort((a, b) => b.far - a.far);
    return ranked[rng.int(Math.max(1, Math.floor(ranked.length / 5)))].site;
}
