"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { bundleEditor } = require("../scripts/bundle-editor.js");

test("bundleEditor writes the editor and a cart.json that runs it", () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-editor-"));

    try {
        bundleEditor(outDir);

        const cart = JSON.parse(fs.readFileSync(path.join(outDir, "cart.json"), "utf8"));
        assert.equal(cart.code, "main.js");
        assert.equal(cart.display.width, 800);
        assert.equal(cart.display.height, 450);
        // The project's cart.json supplies the palette and assets
        assert.equal(cart.display.palette, undefined);
        assert.equal(cart.sprites, undefined);

        const code = fs.readFileSync(path.join(outDir, "main.js"), "utf8");
        assert.match(code, /function _init\(/);
        assert.match(code, /export \{/);
    } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
    }
});
