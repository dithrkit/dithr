// The museum: its rooms, its walls, and what stands where. Cells are 16 pixels
import { T } from './atlas';

export const GW = 78;
export const GH = 56;
export const CELL = 16;
const WALL = 1; // stops everyone, and sight
const LOW = 2; // stops everyone, but one sees over it
const grid = new Uint8Array(GW * GH);
const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= GW || y >= GH ? WALL : grid[y * GW + x];
export const solid = (px: number, py: number) =>
    at(Math.floor(px / CELL), Math.floor(py / CELL)) !== 0;
export const opaque = (px: number, py: number) =>
    at(Math.floor(px / CELL), Math.floor(py / CELL)) === WALL;
export const free = (cx: number, cy: number) => at(cx, cy) === 0;

export interface Room {
    name: string;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    floor: string;
    paper: string;
}
export const ROOMS: Room[] = [
    { name: 'Library', x0: 2, y0: 4, x1: 20, y1: 12, floor: 'oak', paper: 'green' },
    { name: 'Hall of Statues', x0: 24, y0: 4, x1: 50, y1: 12, floor: 'marble', paper: 'stone' },
    { name: 'Cabinet of Minerals', x0: 54, y0: 4, x1: 75, y1: 12, floor: 'slate', paper: 'cream' },
    { name: 'Picture Gallery', x0: 2, y0: 17, x1: 20, y1: 29, floor: 'oak', paper: 'wine' },
    { name: '', x0: 24, y0: 13, x1: 26, y1: 33, floor: 'oak', paper: 'cream' },
    { name: 'The Ruby Room', x0: 30, y0: 17, x1: 44, y1: 28, floor: 'velvet', paper: 'blue' },
    { name: '', x0: 48, y0: 13, x1: 50, y1: 43, floor: 'oak', paper: 'cream' },
    { name: 'Egyptian Room', x0: 54, y0: 17, x1: 75, y1: 29, floor: 'sand', paper: 'sand' },
    { name: 'Cloakroom', x0: 2, y0: 34, x1: 14, y1: 43, floor: 'oak', paper: 'green' },
    { name: 'Grand Foyer', x0: 18, y0: 34, x1: 44, y1: 43, floor: 'marble', paper: 'stone' },
    { name: 'Guards', x0: 54, y0: 34, x1: 60, y1: 43, floor: 'slate', paper: 'cream' },
    { name: 'Cafe', x0: 64, y0: 34, x1: 75, y1: 43, floor: 'check', paper: 'wine' },
];
// Ways through the walls
const WAYS = [
    [10, 13, 12, 16],
    [21, 7, 23, 9],
    [51, 7, 53, 9],
    [64, 13, 66, 16],
    [21, 22, 23, 24],
    [51, 22, 53, 24],
    [6, 30, 8, 33],
    [15, 38, 17, 40],
    [45, 38, 47, 40],
    [51, 38, 53, 40],
    [61, 37, 63, 39],
    [68, 30, 70, 33],
    [36, 29, 38, 33],
    [36, 13, 38, 16],
    [30, 44, 32, 47],
];
export const roomAt = (px: number, py: number) =>
    ROOMS.find(
        (r) => px >= r.x0 * 16 && px < (r.x1 + 1) * 16 && py >= r.y0 * 16 && py < (r.y1 + 1) * 16,
    );

/** Something that stands on the floor. x, y is the middle of its foot, in pixels */
export interface Thing {
    k: string;
    x: number;
    y: number;
    cx: number;
    cy: number;
    w: number;
}
export const things: Thing[] = [];
function put(k: string, cx: number, cy: number, w = 1, tall = false): Thing {
    for (let i = 0; i < w; i++) grid[cy * GW + cx + i] = tall ? WALL : LOW;
    const t = { k, x: (cx + w / 2) * 16, y: (cy + 1) * 16, cx, cy, w };
    things.push(t);
    return t;
}
export interface Gem {
    id: string;
    name: string;
    worth: number;
    thing: Thing;
}
export const gems: Gem[] = [];
export const plinths: Thing[] = [];
/** On the walls: what, and its top left corner */
export const hung: [string, number, number][] = [];
/** What gives light: x, y, how far */
export const lamps: [number, number, number][] = [];

