"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { runtimeFiles, isRuntimeFile } = require("../lib/cart-files.js");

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

test("runtimeFiles keeps runtime files and drops source and tooling", (t) => {
    const { dir } = makeCart(
        t,
        { code: "dist/main.js" },
        {
            "dist/main.js": "game",
            "src/main.ts": "source",
            "assets/sfx/jump.wav": "sound",
            "assets/sprites/sheet.png": "image",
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
        "assets/sfx/jump.wav",
        "assets/sprites/sheet.png",
        "cart.json",
        "dist/main.js",
        "map.json",
        "save.txt",
    ]);
});

test("runtimeFiles includes files referenced from cart.json outside assets/", (t) => {
    const { dir } = makeCart(
        t,
        {
            code: "main.js",
            sprites: { sheet: "gfx/sheet.png", flags: "gfx/flags.hex" },
            sfx: ["sounds/jump.wav"],
            music: ["sounds/theme.ogg"],
            maps: ["levels/one.tmx"],
            web: { shell: "web/shell.html" },
            title: "main.js-like title",
        },
        {
            "main.js": "game",
            "gfx/sheet.png": "image",
            "gfx/flags.hex": "00",
            "sounds/jump.wav": "sound",
            "sounds/theme.ogg": "music",
            "levels/one.tmx": "<map/>",
            "web/shell.html": "<html>",
        },
    );

    assert.deepEqual(runtimeFiles(dir), [
        "cart.json",
        "gfx/flags.hex",
        "gfx/sheet.png",
        "levels/one.tmx",
        "main.js",
        "sounds/jump.wav",
        "sounds/theme.ogg",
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
