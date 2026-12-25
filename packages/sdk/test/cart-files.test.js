"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
    CART_FORMAT,
    checkFormat,
    checkScreen,
    exportedCartJson,
    runtimeFiles,
    isRuntimeFile,
    readCartJson,
} = require("../lib/cart-files.js");
const { cartFileList } = require("../lib/cart-writer.js");

function makeCart(t, cart, files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cart-files-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "cart");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify(cart));
    for (const [relPath, contents] of Object.entries(files)) {
        const fullPath = path.join(dir, relPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, contents);
    }
    return { root, dir };
}

test("runtimeFiles keeps runtime files and drops source, tooling and strays", (t) => {
    const { dir } = makeCart(
        t,
        { code: "dist/main.js", sprites: "sprites.hex" },
        {
            "dist/main.js": "game",
            "src/main.ts": "source",
            "sprites.hex": "00",
            "credentials.json": '{"token":"x"}',
            "notes.txt": "private",
            "extra.png": "image",
            "assets/sound/sfx.json": "{}",
            "assets/sprites/sheet.png": "image",
            "assets/.hidden": "dot file",
            "assets/.git/config": "dot folder",
            "node_modules/pkg/index.js": "dependency",
            "build/web/index.html": "generated",
            "map.json": "{}",
            "save.txt": "data",
            "README.md": "docs",
            "run.log": "log",
            "package.json": "{}",
            "package-lock.json": "{}",
            "tsconfig.json": "{}",
            "eslint.config.js": "config",
            ".editorconfig": "tooling",
            ".prettierrc": "{}",
        },
    );

    assert.deepEqual(runtimeFiles(dir), [
        "assets/sound/sfx.json",
        "assets/sprites/sheet.png",
        "cart.json",
        "dist/main.js",
        "sprites.hex",
    ]);
});

test("runtimeFiles includes files referenced from cart.json outside assets/", (t) => {
    const { dir } = makeCart(
        t,
        {
            code: "main.js",
            sprites: { sheet: "gfx/sheet.png", flags: "gfx/flags.hex" },
            audio: { sfx: "sounds/sfx.json", music: "sounds/music.json" },
            maps: ["levels/one.json"],
            fonts: ["fonts/talk.json"],
            web: { shell: "web/shell.html" },
            title: "main.js-like title",
        },
        {
            "main.js": "game",
            "gfx/sheet.png": "image",
            "gfx/flags.hex": "00",
            "sounds/sfx.json": "{}",
            "sounds/music.json": "{}",
            "levels/one.json": "{}",
            "fonts/talk.json": "{}",
            "fonts/unused.json": "{}",
            "web/shell.html": "<html>",
        },
    );

    assert.deepEqual(runtimeFiles(dir), [
        "cart.json",
        "fonts/talk.json",
        "gfx/flags.hex",
        "gfx/sheet.png",
        "levels/one.json",
        "main.js",
        "sounds/music.json",
        "sounds/sfx.json",
    ]);
});

test("runtimeFiles does not take $schema for a file of the game's", (t) => {
    const { dir } = makeCart(
        t,
        { $schema: "./tools/cart.schema.json", code: "main.js" },
        { "main.js": "game", "tools/cart.schema.json": "{}" },
    );
    assert.deepEqual(runtimeFiles(dir), ["cart.json", "main.js"]);
});

test("runtimeFiles ignores references outside the cart and symlinks", (t) => {
    const { root, dir } = makeCart(
        t,
        { code: "main.js", sprites: { sheet: "../secret.png" } },
        { "main.js": "game" },
    );
    fs.writeFileSync(path.join(root, "secret.png"), "outside");
    fs.mkdirSync(path.join(dir, "assets"));
    try {
        fs.symlinkSync(path.join(root, "secret.png"), path.join(dir, "assets", "link.png"));
    } catch {
        // Symlinks may need extra privileges on Windows
    }

    assert.deepEqual(runtimeFiles(dir), ["cart.json", "main.js"]);
});

test("runtimeFiles rejects a missing or escaping code entry", (t) => {
    const missing = makeCart(t, { code: "dist/main.js" }, {});
    assert.throws(() => runtimeFiles(missing.dir), /missing or outside the cart: dist\/main.js/);

    const escaping = makeCart(t, { code: "../main.js" }, {});
    fs.writeFileSync(path.join(escaping.root, "main.js"), "outside");
    assert.throws(() => runtimeFiles(escaping.dir), /outside the cart/);

    const none = makeCart(t, {}, {});
    assert.throws(() => runtimeFiles(none.dir), /non-empty code entry point/);
});

