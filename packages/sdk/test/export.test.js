"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

test("export --desktop refuses an --out that would delete the cart", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-export-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    // A cart folder named "cart": --out .. makes <out>/cart the cart itself
    const cartDir = path.join(root, "cart");
    fs.mkdirSync(cartDir);
    fs.writeFileSync(path.join(cartDir, "cart.json"), '{"title":"Keep me","code":"main.js"}\n');
    fs.writeFileSync(path.join(cartDir, "main.js"), "// game\n");

    for (const out of ["..", root]) {
        const result = spawnSync(process.execPath, [cli, "export", "--desktop", "--out", out], {
            cwd: cartDir,
            encoding: "utf-8",
        });
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /would replace the cart itself/);
        assert.ok(fs.existsSync(path.join(cartDir, "main.js")));
    }
});
