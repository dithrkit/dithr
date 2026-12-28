"use strict";

// The small game in the guide docs/localization.md is there to be copied: it
// type-checks, passes lint, builds, and speaks the player's language.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { transformSync } = require("esbuild");
const { ESLint } = require("eslint");
const config = require("../configs/eslint.config.js");
const { buildSync } = require("../lib/build-helper.js");
const { scaffoldProject } = require("../lib/scaffold.js");

const SDK = path.resolve(__dirname, "..");
const GUIDE = path.join(SDK, "..", "..", "docs", "localization.md");
const EXAMPLES = path.join(SDK, "..", "..", "examples");

/** The files of the guide's game: each begins with a comment that names it. */
function guideFiles() {
    const guide = fs.readFileSync(GUIDE, "utf8").replaceAll("\r\n", "\n");
    return [...guide.matchAll(/```ts\n\/\/ (src\/\S+)\n([^]*?)```/g)].map((m) => [m[1], m[2]]);
}

/** A new project with those files, and with `changed` in place of some. */
function project(t, changed = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-localization-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src", "text"), { recursive: true });
    scaffoldProject({ dir, name: "Bell", safeName: "bell", template: "blank" });
    const installed = path.join(dir, "node_modules", "@dithrkit", "sdk");
    for (const part of ["package.json", "configs", "types"]) {
        fs.cpSync(path.join(SDK, part), path.join(installed, part), { recursive: true });
    }
    for (const [name, text] of Object.entries({
        ...Object.fromEntries(guideFiles()),
        ...changed,
    })) {
        fs.writeFileSync(path.join(dir, name), text);
    }
    return dir;
}

function typeErrors(dir) {
    const file = path.join(dir, "tsconfig.json");
    const parsed = ts.getParsedCommandLineOfConfigFile(file, {}, ts.sys);
    const program = ts.createProgram(parsed.fileNames, parsed.options);
    return ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

/** Start the built game with a system set to `locales`, and give what it prints. */
function start(bundle, locales, saved = new Map()) {
    const pressed = new Set();
    let printed = [];
    const world = vm.createContext({
        cart: { load: (name) => saved.get(name), save: (name, value) => saved.set(name, value) },
        gfx: { cls: () => {}, textWidth: () => 10, print: (line) => printed.push(line) },
        key: { L: "L", SPACE: "Space", btnp: (code) => pressed.has(code) },
        math: { flr: Math.floor },
        sys: { locales: () => locales, width: () => 320 },
    });
    vm.runInContext(bundle, world);
    vm.runInContext("_init()", world);
    return (...keys) => {
        printed = [];
        keys.forEach((code) => pressed.add(code));
        vm.runInContext("_update(0); _draw()", world);
        pressed.clear();
        return printed;
    };
}

test("the guide's game type-checks and passes lint", async (t) => {
    const files = guideFiles();
    assert.deepEqual(
        files.map(([name]) => name),
        ["src/text/en.ts", "src/text/fr.ts", "src/lang.ts", "src/main.ts"],
    );
    assert.deepEqual(typeErrors(project(t)), []);
    const eslint = new ESLint({ cwd: SDK, overrideConfigFile: true, overrideConfig: config.ts });
    for (const [name, text] of files) {
        const [result] = await eslint.lintText(text, { filePath: path.join(SDK, name) });
        assert.deepEqual(
            result.messages.map((m) => `${name}:${m.line}: ${m.message}`),
            [],
        );
    }
});

test("a text that a language lacks is a type error, as the guide says", (t) => {
    const [, french] = guideFiles().find(([name]) => name === "src/text/fr.ts");
    const lacking = french.replace(/^ {4}title: .*\n/m, "");
    assert.notEqual(lacking, french);
    assert.match(typeErrors(project(t, { "src/text/fr.ts": lacking })).join("\n"), /'title'/);
});

test("the guide's game speaks the player's language, and keeps the one chosen", (t) => {
    const dir = project(t);
    assert.equal(buildSync(dir, { quiet: true }), true);
    // Run as a script: its functions are global then, without the list of exports at the end
    const bundle = fs
        .readFileSync(path.join(dir, "dist", "main.js"), "utf8")
        .replace(/^export \{[^}]*\};?/m, "");

    assert.equal(start(bundle, ["fr-CA", "en-US"])()[0], "La cloche perdue");
    // The first that the game has, and English without one
    assert.equal(start(bundle, ["de-DE", "fr"])()[0], "La cloche perdue");
    assert.equal(start(bundle, ["de-DE"])()[0], "The Lost Bell");
    assert.equal(start(bundle, [])()[0], "The Lost Bell");

    const saved = new Map();
    const play = start(bundle, ["en-US"], saved);
    assert.equal(play("Space")[2], "1 coin");
    assert.equal(saved.size, 0);
    assert.equal(play("L")[2], "1 pièce");
    assert.equal(start(bundle, ["en-US"], saved)()[0], "La cloche perdue");
    assert.equal(play("L")[0], "The Lost Bell");
});

test("Gravebell has every text that its maps name, and no other", () => {
    const dir = path.join(EXAMPLES, "gravebell");
    const code = fs.readFileSync(path.join(dir, "src", "text", "en.ts"), "utf8");
    const world = { module: { exports: {} } };
    vm.runInNewContext(transformSync(code, { loader: "ts", format: "cjs" }).code, world);
    const { en } = world.module.exports;

    const onMaps = { things: new Set(), plates: new Set(), villagers: new Set() };
    const kinds = { name: "plates", talk: "villagers" };
    const { maps } = JSON.parse(fs.readFileSync(path.join(dir, "cart.json"), "utf8"));
    for (const file of maps) {
        const { layers } = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        for (const { type, props = {} } of layers.flatMap((layer) => layer.objects ?? [])) {
            // The briar's "tower" is not a text: it is how the game finds it
            if (type === "web") continue;
            for (const name of [props.text, props.shut]) {
                if (name) onMaps[kinds[type] ?? "things"].add(name);
            }
        }
    }
    for (const [kind, names] of Object.entries(onMaps)) {
        assert.deepEqual([...names].sort(), Object.keys(en[kind]).sort(), kind);
    }
});

test("the fonts of the examples have every letter of their texts", () => {
    const games = fs
        .readdirSync(EXAMPLES)
        .filter((name) => fs.existsSync(path.join(EXAMPLES, name, "src", "text")));
    assert.ok(games.includes("lamplighter"));
    for (const game of games) {
        const dir = path.join(EXAMPLES, game);
        const { fonts } = JSON.parse(fs.readFileSync(path.join(dir, "cart.json"), "utf8"));
        assert.ok(fonts.length > 0, `${game} has a font of its own`);
        for (const file of fs.readdirSync(path.join(dir, "src", "text"))) {
            const code = fs.readFileSync(path.join(dir, "src", "text", file), "utf8");
            const used = new Set(code.replace(/^\s*\/\/.*$/gm, "").match(/[^\x00-\x7f]/gu));
            for (const font of fonts) {
                const { letters } = JSON.parse(fs.readFileSync(path.join(dir, font), "utf8"));
                const missing = [...used].filter((letter) => !Object.hasOwn(letters, letter));
                assert.deepEqual(missing, [], `${game}: ${font} for ${file}`);
            }
        }
    }
});
