"use strict";

// The keys of cart.json that dithr knows: the schema, what the engine and the
// docs say of them, and the warnings of the others.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { KEYS, cartKeysText } = require("../scripts/build-cart-keys.js");
const { exportedCartJson } = require("../lib/cart-files.js");
const { cartKeys, distance, strangeKeys } = require("../lib/cart-keys.js");
const { exportProject } = require("../lib/export-project.js");
const { CART_SCHEMA } = require("../lib/scaffold.js");
const SCHEMA = require("../schema/cart.schema.json");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

// Line ends may be changed by git on Windows
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

function project(t, cart, main = "(globalThis as any).answer = 42;\n") {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cart-keys-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify(cart));
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "src", "main.ts"), main);
    return dir;
}

/** The schema's keys that dithr reads by their current names, as paths. */
function currentPaths() {
    const paths = [];
    for (const [name, spec] of Object.entries(SCHEMA.properties)) {
        if (spec.deprecated) continue;
        if (!spec.properties) {
            paths.push(name);
            continue;
        }
        for (const [inner, innerSpec] of Object.entries(spec.properties)) {
            if (!innerSpec.deprecated) paths.push(`${name}.${inner}`);
        }
    }
    return paths;
}

test("the editor knows the keys the schema has", async () => {
    assert.equal(
        read(KEYS),
        await cartKeysText(),
        "cart_keys.ts is not up to date: run node packages/sdk/scripts/build-cart-keys.js",
    );
});

