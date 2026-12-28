// What a floor of the dungeon is made of, and the questions asked of its cells.
//
// Each cell holds a tile: a sprite's number plus one, as map cells do, so that a
// floor can be copied into the engine's map as it is. What a tile does (blocks the
// way, blocks sight, is a door or stairs) is in the sprite's flags, named in
// cart.json and set in the editor's Sprites tab.

import type { FloorItem } from './items';
import type { Monster } from './monsters';

export const W = 50;
export const H = 28;
export const TILE = 16;
/** How many cells the sheet is wide. */
export const SHEET_COLS = 32;
export const FLOORS = 8;

// Tiles: sprite number + 1
export const T_WALL = 1 + 1;
export const T_FLOOR = 3 + 1;
export const T_PEBBLE = 4 + 1;
export const T_DOOR = 5 + 1;
export const T_DOWN = 7 + 1;
export const T_UP = 8 + 1;
export const T_GRASS = 9 + 1;
export const T_GRASS2 = 10 + 1;
export const T_RUBBLE = 11 + 1;
export const T_BONES = 12 + 1;
export const T_EXIT = 14 + 1;
export const T_ASH = 15 + 1;
export const T_SHALLOW = 16 + 1;
export const T_DEEP = 17 + 1;
export const T_VENT = 19 + 1;
export const T_VAULT_FLOOR = 22 + 1;
export const T_VAULT_DOOR = 23 + 1;
export const T_ALTAR = 24 + 1;
export const T_CAGE = 25 + 1;
export const T_HEARTH = 26 + 1;

// Other sprites. What the ground looks like is in ground.ts
export const S_CAGE = 25;
export const S_SHACKLES = 29;
export const S_ALLY = 30;
export const S_WARDEN_DOUSED = 45;

// Sprite flags, as named in cart.json
export const F_SOLID = 0;
export const F_OPAQUE = 1;
export const F_DOOR = 2;
export const F_STAIRS = 3;
export const F_FLAMMABLE = 4;
export const F_WATER = 5;
export const F_DEEP = 6;

export interface Point {
    x: number;
    y: number;
}

/** A locked room of three items on altars, of which the player may take one. */
export interface Vault {
    door: Point;
    altars: Point[];
    /** Whether the cages are down over the altars the player did not take from. */
    caged: boolean;
}

/** Where the Warden lies fallen, and the turn it rises again. */
export interface Embers {
    x: number;
    y: number;
    turn: number;
}

export interface Floor {
    depth: number;
    tiles: Uint8Array;
    /** The tile last seen in each cell, or 0 where the player has never looked. */
    seen: Uint8Array;
    up: Point;
    /** Null on the last floor. */
    down: Point | null;
    monsters: Monster[];
    items: FloorItem[];
    /** Turns each cell has left to burn. */
    fire: Uint8Array;
    /** How much gas is in each cell. */
    caustic: Float32Array;
    methane: Float32Array;
    /** Where methane seeps up. */
    vents: Point[];
    vault: Vault | null;
    /** The last floor's hall, where the Ember is: no monster is put there at the start. */
    hall: { x0: number; y0: number; x1: number; y1: number } | null;
    embers: Embers | null;
    /** Where the Ember lies, on the last floor. */
    hearth?: Point;
    /** The Ember's light has drawn monsters up to it here. */
    stirred?: boolean;
}

// Every tile's flags, read once from the sprite sheet: tiles of floors that are not in
// the engine's map are asked about too, while one is made.
export const tileFlags = new Uint16Array(256);

export function readTileFlags(): void {
    for (let t = 1; t < 256; t++) tileFlags[t] = gfx.fget(t - 1);
}

export function tileHas(tile: number, flag: number): boolean {
    return (tileFlags[tile] & (1 << flag)) !== 0;
}

export function inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < W && y < H;
}

export function idx(x: number, y: number): number {
    return y * W + x;
}

export function tileAt(floor: Floor, x: number, y: number): number {
    return inside(x, y) ? floor.tiles[idx(x, y)] : T_WALL;
}

export function isDeep(tile: number): boolean {
    return tileHas(tile, F_DEEP);
}

export function isWall(tile: number): boolean {
    return tile === T_WALL;
}

/** Where a player who comes in by these stairs stands: the floor in front of them. */
export function frontOf(floor: Floor, stairs: Point): Point {
    for (const [dx, dy] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
    ]) {
        const t = tileAt(floor, stairs.x + dx, stairs.y + dy);
        if (!tileHas(t, F_SOLID) && !tileHas(t, F_STAIRS))
            return { x: stairs.x + dx, y: stairs.y + dy };
    }
    return { x: stairs.x, y: stairs.y };
}

/** Counts up when what the player sees or remembers changes, for ground.ts to draw it anew. */
export const ground = { version: 0 };

/** Counts up when a tile changes to one that is walked on differently, for path.ts. */
export const ways = { version: 0 };

const WALKING = (1 << F_SOLID) | (1 << F_DOOR) | (1 << F_STAIRS) | (1 << F_DEEP);

/** Change the tile of a cell, in the floor only. Every change after a floor is made is here. */
export function putTile(floor: Floor, i: number, tile: number): void {
    ground.version++;
    if (((tileFlags[floor.tiles[i]] ^ tileFlags[tile]) & WALKING) !== 0) ways.version++;
    floor.tiles[i] = tile;
}

/** Copy a floor into the engine's map, so that map.draw and map.flag can be used on it. */
export function loadIntoMap(floor: Floor): void {
    ground.version++;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) map.set(x, y, floor.tiles[idx(x, y)]);
    }
}

export const DIRS8: [number, number][] = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
];
