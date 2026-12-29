"use strict";

// The two small games in the guide docs/perspective.md are there to be copied:
// they type-check, pass lint, build, and draw a lit room and a race track.

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { guideFiles, bundle, check } = require("./guide-games.js");

/** The files of the two games in the guide */
function games() {
    const files = guideFiles("perspective.md");
    assert.deepEqual(
        files.map(([name]) => name),
        ["src/light.ts", "src/main.ts", "src/main.ts"],
    );
    return { room: files.slice(0, 2), track: files.slice(2) };
}

for (const [game, files] of Object.entries(games())) {
    test(`the guide's ${game} type-checks and passes lint`, (t) => check(t, files));
}

test("the guide's room covers the screen, lit, wherever the player goes", (t) => {
    const colors = [];
    const given = {};
    const levels = new Set();
    let lines = [];
    const pressed = new Set();
    const world = vm.createContext({
        gfx: {
            palSet: (i, rgb) => (colors[i] = rgb),
            sheetCreate: () => {},
            sset: (x, y, c) => assert.ok(c > 0 && c < colors.length, `color ${c}`),
            shades: (...args) => (given.shades = args),
            lightMap: (...args) => (given.lightMap = args),
            tex: () => {},
            light: (level) => levels.add(level),
            lightFrom: () => {},
            tline: (...args) => lines.push(args),
        },
        key: { LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4, btn: (code) => pressed.has(code) },
    });
    vm.runInContext(bundle(t, games().room), world);
    vm.runInContext("_init()", world);

    // The table: black at level 0, each color itself at the brightest, and never past the palette
    const [table, count] = given.shades;
    assert.equal(table.length, count * 256);
    for (let i = 0; i < colors.length; i++) {
        assert.equal(table[i], 0);
        assert.equal(table[(count - 1) * 256 + i], i);
    }
    assert.ok(Math.max(...table) < colors.length);
    const [w, h, light] = given.lightMap;
    assert.equal(light.length, w * h);
    assert.ok(Math.max(...light) > 200);

    for (const keys of [[], [3], [2, 3], [1], [4], [1, 3]]) {
        pressed.clear();
        keys.forEach((code) => pressed.add(code));
        for (let i = 0; i < 90; i++) {
            lines = [];
            vm.runInContext("_update(1 / 60); _draw()", world);
            assert.ok(lines.flat().every(Number.isFinite));
            // Every row, then every column over them
            assert.equal(lines.length, 180 + 320);
            assert.equal(new Set(lines.slice(0, 180).map((line) => line[1])).size, 180);
            assert.ok(lines.slice(180).every(([, top, , bottom]) => bottom >= top));
        }
    }
    assert.ok(levels.size > 20 && [...levels].every((level) => level >= 0 && level <= 255));
});

test("the guide's track is a closed road that the car drives and is slow beside", (t) => {
    const cells = new Map();
    const pressed = new Set();
    let size = 0;
    let lines = [];
    let texture = "";
    const world = vm.createContext({
        gfx: {
            sheetCreate: () => {},
            sset: () => {},
            rectfill: (...args) => assert.ok(args.every(Number.isInteger)),
            texMap: () => (texture = "map"),
            tline: (...args) => lines.push(args),
        },
        map: {
            create: (w, h) => {
                assert.equal(w, h);
                size = w;
            },
            set: (x, y, tile) => {
                assert.ok(x >= 0 && x < size && y >= 0 && y < size, `${x}, ${y}`);
                cells.set(y * size + x, tile);
            },
            get: (x, y) =>
                x >= 0 && x < size && y >= 0 && y < size ? cells.get(y * size + x) : undefined,
        },
        key: { LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4, btn: (code) => pressed.has(code) },
    });
    vm.runInContext(bundle(t, games().track), world);
    vm.runInContext("_init()", world);
    assert.equal(cells.size, size * size);

    /** Drive for some frames, and give the car */
    const drive = (frames, keys) => {
        pressed.clear();
        keys.forEach((code) => pressed.add(code));
        for (let i = 0; i < frames; i++) {
            lines = [];
            vm.runInContext("_update(1 / 60); _draw()", world);
            assert.equal(texture, "map");
            assert.ok(lines.length > 100 && lines.flat().every(Number.isFinite));
        }
        return vm.runInContext("({ ...car })", world);
    };
    const tile = ({ x, y }) => cells.get(Math.floor(y / 8) * size + Math.floor(x / 8));

    // It starts on the road, and the car's own place is drawn right under it: in the middle of a row
    const start = drive(0, []);
    assert.ok(tile(start) >= 3);
    drive(1, []);
    const near = lines.map(([, , , , u, v, du, dv]) =>
        Math.hypot(u + du * 159.5 - start.x, v + dv * 159.5 - start.y),
    );
    assert.ok(Math.min(...near) < 1, `${Math.min(...near)} pixels away`);

    // A straight line leaves the road, where the car is slow, and ends at the edge of the map
    const fast = drive(60, [3]);
    assert.ok(tile(fast) >= 3 && fast.speed > 100, `${fast.speed}`);
    const slow = drive(900, [3]);
    assert.ok(tile(slow) < 3 && slow.speed < 60, `${slow.speed}`);
    assert.ok(slow.x >= 0 && slow.x < size * 8 && slow.y >= 0 && slow.y < size * 8);
    const turned = drive(30, [2, 3]);
    assert.ok(turned.angle > slow.angle);
});
