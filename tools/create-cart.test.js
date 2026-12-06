"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const SDK_DIR = path.join(__dirname, "..", "packages", "sdk");

test("create-cart scaffolds from the SDK templates and type declarations", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-cart-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    execFileSync(process.execPath, [path.join(__dirname, "create-cart.js"), "game", "--ts"], {
        cwd: root,
        stdio: "ignore",
    });

    const read = (p) => fs.readFileSync(p, "utf-8");
    assert.equal(
        read(path.join(root, "game", "src", "main.ts")),
        read(path.join(SDK_DIR, "templates", "blank.ts")),
    );
    assert.equal(
        read(path.join(root, "game", "types", "dithr.d.ts")),
        read(path.join(SDK_DIR, "types", "dithr.d.ts")),
    );
});
