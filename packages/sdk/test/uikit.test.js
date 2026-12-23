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
const ts = require("typescript");
const { ESLint } = require("eslint");
const config = require("../configs/eslint.config.js");
const { buildSync } = require("../lib/build-helper.js");
const { scaffoldProject } = require("../lib/scaffold.js");

const SDK = path.resolve(__dirname, "..");
const KIT = path.join(SDK, "uikit");

/** The kit's files, by name. */
function kitFiles() {
    return fs.readdirSync(KIT).filter((name) => name.endsWith(".ts"));
}

/**
 * A new project, as `dithrkit create` makes it, with the SDK in its
 * node_modules: copied there as npm installs it, or with `linked` a link to
 * this SDK, as `npm link` makes.
 */
function project(t, main, { linked = false } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-uikit-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    scaffoldProject({ dir, name: "Kit Game", safeName: "kit-game", template: "blank" });
    const installed = path.join(dir, "node_modules", "@dithrkit", "sdk");
    fs.mkdirSync(path.dirname(installed), { recursive: true });
    if (linked) {
        fs.symlinkSync(SDK, installed, "junction");
    } else {
        for (const part of ["package.json", "configs", "types", "uikit"]) {
            fs.cpSync(path.join(SDK, part), path.join(installed, part), { recursive: true });
        }
    }
    fs.writeFileSync(path.join(dir, "src", "main.ts"), main);
    return dir;
}

/** What TypeScript says of a project, with `options` over its tsconfig.json. */
function typeErrors(dir, options = {}) {
    const file = ts.findConfigFile(dir, ts.sys.fileExists, "tsconfig.json");
    const parsed = ts.getParsedCommandLineOfConfigFile(file, options, {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: () => {},
    });
    assert.deepEqual(parsed.errors, []);
    const program = ts.createProgram(parsed.fileNames, parsed.options);
    // The kit is checked too: it is TypeScript, not declarations
    const kit = program.getSourceFiles().filter((f) => /\/uikit\/[a-z_]+\.ts$/.test(f.fileName));
    assert.equal(kit.length, kitFiles().length);
    return ts.getPreEmitDiagnostics(program).map((d) => {
        const where = d.file ? `${path.basename(d.file.fileName)}: ` : "";
        return where + ts.flattenDiagnosticMessageText(d.messageText, "\n");
    });
}

/** A game that draws a button and a slider with the kit. */
const GAME = `import * as uikit from '@dithrkit/sdk/uikit';

let volume = 3;

function _draw(): void {
    gfx.cls(0);
    uikit.begin();
    if (uikit.button('go', { x: 10, y: 10, w: 60, h: 14 }, 'GO').pressed) sys.log('go');
    volume = uikit.slider('vol', { x: 10, y: 30, w: 60, h: 14 }, volume, { min: 0, max: 6 }).value;
    uikit.end();
}

export { _draw };
`;

