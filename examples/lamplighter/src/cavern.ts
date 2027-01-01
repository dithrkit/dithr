// Digs a cavern: rooms joined by tunnels, with lamps to light, oil on the way, moths, and a gate
// far from where the lamplighter comes in. Every cavern can be finished: what is not joined to
// the start is filled in, and nothing solid is ever put in a passage.
//
// It is plain TypeScript that calls nothing of dithr, so that it can be tried outside the game.

/** What a cavern should be like. */
export interface Plan {
    w: number; // cells
    h: number;
    lamps: number;
    jars: number;
    moths: number;
    pools: number;
    growth: number; // how much grows in it, 1 being some
}

export interface Cell {
    cx: number;
    cy: number;
}

export interface Cavern {
    w: number;
    h: number;
    start: Cell;
    gate: Cell; // the middle of its foot
    lamps: Cell[];
    jars: Cell[];
    moths: Cell[];
    ground: number[]; // map cells: a sprite's number plus one
    things: number[]; // small things on the floor, or 0
}

export const FLOOR = 0;
export const WATER = 1;
export const ROCK = 2;

type Random = () => number;

/** The kinds of cells of a cavern. All outside it is rock. */
export class Grid {
    readonly w: number;
    readonly h: number;
    readonly cells: Uint8Array;

    constructor(w: number, h: number) {
        this.w = w;
        this.h = h;
        this.cells = new Uint8Array(w * h).fill(ROCK);
    }

    get(cx: number, cy: number): number {
        if (cx < 0 || cy < 0 || cx >= this.w || cy >= this.h) return ROCK;
        return this.cells[cy * this.w + cx];
    }

    set(cx: number, cy: number, kind: number): void {
        // The edge stays rock, thick enough for a wall's face
        if (cx < 2 || cy < 3 || cx >= this.w - 2 || cy >= this.h - 2) return;
        this.cells[cy * this.w + cx] = kind;
    }

    /** Whether all of a rectangle of cells is of one kind. */
    all(cx: number, cy: number, w: number, h: number, kind: number): boolean {
        for (let y = cy; y < cy + h; y++) {
            for (let x = cx; x < cx + w; x++) {
                if (this.get(x, y) !== kind) return false;
            }
        }
        return true;
    }
}

/** A cavern that is being dug: each `next()` digs a little more, and the last gives the cavern. */
export type Digging = Generator<void, Cavern>;

/**
 * Dig a cavern. `random` gives numbers from 0 to 1. All of it at once takes longer than a frame has,
 * so it stops at each `yield`, for the game to go on with it in the next frame.
 */
export function* dig(plan: Plan, random: Random): Digging {
    // Now and then a try has no good place for something. The next one has
    for (;;) {
        const cavern = yield* tryDig(plan, random);
        if (cavern) return cavern;
        yield;
    }
}

function* tryDig(plan: Plan, random: Random): Generator<void, Cavern | null> {
    const grid = new Grid(plan.w, plan.h);
    const rooms = placeRooms(plan, random);
    if (!rooms) return null;
    yield;
    for (const room of rooms) digRoom(grid, room, random);
    yield;
    joinRooms(grid, rooms, random);
    yield;
    smooth(grid);
    yield;
    if (!(yield* tidy(grid))) return null;

    // The way in is in a room at one end
    const start = nearestOpen(grid, rooms[0], 1);
    if (!start) return null;
    fillUnreached(grid, start);
    yield;
    if (!(yield* tidy(grid))) return null;

    const away = walkFrom(grid, start);
    yield;
    const gate = placeGate(grid, away);
    if (!gate) return null;
    yield;

    const lamps: Cell[] = [];
    for (const room of rooms.slice(1)) {
        const cell = nearestOpen(grid, room, 1);
        if (!cell || near(cell, [gate, start], 4) || near(cell, lamps, 7)) return null;
        lamps.push(cell);
    }
    yield;

    const kept = [start, gate, ...lamps];
    placePools(grid, plan.pools, kept, random);
    const jars = placeJars(grid, plan.jars, away, kept, random);
    const moths = placeMoths(grid, plan.moths, away, random);
    if (jars.length < plan.jars || moths.length < plan.moths) return null;
    yield;

    const ground = tiles(grid);
    yield;
    const things = scatter(grid, plan.growth, [...kept, ...jars], random);
    return { w: plan.w, h: plan.h, start, gate, lamps, jars, moths, ground, things };
}

// =====================================================================
// Rooms and tunnels
// =====================================================================

