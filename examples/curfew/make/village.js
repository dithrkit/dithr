// Builds scenes/village.json, the 3D scene of the game: node make/village.js
//
// The world is made of cells, each as large as one tile of 16 by 16 pixels: x goes to the right, y up
// and z toward the camera of the title. Cells at y 0 are the ground, so things stand at y 1, and on
// the high ground at y 3.
const fs = require('fs');
const path = require('path');

// ── The tiles: their places on the sheet, counted from 0 ──
const T = {
    grass: 0,
    grass2: 1,
    grassFlowers: 2,
    grassStones: 3,
    earthLip: 4,
    earth: 5,
    path: 7,
    path2: 8,
    sprouts: 11,
    brick: 16,
    brickMoss: 18,
    brickTrim: 19,
    floor: 20,
    cliff: 22,
    steps: 23,
    slit: 24,
    slitLit: 25,
    planks: 32,
    planksDark: 33,
    deck: 34,
    plaster: 35,
    plasterBeam: 36,
    plasterCross: 37,
    window: 38,
    windowLit: 39,
    roof: 48,
    roofEdge: 50,
    water: 53,
    water2: 54,
    lily: 56,
    door: 66,
    tree: 67,
    pine: 69,
    lamp: 70,
    banner: 71,
    portcullis: 72,
    fence: 96,
    flowers: 97,
    tallGrass: 98,
    ivy: 99,
    sign: 100,
    crate: 102,
    chest: 104,
    lever: 156,
    // No picture, and flag 0: a wall that nobody sees
    unseen: 255,
};

// What a kind of block shows on its top, its four sides and its underside
const KINDS = {
    ground: [T.grass, T.earthLip, T.earth],
    cliff: [T.grass2, T.cliff, T.earth],
    brick: [T.floor, T.brick, T.floor],
    steps: [T.steps, T.brick, T.brick],
    house: [T.planks, T.plaster, T.planks],
    roof: [T.roof, T.plasterCross, T.planksDark],
    roofing: [T.roof, T.roofEdge, T.planksDark],
    deck: [T.deck, T.planksDark, T.planksDark],
    crate: [T.crate, T.crate, T.crate],
};

// The shapes of a block. A ramp is named after the side it rises toward, and a diagonal wall after
// the corner that is cut away, seen from above
const CUBE = 0;
const RAMP = { right: 1, left: 2, front: 3, back: 4 };
const CORNER = { frontRight: 5, frontLeft: 6, backRight: 7, backLeft: 8 };

// The sides of a block, in the order the file has their tiles
const RIGHT = 0;
const LEFT = 1;
const TOP = 2;
const BOTTOM = 3;
const FRONT = 4;
const BACK = 5;

// ── Cells, half-size cells and loose faces, each under the name of its part ──
const cells = new Map();
const halves = new Map();
const faces = new Map();
const objects = [];