test("isRuntimeFile allows runtime files and refuses everything else", (t) => {
    const { dir } = makeCart(
        t,
        { code: "dist/main.js" },
        {
            "dist/main.js": "game",
            "assets/sheet.png": "image",
            ".env": "SECRET=1",
            "src/main.ts": "source",
            "node_modules/pkg/index.js": "dependency",
        },
    );

    assert.ok(isRuntimeFile(dir, "dist/main.js"));
    assert.ok(isRuntimeFile(dir, "assets/sheet.png"));
    assert.ok(isRuntimeFile(dir, "cart.json"));
    assert.ok(!isRuntimeFile(dir, ".env"));
    assert.ok(!isRuntimeFile(dir, "src/main.ts"));
    assert.ok(!isRuntimeFile(dir, "node_modules/pkg/index.js"));
    assert.ok(!isRuntimeFile(dir, "../cart/.env"));
});

test("isRuntimeFile refuses everything when cart.json is unreadable", (t) => {
    const { dir } = makeCart(t, { code: "dist/main.js" }, { "dist/main.js": "game" });
    fs.writeFileSync(path.join(dir, "cart.json"), "{ not json");

    assert.ok(!isRuntimeFile(dir, "dist/main.js"));
});

test("runtimeFiles does not take editor settings for file references", (t) => {
    const { dir } = makeCart(
        t,
        { code: "main.js", editor: { note: "notes.md" } },
        { "main.js": "game", "notes.md": "notes" },
    );

    assert.deepEqual(runtimeFiles(dir), ["cart.json", "main.js"]);
});

test("checkFormat takes the formats the engine runs, and readCartJson checks it", (t) => {
    for (const cart of [{}, { cartFormat: 0 }, { cartFormat: 1 }, { cartFormat: CART_FORMAT }]) {
        assert.doesNotThrow(() => checkFormat(cart), JSON.stringify(cart));
    }
    assert.throws(
        () => checkFormat({ cartFormat: CART_FORMAT + 1 }),
        (error) =>
            error.code === "CART_FORMAT" &&
            /made by a newer dithr/.test(error.message) &&
            /npm install --save-dev @dithrkit\/sdk@latest/.test(error.message),
    );
    // As the engine: anything but a whole number of 0 or more is refused, null too
    for (const cartFormat of [-1, 1.5, "1", null, true, [1]]) {
        assert.throws(
            () => checkFormat({ cartFormat }),
            (error) =>
                error.code === "CART_FORMAT" && /whole number of 0 or more/.test(error.message),
            JSON.stringify(cartFormat),
        );
    }
    // JSON gives 1e400 as Infinity, which is said as it is
    assert.throws(() => checkFormat({ cartFormat: Infinity }), /not Infinity\./);
    const { dir } = makeCart(t, { code: "main.js", cartFormat: CART_FORMAT + 1 }, {});
    assert.throws(() => readCartJson(dir), /made by a newer dithr/);
});