export interface Door {
    k: 'gate' | 'vault' | 'main';
    cx: number;
    cy: number;
    pic: string;
    open: boolean;
}
export const doors: Door[] = [
    { k: 'gate', cx: 36, cy: 32, pic: 'gate', open: false },
    { k: 'vault', cx: 36, cy: 15, pic: 'bolted', open: false },
    { k: 'main', cx: 30, cy: 46, pic: 'door', open: false },
];
export function setDoor(d: Door, open: boolean): void {
    d.open = open;
    for (let y = 0; y < 2; y++)
        for (let x = 0; x < 3; x++)
            grid[(d.cy + y) * GW + d.cx + x] = open ? 0 : d.k === 'gate' ? LOW : WALL;
}
export interface Laser {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    phase: number;
}
const PERIOD = 3.2,
    ON = 1.8;
export const lasers: Laser[] = [
    { x0: 480, y0: 428, x1: 720, y1: 428, phase: 0 },
    { x0: 480, y0: 396, x1: 720, y1: 396, phase: 1.6 },
    { x0: 480, y0: 316, x1: 720, y1: 316, phase: 0.8 },
    { x0: 1000, y0: 64, x1: 1000, y1: 208, phase: 0.4 },
    { x0: 1080, y0: 64, x1: 1080, y1: 208, phase: 2.0 },
];
/** 0 off, 1 about to come on, 2 on */
export function laserNow(l: Laser, t: number): number {
    const p = (t + l.phase) % PERIOD;
    return p < ON ? 2 : p > PERIOD - 0.45 ? 1 : 0;
}
export const WINDOW = { x: 8 * 16 + 8, inside: 43 * 16 + 12, outside: 48 * 16 + 14 };
/** The front door, from both sides */
export const FRONT = { x: 31 * 16 + 8, inside: 45 * 16 + 11, outside: 48 * 16 + 11 };
export const CAR = { x: 15 * 16, y: 53 * 16 + 6 };
export const LEVER = { x: 57 * 16 + 8, y: 34 * 16 };