test("the kit has every module its index lists", () => {
    const index = fs.readFileSync(path.join(KIT, "index.ts"), "utf8");
    const listed = [...index.matchAll(/from '\.\/([a-z_]+)\.js'/g)].map((m) => `${m[1]}.ts`);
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
        // Every module an import or an export names, `import './x.js'` and `import('x')` too
        const named = [
            ...source.matchAll(/^(?:import\b[^;]*?|export\b[^;]*?\bfrom\s*)['"]([^'"]+)['"]/gm),
            ...source.matchAll(/\bimport\s*\(\s*['"`]([^'"`]+)/g),
        ];
        assert.ok(["nav.ts", "theme.ts"].includes(name) || named.length > 0, name);
        for (const [, from] of named) {
            assert.match(from, /^\.\/[a-z_]+\.js$/, `${name} imports ${from}`);
        }
    }
});

test("the kit knows where the capitals of the engine's fonts sit", () => {
    const theme = fs.readFileSync(path.join(KIT, "theme.ts"), "utf8");
    const table = new Map(
        [...theme.matchAll(/\[(\d+), \{ top: (\d+), h: (\d+) \}\]/g)].map((m) => [
            Number(m[1]),
            `${m[2]},${m[3]}`,
        ]),
    );
    const fonts = path.join(SDK, "..", "..", "src", "fonts");
    const lines = new Set();
    for (const name of fs.readdirSync(fonts).filter((file) => file.endsWith(".bdf"))) {
        const bdf = fs.readFileSync(path.join(fonts, name), "utf8").replace(/\r/g, "");
        const line = Number(/^FONTBOUNDINGBOX \d+ (\d+)/m.exec(bdf)[1]);
        const ascent = Number(/^FONT_ASCENT (\d+)/m.exec(bdf)[1]);
        const glyph = /^ENCODING 72\n[^]*?^ENDCHAR/m.exec(bdf)[0];
        const [, tall, base] = /^BBX \d+ (\d+) -?\d+ (-?\d+)/m.exec(glyph).map(Number);
        const rows = glyph.split("BITMAP\n")[1].split("\n").slice(0, tall);
        const lit = rows.flatMap((row, at) => (parseInt(row, 16) ? [at] : []));
        const top = ascent - base - tall + lit[0];
        assert.equal(table.get(line), `${top},${lit.at(-1) - lit[0] + 1}`, name);
        lines.add(line);
    }
    assert.deepEqual([...table.keys()].sort(), [...lines].sort());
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

test("a new project that imports the kit type-checks", (t) => {
    assert.deepEqual(typeErrors(project(t, GAME)), []);
});

test("the kit type-checks under the settings tsc --init suggests", (t) => {
    const dir = project(t, GAME);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ ...pkg, type: "module" }));
    const options = {
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        verbatimModuleSyntax: true,
    };
    assert.deepEqual(typeErrors(dir, options), []);
});

for (const linked of [false, true]) {
    test(`dithrkit build bundles the kit from ${linked ? "a linked" : "an installed"} SDK`, (t) => {
        const dir = project(t, GAME, { linked });
        assert.equal(buildSync(dir, { quiet: true }), true);
        const bundle = fs.readFileSync(path.join(dir, "dist", "main.js"), "utf8");
        assert.match(bundle, /function drawButton\(/);
        assert.match(bundle, /function slider\(/);
        // What the game doesn't use is left out
        assert.doesNotMatch(bundle, /function textField\(/);
    });
}

/** The TypeScript blocks of the guide to the kit, docs/uikit.md. */
function guideBlocks() {
    const guide = fs.readFileSync(path.join(SDK, "..", "..", "docs", "uikit.md"), "utf8");
    return [...guide.matchAll(/```ts\r?\n([^]*?)```/g)].map((m) => m[1]);
}

test("the pause menu of the guide is a game that type-checks, passes lint and builds", async (t) => {
    const menu = guideBlocks().find((block) => block.includes("uikit.popup("));
    const dir = project(t, menu);
    assert.deepEqual(typeErrors(dir), []);
    const eslint = new ESLint({ cwd: SDK, overrideConfigFile: true, overrideConfig: config.ts });
    const [result] = await eslint.lintText(menu, { filePath: path.join(SDK, "src", "main.ts") });
    assert.deepEqual(
        result.messages.map((m) => `${m.line}: ${m.message}`),
        [],
    );
    assert.equal(buildSync(dir, { quiet: true }), true);
});

test("the other code in the guide type-checks", (t) => {
    const parts = guideBlocks().filter((block) => !block.includes("import "));
    assert.ok(parts.length >= 4);
    const game = parts.map((block) => `{\n${block}\n}`).join("\n");
    const start = "function start(): void {}\n";
    const main = `import * as uikit from '@dithrkit/sdk/uikit';\n${start}${game}\n`;
    assert.deepEqual(typeErrors(project(t, main)), []);
});

test("the guide names only what the kit exports", () => {
    const guide = fs.readFileSync(path.join(SDK, "..", "..", "docs", "uikit.md"), "utf8");
    const kit = kitFiles()
        .map((name) => fs.readFileSync(path.join(KIT, name), "utf8"))
        .join("\n");
    const named = [
        ...guide.matchAll(/\buikit\.([a-zA-Z]+)\b(?!\.ts)/g),
        ...guide.matchAll(/^\| `([a-zA-Z]+)\(/gm),
    ].map((m) => m[1]);
    assert.ok(named.length > 20);
    for (const name of new Set(named)) {
        if (["png", "md"].includes(name)) continue;
        assert.match(kit, new RegExp(`export (?:function|const) ${name}\\b`), name);
    }
});