/** The middles of the rooms, the start's first: one for it and one for each lamp. */
function placeRooms(plan: Plan, random: Random): Cell[] | null {
    const rooms: Cell[] = [];
    let apart = Math.sqrt((plan.w * plan.h) / (plan.lamps + 1)) * 0.95;
    for (let tries = 0; rooms.length <= plan.lamps; tries++) {
        if (tries > 400) return null;
        const cell = {
            cx: Math.floor(6 + random() * (plan.w - 12)),
            cy: Math.floor(7 + random() * (plan.h - 12)),
        };
        if (near(cell, rooms, apart)) apart *= 0.995;
        else rooms.push(cell);
    }
    // From the left or from the right
    const side = random() < 0.5 ? 1 : -1;
    return rooms.sort((a, b) => (a.cx - b.cx) * side);
}

/** Dig a room with an uneven edge. */
function digRoom(grid: Grid, room: Cell, random: Random): void {
    const rx = 3.5 + random() * 3;
    const ry = 2.8 + random() * 2;
    const turn = random() * Math.PI * 2;
    for (let y = -8; y <= 8; y++) {
        for (let x = -10; x <= 10; x++) {
            const angle = Math.atan2(y, x);
            const edge = 1 + 0.18 * Math.sin(angle * 3 + turn) + 0.12 * Math.sin(angle * 5 - turn);
            if (Math.hypot(x / rx, y / ry) < edge) grid.set(room.cx + x, room.cy + y, FLOOR);
        }
    }
}

/** Join each room to the nearest one that is joined, and a few more, so that there are ways round. */
function joinRooms(grid: Grid, rooms: Cell[], random: Random): void {
    const joined = [rooms[0]];
    const left = rooms.slice(1);
    while (left.length > 0) {
        let from = joined[0];
        let best = 0;
        let least = Infinity;
        for (const a of joined) {
            for (let i = 0; i < left.length; i++) {
                const d = apartOf(a, left[i]);
                if (d < least) {
                    least = d;
                    from = a;
                    best = i;
                }
            }
        }
        digTunnel(grid, from, left[best], random);
        joined.push(left[best]);
        left.splice(best, 1);
    }
    for (let i = 0; i < Math.floor(rooms.length / 3); i++) {
        const a = rooms[Math.floor(random() * rooms.length)];
        const others = rooms.filter((r) => r !== a).sort((r, s) => apartOf(a, r) - apartOf(a, s));
        digTunnel(grid, a, others[Math.min(2, others.length - 1)], random);
    }
}

/** Dig from one room to another, not quite straight. */
function digTunnel(grid: Grid, from: Cell, to: Cell, random: Random): void {
    let x = from.cx;
    let y = from.cy;
    let bend = (random() - 0.5) * 2;
    while (Math.hypot(to.cx - x, to.cy - y) > 1) {
        const angle = Math.atan2(to.cy - y, to.cx - x) + bend;
        bend = bend * 0.9 + (random() - 0.5) * 0.5;
        x += Math.cos(angle) * 0.7;
        y += Math.sin(angle) * 0.7;
        for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) grid.set(Math.round(x) + i, Math.round(y) + j, FLOOR);
        }
    }
}

/** Round off what sticks out, in the rock and in the rooms. */
function smooth(grid: Grid): void {
    const next = grid.cells.slice();
    for (let y = 0; y < grid.h; y++) {
        for (let x = 0; x < grid.w; x++) {
            let rock = 0;
            for (let j = -1; j <= 1; j++) {
                for (let i = -1; i <= 1; i++) if (grid.get(x + i, y + j) === ROCK) rock++;
            }
            if (rock >= 6) next[y * grid.w + x] = ROCK;
            else if (rock <= 3) next[y * grid.w + x] = FLOOR;
        }
    }
    grid.cells.set(next);
}

/**
 * Make rock and floor at least two cells wide everywhere: a thin wall looks odd, and a thin
 * passage is hard to walk into. Returns false if that does not settle.
 */
function* tidy(grid: Grid): Generator<void, boolean> {
    for (let round = 0; round < 12; round++) {
        let changed = false;
        for (let y = 1; y < grid.h - 1; y++) {
            for (let x = 1; x < grid.w - 1; x++) {
                const kind = grid.get(x, y);
                const wide =
                    grid.all(x - 1, y - 1, 2, 2, kind) ||
                    grid.all(x, y - 1, 2, 2, kind) ||
                    grid.all(x - 1, y, 2, 2, kind) ||
                    grid.all(x, y, 2, 2, kind);
                if (wide) continue;
                grid.set(x, y, kind === ROCK ? FLOOR : ROCK);
                changed = true;
            }
        }
        yield;
        if (!changed) return true;
    }
    return false;
}

function fillUnreached(grid: Grid, start: Cell): void {
    const away = walkFrom(grid, start);
    for (let i = 0; i < away.length; i++) if (away[i] < 0) grid.cells[i] = ROCK;
}

// =====================================================================
// What is in it
// =====================================================================

