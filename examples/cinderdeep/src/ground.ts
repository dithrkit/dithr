// What the ground looks like. The rules know a cell by its tile (level.ts); this picks the sprite
// that fits its neighbours: a wall's face, its dark top and the rim of it, the shadow a wall
// throws, a shore. The sprites go into layers of the engine's map, one pair for what the player
// sees and one for what they remember, so that light.ts can draw them again for each light.
//
// Only what the player has seen counts: a wall next to the unknown looks like solid rock, and
// gives nothing away.

import { BASALT, FORTRESS, SLATE_HALLS } from './colours';
import { game } from './game';
import {
    Floor,
    FLOORS,
    ground,
    H,
    idx,
    inside,
    Point,
    T_ALTAR,
    T_ASH,
    T_BONES,
    T_CAGE,
    T_DEEP,
    T_DOOR,
    T_DOWN,
    T_EXIT,
    T_FLOOR,
    T_GRASS,
    T_GRASS2,
    T_HEARTH,
    T_PEBBLE,
    T_RUBBLE,
    T_SHALLOW,
    T_UP,
    T_VAULT_DOOR,
    T_VAULT_FLOOR,
    T_VENT,
    T_WALL,
    W,
} from './level';
import { hashCell } from './rng';

// The layers of the map. The first holds the tiles that the rules ask about
export const L_SEEN = 1;
export const L_KNOWN = 3;
const LAYERS = ['Seen', 'Things seen', 'Known', 'Things known'];

// The sheet has the ground from sprite 128 on. Where a group has 4 or 16 places, they are parts of
// one larger picture, so that the pattern does not show a cell's edge
const FIRST = 128;
const FLOOR = FIRST; // 16 places, times: a wall above, a wall at the left
const CRACKED = FIRST + 64; // 16 places
const FACE = FIRST + 80; // 4 places, times: open at the left, right; times: one cell of wall only
const ABOVE = FIRST + 112; // 4 places, times: open at the left, right, above
const TOP = FIRST + 144; // the same
const SHALLOW = FIRST + 176; // 4 places, times: a shore at the left, right, above, below
const DEEP = FIRST + 240; // the same, where it grows shallow
const VAULT = FIRST + 304; // 4 places, times: a wall above
const GRASS = 448; // three of each of these two
const TALL_GRASS = 451;
const PEBBLES = 454; // and two of each of these
const RUBBLE = 456;
const BONES = 458;
const ASH = 460;
const VENT = 462;
const ALTAR = 463;
const VAULT_DOOR = 464;
const DOOR = 465; // each door shut, then open
const SIDE_DOOR = 467;
const STAIRS_DOWN = 469;
const STAIRS_UP = 470;
const WAY_OUT = 471;
const HEARTH = 472;
const PILLAR = 473;
const CRACKED_COLD = 560; // 16 places

// The fortress, the second look of the three, has the floors, the faces and what is above them at the numbers
// up there. The other two have the same 128 sprites in a row: 64, 32 and 32
const LOOK_SPRITES = { [SLATE_HALLS]: 1760, [BASALT]: 1888 } as Record<number, number>;
const LOOK_FACE = 64;
const LOOK_ABOVE = 96;

// What hangs on a wall takes two cells: its upper half has the number, its lower half the next.
// How many in a hundred of the walls have one, and which, by depth
const HANGING: { share: number; sprites: number[] }[] = [
    { share: 44, sprites: [2016, 2018, 2020] }, // Moss
    { share: 36, sprites: [2016, 2018, 2020] },
    { share: 28, sprites: [2016, 2018, 2020] },
    { share: 20, sprites: [2022, 2024, 2022, 2024, 2030] }, // Claw marks, a banner
    { share: 30, sprites: [2026, 2028, 2026, 2028, 2030, 2022] }, // Roots, and the same
    { share: 8, sprites: [2032, 2034, 2036] }, // Cracks that glow
    { share: 22, sprites: [2032, 2034, 2036] },
    { share: 20, sprites: [2032, 2034, 2036] },
];
// And what lies on a floor here and there: pale mushrooms, a fallen stone, slag
const LYING = { [SLATE_HALLS]: 2038, [FORTRESS]: 2039, [BASALT]: 2040 } as Record<number, number>;
const LYING_SHARE = 2;

