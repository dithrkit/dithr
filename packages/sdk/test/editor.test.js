"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { devRuntimeArgs, editorBundle } = require("../lib/editor.js");

test("dithrkit dev starts dithr-dev with the editor on the project", () => {
    assert.deepEqual(devRuntimeArgs("/game/cart.json", "/sdk/editor"), [
        "--editor",
        "/sdk/editor",
        "/game/cart.json",
    ]);
});

test("editorBundle uses the packed bundle when there are no sources", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-editor-"));

    try {
        const bundle = path.join(dir, "editor");
        const none = path.join(dir, "no-sources");

        assert.equal(editorBundle(bundle, none), undefined);
        fs.mkdirSync(bundle);
        fs.writeFileSync(path.join(bundle, "main.js"), "");
        assert.equal(editorBundle(bundle, none), bundle);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("editorBundle bundles the editor's sources in a checkout", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-editor-"));

    try {
        const bundle = path.join(dir, "editor");
        const sources = path.resolve(__dirname, "..", "..", "editor");

        assert.equal(editorBundle(bundle, sources), bundle);
        assert.ok(fs.statSync(path.join(bundle, "main.js")).size > 0);
        assert.ok(fs.existsSync(path.join(bundle, "cart.json")));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
