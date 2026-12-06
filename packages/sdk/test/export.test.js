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

test("export --desktop guard matches folders, not path spellings", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-export-case-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const out = path.join(root, "out");

    // A cart in <out>/cart/..game is inside <out>/cart even though its
    // relative path starts with ".."
    const dotted = path.join(out, "cart", "..game");
    fs.mkdirSync(dotted, { recursive: true });
    fs.writeFileSync(path.join(dotted, "cart.json"), '{"title":"Dots","code":"main.js"}\n');
    fs.writeFileSync(path.join(dotted, "main.js"), "// game\n");
    let result = spawnSync(process.execPath, [cli, "export", "--desktop", "--out", out], {
        cwd: dotted,
        encoding: "utf-8",
    });
    assert.equal(result.status, 1, result.stdout);
    assert.ok(fs.existsSync(path.join(dotted, "main.js")));

    // On a case-insensitive disk, <parent>/cart is the folder named "Cart"
    const upper = path.join(root, "case", "Cart");
    fs.mkdirSync(upper, { recursive: true });
    const caseInsensitive = fs.existsSync(path.join(root, "case", "cart"));
    if (!caseInsensitive) {
        t.diagnostic("filesystem is case-sensitive; skipped the letter-case check");
        return;
    }
    fs.writeFileSync(path.join(upper, "cart.json"), '{"title":"Case","code":"main.js"}\n');
    fs.writeFileSync(path.join(upper, "main.js"), "// game\n");
    result = spawnSync(process.execPath, [cli, "export", "--desktop", "--out", ".."], {
        cwd: upper,
        encoding: "utf-8",
    });
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /would replace the cart itself/);
    assert.ok(fs.existsSync(path.join(upper, "main.js")));
});
