"use strict";

// The small game in the guide docs/perspective.md is there to be copied: it
// type-checks, passes lint, builds, and draws a lit room.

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

/** The files of the guide's game: each begins with a comment that names it. */
function guideFiles() {
    const guide = fs.readFileSync(GUIDE, "utf8").replaceAll("\r\n", "\n");
    return [...guide.matchAll(/```ts\n\/\/ (src\/\S+)\n([^]*?)```/g)].map((m) => [m[1], m[2]]);
}

/** A new project with those files. */
function project(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-perspective-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    scaffoldProject({ dir, name: "Room", safeName: "room", template: "blank" });
    const installed = path.join(dir, "node_modules", "@dithrkit", "sdk");
    for (const part of ["package.json", "configs", "types"]) {
        fs.cpSync(path.join(SDK, part), path.join(installed, part), { recursive: true });
    }
    for (const [name, text] of guideFiles()) fs.writeFileSync(path.join(dir, name), text);
    return dir;
}

test("the guide's room type-checks and passes lint", async (t) => {
    const files = guideFiles();
    assert.deepEqual(
        files.map(([name]) => name),
        ["src/light.ts", "src/main.ts"],
    );
    const file = path.join(project(t), "tsconfig.json");
    const parsed = ts.getParsedCommandLineOfConfigFile(file, {}, ts.sys);
    const errors = ts.getPreEmitDiagnostics(ts.createProgram(parsed.fileNames, parsed.options));
    assert.deepEqual(
        errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
        [],
    );
    const eslint = new ESLint({ cwd: SDK, overrideConfigFile: true, overrideConfig: config.ts });
    for (const [name, text] of files) {
        const [result] = await eslint.lintText(text, { filePath: path.join(SDK, name) });
        assert.deepEqual(
            result.messages.map((m) => `${name}:${m.line}: ${m.message}`),
            [],
        );
    }
});

test("the guide's room covers the screen, lit, wherever the player goes", (t) => {
    const dir = project(t);
    assert.equal(buildSync(dir, { quiet: true }), true);
    // Run as a script: its functions are global then, without the list of exports at the end
    const bundle = fs
        .readFileSync(path.join(dir, "dist", "main.js"), "utf8")
        .replace(/^export \{[^}]*\};?/m, "");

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
    vm.runInContext(bundle, world);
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