test("CART_FORMAT is the engine's CONSOLE_CART_FORMAT, and the editor's", () => {
    const defs = fs.readFileSync(
        path.join(__dirname, "..", "..", "..", "src", "console_defs.h"),
        "utf-8",
    );
    assert.equal(Number(/#define CONSOLE_CART_FORMAT (\d+)/.exec(defs)[1]), CART_FORMAT);
    const editor = fs.readFileSync(
        path.join(__dirname, "..", "..", "editor", "src", "cart_format.ts"),
        "utf-8",
    );
    assert.equal(Number(/export const CART_FORMAT = (\d+);/.exec(editor)[1]), CART_FORMAT);
});

test("checkScreen takes 64x64 to 640x480, either way up", () => {
    const screen = (width, height) => () => checkScreen({ display: { width, height } });

    for (const cart of [
        {},
        null,
        { display: {} },
        { display: { width: null } },
        // No number at all, and nothing that makes one
        { display: { width: { valueOf: 1, toString: 1 } } },
    ]) {
        assert.doesNotThrow(() => checkScreen(cart));
    }
    for (const [width, height] of [
        [640, 480],
        [480, 640],
        [360, 640],
        [64, 64],
        [640.9, 480],
        [undefined, 480],
    ]) {
        assert.doesNotThrow(screen(width, height), `${width}x${height}`);
    }
    for (const [width, height] of [
        [641, 480],
        [640, 481],
        [481, 640],
        [600, 600],
        [63, 200],
        [undefined, 641],
        ["wide", 180],
    ]) {
        assert.throws(screen(width, height), /64x64 to 640x480, either way up/);
    }
    assert.throws(screen(1280, 720), /asks for a 1280x720 screen/);
});

test("checkScreen has the engine's limits, and so has the editor", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const read = (...names) => fs.readFileSync(path.join(root, ...names), "utf-8");
    const engine = read("src", "console_defs.h");
    const defined = (name) => Number(engine.match(new RegExp(`#define ${name} +(\\d+)`))[1]);

    for (const file of [
        ["packages", "sdk", "lib", "cart-files.js"],
        ["packages", "editor", "src", "cart_form.ts"],
    ]) {
        const text = read(...file);
        const constant = (name) => Number(text.match(new RegExp(`const ${name} = (\\d+);`))[1]);
        assert.equal(constant("MIN_SIDE"), defined("CONSOLE_FB_MIN_SIDE"));
        assert.equal(constant("MAX_LONG"), defined("CONSOLE_FB_MAX_LONG"));
        assert.equal(constant("MAX_SHORT"), defined("CONSOLE_FB_MAX_SHORT"));
        const [, width, height] = text.match(/const SCREEN = \{ width: (\d+), height: (\d+) \};/);
        assert.equal(Number(width), defined("CONSOLE_FB_WIDTH"));
        assert.equal(Number(height), defined("CONSOLE_FB_HEIGHT"));
    }
    // The editor's form has the window's limits too
    const form = read("packages", "editor", "src", "cart_form.ts");
    const ofForm = (name) => Number(form.match(new RegExp(`const ${name} = (\\d+);`))[1]);
    assert.equal(ofForm("MAX_WINDOW"), defined("CONSOLE_MAX_WINDOW_SIZE"));
    assert.equal(ofForm("WINDOW_SCALE"), defined("CONSOLE_WINDOW_SCALE"));
});

test("the editor names bindings as the engine does", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const read = (...names) => fs.readFileSync(path.join(root, ...names), "utf-8");
    const engine = read("src", "input.c");
    const editor = read("packages", "editor", "src", "cart_buttons.ts");
    const quoted = (text) => [...text.matchAll(/["']([^"']*)["']/g)].map((found) => found[1]);
    const list = (name) => quoted(editor.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`))[1]);
    const number = (text, name) => Number(text.match(new RegExp(`${name} +=? *(\\d+)`))[1]);

    // Keys by their numbers: the engine's table has one that is no key first
    const keys = quoted(engine.match(/KEY_NAMES\[DTR_KEY_COUNT\] = \{([^}]*)\}/)[1]);
    assert.equal(keys[0], "NONE");
    assert.ok(keys.length > 80);
    assert.deepEqual(list("KEY_NAMES"), keys.slice(1));
    // Pad buttons by their numbers, which are the order of the enum, and every name the parser takes
    const header = read("src", "input.h");
    const buttons = [...header.matchAll(/DTR_PAD_([A-Z0-9]+)(?: = 0)?,\n/g)]
        .map((found) => found[1])
        .filter((name) => !name.startsWith("AXIS"));
    assert.equal(buttons.length, 17);
    assert.deepEqual(list("PAD_NAMES"), buttons);
    const named = (of) =>
        [...engine.matchAll(new RegExp(`\\[DTR_${of}_([A-Z0-9]+)\\] *= "([A-Z0-9]+)"`, "g"))].map(
            (found) => [found[1], found[2]],
        );
    assert.deepEqual(
        named("PAD"),
        buttons.map((name) => [name, name]),
    );
    // The four axes of the sticks, and the mouse's buttons
    const axes = [...engine.matchAll(/SDL_strcmp\(name, "([LR][XY])"\)/g)].map((found) => found[1]);
    assert.equal(axes.length, 4);
    assert.deepEqual(list("AXIS_NAMES"), axes);
    const mice = [...header.matchAll(/DTR_MOUSE_(LEFT|MIDDLE|RIGHT)(?: = 0)?,/g)].map(
        (found) => found[1],
    );
    assert.equal(mice.length, 3);
    assert.deepEqual(list("MOUSE_NAMES"), mice);
    assert.deepEqual(
        named("MOUSE"),
        mice.map((name) => [name, name]),
    );
    // How many there may be
    const cart = read("src", "cart.h");
    assert.equal(number(editor, "MAX_BUTTONS"), number(cart, "DTR_CART_MAX_INPUT_ACTIONS"));
    assert.equal(number(editor, "MAX_BINDINGS"), number(cart, "DTR_CART_MAX_INPUT_BINDINGS"));
    assert.equal(number(editor, "NAME_MAX") + 1, Number(cart.match(/char +action\[(\d+)\];/)[1]));
    assert.equal(
        number(editor, "MAX_FINGERS"),
        number(read("src", "touch.h"), "#define DTR_MAX_FINGERS"),
    );
});

test("exportedCartJson leaves out the editor section and adds cartFormat", (t) => {
    const { dir } = makeCart(
        t,
        { title: "Game", code: "main.js", editor: { indent: 4 }, web: { toolbar: false } },
        { "main.js": "game" },
    );

    const exported = exportedCartJson(dir);
    assert.deepEqual(JSON.parse(exported), {
        title: "Game",
        code: "main.js",
        web: { toolbar: false },
        cartFormat: CART_FORMAT,
        sealed: true,
    });
    // With its source, the cart can be unpacked and edited
    assert.equal(JSON.parse(exportedCartJson(dir, { source: true })).sealed, undefined);
    assert.equal(CART_FORMAT, 3);
    assert.ok(exported.endsWith("\n"));
});

test("the label's art is part of the project, not of the game", (t) => {
    const { dir } = makeCart(
        t,
        { code: "main.js", label: "art/label.png" },
        { "main.js": "game", "art/label.png": "picture" },
    );
    assert.deepEqual(cartFileList(dir), ["cart.json", "main.js"]);
    assert.deepEqual(cartFileList(dir, { source: true }), [
        "art/label.png",
        "cart.json",
        "main.js",
    ]);
    assert.equal(JSON.parse(exportedCartJson(dir)).label, undefined);
    // Also under assets/, all of which ships; but not a picture the game uses too
    fs.mkdirSync(path.join(dir, "assets"));
    for (const name of ["label.png", "other.png"]) {
        fs.writeFileSync(path.join(dir, "assets", name), "picture");
    }
    const cart = { code: "main.js", label: "./assets/label.png" };
    const write = (value) => fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify(value));
    write(cart);
    assert.deepEqual(cartFileList(dir), ["assets/other.png", "cart.json", "main.js"]);
    assert.ok(cartFileList(dir, { source: true }).includes("assets/label.png"));
    write({ ...cart, sprites: { sheet: "assets/label.png" } });
    assert.ok(cartFileList(dir).includes("assets/label.png"));
    write({ code: "main.js", label: "art/label.png" });
    assert.equal(JSON.parse(exportedCartJson(dir, { source: true })).label, "art/label.png");
    // The icon of the web export is the same, and a `web` with nothing left goes too
    const icon = { code: "main.js", web: { icon: "assets/label.png" } };
    write(icon);
    assert.deepEqual(cartFileList(dir), ["assets/other.png", "cart.json", "main.js"]);
    assert.ok(cartFileList(dir, { source: true }).includes("assets/label.png"));
    assert.equal(JSON.parse(exportedCartJson(dir)).web, undefined);
    assert.deepEqual(JSON.parse(exportedCartJson(dir, { source: true })).web, icon.web);
    write({ ...icon, web: { ...icon.web, toolbar: false } });
    assert.deepEqual(JSON.parse(exportedCartJson(dir)).web, { toolbar: false });
});

test("exportedCartJson writes the current format over an older one, and refuses a newer", (t) => {
    const { dir } = makeCart(t, { code: "main.js", cartFormat: 1 }, { "main.js": "game" });

    assert.equal(JSON.parse(exportedCartJson(dir)).cartFormat, CART_FORMAT);
    fs.writeFileSync(
        path.join(dir, "cart.json"),
        JSON.stringify({ code: "main.js", cartFormat: 7 }),
    );
    assert.throws(() => exportedCartJson(dir), /made by a newer dithr/);
    fs.writeFileSync(path.join(dir, "cart.json"), "[1]");
    assert.throws(() => exportedCartJson(dir), /must hold an object/);
});