/** A number from 0 to 1 that is always the same for the same place. */
function hash(x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const tilesOf = ([top, side, under]) => [side, side, top, under, side, side];
const at = (x, y, z) => cells.get(`${x},${y},${z}`);

function put(part, kind, x, y, z, shape = CUBE) {
    cells.set(`${x},${y},${z}`, { part, x, y, z, shape, tiles: tilesOf(KINDS[kind]) });
}

function fill(part, kind, x0, y0, z0, x1, y1, z1) {
    for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(part, kind, x, y, z);
}

function take(x0, y0, z0, x1, y1, z1) {
    for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
            for (let x = x0; x <= x1; x++) cells.delete(`${x},${y},${z}`);
}

/** Another tile on one side of a block that is there. */
function paint(x, y, z, side, tile) {
    const cell = at(x, y, z);
    if (cell) cell.tiles[side] = tile;
}

/** Cubes of half a cell. Their places are counted in halves: 2 is where cell 1 begins. */
function half(part, kind, x0, y0, z0, x1, y1, z1) {
    for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
            for (let x = x0; x <= x1; x++) halves.set(`${x},${y},${z}`, { part, x, y, z, kind });
}

/** A loose face from its four corners: top left, top right, bottom right, bottom left. */
function face(part, tile, w, h, corners) {
    const u = w * 16;
    const v = h * 16;
    const uv = [
        [0, 0],
        [u, 0],
        [u, v],
        [0, v],
    ];
    if (!faces.has(part)) faces.set(part, []);
    faces
        .get(part)
        .push([
            tile + 1,
            2,
            ...corners.flatMap((c, i) => [...c.map((n) => Math.round(n * 16)), ...uv[i]]),
        ]);
}

/** A face that stands along x, and one that stands along z. */
function alongX(part, tile, x, y, z, w = 1, h = 1) {
    face(part, tile, w, h, [
        [x, y + h, z],
        [x + w, y + h, z],
        [x + w, y, z],
        [x, y, z],
    ]);
}

function alongZ(part, tile, x, y, z, w = 1, h = 1) {
    face(part, tile, w, h, [
        [x, y + h, z + w],
        [x, y + h, z],
        [x, y, z],
        [x, y, z + w],
    ]);
}

/** Two faces that cross each other, for a plant. x and z are its middle. */
function plant(tile, x, y, z, w = 1, h = 1) {
    const r = w / 2;
    face('plants', tile, w, h, [
        [x - r, y + h, z - r],
        [x + r, y + h, z + r],
        [x + r, y, z + r],
        [x - r, y, z - r],
    ]);
    face('plants', tile, w, h, [
        [x - r, y + h, z + r],
        [x + r, y + h, z - r],
        [x + r, y, z - r],
        [x - r, y, z + r],
    ]);
}

/** Something with a place. */
function object(name, type, x, y, z, more = {}) {
    objects.push({ name, type, x, y, z, ...more });
}

/** A wall that nobody sees, from one point to another. */
function unseen(x0, z0, x1, z1, y) {
    face('unseen', T.unseen, 1, 1, [
        [x0, y + 2, z0],
        [x1, y + 2, z1],
        [x1, y, z1],
        [x0, y, z0],
    ]);
}

/** Four of them round what has no blocks to run into: a picture, or the trunk of a tree. */
function post(x, y, z, r) {
    unseen(x - r, z - r, x + r, z - r, y);
    unseen(x + r, z - r, x + r, z + r, y);
    unseen(x + r, z + r, x - r, z + r, y);
    unseen(x - r, z + r, x - r, z - r, y);
}

function tree(tile, x, y, z) {
    plant(tile, x, y, z, tile === T.tree ? 2 : 1, 2);
    post(x, y, z, 0.2);
}

function lamp(x, y, z) {
    object('lamp', 'lamp', x, y, z, {
        tile: T.lamp + 1,
        w: 1,
        h: 2,
        light: 360,
        tint: 400,
        reach: 5.5,
        lightY: 1.55,
    });
    post(x, y, z, 0.15);
}

/** Light that falls out of a window. */
function glow(x, y, z) {
    object('window', 'glow', x, y, z, { light: 150, tint: 400, reach: 5 });
}

// ── The island. Row z 0 is at the back; a letter for each cell along x ──
const SHORE = [
    '..############....',
    '.##############...',
    '.###############..',
    '.###############..',
    '################..',
    '################..',
    '################..',
    '################..',
    '################..',
    '################..',
    '################..',
    '#################.',
    '#################.',
    '#################.',
    '#################.',
    '################..',
    '.#####.#########..',
    '.#####.#########..',
    '.#####.########...',
    '..####.#######....',
    '..####.######.....',
    '...##...####......',
];
const WIDE = 18;
const DEEP = SHORE.length;
const isLand = (x, z) => SHORE[z]?.[x] === '#';

SHORE.forEach((row, z) => {
    for (let x = 0; x < WIDE; x++) {
        if (!isLand(x, z)) continue;
        put('ground', 'ground', x, 0, z);
        // The high ground is two blocks higher
        if (z > 9 - (x < 3 ? 1 : 0) - (x > 13 ? 1 : 0)) continue;
        put('ground', 'cliff', x, 1, z);
        put('ground', 'cliff', x, 2, z);
        for (const side of [RIGHT, LEFT, FRONT, BACK]) paint(x, 2, z, side, T.earthLip);
        if (hash(x, z, 77) > 0.75) paint(x, 2, z, TOP, T.grassFlowers);
    }
});

// The stairs to the gate
for (let x = 6; x <= 7; x++) {
    put('gate', 'steps', x, 1, 11, RAMP.back);
    put('gate', 'steps', x, 1, 10);
    put('gate', 'steps', x, 2, 10, RAMP.back);
}

// ── The gatehouse, and the wall that goes from it to the cliffs on both sides ──
fill('gate', 'brick', 4, 3, 6, 9, 5, 8);
fill('gate', 'brick', 4, 6, 6, 5, 6, 8);
fill('gate', 'brick', 8, 6, 6, 9, 6, 8);
for (const x of [4, 9]) for (const z of [6, 8]) put('gate', 'brick', x, 7, z);
// A wall over the gate, which hides the portcullis when it is up
fill('gate', 'brick', 6, 6, 8, 7, 6, 8);
take(6, 3, 6, 7, 4, 8);
for (let x = 4; x <= 9; x++) {
    for (const [z, side] of [
        [8, FRONT],
        [6, BACK],
    ]) {
        paint(x, 3, z, side, T.brickMoss);
        paint(x, 5, z, side, T.brickTrim);
    }
}
for (let z = 6; z <= 8; z++) {
    for (const [x, side] of [
        [9, RIGHT],
        [4, LEFT],
    ]) {
        paint(x, 3, z, side, T.brickMoss);
        paint(x, 5, z, side, T.brickTrim);
    }
}
paint(4, 4, 8, FRONT, T.slitLit);
paint(9, 4, 8, FRONT, T.slitLit);
paint(4, 6, 8, FRONT, T.slit);
paint(9, 6, 8, FRONT, T.slit);
for (const x of [0, 1, 2, 3, 10, 14, 15]) {
    fill('gate', 'brick', x, 3, 7, x, 4, 7);
    paint(x, 3, 7, FRONT, T.brickMoss);
    paint(x, 4, 7, FRONT, T.brickTrim);
    paint(x, 4, 7, BACK, T.brickTrim);
    half('details', 'brick', x * 2, 10, 15, x * 2, 10, 15);
}
for (const x of [12, 14]) half('details', 'brick', x, 12, 17, x, 12, 17);

// The tower, with its corners cut away
for (let y = 3; y <= 8; y++) {
    for (let z = 6; z <= 8; z++) {
        for (let x = 11; x <= 13; x++) {
            let shape = CUBE;
            if (x !== 12 && z !== 7) {
                const side = x > 12 ? 'Right' : 'Left';
                shape = CORNER[(z > 7 ? 'front' : 'back') + side];
            }
            put('tower', 'brick', x, y, z, shape);
            let tile = y === 3 ? T.brickMoss : y === 8 ? T.brickTrim : 0;
            if (shape === CUBE && y === 5) tile = T.slitLit;
            if (shape === CUBE && y === 7) tile = T.slit;
            if (tile) for (const side of [RIGHT, LEFT, FRONT, BACK]) paint(x, y, z, side, tile);
        }
    }
}

// The portcullis is a part of its own, so that the game can pull it up
face('portcullis', T.portcullis, 2, 2, [
    [6, 5, 8.8],
    [8, 5, 8.8],
    [8, 3, 8.8],
    [6, 3, 8.8],
]);

// ── Houses ──
/** A roof with its ridge along z, and one with its ridge along x. */
function roofAlongZ(part, x0, x1, y, z0, z1) {
    for (let z = z0; z <= z1; z++) {
        for (let a = x0, b = x1, up = y; a < b; a++, b--, up++) {
            put(part, 'roof', a, up, z, RAMP.right);
            put(part, 'roof', b, up, z, RAMP.left);
            for (let x = a + 1; x < b; x++) put(part, 'roof', x, up, z);
        }
    }
}

function roofAlongX(part, z0, z1, y, x0, x1) {
    for (let x = x0; x <= x1; x++) {
        for (let a = z0, b = z1, up = y; a < b; a++, b--, up++) {
            put(part, 'roof', x, up, a, RAMP.front);
            put(part, 'roof', x, up, b, RAMP.back);
            for (let z = a + 1; z < b; z++) put(part, 'roof', x, up, z);
        }
    }
}

function door(x, y, z) {
    paint(x, y + 1, z, FRONT, T.door);
    paint(x, y, z, FRONT, T.door + 16);
}

// The cottage. The chest stands behind it
fill('cottage', 'house', 11, 1, 13, 14, 2, 16);
roofAlongZ('cottage', 11, 14, 3, 12, 17);
for (let z = 13; z <= 16; z++) {
    for (const [x, side] of [
        [11, LEFT],
        [14, RIGHT],
    ]) {
        paint(x, 1, z, side, z & 1 ? T.plasterBeam : T.plaster);
        paint(x, 2, z, side, z === 14 || z === 15 ? T.windowLit : T.plasterBeam);
    }
}
for (let x = 11; x <= 14; x++) {
    for (const [z, side] of [
        [16, FRONT],
        [13, BACK],
    ]) {
        paint(x, 1, z, side, x === 11 ? T.plasterBeam : T.plaster);
        paint(x, 2, z, side, x === 11 ? T.plasterBeam : T.plaster);
    }
}
door(12, 1, 16);
paint(13, 2, 16, FRONT, T.window);
paint(14, 2, 16, FRONT, T.windowLit);
paint(12, 2, 13, BACK, T.window);
half('details', 'brick', 24, 2, 34, 25, 2, 34);
glow(10.6, 2.5, 15);
glow(14.5, 2.5, 17.4);

// The inn, behind the gate
fill('inn', 'house', 5, 3, 1, 9, 5, 3);
roofAlongX('inn', 0, 4, 6, 4, 10);
for (let x = 4; x <= 10; x++) put('inn', 'roof', x, 8, 2);
for (let y = 3; y <= 5; y++) {
    for (let x = 5; x <= 9; x++) {
        const lit = (y === 5 && x % 2 === 1) || (y === 4 && (x === 6 || x === 8));
        paint(x, y, 3, FRONT, lit ? T.windowLit : x === 5 || x === 9 ? T.plasterBeam : T.plaster);
    }
    for (let z = 1; z <= 3; z++) {
        paint(5, y, z, LEFT, y === 5 && z === 2 ? T.windowLit : T.plasterBeam);
        paint(9, y, z, RIGHT, y === 5 && z === 2 ? T.windowLit : T.plasterBeam);
    }
}
door(7, 3, 3);
object('inn', 'goal', 7.5, 3, 4.3);
glow(6.5, 4.6, 4.5);
glow(8.5, 4.6, 4.5);
glow(7.5, 5.6, 4.6);

// ── Paths, a deck over the gap in the shore, flowers ──
const PATH = [
    [6, 12],
    [7, 12],
    [6, 13],
    [7, 13],
    [6, 14],
    [7, 14],
    [7, 15],
    [8, 15],
    [8, 16],
    [8, 17],
    [9, 17],
    [10, 17],
    [11, 17],
    [12, 17],
    [8, 18],
    [8, 19],
    [9, 19],
    [9, 20],
    [5, 14],
    [4, 14],
    [4, 15],
    [3, 15],
    [3, 16],
    [3, 17],
    [8, 12],
    [9, 12],
    [9, 11],
    [10, 11],
];
for (const [x, z] of PATH) paint(x, 0, z, TOP, (x + z) & 1 ? T.path : T.path2);
put('ground', 'deck', 6, 0, 17);
for (const [x, z] of [
    [1, 12],
    [13, 11],
    [2, 15],
    [10, 19],
    [15, 12],
    [5, 19],
])
    paint(x, 0, z, TOP, T.grassFlowers);
for (const [x, z] of [
    [4, 18],
    [12, 18],
    [1, 10],
    [14, 10],
])
    paint(x, 0, z, TOP, T.grassStones);
for (let z = 4; z <= 8; z++) for (const x of [6, 7]) paint(x, 2, z, TOP, x & 1 ? T.path : T.path2);

// The garden beside the cottage, behind its fence
for (let x = 9; x <= 10; x++) for (let z = 13; z <= 14; z++) paint(x, 0, z, TOP, T.sprouts);
for (const x of [9, 10]) for (const z of [13, 15]) alongX('fence', T.fence, x, 1, z);
for (const z of [13, 14]) alongZ('fence', T.fence, 9, 1, z);

// Crates that close the way round the cottage on the right
fill('cottage', 'crate', 15, 1, 15, 15, 1, 16);
put('cottage', 'crate', 15, 2, 16);

// ── A well, a table and its benches, of half-size cubes ──
half('details', 'brick', 2, 2, 24, 5, 3, 27);
for (let y = 2; y <= 3; y++)
    for (let z = 25; z <= 26; z++) for (let x = 3; x <= 4; x++) halves.delete(`${x},${y},${z}`);
for (const x of [2, 5]) half('details', 'deck', x, 4, 25, x, 6, 25);
half('details', 'roofing', 1, 7, 24, 6, 7, 27);
half('details', 'roofing', 2, 8, 25, 5, 8, 26);
half('details', 'deck', 4, 3, 36, 8, 3, 37);
for (const x of [4, 8]) half('details', 'deck', x, 2, 36, x, 2, 37);
half('details', 'crate', 4, 2, 34, 8, 2, 34);

// ── Plants, banners and ivy ──
tree(T.tree, 1.6, 3, 4.6);
tree(T.tree, 12.8, 3, 2.6);
tree(T.pine, 11.4, 3, 1.4);
tree(T.pine, 3.4, 3, 1.5);
tree(T.pine, 2.4, 3, 3);
tree(T.pine, 13.6, 3, 4.6);
tree(T.tree, 1.4, 3, 8.5);
tree(T.pine, 0.8, 1, 11.2);
tree(T.pine, 0.8, 1, 14.5);
tree(T.tree, 1.7, 1, 16.6);
tree(T.pine, 15.4, 1, 11.4);
tree(T.pine, 13.4, 1, 19.3);
for (const [x, z] of [
    [2.5, 18.5],
    [5.5, 12.6],
    [10.5, 18.6],
    [14.5, 18.4],
    [8.5, 10.6],
    [2.5, 14.5],
    [11.5, 11.5],
    [14.6, 11.6],
    [5.4, 15.6],
])
    plant(T.tallGrass, x, 1, z);
for (const [x, z] of [
    [10.5, 16.4],
    [5.5, 16.5],
    [12.5, 18.6],
    [4.5, 20.4],
    [10.6, 12.4],
])
    plant(T.flowers, x, 1, z);
for (let x = 9; x <= 11; x++) if (x !== 9) alongX('fence', T.fence, x, 1, 20);
alongX('plants', T.banner, 5, 3.9, 9.03, 1, 2);
alongX('plants', T.banner, 8, 3.9, 9.03, 1, 2);
alongZ('plants', T.ivy, 10.03, 4, 7);
alongZ('plants', T.ivy, 15.03, 2, 13);

// ── The water round the island ──
for (let z = -4; z < DEEP + 4; z++) {
    for (let x = -4; x < WIDE + 4; x++) {
        if (isLand(x, z) || at(x, 0, z)) continue;
        const tile = hash(x, z, 9) > 0.94 && z > 9 ? T.lily : (x + z) & 1 ? T.water : T.water2;
        face('water', tile, 1, 1, [
            [x, 0.55, z],
            [x + 1, 0.55, z],
            [x + 1, 0.55, z + 1],
            [x, 0.55, z + 1],
        ]);
    }
}

// ── Nobody walks into the water: a wall where the land ends ──
for (let z = 0; z < DEEP; z++) {
    for (let x = 0; x < WIDE; x++) {
        if (!at(x, 0, z)) continue;
        const y = at(x, 2, z)?.part === 'ground' ? 3 : 1;
        if (!at(x + 1, 0, z)) unseen(x + 1, z, x + 1, z + 1, y);
        if (!at(x - 1, 0, z)) unseen(x, z, x, z + 1, y);
        if (!at(x, 0, z + 1)) unseen(x, z + 1, x + 1, z + 1, y);
        if (!at(x, 0, z - 1)) unseen(x, z, x + 1, z, y);
    }
}

// ── What the game asks for by name or type ──
object('start', 'start', 9.5, 1, 20.3);
object('lantern', 'lantern', 9.5, 1, 20.3, { light: 130, tint: 330, reach: 3, lightY: 0.9 });
object('lever', 'lever', 8.7, 1, 12.4, { tile: T.lever + 1 });
post(8.7, 1, 12.4, 0.25);
object('chest', 'chest', 13.4, 1, 11.2, { tile: T.chest + 1 });
post(13.4, 1, 11.2, 0.35);
const sign = (name, x, z, text) => {
    object(name, 'sign', x, 1, z, { tile: T.sign + 1, props: { text } });
    post(x, 1, z, 0.2);
};
sign('notice', 5.3, 13.2, 'THE GATE SHUTS AT DUSK. The lever is locked till morning.');
sign('note', 7.2, 18.4, 'Keeper: you left your chest BEHIND THE COTTAGE again.');
lamp(5.4, 1, 12.2);
lamp(9.6, 1, 16.6);
lamp(4.4, 1, 17.4);
lamp(10.5, 3, 9.4);
lamp(4.6, 3, 5.3);
lamp(9.6, 3, 5.3);
object('moth', 'moth', 14.2, 2, 11);
object('moth', 'moth', 2.5, 2.2, 19.5);
object('moth', 'moth', 2.2, 2.2, 14.6);
object('moth', 'moth', 12, 4, 9.5);

// ── Into the file ──
const blocks = [];
const known = new Map();
function block(shape, tiles) {
    const key = [shape, ...tiles].join();
    if (!known.has(key)) known.set(key, blocks.push([shape, ...tiles.map((t) => t + 1)]));
    return known.get(key);
}

const names = new Set([...cells.values(), ...halves.values()].map((c) => c.part));
for (const name of faces.keys()) names.add(name);

const parts = [...names].map((name) => {
    const whole = [...cells.values()].filter((c) => c.part === name);
    const small = [...halves.values()].filter((c) => c.part === name);
    const all = [
        ...whole.map((c) => [c.x, c.y, c.z]),
        ...small.map((c) => [c.x >> 1, c.y >> 1, c.z >> 1]),
    ];
    const low = [0, 1, 2].map((i) => (all.length ? Math.min(...all.map((c) => c[i])) : 0));
    const high = [0, 1, 2].map((i) => (all.length ? Math.max(...all.map((c) => c[i])) : 0));
    const size = high.map((n, i) => n - low[i] + 1);
    const part = { name, size, at: [low] };
    if (whole.length) {
        part.cells = new Array(size[0] * size[1] * size[2]).fill(0);
        for (const c of whole) {
            const place = ((c.y - low[1]) * size[2] + c.z - low[2]) * size[0] + c.x - low[0];
            part.cells[place] = block(c.shape, c.tiles);
        }
    }
    if (small.length) {
        // Eight half-size cubes to a cell: along x, then z, then y
        const grouped = new Map();
        for (const c of small) {
            const key = [c.x >> 1, c.y >> 1, c.z >> 1].map((n, i) => n - low[i]).join();
            if (!grouped.has(key)) grouped.set(key, new Array(8).fill(0));
            grouped.get(key)[(c.y & 1) * 4 + (c.z & 1) * 2 + (c.x & 1)] = block(
                CUBE,
                tilesOf(KINDS[c.kind]),
            );
        }
        part.halves = [...grouped].map(([key, eight]) => [...key.split(',').map(Number), ...eight]);
    }
    if (faces.has(name)) part.faces = faces.get(name);
    return part;
});

const scene = {
    name: 'village',
    light: { sky: 61, sun: 75, sunYaw: -2.2235, sunPitch: 0.8057 },
    blocks,
    parts,
    objects,
};
const file = path.join(__dirname, '../scenes/village.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, `${JSON.stringify(scene)}\n`);
console.log(`${blocks.length} blocks, ${parts.length} parts, ${objects.length} objects`);
