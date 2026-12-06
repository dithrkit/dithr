"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { stageWasmPackage } = require("./stage-wasm-package.js");

function makeBuild(t, files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-stage-wasm-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const buildDir = path.join(root, "build");
    fs.mkdirSync(buildDir);
    for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(path.join(buildDir, name), content);
    }
    return { buildDir, outDir: path.join(root, "bin") };
}

test("stageWasmPackage copies the runtime into the package bin folder", (t) => {
    const { buildDir, outDir } = makeBuild(t, { "dithr.js": "js", "dithr.wasm": "wasm" });

    stageWasmPackage(buildDir, outDir);

    assert.deepEqual(fs.readdirSync(outDir).sort(), ["dithr.js", "dithr.wasm"]);
    assert.equal(fs.readFileSync(path.join(outDir, "dithr.wasm"), "utf-8"), "wasm");
});

test("stageWasmPackage rejects a missing or cart-preloading build", (t) => {
    const missing = makeBuild(t, { "dithr.js": "js" });
    assert.throws(() => stageWasmPackage(missing.buildDir, missing.outDir), /dithr\.wasm/);

    const withCart = makeBuild(t, { "dithr.js": "js", "dithr.wasm": "w", "dithr.data": "d" });
    assert.throws(() => stageWasmPackage(withCart.buildDir, withCart.outDir), /DTR_WASM_CART_DIR=/);
    assert.ok(!fs.existsSync(withCart.outDir));
});
