// Tilemap Demo
//
// Walk a small meadow to see how a tilemap is used:
//   - map.draw() draws each layer of map.json
//   - the camera follows the player and stops at the edge of the map
//   - map.get() and sprite flags decide what blocks the player
//   - map.set() picks a flower (Z), clearing its cell
//
// Everything on screen is in the editor's files beside cart.json, so
// `dithr-dev --editor` can change the tiles, the flags and the map:
//   - sprites.hex, flags.hex: the 8x8 terrain set, flag 0 marking solid tiles
//   - map.json: a Ground layer and a Decor layer of trees, flowers and rocks

// =====================================================================
// Constants
// =====================================================================

const TILE = 8;
const SCREEN_W = 320;
const SCREEN_H = 180;
const SPEED = 56; // pixels per second

// Map layers, in map.json order
const LAYER_GROUND = 0;
const LAYER_DECOR = 1;

// Sprite flag 0 marks a tile you cannot walk through
const FLAG_SOLID = 0;

// Sprites on the sheet. Map cells hold a sprite's number plus one, and 0 is empty
const S_FLOWER = 8;
const S_PLAYER = 16;
const T_FLOWER = S_FLOWER + 1;

const TILE_NAMES = [
    'nothing',
    'grass',
    'grass',
    'path',
    'water',
    'water',
    'wall',
    'tree',
    'flower',
    'rock',
    'bridge',
];

// Colours from palette.hex
const COL_BLACK = 0;
const COL_LIGHT_GREY = 6;
const COL_WHITE = 7;
const COL_RED = 8;

// =====================================================================
// State
// =====================================================================

let mapW = 0;
let mapH = 0;
let px = 0; // player position in pixels, the top-left of its sprite
let py = 0;
let camX = 0;
let camY = 0;
let picked = 0;

// =====================================================================
// Tile queries
// =====================================================================

function tileName(cell: number): string {
    return TILE_NAMES[cell] ?? `tile ${cell - 1}`;
}

// Whether the tile at a pixel position blocks movement. The ground layer is
// asked with map.flag(); a decoration needs its sprite's flag read by hand
function solidAt(x: number, y: number): boolean {
    const cx = math.flr(x / TILE);
    const cy = math.flr(y / TILE);
    if (cx < 0 || cy < 0 || cx >= mapW || cy >= mapH) return true;
    if (map.flag(cx, cy, FLAG_SOLID)) return true;
    const decor = map.get(cx, cy, LAYER_DECOR);
    return decor > 0 && gfx.fget(decor - 1, FLAG_SOLID);
}

// The player's feet, a 6x4 box, against the map
function blockedAt(x: number, y: number): boolean {
    return (
        solidAt(x + 1, y + 3) ||
        solidAt(x + 6, y + 3) ||
        solidAt(x + 1, y + 7) ||
        solidAt(x + 6, y + 7)
    );
}

// The cell under the player's feet
function feetCx(): number {
    return math.flr((px + 4) / TILE);
}

function feetCy(): number {
    return math.flr((py + 6) / TILE);
}

// =====================================================================
// Callbacks
// =====================================================================

export function _init(): void {
    mapW = map.width();
    mapH = map.height();
    // The start, on the path
    px = 5 * TILE;
    py = 8 * TILE;
}

export function _update(dt: number): void {
    let dx = 0;
    let dy = 0;
    if (input.btn('left')) dx -= 1;
    if (input.btn('right')) dx += 1;
    if (input.btn('up')) dy -= 1;
    if (input.btn('down')) dy += 1;

    // Each axis on its own, so you slide along walls
    const step = SPEED * dt;
    if (dx !== 0 && !blockedAt(px + dx * step, py)) px += dx * step;
    if (dy !== 0 && !blockedAt(px, py + dy * step)) py += dy * step;

    // Pick the flower underfoot: map.set() writes an empty cell on the Decor layer
    const cx = feetCx();
    const cy = feetCy();
    if (key.btnp(key.Z) && map.get(cx, cy, LAYER_DECOR) === T_FLOWER) {
        map.set(cx, cy, 0, LAYER_DECOR);
        ++picked;
    }

    // Centre the camera on the player, but never show past the map
    camX = math.clamp(px + 4 - SCREEN_W / 2, 0, Math.max(0, mapW * TILE - SCREEN_W));
    camY = math.clamp(py + 4 - SCREEN_H / 2, 0, Math.max(0, mapH * TILE - SCREEN_H));
}

export function _draw(): void {
    gfx.cls(COL_BLACK);

    // The camera moves the world; the HUD is drawn after it is reset
    gfx.camera(math.flr(camX), math.flr(camY));
    map.draw(0, 0, 0, 0, mapW, mapH, LAYER_GROUND);
    gfx.spr(S_PLAYER, math.flr(px), math.flr(py));
    map.draw(0, 0, 0, 0, mapW, mapH, LAYER_DECOR);

    // The cell under the player's feet
    const cx = feetCx();
    const cy = feetCy();
    gfx.rect(cx * TILE, cy * TILE, cx * TILE + TILE - 1, cy * TILE + TILE - 1, COL_WHITE);

    gfx.camera(0, 0);
    gfx.rectfill(0, 0, SCREEN_W - 1, 10, COL_BLACK);
    const ground = tileName(map.get(cx, cy, LAYER_GROUND));
    const decor = map.get(cx, cy, LAYER_DECOR);
    const under = decor > 0 ? `${ground} + ${tileName(decor)}` : ground;
    gfx.print(`cell ${cx},${cy}: ${under}`, 3, 3, COL_LIGHT_GREY);
    gfx.print(`flowers ${picked}`, SCREEN_W - 52, 3, COL_RED);
    gfx.print('arrows/WASD move   Z pick flower', 3, SCREEN_H - 10, COL_LIGHT_GREY);
}