/** How many steps each cell is from one, or -1 where there is no way to it. */
export function walkFrom(grid: Grid, from: Cell, walls: Cell[] = []): Int16Array {
    const away = new Int16Array(grid.w * grid.h).fill(-1);
    const shut = new Set(walls.map((c) => c.cy * grid.w + c.cx));
    const queue = [from.cy * grid.w + from.cx];
    away[queue[0]] = 0;
    for (let i = 0; i < queue.length; i++) {
        for (const next of [queue[i] - 1, queue[i] + 1, queue[i] - grid.w, queue[i] + grid.w]) {
            if (away[next] >= 0 || grid.cells[next] !== FLOOR || shut.has(next)) continue;
            away[next] = away[queue[i]] + 1;
            queue.push(next);
        }
    }
    return away;
}

/** The cell nearest to one that has floor for `room` cells round it. */
function nearestOpen(grid: Grid, to: Cell, room: number): Cell | null {
    let best: Cell | null = null;
    let least = 7;
    for (let cy = to.cy - 6; cy <= to.cy + 6; cy++) {
        for (let cx = to.cx - 6; cx <= to.cx + 6; cx++) {
            const d = Math.hypot(cx - to.cx, cy - to.cy);
            if (d < least && grid.all(cx - room, cy - room, room * 2 + 1, room * 2 + 1, FLOOR)) {
                least = d;
                best = { cx, cy };
            }
        }
    }
    return best;
}

/** The gate is in a rock face three cells wide, as far from the start as can be. */
function placeGate(grid: Grid, away: Int16Array): Cell | null {
    let best: Cell | null = null;
    let most = 0;
    for (let cy = 4; cy < grid.h - 3; cy++) {
        for (let cx = 3; cx < grid.w - 3; cx++) {
            const steps = away[(cy + 1) * grid.w + cx];
            if (steps <= most) continue;
            if (!grid.all(cx - 1, cy - 2, 3, 3, ROCK)) continue;
            if (!grid.all(cx - 1, cy + 1, 3, 2, FLOOR)) continue;
            most = steps;
            best = { cx, cy };
        }
    }
    return most > (grid.w * 2) / 3 ? best : null;
}

/** A pool has dry floor all round it, so that there is always a way past. */
function placePools(grid: Grid, count: number, kept: Cell[], random: Random): void {
    let left = count;
    for (let tries = 0; tries < 200 && left > 0; tries++) {
        const w = 2 + Math.floor(random() * 4);
        const h = 2 + Math.floor(random() * 2);
        const cx = Math.floor(random() * (grid.w - w));
        const cy = Math.floor(random() * (grid.h - h));
        if (!grid.all(cx - 1, cy - 1, w + 2, h + 2, FLOOR)) continue;
        const middle = { cx: cx + w / 2, cy: cy + h / 2 };
        if (near(middle, kept, w / 2 + 2.5)) continue;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                // A corner is left out here and there, where the pool is wide enough
                const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
                if (w > 3 && h > 2 && corner && random() < 0.6) continue;
                grid.set(cx + x, cy + y, WATER);
            }
        }
        left--;
    }
}

/** Jars stand as far as can be from each other and from the lamps: the oil is where one looks last. */
function placeJars(
    grid: Grid,
    count: number,
    away: Int16Array,
    kept: Cell[],
    random: Random,
): Cell[] {
    const jars: Cell[] = [];
    while (jars.length < count) {
        let best: Cell | null = null;
        let most = 0;
        for (let i = 0; i < 60; i++) {
            const cell = randomFloor(grid, random);
            if (!cell || away[cell.cy * grid.w + cell.cx] < 7) continue;
            const d = Math.min(...[...kept, ...jars].map((c) => apartOf(c, cell)));
            if (d > most && d >= 2) {
                most = d;
                best = cell;
            }
        }
        if (!best) return jars;
        jars.push(best);
    }
    return jars;
}

function placeMoths(grid: Grid, count: number, away: Int16Array, random: Random): Cell[] {
    const moths: Cell[] = [];
    for (let tries = 0; tries < 600 && moths.length < count; tries++) {
        const cell = randomFloor(grid, random);
        if (!cell || away[cell.cy * grid.w + cell.cx] < 16 || near(cell, moths, 6)) continue;
        moths.push(cell);
    }
    return moths;
}

function randomFloor(grid: Grid, random: Random): Cell | null {
    const cx = Math.floor(random() * grid.w);
    const cy = Math.floor(random() * grid.h);
    return grid.get(cx, cy) === FLOOR ? { cx, cy } : null;
}

function apartOf(a: Cell, b: Cell): number {
    return Math.hypot(a.cx - b.cx, a.cy - b.cy);
}

function near(cell: Cell, others: Cell[], distance: number): boolean {
    return others.some((o) => apartOf(cell, o) < distance);
}

// =====================================================================
// Tiles
// =====================================================================

