"use strict";

// The control kit (uikit/) is the editor's, and games import it as
// @dithrkit/sdk/uikit. These tests hold it to what a game needs: nothing from
// outside its folder, the rules and the type checks of a new project, and a
// build that bundles it.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const esbuild = require("esbuild");
const ts = require("typescript");
const { ESLint } = require("eslint");
const config = require("../configs/eslint.config.js");
const { scaffoldProject } = require("../lib/scaffold.js");

const SDK = path.resolve(__dirname, "..");
const KIT = path.join(SDK, "uikit");

/** The kit's files, by name. */
function kitFiles() {
    return fs.readdirSync(KIT).filter((name) => name.endsWith(".ts"));
}

/** A new project, as `dithrkit create` makes it, with the SDK linked in its node_modules. */
function project(t, main) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-uikit-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    scaffoldProject({ dir, name: "Kit Game", safeName: "kit-game", template: "blank" });
    fs.mkdirSync(path.join(dir, "node_modules", "@dithrkit"), { recursive: true });
    fs.symlinkSync(SDK, path.join(dir, "node_modules", "@dithrkit", "sdk"), "junction");
    fs.writeFileSync(path.join(dir, "src", "main.ts"), main);
    return dir;
}

/** A game that draws a button and a slider with the kit. */
const GAME = `import * as kit from '@dithrkit/sdk/uikit';

let volume = 3;

function _draw(): void {
    gfx.cls(0);
    kit.begin();
    if (kit.button('go', { x: 10, y: 10, w: 60, h: 14 }, 'GO').pressed) sys.log('go');
    volume = kit.slider('vol', { x: 10, y: 30, w: 60, h: 14 }, volume, { min: 0, max: 6 }).value;
    kit.end();
}

export { _draw };
`;

test("the kit has every module its index lists", () => {
    const index = fs.readFileSync(path.join(KIT, "index.ts"), "utf8");
    const listed = [...index.matchAll(/from '\.\/([a-z]+)\.js'/g)].map((m) => `${m[1]}.ts`);
    assert.deepEqual(
        [...listed].sort(),
        kitFiles()
            .filter((name) => name !== "index.ts")
            .sort(),
    );
});

test("the kit imports nothing from outside its folder", () => {
    for (const name of kitFiles()) {
        const source = fs.readFileSync(path.join(KIT, name), "utf8");
        for (const [, from] of source.matchAll(/^(?:import|export)[^;]*?from '([^']+)'/gms)) {
            assert.match(from, /^\.\/[a-z_]+\.js$/, `${name} imports ${from}`);
        }
    }
});

test("the SDK exports the kit", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(SDK, "package.json"), "utf8"));
    assert.equal(pkg.exports["./uikit"], "./uikit/index.ts");
    assert.ok(pkg.files.includes("uikit/"));
});

test("the kit passes the lint rules of a new project", async () => {
    const eslint = new ESLint({ cwd: SDK, overrideConfigFile: true, overrideConfig: config.ts });
    for (const name of kitFiles()) {
        const source = fs.readFileSync(path.join(KIT, name), "utf8");
        // The games' rules apply to src/, where a game's own files are
        const [result] = await eslint.lintText(source, { filePath: path.join(SDK, "src", name) });
        const found = result.messages.map((m) => `${name}:${m.line}: ${m.message}`);
        assert.deepEqual(found, []);
    }
});

test("a new project that imports the kit type-checks and builds", (t) => {
    const dir = project(t, GAME);

    const file = ts.findConfigFile(dir, ts.sys.fileExists, "tsconfig.json");
    const parsed = ts.getParsedCommandLineOfConfigFile(
        file,
        {},
        { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
    );
    assert.deepEqual(parsed.errors, []);
    const program = ts.createProgram(parsed.fileNames, parsed.options);
    // The kit was checked too, under the project's strict settings
    assert.ok(program.getSourceFiles().some((f) => f.fileName.endsWith("/uikit/core.ts")));
    const problems = ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    assert.deepEqual(problems, []);

    const out = path.join(dir, "dist", "main.js");
    esbuild.buildSync({
        entryPoints: [path.join(dir, "src", "main.ts")],
        bundle: true,
        format: "esm",
        target: "es2020",
        outfile: out,
        logLevel: "silent",
    });
    const bundle = fs.readFileSync(out, "utf8");
    assert.match(bundle, /function drawButton\(/);
    assert.match(bundle, /function slider\(/);
    // What the game doesn't use is left out
    assert.doesNotMatch(bundle, /function textField\(/);
});