let made = false;
export function build(): void {
    grid.fill(WALL);
    const look: (Room | null)[] = new Array(GW * GH).fill(null);
    for (const r of ROOMS)
        for (let y = r.y0; y <= r.y1; y++)
            for (let x = r.x0; x <= r.x1; x++) {
                grid[y * GW + x] = 0;
                look[y * GW + x] = r;
            }
    for (const [x0, y0, x1, y1] of WAYS)
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y * GW + x] = 0;
    for (let y = 48; y < GH; y++)
        for (let x = 0; x < GW; x++) grid[y * GW + x] = y < 51 && x > 0 && x < GW - 1 ? 0 : LOW;

    if (!made) made = map.create(GW, GH, 'museum');
    const set = (x: number, y: number, n: string) => map.set(x, y, T[n] + 1); // a map counts sprites from 1
    const wall = (x: number, y: number) => y < 48 && at(x, y) === WALL;
    const pick = (x: number, y: number, n: number) => ((x * 7 + y * 13 + ((x * y) % 5)) >>> 0) % n;
    const floors: Record<string, (x: number, y: number) => string> = {
        oak: (x, y) => `oak${(x & 1) + (y & 1) * 2}`,
        marble: (x, y) => `marble${(x + y) & 1}`,
        sand: (x, y) => `sand${pick(x, y, 2)}`,
        velvet: (x, y) => `velvet${x % 3 === 0 && y % 3 === 0 ? 1 : 0}`,
        check: () => 'check0',
        slate: (x, y) => `slate${x & 1 & (y & 1)}`,
    };
    for (let y = 0; y < GH; y++)
        for (let x = 0; x < GW; x++) {
            if (y >= 48)
                set(x, y, y < 51 ? `pave${pick(x, y, 3)}` : y === 51 ? 'kerb' : `road${x & 1}`);
            else if (!wall(x, y)) set(x, y, floors[look[y * GW + x]?.floor ?? 'oak'](x, y));
            else {
                const under = (d: number) => !wall(x, y + d);
                if (y >= 46) set(x, y, y === 46 ? 'frontU' : 'frontL');
                else if (under(1) || under(2)) {
                    const d = under(1) ? 1 : 2;
                    const r = look[(y + d) * GW + x];
                    set(x, y, (r?.paper ?? 'cream') + (d === 1 ? 'L' : 'U'));
                } else {
                    // The face of a wall counts as open for the edge above it
                    const open = (i: number, j: number) =>
                        x + i >= 0 &&
                        x + i < GW &&
                        y + j >= 0 &&
                        (!wall(x + i, y + j) ||
                            !wall(x + i, y + j + 1) ||
                            !wall(x + i, y + j + 2) ||
                            y + j >= 46);
                    set(
                        x,
                        y,
                        `top${
                            (y > 0 && open(0, -1) ? 1 : 0) +
                            (open(1, 0) ? 2 : 0) +
                            (open(0, 1) ? 4 : 0) +
                            (open(-1, 0) ? 8 : 0)
                        }`,
                    );
                }
            }
        }
    const rug = (n: string, x0: number, y0: number, x1: number, y1: number) => {
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++)
                set(
                    x,
                    y,
                    n + ((y === y0 ? 0 : y === y1 ? 6 : 3) + (x === x0 ? 0 : x === x1 ? 2 : 1)),
                );
    };
    rug('rug', 27, 36, 35, 43);
    rug('rug', 6, 20, 16, 26);
    rug('run', 6, 7, 14, 10);
    rug('rug', 34, 20, 40, 25);
    rug('run', 26, 7, 48, 9);

    things.length = gems.length = plinths.length = hung.length = lamps.length = 0;
    const gem = (id: string, name: string, worth: number, cx: number, cy: number) =>
        gems.push({
            id,
            name,
            worth,
            thing: put(id === 'ruby' ? 'grand' : `case_${id}`, cx, cy, id === 'ruby' ? 3 : 2),
        });
    gem('sapph', 'Larme de Nuit', 40000, 10, 23);
    gem('topaz', "Miel d'Or", 25000, 4, 8);
    gem('ameth', 'La Violette', 30000, 36, 8);
    gem('diam', 'Goutte de Lune', 80000, 64, 8);
    gem('emer', 'Oeil du Chat', 60000, 72, 19);
    gem('ruby', "Queen Corgi's Ruby", 250000, 36, 22);
    for (const [x, y] of [
        [4, 28],
        [17, 20],
        [30, 5],
        [43, 11],
        [57, 11],
        [58, 24],
        [20, 42],
        [39, 42],
        [32, 27],
        [66, 28],
    ])
        plinths.push(put('plinth', x, y, 2));
    const s = (k: string, x: number, y: number) => put(k, x, y, 2, true);
    s('st_bust', 26, 5);
    s('st_vase', 34, 5);
    s('st_wing', 39, 5);
    s('st_bust', 47, 5);
    s('st_wing', 28, 11);
    s('st_vase', 33, 11);
    s('st_bust', 40, 11);
    s('st_cat', 62, 22);
    s('st_cat', 68, 22);
    s('st_vase', 55, 28);
    s('sarco', 56, 17);
    s('sarco', 60, 17);
    s('sarco', 64, 17);
    s('sarco', 74, 24);
    for (const x of [2, 4, 7, 9, 14, 16, 18]) s('shelf', x, 4);
    s('shelf', 16, 8);
    s('shelf', 17, 12);
    s('shelf', 6, 12);
    for (const [x, y] of [
        [20, 37],
        [25, 37],
        [37, 38],
        [42, 38],
        [25, 42],
        [37, 42],
        [32, 19],
        [42, 19],
        [32, 24],
        [42, 24],
    ])
        put('column', x, y, 1, true);
    put('bench', 8, 20, 2);
    put('bench', 13, 26, 2);
    put('bench', 7, 26, 2);
    put('bench', 30, 8, 2);
    put('bench', 43, 8, 2);
    put('plant', 2, 17);
    put('plant', 20, 29);
    put('plant', 18, 34);
    put('plant', 44, 43);
    put('plant', 2, 43);
    put('plant', 24, 12);
    put('plant', 54, 4);
    put('plant', 75, 12);
    put('plant', 48, 30);
    put('plant', 26, 17);
    put('plant', 75, 34);
    put('desk', 21, 35, 4);
    put('counter', 66, 35, 5);
    put('table', 66, 40, 2);
    put('table', 71, 41, 2);
    put('table', 73, 37, 2);
    put('table', 58, 41, 2);
    put('shelf', 2, 34, 2, true);
    put('shelf', 4, 34, 2, true);
    put('bench', 11, 35, 2);
    put('bench', 3, 40, 2);
    put('rope', 35, 11, 2);
    put('shelf', 58, 4, 2, true);
    put('shelf', 60, 4, 2, true);
    put('shelf', 71, 4, 2, true);
    put('shelf', 73, 4, 2, true);

    const hang = (k: string, cx: number, cy: number) => hung.push([k, cx * 16, cy * 16 - 28]);
    hang('pa_mona', 4, 17);
    hang('pa_night', 6.6, 17);
    hang('pa_sea', 13.6, 17);
    hang('pa_duke', 16.6, 17);
    hang('pa_bone', 18.4, 17);
    hang('pa_lily', 28, 4);
    hang('pa_duke', 42, 4);
    hang('pa_lily', 67.4, 34);
    hang('pa_night', 28, 34);
    hang('pa_sea', 40.2, 34);
    hang('pa_mona', 12, 34);
    hang('pa_duke', 32, 17);
    hang('pa_mona', 41.5, 17);
    hang('pa_bone', 72.4, 34);
    // Lights: on the walls, over the cases, along the street
    const sconce = (cx: number, cy: number) => {
        hung.push(['sconce', cx * 16 + 3, cy * 16 - 26]);
        lamps.push([cx * 16 + 8, cy * 16 - 8, 62]);
    };
    for (const [x, y] of [
        [13, 4],
        [3, 17],
        [9, 17],
        [11, 17],
        [38, 4],
        [45, 4],
        [31, 4],
        [56, 4],
        [70, 4],
        [34, 17],
        [40, 17],
        [62, 17],
        [70, 17],
        [10, 34],
        [26, 34],
        [34, 34],
        [40, 34],
        [55, 34],
        [59, 34],
        [65, 34],
        [73, 34],
    ])
        sconce(x, y);
    for (const g of gems) lamps.push([g.thing.x, g.thing.y - 12, g.id === 'ruby' ? 74 : 46]);
    for (const x of [4, 22, 40, 58, 74]) {
        things.push({ k: 'lamp', x: x * 16, y: 51 * 16 - 2, cx: x, cy: 50, w: 1 });
        lamps.push([x * 16, 50 * 16, 84]);
    }
    for (const x of [27, 35, 48, 66])
        things.push({ k: 'tree', x: x * 16, y: 51 * 16 - 1, cx: x, cy: 50, w: 1 });
    hung.push(['flag', 28 * 16 - 6, 46 * 16 - 16], ['flag', 33 * 16, 46 * 16 - 16]);
    for (const x of [20, 38, 44, 52, 58, 66, 72]) hung.push(['window', x * 16, 46 * 16]);
    lamps.push([WINDOW.x, 42 * 16, 44]);
    for (const d of doors) setDoor(d, false);
}