// On the lowest floors but the last, heat splits the ground in patches this many cells wide.
// The larger the number for a depth, the larger the patches
const PATCH = 6;
const PATCHES: Record<number, number> = { 6: 0.3, 7: 0.55 };

// How far from the hearth its heat has split the floor, in cells: with a glow, then without
const CRACKS_HOT = 4.5;
const CRACKS = 8;

/** Which of the looks a depth has. */
export function lookOf(depth: number): number {
    return depth < 4 ? SLATE_HALLS : depth < 6 ? FORTRESS : BASALT;
}

/** Give the map its layers. Call it once, when the map is made. */
export function initGround(): void {
    for (const name of LAYERS) map.addLayer(name);
    shown = null;
    drawn = -1;
}

// What the layers show now: of which floor, what the player knew and saw of it, and from where,
// and the ground and the thing on it that each cell had
let drawn = -1;
let shown: Floor | null = null;
let shownFrom = -1;
const shownSeen = new Uint8Array(W * H);
const shownVisible = new Uint8Array(W * H);
const looks = [new Uint16Array(W * H), new Uint16Array(W * H)];
// 1 for a cell to put in the layers again, 2 for one whose look may have changed too
const stale = new Uint8Array(W * H);

/**
 * Bring the map's layers up to date, if what the player knows has changed. A step changes few of
 * the cells, and only those are done again.
 */
export function updateGround(f: Floor): void {
    if (drawn === ground.version) return;
    drawn = ground.version;
    findStale(f);
    for (let i = 0; i < W * H; i++) {
        if (stale[i] === 0) continue;
        const x = i % W;
        const y = math.flr(i / W);
        const known = shows(f, x, y);
        if (stale[i] === 2) {
            const look = known ? groundOf(f, x, y) : NOTHING;
            looks[0][i] = look[0];
            looks[1][i] = look[1];
        }
        const seen = known && inSight(f, x, y);
        for (let k = 0; k < 2; k++) {
            map.set(x, y, seen ? looks[k][i] : 0, L_SEEN + k);
            map.set(x, y, seen ? 0 : looks[k][i], L_KNOWN + k);
        }
    }
}

function findStale(f: Floor): void {
    const from = idx(game.x, game.y);
    if (f !== shown) {
        shown = f;
        stale.fill(2);
    } else {
        stale.fill(0);
        const { seen } = f;
        const { visible } = game;
        for (let i = 0; i < W * H; i++) {
            if (seen[i] !== shownSeen[i]) spoil(i);
            else if (visible[i] !== shownVisible[i]) {
                // The face of a wall reaches up into the cell above
                if (stale[i] === 0) stale[i] = 1;
                if (i >= W && stale[i - W] === 0) stale[i - W] = 1;
            }
        }
        // A door stands open while the player is in it
        if (from !== shownFrom) {
            stale[from] = 2;
            stale[shownFrom] = 2;
        }
    }
    shownFrom = from;
    shownSeen.set(f.seen);
    shownVisible.set(game.visible);
}

/** A cell the player knows differently: the looks of the cells around it go by it. */
function spoil(i: number): void {
    const x = i % W;
    const y = math.flr(i / W);
    for (let ny = Math.max(0, y - LOOKS_FAR); ny <= Math.min(H - 1, y + LOOKS_FAR); ny++) {
        for (let nx = Math.max(0, x - LOOKS_FAR); nx <= Math.min(W - 1, x + LOOKS_FAR); nx++)
            stale[ny * W + nx] = 2;
    }
}

// How many cells away the farthest is that groundOf asks about
const LOOKS_FAR = 2;

const NOTHING: [number, number] = [0, 0];

function seenTile(f: Floor, x: number, y: number): number {
    return inside(x, y) ? f.seen[idx(x, y)] : 0;
}

/** The player knows of the cell, or sees the wall below it, whose face reaches up into it. */
function shows(f: Floor, x: number, y: number): boolean {
    return seenTile(f, x, y) !== 0 || faceBelow(f, x, y);
}

