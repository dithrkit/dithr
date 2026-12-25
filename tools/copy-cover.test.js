"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { cartFileName } = require("../packages/sdk/lib/cart-writer.js");
const { decodePng } = require("../packages/sdk/lib/png.js");
const { decodeIcon } = require("../packages/sdk/lib/web-app.js");
const { copyCover } = require("./copy-cover.js");

const EXAMPLES = path.join(__dirname, "..", "examples");

function makeDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cover-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

test("a cover gets the name of the cart file it belongs to", (t) => {
    const dir = makeDir(t);
    const out = makeDir(t);
    fs.writeFileSync(
        path.join(dir, "cart.json"),
        '{"title":"My Game!","label":"art.png","web":{"icon":"i.png"}}',
    );
    fs.writeFileSync(path.join(dir, "art.png"), "a picture");
    fs.writeFileSync(path.join(dir, "i.png"), "an icon");
    assert.deepEqual(copyCover(dir, out), [
        path.join(out, "my-game.png"),
        path.join(out, "my-game-icon.png"),
    ]);
    assert.equal(fs.readFileSync(path.join(out, "my-game-icon.png"), "utf-8"), "an icon");
    assert.equal(cartFileName("My Game!"), "my-game.dithr");
    assert.equal(fs.readFileSync(path.join(out, "my-game.png"), "utf-8"), "a picture");
});

test("a cart without a label copies nothing, and a wrong label is an error", (t) => {
    const dir = makeDir(t);
    const out = makeDir(t);
    fs.writeFileSync(path.join(dir, "cart.json"), '{"title":"Plain"}');
    assert.deepEqual(copyCover(dir, out), []);
    assert.deepEqual(fs.readdirSync(out), []);
    fs.writeFileSync(path.join(dir, "cart.json"), '{"title":"Plain","label":"gone.png"}');
    assert.throws(() => copyCover(dir, out), /gone\.png/);
});

test("every example has a cover that fills its place in the list", (t) => {
    const out = makeDir(t);
    for (const entry of fs.readdirSync(EXAMPLES, { withFileTypes: true })) {
        const dir = path.join(EXAMPLES, entry.name);
        if (!entry.isDirectory() || !fs.existsSync(path.join(dir, "cart.json"))) continue;
        const [cover, icon] = copyCover(dir, out);
        assert.ok(cover, `${entry.name} names no label`);
        const { width, height } = decodePng(fs.readFileSync(cover));
        assert.equal(width / height, 16 / 9, entry.name);
        // Hello World shows what a game without an icon gets: dithr's
        assert.equal(icon === undefined, entry.name === "hello_world", entry.name);
        if (icon) decodeIcon(fs.readFileSync(icon), entry.name);
    }
});
