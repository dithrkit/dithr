"use strict";

// The two small games in the guide docs/perspective.md are there to be copied:
// they type-check, pass lint, build, and draw a lit room and a race track.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { ESLint } = require("eslint");
const config = require("../configs/eslint.config.js");
const { buildSync } = require("../lib/build-helper.js");
const { scaffoldProject } = require("../lib/scaffold.js");

const SDK = path.resolve(__dirname, "..");
const GUIDE = path.join(SDK, "..", "..", "docs", "perspective.md");

/** The files of the two games in the guide: each begins with a comment that names it */
function guideFiles() {
    const guide = fs.readFileSync(GUIDE, "utf8").replaceAll("\r\n", "\n");
    const files = [...guide.matchAll(/```ts\n\/\/ (src\/\S+)\n([^]*?)```/g)].map((m) => [
        m[1],
        m[2],
    ]);
    assert.deepEqual(
        files.map(([name]) => name),
        ["src/light.ts", "src/main.ts", "src/main.ts"],
    );
    return { room: files.slice(0, 2), track: files.slice(2) };
}

/** A new project with one of the games. */
function project(t, files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-perspective-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    scaffoldProject({ dir, name: "Game", safeName: "game", template: "blank" });
    const installed = path.join(dir, "node_modules", "@dithrkit", "sdk");
    for (const part of ["package.json", "configs", "types"]) {
        fs.cpSync(path.join(SDK, part), path.join(installed, part), { recursive: true });
    }
    for (const [name, text] of files) fs.writeFileSync(path.join(dir, name), text);
    return dir;
}

/** What it builds to, to run as a script: its functions are global then */
function bundle(t, files) {
    const dir = project(t, files);
    assert.equal(buildSync(dir, { quiet: true }), true);
    const text = fs.readFileSync(path.join(dir, "dist", "main.js"), "utf8");
    // Without the list of exports at the end
    return text.replace(/^export \{[^}]*\};?/m, "");
}

for (const [game, files] of Object.entries(guideFiles())) {
    test(`the guide's ${game} type-checks and passes lint`, async (t) => {
        const file = path.join(project(t, files), "tsconfig.json");
        const parsed = ts.getParsedCommandLineOfConfigFile(file, {}, ts.sys);
        const errors = ts.getPreEmitDiagnostics(ts.createProgram(parsed.fileNames, parsed.options));
        assert.deepEqual(
            errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
            [],
        );
        const eslint = new ESLint({
            cwd: SDK,
            overrideConfigFile: true,
            overrideConfig: config.ts,
        });
        for (const [name, text] of files) {
            const [result] = await eslint.lintText(text, { filePath: path.join(SDK, name) });
            assert.deepEqual(
                result.messages.map((m) => `${name}:${m.line}: ${m.message}`),
                [],
            );
        }
    });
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
    vm.runInContext(bundle(t, guideFiles().room), world);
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
    vm.runInContext(bundle(t, guideFiles().track), world);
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