function faceBelow(f: Floor, x: number, y: number): boolean {
    return seenTile(f, x, y + 1) === T_WALL && !built(f, x, y + 2);
}

function inSight(f: Floor, x: number, y: number): boolean {
    if (game.visible[idx(x, y)] === 1) return true;
    const rock = seenTile(f, x, y) === 0 || seenTile(f, x, y) === T_WALL;
    return rock && faceBelow(f, x, y) && game.visible[idx(x, y + 1)] === 1;
}

/** Whether a cell is part of a wall: rock, the unknown, stairs, or a door that faces the player. */
function built(f: Floor, x: number, y: number): boolean {
    const t = seenTile(f, x, y);
    if (t === T_DOOR) return facesUs(f, x, y);
    return t === 0 || t === T_WALL || isStairs(t) || t === T_VAULT_DOOR;
}

function isStairs(t: number): boolean {
    return t === T_DOWN || t === T_UP || t === T_EXIT;
}

/** A door faces the player if the wall it is in runs from left to right. */
function facesUs(f: Floor, x: number, y: number): boolean {
    const wall = (t: number): boolean => t === 0 || t === T_WALL;
    return wall(seenTile(f, x - 1, y)) && wall(seenTile(f, x + 1, y));
}

/** The map cells for the ground and for what lies on it: sprite numbers plus one, or 0. */
function groundOf(f: Floor, x: number, y: number): [number, number] {
    const t = seenTile(f, x, y);
    const n = hashCell(x, y, 7);
    switch (t) {
        case 0:
        case T_WALL:
            return [wallOf(f, x, y) + 1, hangingOf(f, x, y)];
        case T_SHALLOW:
        case T_DEEP:
            return [waterOf(f, x, y, t) + 1, 0];
        case T_DOWN:
            return [STAIRS_DOWN + 1, 0];
        case T_UP:
            return [STAIRS_UP + 1, 0];
        case T_EXIT:
            return [WAY_OUT + 1, 0];
        case T_VAULT_DOOR:
            return [VAULT_DOOR + 1, 0];
        case T_VAULT_FLOOR:
            return [vaultOf(f, x, y) + 1, 0];
        case T_ALTAR:
        case T_CAGE:
            return [vaultOf(f, x, y) + 1, ALTAR + 1];
        default:
            return [floorOf(f, x, y) + 1, thingOf(f, x, y, t, n)];
    }
}

function thingOf(f: Floor, x: number, y: number, t: number, n: number): number {
    switch (t) {
        case T_GRASS:
            return GRASS + (n % 3) + 1;
        case T_GRASS2:
            return TALL_GRASS + (n % 3) + 1;
        case T_PEBBLE:
            return PEBBLES + (n % 2) + 1;
        case T_RUBBLE:
            return RUBBLE + (n % 2) + 1;
        case T_BONES:
            return BONES + (n % 2) + 1;
        case T_ASH:
            return ASH + (n % 2) + 1;
        case T_VENT:
            return VENT + 1;
        case T_HEARTH:
            return HEARTH + 1;
        case T_DOOR: {
            // It stands open while the player is in it
            const open = x === game.x && y === game.y ? 1 : 0;
            return (facesUs(f, x, y) ? DOOR : SIDE_DOOR) + open + 1;
        }
        case T_FLOOR:
            // Not where a wall's shadow falls
            if (built(f, x, y - 1) || built(f, x - 1, y) || splitBy(f, x, y) !== null) return 0;
            return hashCell(x, y, 40 + f.depth) % 100 < LYING_SHARE
                ? LYING[lookOf(f.depth)] + 1
                : 0;
        default:
            return 0;
    }
}