// The sheet has the cavern's tiles 16 to a row from sprite 256. A tile fits its neighbours by
// what they are, and by its place in a pattern of 4 by 4 cells
const FIRST_TILE = 256;
const SHEET_COLS = 32;
const TILE_FLOOR = 0; // 16 places, times: rock above it, rock at its left
const TILE_WATER = 64; // 4 places, times: a shore at its left, right, top, foot
const TILE_ROCK = 128; // 4 places across, times: open at its left, right; times how high it is
const TILE_FLOOR_CORNER = 240; // 16 places: the rock at its left has its top there

/** The map cell for a tile: its sprite's number plus one. */
function cellOf(tile: number): number {
    return FIRST_TILE + (tile >> 4) * SHEET_COLS + (tile & 15) + 1;
}

/** The map cell of rock with only rock round it. */
export function solidRock(cx: number): number {
    return cellOf(TILE_ROCK + 6 * 16 + (cx & 3));
}

/** The map cells of the ground. */
export function tiles(grid: Grid): number[] {
    const ground: number[] = [];
    for (let cy = 0; cy < grid.h; cy++) {
        for (let cx = 0; cx < grid.w; cx++) ground.push(cellOf(tileAt(grid, cx, cy)));
    }
    return ground;
}

function tileAt(grid: Grid, cx: number, cy: number): number {
    const kind = grid.get(cx, cy);
    const is = (x: number, y: number): boolean => grid.get(cx + x, cy + y) === kind;
    if (kind === WATER) {
        const shores = +!is(-1, 0) + +!is(1, 0) * 2 + +!is(0, -1) * 4 + +!is(0, 1) * 8;
        return TILE_WATER + shores * 4 + (cy & 1) * 2 + (cx & 1);
    }
    if (kind === FLOOR) {
        const place = (cy & 3) * 4 + (cx & 3);
        const above = grid.get(cx, cy - 1) === ROCK;
        const left = grid.get(cx - 1, cy) === ROCK;
        if (left && !above && grid.get(cx - 1, cy - 1) !== ROCK) return TILE_FLOOR_CORNER + place;
        return TILE_FLOOR + (+above + +left * 2) * 16 + place;
    }
    // Rock shows its face in its two lowest cells, higher the more rock there is behind
    const sides = +!is(-1, 0) + +!is(1, 0) * 2;
    let part: number;
    if (!is(0, 1)) part = !is(0, -1) ? 0 : !is(0, -2) ? 1 : 2;
    else if (!is(0, 2)) part = is(0, -1) ? 4 : 3;
    else part = is(0, -1) ? 6 : 5;
    return TILE_ROCK + part * 16 + sides * 4 + (cx & 3);
}

// Small things on the floor, by the number of their sprite
const MUSHROOMS = [1, 2, 3];
const SPIKES = [4, 5];
const BONES = 6;
const RUBBLE = [7, 8];
const MOSS = 9;
const CRYSTAL = 10;
const PEBBLES = [224, 225, 226, 227];

/** Strew small things: in corners, by the water, and some pebbles in the open. */
export function scatter(grid: Grid, growth: number, kept: Cell[], random: Random): number[] {
    const things = new Array<number>(grid.w * grid.h).fill(0);
    const pick = (list: number[]): number => list[Math.floor(random() * list.length)];
    for (let cy = 0; cy < grid.h; cy++) {
        for (let cx = 0; cx < grid.w; cx++) {
            if (grid.get(cx, cy) !== FLOOR || near({ cx, cy }, kept, 1.8)) continue;
            const sides = [grid.get(cx, cy - 1), grid.get(cx, cy + 1)];
            sides.push(grid.get(cx - 1, cy), grid.get(cx + 1, cy));
            const walls = sides.filter((s) => s === ROCK).length;
            const chance = random();
            let thing = -1;
            if (sides.includes(WATER)) {
                if (chance < 0.22 * growth) thing = MOSS;
                else if (chance < 0.42 * growth) thing = pick(MUSHROOMS);
            } else if (walls >= 2) {
                if (chance < 0.2) thing = pick(SPIKES);
                else if (chance < 0.4) thing = pick(RUBBLE);
                else if (chance < 0.4 + 0.14 * growth) thing = pick(MUSHROOMS);
                else if (chance > 0.92) thing = CRYSTAL;
            } else if (walls === 1) {
                if (chance < 0.06) thing = pick(RUBBLE);
                else if (chance < 0.06 + 0.1 * growth)
                    thing = random() < 0.5 ? MOSS : pick(MUSHROOMS);
                else if (chance > 0.98) thing = CRYSTAL;
            } else if (chance < 0.012) thing = BONES;
            else if (chance > 0.84) thing = pick(PEBBLES);
            if (thing >= 0) things[cy * grid.w + cx] = thing + 1;
        }
    }
    return things;
}
