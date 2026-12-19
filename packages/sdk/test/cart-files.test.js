"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const {
    CART_FORMAT,
    exportedCartJson,
    runtimeFiles,
    isRuntimeFile,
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
    assert.equal(CART_FORMAT, 1);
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
});

test("exportedCartJson writes the format a cart.json already gives over", (t) => {
    const { dir } = makeCart(t, { code: "main.js", cartFormat: 7 }, { "main.js": "game" });

    assert.equal(JSON.parse(exportedCartJson(dir)).cartFormat, CART_FORMAT);
    fs.writeFileSync(path.join(dir, "cart.json"), "[1]");
    assert.throws(() => exportedCartJson(dir), /must hold an object/);
});