/** What hangs on a wall, if this cell is a part of its face: a number plus one, or 0. */
function hangingOf(f: Floor, x: number, y: number): number {
    const face = !built(f, x, y + 1);
    const foot = face ? y : y + 1;
    if (!face && !faceBelow(f, x, y)) return 0;
    // The wall is as tall as this only where there is rock behind it
    const behind = seenTile(f, x, foot - 1);
    if (behind !== 0 && behind !== T_WALL) return 0;
    const { share, sprites } = HANGING[f.depth - 1];
    const n = hashCell(x, foot, 60 + f.depth);
    if (n % 100 >= share) return 0;
    return sprites[(n >> 8) % sprites.length] + (face ? 1 : 0) + 1;
}

/** The sprites of the floor that heat has split at a cell, or null where it is whole. */
function splitBy(f: Floor, x: number, y: number): number | null {
    if (f.depth === FLOORS && f.hearth !== undefined) {
        const d = math.dist(x, y, f.hearth.x, f.hearth.y);
        return d >= CRACKS ? null : d < CRACKS_HOT ? CRACKED : CRACKED_COLD;
    }
    const share = PATCHES[f.depth];
    const t = seenTile(f, x, y);
    if (share === undefined || t === T_GRASS || t === T_GRASS2) return null;
    // A patch is round a point in some of the squares the floor is divided into
    const sx = math.flr(x / PATCH);
    const sy = math.flr(y / PATCH);
    if ((hashCell(sx, sy, 80 + f.depth) % 100) / 100 >= share) return null;
    const d = math.dist(x % PATCH, y % PATCH, (PATCH - 1) / 2, (PATCH - 1) / 2);
    if (d > PATCH / 2) return null;
    return d < 1.8 && f.depth === FLOORS - 1 ? CRACKED : CRACKED_COLD;
}

function floorOf(f: Floor, x: number, y: number): number {
    const place = (y & 3) * 4 + (x & 3);
    const above = built(f, x, y - 1) && seenTile(f, x, y - 1) !== 0;
    const left = built(f, x - 1, y) && seenTile(f, x - 1, y) !== 0;
    const split = above || left ? null : splitBy(f, x, y);
    if (split !== null) return split + place;
    return (LOOK_SPRITES[lookOf(f.depth)] ?? FLOOR) + (+above + +left * 2) * 16 + place;
}

function vaultOf(f: Floor, x: number, y: number): number {
    return VAULT + (x & 1) + (y & 1) * 2 + (built(f, x, y - 1) ? 4 : 0);
}

function wallOf(f: Floor, x: number, y: number): number {
    const left = !built(f, x - 1, y);
    const right = !built(f, x + 1, y);
    const up = !built(f, x, y - 1);
    const sides = (x & 3) + (+left + +right * 2) * 4;
    const look = LOOK_SPRITES[lookOf(f.depth)];
    if (!built(f, x, y + 1)) {
        if (left && right && up) return PILLAR;
        return (look === undefined ? FACE : look + LOOK_FACE) + sides + (up ? 16 : 0);
    }
    if (faceBelow(f, x, y))
        return (look === undefined ? ABOVE : look + LOOK_ABOVE) + sides + (up ? 16 : 0);
    return TOP + sides + (up ? 16 : 0);
}

function waterOf(f: Floor, x: number, y: number, t: number): number {
    // A wall comes straight down into the water: only open ground, or shallows, make an edge
    const edge = (dx: number, dy: number): boolean => {
        const o = seenTile(f, x + dx, y + dy);
        if (o === T_DEEP || (o === T_SHALLOW && t === T_SHALLOW)) return false;
        return !built(f, x + dx, y + dy) || (dy === -1 && o !== 0 && t === T_SHALLOW);
    };
    const shores = +edge(-1, 0) + +edge(1, 0) * 2 + +edge(0, -1) * 4 + +edge(0, 1) * 8;
    return (t === T_DEEP ? DEEP : SHALLOW) + shores * 4 + (y & 1) * 2 + (x & 1);
}

/** The sprites that show a cell, the ground first, for a picture of it elsewhere. */
export function spritesAt(cell: Point): number[] {
    const sprites: number[] = [];
    for (const layer of [L_SEEN, L_SEEN + 1, L_KNOWN, L_KNOWN + 1]) {
        const tile = map.get(cell.x, cell.y, layer);
        if (tile > 0) sprites.push(tile - 1);
    }
    return sprites;
}