test("the schema has every key the engine reads", () => {
    const source = read(path.join(ROOT, "src", "cart.c"));
    const read_ = [...source.matchAll(/\(\s*ctx,\s*\w+,\s*"([^"]+)"/g)].map((match) => match[1]);
    // Not keys of cart.json: the length of an array, and the save file's members
    const known = new Set(Object.values(cartKeys().keys).flat());
    const missing = read_.filter(
        (key) => !["length", "kv", "dslots"].includes(key) && !known.has(key),
    );
    assert.ok(read_.length > 30, `found ${read_.length} keys in cart.c`);
    assert.deepEqual(missing, []);
});

test("the docs' field reference has each key the schema has, and no other", () => {
    const docs = read(path.join(ROOT, "docs", "cart-format.md"));
    const table = docs.slice(docs.indexOf("### Field reference"), docs.indexOf("### Old names"));
    const fields = [...table.matchAll(/^\| `([^`]+)`/gm)].map((match) => match[1]);
    assert.deepEqual([...fields].sort(), currentPaths().sort());
});

test("the schema says what each key is", () => {
    for (const [name, spec] of Object.entries(SCHEMA.properties)) {
        assert.ok(spec.description, `${name} has no description`);
        for (const [inner, innerSpec] of Object.entries(spec.properties ?? {})) {
            assert.ok(innerSpec.description, `${name}.${inner} has no description`);
        }
    }
});

test("the examples and the editor's own cart.json have no key dithr doesn't know", () => {
    const carts = fs
        .readdirSync(path.join(ROOT, "examples"))
        .map((name) => path.join(ROOT, "examples", name, "cart.json"))
        .filter((file) => fs.existsSync(file));
    carts.push(path.join(ROOT, "packages", "editor", "cart.json"));
    assert.ok(carts.length > 3);
    for (const file of carts) {
        assert.deepEqual(strangeKeys(JSON.parse(read(file))), [], file);
    }
});

test("distance counts changed, added, taken out and swapped letters", () => {
    assert.equal(distance("fps", "fps"), 0);
    assert.equal(distance("fps", "fsp"), 1);
    assert.equal(distance("width", "widht"), 1);
    assert.equal(distance("sheet", "shet"), 1);
    assert.equal(distance("tileW", "tileWW"), 1);
    assert.equal(distance("ups", "fps"), 1);
    assert.equal(distance("", "abc"), 3);
});

test("a key dithr knows, or an old name, is no strange key", () => {
    const cart = {
        $schema: CART_SCHEMA,
        title: "Moth",
        display: { width: 320, scaleMode: "integer" },
        timing: { fps: 60 },
        input: { mappings: { jump: ["KEY_Z"], Whatever: [] }, default_mappings: {} },
        audio: { channels: 4 },
        sprites: { sheetW: 128 },
        cartFormat: 3,
    };
    assert.deepEqual(strangeKeys(cart), []);
});

test("a key dithr doesn't know is named with the one it was likely meant to be", () => {
    const cart = {
        fps: 30,
        Title: "Moth",
        sheet: "x.png",
        display: { widht: 3, scalemode: "x", scale_mode: "x", scael: 2, frobnicate: 1 },
        timing: { fsp: 1, FPS: 2 },
        audio: { enable: false, chanels: 2 },
        input: { mapping: {} },
    };
    assert.deepEqual(
        strangeKeys(cart).map(({ path: at, text }) => [at.join("."), text]),
        [
            ["fps", "fps is not a setting dithr knows: is it timing.fps?"],
            ["Title", "Title is not a setting dithr knows: is it title?"],
            ["sheet", "sheet is not a setting dithr knows: is it sprites.sheet?"],
            ["display.widht", "display.widht is not a setting dithr knows: is it display.width?"],
            [
                "display.scalemode",
                "display.scalemode is not a setting dithr knows: is it display.scaleMode?",
            ],
            [
                "display.scale_mode",
                "display.scale_mode is not a setting dithr knows: is it display.scaleMode?",
            ],
            // Not the key that does nothing now
            ["display.scael", "display.scael is not a setting dithr knows, and does nothing"],
            [
                "display.frobnicate",
                "display.frobnicate is not a setting dithr knows, and does nothing",
            ],
            ["timing.fsp", "timing.fsp is not a setting dithr knows: is it timing.fps?"],
            ["timing.FPS", "timing.FPS is not a setting dithr knows: is it timing.fps?"],
            ["audio.enable", "audio.enable is not a setting dithr knows: is it audio.enabled?"],
            // Not the old name
            ["audio.chanels", "audio.chanels is not a setting dithr knows, and does nothing"],
            ["input.mapping", "input.mapping is not a setting dithr knows: is it input.mappings?"],
        ],
    );
});

test("a key dithr no longer reads is said to do nothing", () => {
    const cart = {
        buildCommand: "make",
        display: { scale: 3, pauseKey: "KEY_P" },
        audio: { frequency: 44100, bufferSize: 512 },
    };
    assert.deepEqual(
        strangeKeys(cart).map(({ text }) => text),
        [
            "buildCommand does nothing now: dithr no longer reads it",
            "display.scale does nothing now: dithr no longer reads it",
            "display.pauseKey does nothing now: dithr no longer reads it",
            "audio.frequency does nothing now: dithr no longer reads it",
            "audio.bufferSize does nothing now: dithr no longer reads it",
        ],
    );
});

test("a section that is not an object, and the buttons' names, are not looked at", () => {
    assert.deepEqual(
        strangeKeys({ display: 3, timing: null, web: ["x"], input: { mappings: { fsp: [] } } }),
        [],
    );
    const proto = JSON.parse('{"__proto__": {"x": 1}, "display": {"__proto__": 1}}');
    assert.deepEqual(
        strangeKeys(proto).map(({ text }) => text),
        [
            "__proto__ is not a setting dithr knows, and does nothing",
            "display.__proto__ is not a setting dithr knows, and does nothing",
        ],
    );
});

test("an exported cart leaves $schema out", (t) => {
    const dir = project(t, { $schema: CART_SCHEMA, title: "Moth", code: "dist/main.js" });
    assert.equal(JSON.parse(exportedCartJson(dir)).$schema, undefined);
});

test("exportProject warns of the keys dithr doesn't know, and exports", (t) => {
    const dir = project(t, { title: "Moth", code: "dist/main.js", timing: { fsp: 30 } });
    const warnings = [];
    exportProject(dir, { targets: ["cart"], warn: (line) => warnings.push(line) });
    assert.deepEqual(warnings, [
        "Warning: cart.json: timing.fsp is not a setting dithr knows: is it timing.fps?",
    ]);
    assert.ok(fs.existsSync(path.join(dir, "build", "moth.dithr")));
});

for (const command of [["build"], ["export", "--cart"], ["run"]]) {
    test(`${command[0]} warns of the keys dithr doesn't know`, (t) => {
        // A build that fails stops run before it opens a window
        const main = command[0] === "run" ? "let = ;\n" : undefined;
        const dir = project(t, { title: "Moth", code: "dist/main.js", fps: 30 }, main);
        const result = spawnSync(process.execPath, [cli, ...command], {
            cwd: dir,
            encoding: "utf-8",
            timeout: 60000,
        });
        assert.match(
            result.stderr,
            /Warning: cart\.json: fps is not a setting dithr knows: is it timing\.fps\?/,
        );
        if (command[0] !== "run") assert.equal(result.status, 0, result.stdout + result.stderr);
    });
}

/** The editor's cart_format.ts, bundled as dithrkit's own build would. */
function editorCartFormat() {
    const esbuild = require("esbuild");
    const entry = path.join(ROOT, "packages", "editor", "src", "cart_format.ts");
    const [out] = esbuild.buildSync({
        entryPoints: [entry],
        bundle: true,
        format: "cjs",
        write: false,
    }).outputFiles;
    const module_ = { exports: {} };
    new Function("module", "exports", out.text)(module_, module_.exports);
    return module_.exports;
}