/** Whether nothing but air lies between two points */
export function clear(x0: number, y0: number, x1: number, y1: number): boolean {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5);
    for (let i = 1; i < n; i++)
        if (opaque(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) return false;
    return true;
}
/** Whether her feet, or a guard's, would stand in something */
export const blocked = (x: number, y: number) =>
    solid(x - 5, y - 5) || solid(x + 5, y - 5) || solid(x - 5, y) || solid(x + 5, y);
function walkable(x0: number, y0: number, x1: number, y1: number): boolean {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
    for (let i = 1; i <= n; i++)
        if (blocked(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) return false;
    return true;
}
const from = new Int16Array(GW * GH);
const queue = new Int16Array(GW * GH);
/** The way from one place to another, as the corners to walk to; null if there is none */
export function way(x0: number, y0: number, x1: number, y1: number): [number, number][] | null {
    let start = Math.floor((y0 - 3) / 16) * GW + Math.floor(x0 / 16);
    if (grid[start])
        start += [GW, 1, -1, -GW, GW + 1, GW - 1].find((d) => grid[start + d] === 0) ?? 0;
    let goal = Math.floor((y1 - 3) / 16) * GW + Math.floor(x1 / 16);
    if (grid[goal]) {
        // Something stands there: go beside it
        const by = [GW, 1, -1, -GW, GW * 2, 2, -2, GW + 1, GW - 1].find(
            (d) => grid[goal + d] === 0,
        );
        if (by === undefined) return null;
        goal += by;
    }
    from.fill(-1);
    let head = 0,
        tail = 0;
    queue[tail++] = goal;
    from[goal] = goal;
    while (head < tail && from[start] < 0) {
        const c = queue[head++];
        for (const d of [1, -1, GW, -GW])
            if (grid[c + d] === 0 && from[c + d] < 0) {
                from[c + d] = c;
                queue[tail++] = c + d;
            }
    }
    if (from[start] < 0) return null;
    const cells: [number, number][] = [];
    for (let c = start; ; c = from[c]) {
        cells.push([(c % GW) * 16 + 8, Math.floor(c / GW) * 16 + 11]);
        if (c === goal) break;
    }
    // Leave out the corners one can walk straight past
    const out: [number, number][] = [];
    let x = x0,
        y = y0;
    for (let i = 0; i < cells.length;) {
        let j = i;
        for (let k = Math.min(cells.length - 1, i + 14); k > i; k--)
            if (walkable(x, y, cells[k][0], cells[k][1])) {
                j = k;
                break;
            }
        out.push(cells[j]);
        [x, y] = cells[j];
        i = j + 1;
    }
    return out;
}
