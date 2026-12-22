"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { buildSync } = require("../lib/build-helper.js");
const { MIB, measureCart, mibText, sizeLine } = require("../lib/cart-size.js");
const { exportProject } = require("../lib/export-project.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

const FILES = {
    "cart.json": '{"title":"Space Game!","author":"Me","code":"dist/main.js"}\n',
    // Long names a minified build makes short: what export packs is smaller than dist/
    "src/main.ts":
        "const theAnswerToEverything: number = 42;\n" +
        "function addTheAnswerTo(somethingElse: number): number {\n" +
        "    return somethingElse + theAnswerToEverything;\n" +
        "}\n" +
        "(globalThis as any).answer = addTheAnswerTo(1);\n",
};

function makeProject(t, files = FILES) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cart-size-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

test("a size is in MiB with two decimals, rounded up as the player rounds", () => {
    assert.equal(mibText(0), "0.00");
    assert.equal(mibText(1), "0.01");
    assert.equal(mibText(MIB / 2), "0.50");
    assert.equal(mibText(4 * MIB), "4.00");
    // Just past the limit never reads as the limit
    assert.equal(mibText(4 * MIB + 1), "4.01");
    assert.equal(
        sizeLine({ cart: 300 * 1024, png: MIB, most: 4 * MIB }),
        "Cart file: 0.30 of 4 MiB, 1.00 as a cartridge picture",
    );
});

test("the cart is counted as export packs it, and dist/ is left alone", (t) => {
    const dir = makeProject(t);
    assert.equal(buildSync(dir), true);
    const dist = path.join(dir, "dist", "main.js");
    const before = fs.readFileSync(dist);

    const size = measureCart(dir);
    assert.ok(fs.readFileSync(dist).equals(before));
    assert.equal(size.most, 4 * MIB);

    exportProject(dir, { targets: ["cart", "png"] });
    const exported = (name) => fs.statSync(path.join(dir, "build", name)).size;
    assert.equal(size.cart, exported("space-game.dithr"));
    assert.equal(size.png, exported("space-game.dithr.png"));
    assert.ok(size.png > size.cart);
});

test("a cart past the limit is counted, where export refuses it", (t) => {
    // Random bytes do not pack smaller
    const dir = makeProject(t, {
        ...FILES,
        "cart.json": '{"title":"Big","code":"dist/main.js","sprites":"big.bin"}\n',
    });
    fs.writeFileSync(path.join(dir, "big.bin"), crypto.randomBytes(5 * MIB));
    assert.equal(buildSync(dir), true);

    const size = measureCart(dir);
    assert.ok(size.cart > 5 * MIB);
    assert.throws(() => exportProject(dir, { targets: ["cart"] }), /the most is 4 MiB/);
});

test("code that does not build is not counted, and says so", (t) => {
    const dir = makeProject(t, { ...FILES, "src/main.ts": "const = ;\n" });
    fs.mkdirSync(path.join(dir, "dist"));
    fs.writeFileSync(path.join(dir, "dist", "main.js"), "// the last good build\n");

    assert.throws(
        () => measureCart(dir),
        /The code does not build, so the cart file is not counted\./,
    );
});

test("build says how much of the limit the cart file takes", (t) => {
    const dir = makeProject(t);
    const result = spawnSync(process.execPath, [cli, "build"], { cwd: dir, encoding: "utf-8" });
    assert.equal(result.status, 0, result.stderr);

    const size = measureCart(dir);
    assert.ok(result.stdout.includes(sizeLine(size)), result.stdout);
    assert.doesNotMatch(result.stderr, /Warning/);
});

test("build warns of a cart file the player would not open, and is still done", (t) => {
    const dir = makeProject(t, {
        ...FILES,
        "cart.json": '{"title":"Big","code":"dist/main.js","sprites":"big.bin"}\n',
    });
    fs.writeFileSync(path.join(dir, "big.bin"), crypto.randomBytes(5 * MIB));
    const result = spawnSync(process.execPath, [cli, "build"], { cwd: dir, encoding: "utf-8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Cart file: 5\.\d\d of 4 MiB/);
    assert.match(
        result.stderr,
        /Warning: the cart file is past the 4 MiB the player opens: export refuses it\./,
    );
});
