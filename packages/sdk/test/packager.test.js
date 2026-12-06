"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { generatePackageLoader, packFiles } = require("../lib/packager.js");

test("packFiles packs only the listed files in sorted order", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-packager-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

    fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "cart.json"), "{}");
    fs.writeFileSync(path.join(dir, "dist", "main.js"), "game");
    fs.writeFileSync(path.join(dir, "src", "main.ts"), "source");

    const result = packFiles(dir, ["dist/main.js", "cart.json"], "/cart");

    assert.deepEqual(result.files, [
        { filename: "/cart/cart.json", start: 0, end: 2 },
        { filename: "/cart/dist/main.js", start: 2, end: 6 },
    ]);
    assert.equal(result.dataBuffer.toString(), "{}game");
});

test("generatePackageLoader uses valid exported FS paths", () => {
    const loader = generatePackageLoader("dithr.data", [
        { filename: "/cart/src/main.js", start: 0, end: 4 },
    ]);

    assert.match(loader, /Module\.FS\.createPath\('\/', 'cart', true, true\)/);
    assert.match(loader, /Module\.FS\.createPath\('\/cart', 'src', true, true\)/);
    assert.match(loader, /Module\.FS\.createDataFile/);
    assert.doesNotMatch(loader, /FS_createPath|FS_createDataFile|\/\/cart/);
});