test("the editor's PROBLEMS page says what dithrkit says", () => {
    const editor = editorCartFormat();
    const { keys, old } = cartKeys();
    // Each key there is, misspelt in each way, in its own part and in each other part
    const carts = [];
    for (const [part, names] of Object.entries(keys)) {
        for (const name of names) {
            const ways = [
                name,
                name.toUpperCase(),
                name.slice(1),
                `${name}x`,
                name.replace(/(.)(.)$/, "$2$1"),
            ];
            for (const into of Object.keys(keys)) {
                const inside = Object.fromEntries(ways.map((way) => [way, 1]));
                carts.push(into ? { [into]: inside } : inside);
            }
            carts.push({ [part || "x"]: { [name]: 1 } });
        }
    }
    carts.push({ input: { mappings: { fps: [] } } }, { audio: 1, web: null, display: [1] });
    let said = 0;
    for (const cart of carts) {
        const expected = strangeKeys(cart);
        said += expected.length;
        assert.deepEqual(editor.strangeKeys(JSON.stringify(cart)), expected, JSON.stringify(cart));
    }
    assert.ok(said > 1000, `${said} warnings compared`);
    // Its renames are the schema's old names
    assert.deepEqual(
        editor.OLD_NAMES.map(({ section, was }) => `${section}.${was}`).sort(),
        [...old].sort(),
    );
});

test("a key in the wrong section is offered where it is, before a near one here", () => {
    const hints = (cart) => strangeKeys(cart).map(({ text }) => text.replace(/^.* knows/, ""));
    assert.deepEqual(hints({ tileW: 16, tile_w: 8, Fps: 30, scalemode: "x", windowwidth: 960 }), [
        ": is it sprites.tileW?",
        ": is it sprites.tileW?",
        ": is it timing.fps?",
        ": is it display.scaleMode?",
        ": is it display.windowWidth?",
    ]);
    assert.deepEqual(hints({ sprites: { title: "x", shell: "x" }, web: { sheet: "x" } }), [
        ": is it title?",
        ": is it web.shell?",
        ": is it sprites.sheet?",
    ]);
    // Never sealed, which stops the editor, nor a section's name from inside another
    assert.deepEqual(hints({ scale: 3, selaed: true, timing: { Display: 1 } }), [
        ", and does nothing",
        ", and does nothing",
        ", and does nothing",
    ]);
});

/** The schema as an editor such as VS Code checks with it, when the SDK's tools bring a checker. */
function schemaCheck(t) {
    let Ajv;
    try {
        Ajv = require("ajv");
    } catch {
        t.skip("no ajv");
        return null;
    }
    return new Ajv({ allErrors: true }).compile(SCHEMA);
}

test("the schema takes the examples' cart.json and what dithr takes", (t) => {
    const valid = schemaCheck(t);
    if (!valid) return;
    for (const name of fs.readdirSync(path.join(ROOT, "examples"))) {
        const file = path.join(ROOT, "examples", name, "cart.json");
        if (fs.existsSync(file))
            assert.ok(valid(JSON.parse(read(file))), `${file}: ${JSON.stringify(valid.errors)}`);
    }
    for (const cart of [
        { label: "Art.PNG" },
        { label: "" },
        { label: null },
        { web: { icon: "icon.png", toolbar: "auto" } },
        { web: { icon: null } },
        { display: { width: 640, height: 480 } },
        { display: { width: 480, height: 640 } },
        { display: { height: 640 } },
        { $schema: CART_SCHEMA, input: { mappings: { jump: ["KEY_Z", "PAD_A"] } } },
    ]) {
        assert.ok(valid(cart), `${JSON.stringify(cart)}: ${JSON.stringify(valid.errors)}`);
    }
});

test("the schema marks what dithr refuses or doesn't read", (t) => {
    const valid = schemaCheck(t);
    if (!valid) return;
    for (const cart of [
        { display: { width: 640, height: 640 } },
        { display: { width: 600, height: 500 } },
        { display: { width: 32 } },
        { label: "art.jpg" },
        { web: { icon: "icon.svg" } },
        { timing: { fsp: 30 } },
        { input: { mappings: { jump: ["SPACE"] } } },
    ]) {
        assert.ok(!valid(cart), JSON.stringify(cart));
    }
});

test("the fixed project of each cart format has only keys dithr knows, and the schema takes it", (t) => {
    const { readCartJson } = require("../lib/cart-files.js");
    const valid = schemaCheck(t);
    const dirs = fs
        .readdirSync(path.join(ROOT, "tests", "carts"))
        .filter((name) => name.startsWith("format-"));
    assert.ok(dirs.length >= 3);
    for (const dir of dirs) {
        const cart = readCartJson(path.join(ROOT, "tests", "carts", dir));
        assert.equal(cart.cartFormat, Number(dir.slice("format-".length)), dir);
        assert.deepEqual(strangeKeys(cart), [], dir);
        if (valid) assert.ok(valid(cart), `${dir}: ${JSON.stringify(valid.errors)}`);
    }
});
