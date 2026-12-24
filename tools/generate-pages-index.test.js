"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { writeZip } = require("../packages/sdk/lib/cart-writer.js");
const { decodePng } = require("../packages/sdk/lib/png.js");
const { generateSelector, listCarts } = require("./generate-pages-index.js");

const script = path.join(__dirname, "generate-pages-index.js");

function makeSite(t, carts) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-pages-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, "dithr.js"), "// runtime\n");
    fs.writeFileSync(path.join(dir, "dithr.wasm"), "wasm");
    fs.mkdirSync(path.join(dir, "carts"));
    for (const [name, json] of Object.entries(carts)) {
        const entries = [{ name: "main.js", data: Buffer.from("//") }];
        if (json !== null) entries.unshift({ name: "cart.json", data: Buffer.from(json) });
        fs.writeFileSync(path.join(dir, "carts", name), writeZip(entries));
    }
    return dir;
}

function pageConfig(dir) {
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
    const match = html.match(/window\.__dithrWebConfig=(.*?);<\/script>/);
    assert.ok(match, html);
    return JSON.parse(match[1]);
}

test("the selector lists every cart file by the title in its cart.json", (t) => {
    const dir = makeSite(t, {
        "zeta.dithr": '{"title":"Alpha </script>","description":"First & best"}',
        "alpha.dithr": '{"title":"Zeta"}',
        "untitled.dithr": "{}",
    });
    fs.writeFileSync(path.join(dir, "carts", "notes.txt"), "not a cart");
    // The picture with a cart's name is its cover, and one with no cart is nobody's
    fs.writeFileSync(path.join(dir, "carts", "zeta.png"), "a picture");
    fs.writeFileSync(path.join(dir, "carts", "other.png"), "a picture");

    assert.equal(generateSelector(dir, { title: "Examples" }), 3);
    assert.deepEqual(pageConfig(dir).carts, [
        {
            url: "carts/zeta.dithr",
            title: "Alpha </script>",
            description: "First & best",
            cover: "carts/zeta.png",
        },
        { url: "carts/untitled.dithr", title: "untitled.dithr" },
        { url: "carts/alpha.dithr", title: "Zeta" },
    ]);
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
    // Titles can't end the config script early
    assert.equal(html.match(/<\/script>/g).length, html.match(/<script/g).length);
    assert.match(html, /<title>Examples<\/title>/);
    assert.ok(html.indexOf("dithr-web.js") < html.indexOf('src="dithr.js"'));
    assert.ok(fs.existsSync(path.join(dir, "dithr-web.js")));
    // The site holds the player, so the notices of what is in it
    assert.match(fs.readFileSync(path.join(dir, "NOTICES.txt"), "utf-8"), /QuickJS-NG/);
    // Under dithr's logo, and with its icon in the tab and on a phone's home screen
    assert.match(html, /<h1><img src="logo\.svg" alt="dithr"[^>]*>Examples<\/h1>/);
    assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="icon\.svg" \/>/);
    assert.match(html, /<link rel="apple-touch-icon" href="icon-180\.png" \/>/);
    const { width, height } = decodePng(fs.readFileSync(path.join(dir, "icon-180.png")));
    assert.deepEqual([width, height], [180, 180]);
    for (const name of ["logo.svg", "icon.svg"]) {
        assert.match(fs.readFileSync(path.join(dir, name), "utf-8"), /^<svg .*<\/svg>\n$/);
    }
});

test("the selector refuses a site it can't make a working page from", (t) => {
    const empty = makeSite(t, {});
    assert.throws(() => generateSelector(empty), /no cart files/);

    const noRuntime = makeSite(t, { "a.dithr": '{"title":"A"}' });
    fs.rmSync(path.join(noRuntime, "dithr.wasm"));
    assert.throws(() => generateSelector(noRuntime), /no dithr\.wasm/);

    const broken = makeSite(t, { "a.dithr": '{"title":"A"}' });
    fs.writeFileSync(path.join(broken, "carts", "b.dithr"), "not a zip");
    assert.throws(() => listCarts(broken), /carts\/b\.dithr: Not a cart file/);

    const noManifest = makeSite(t, { "a.dithr": null });
    assert.throws(() => listCarts(noManifest), /carts\/a\.dithr: it has no cart\.json/);

    const badJson = makeSite(t, { "a.dithr": "{nope" });
    assert.throws(() => listCarts(badJson), /carts\/a\.dithr/);

    const result = spawnSync(process.execPath, [script, empty], { encoding: "utf-8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no cart files/);
    assert.equal(spawnSync(process.execPath, [script], { encoding: "utf-8" }).status, 1);
});
