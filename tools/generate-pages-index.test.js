"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { writeZip } = require("../packages/sdk/lib/cart-writer.js");
const { decodePng, encodePng } = require("../packages/sdk/lib/png.js");
const { generateSite, listCarts } = require("./generate-pages-index.js");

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

/** A picture of a colour for each of its pixels, in a row */
function picture(width, height, colours) {
    return encodePng(width, height, Buffer.from(colours.map((c) => `${c}ff`).join(""), "hex"));
}

function pageConfig(dir) {
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
    const match = html.match(/window\.__dithrWebConfig=(.*?);<\/script>/);
    assert.ok(match, html);
    return JSON.parse(match[1]);
}

test("the list has every cart file by the title in its cart.json", (t) => {
    const dir = makeSite(t, {
        "zeta.dithr": '{"title":"Alpha </script>","description":"First & best"}',
        "alpha.dithr": '{"title":"Zeta"}',
        "untitled.dithr": "{}",
    });
    fs.writeFileSync(path.join(dir, "carts", "notes.txt"), "not a cart");
    // The picture with a cart's name is its cover, and one with no cart is nobody's
    fs.writeFileSync(path.join(dir, "carts", "zeta.png"), picture(1, 1, ["ff0000"]));
    fs.writeFileSync(path.join(dir, "carts", "other.png"), "a picture");

    assert.equal(generateSite(dir, { title: "Examples" }), 3);
    assert.deepEqual(pageConfig(dir).carts, [
        {
            url: "carts/zeta.dithr",
            page: "zeta/",
            title: "Alpha </script>",
            description: "First & best",
            cover: "carts/zeta.png",
        },
        { url: "carts/untitled.dithr", page: "untitled/", title: "untitled.dithr" },
        { url: "carts/alpha.dithr", page: "alpha/", title: "Zeta" },
    ]);
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
    // Titles can't end the config script early
    assert.equal(html.match(/<\/script>/g).length, html.match(/<script/g).length);
    assert.match(html, /<title>Examples<\/title>/);
    // It plays nothing itself: the carts' pages do
    assert.match(html, /src="dithr-web\.js\?v=[0-9a-f]{10}"/);
    assert.doesNotMatch(html, /src="dithr\.js/);
    assert.ok(fs.existsSync(path.join(dir, "dithr-web.js")));
    assert.ok(fs.existsSync(path.join(dir, "dithr-sw.js")));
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

test("a cart's page can lead back to another place than the list", (t) => {
    const dir = makeSite(t, { "one.dithr": '{"title":"One"}' });
    generateSite(dir, { back: "https://a.example/arcade/" });
    assert.equal(pageConfig(path.join(dir, "one")).back, "https://a.example/arcade/");
});

test("each cart has a page that plays only it, and leads back to the list", (t) => {
    const dir = makeSite(t, {
        "my-game.dithr": '{"title":"My \\"Game\\"","description":"Run & <jump>"}',
        "other.dithr": '{"title":"Other"}',
    });
    fs.writeFileSync(
        path.join(dir, "carts", "other.icon.png"),
        picture(16, 16, Array(256).fill("00ff00")),
    );
    generateSite(dir);
    const green = decodePng(fs.readFileSync(path.join(dir, "other", "icon-192.png")));
    assert.equal(green.pixels.toString("hex", 0, 4), "00ff00ff");

    const page = path.join(dir, "my-game");
    // The cart file is the list's own, by an address that comes to the same: saves go by it
    const { version, ...config } = pageConfig(page);
    assert.match(version, /^[0-9a-f]{10}$/);
    assert.deepEqual(config, {
        toolbar: "auto",
        carts: [{ url: "../carts/my-game.dithr", title: 'My "Game"' }],
        back: "../",
        offline: "../dithr-sw.js",
    });
    const html = fs.readFileSync(path.join(page, "index.html"), "utf-8");
    assert.match(html, /<title>My &quot;Game&quot;<\/title>/);
    const at = (file) => html.indexOf(`src="../${file}?v=${version}"`);
    assert.ok(at("dithr-web.js") > 0 && at("dithr-web.js") < at("dithr.js"));
    // Every file of the site that the page names is where it says
    for (const [, name] of html.matchAll(/(?:href|src)="(\.\.\/[^"?]+)[^"]*"/g)) {
        assert.ok(fs.existsSync(path.join(page, name)), name);
    }
    assert.match(html, /<meta name="description" content="Run &amp; &lt;jump&gt;" \/>/);
    assert.match(html, /<meta property="og:title" content="My &quot;Game&quot;" \/>/);
    // Previews need whole addresses, which it doesn't know here
    assert.doesNotMatch(html, /og:url|og:image/);
    // It is an app of its own, with dithr's icon as it has none, and the list is no app
    const manifest = JSON.parse(fs.readFileSync(path.join(page, "manifest.json"), "utf-8"));
    assert.deepEqual([manifest.name, manifest.scope], ['My "Game"', "./"]);
    for (const [, name] of html.matchAll(/<link rel="[^"]*" [^>]*href="([^"]+)"/g)) {
        assert.ok(fs.existsSync(path.join(page, name)), name);
    }
    const list = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
    assert.doesNotMatch(list, /rel="manifest"/);
    assert.match(html, /<meta name="twitter:card" content="summary" \/>/);

    const other = fs.readFileSync(path.join(dir, "other", "index.html"), "utf-8");
    assert.doesNotMatch(other, /name="description"|og:description/);
});

test("a link to a cart's page is previewed with its cover, made larger", (t) => {
    const dir = makeSite(t, {
        "game.dithr": '{"title":"Game"}',
        "plain.dithr": '{"title":"Plain"}',
    });
    fs.writeFileSync(
        path.join(dir, "carts", "game.png"),
        picture(500, 1, [...Array(499).fill("0000ff"), "00ff00"]),
    );
    // With or without its last slash, the address is the site's folder
    for (const siteUrl of ["https://example.com/site", "https://example.com/site/"]) {
        generateSite(dir, { siteUrl });
        const html = fs.readFileSync(path.join(dir, "game", "index.html"), "utf-8");
        assert.ok(html.includes('property="og:url" content="https://example.com/site/game/"'));
        assert.ok(
            html.includes(
                'property="og:image" content="https://example.com/site/game/preview.png"',
            ),
        );
        assert.ok(html.includes('property="og:image:width" content="1500"'));
        assert.ok(html.includes('content="summary_large_image"'));
        const list = fs.readFileSync(path.join(dir, "index.html"), "utf-8");
        assert.ok(list.includes('property="og:url" content="https://example.com/site/"'));
    }
    const { width, height, pixels } = decodePng(
        fs.readFileSync(path.join(dir, "game", "preview.png")),
    );
    // By a whole number, 3, each pixel a square of its one colour
    assert.deepEqual([width, height], [1500, 3]);
    const at = (x, y) => pixels.toString("hex", (y * width + x) * 4, (y * width + x) * 4 + 3);
    assert.deepEqual(
        [at(0, 0), at(1496, 2), at(1497, 0), at(1499, 2)],
        ["0000ff", "0000ff", "00ff00", "00ff00"],
    );
    assert.ok(!fs.existsSync(path.join(dir, "plain", "preview.png")));
});

test("a site that no working page can be made from is refused", (t) => {
    const empty = makeSite(t, {});
    assert.throws(() => generateSite(empty), /no cart files/);

    const noRuntime = makeSite(t, { "a.dithr": '{"title":"A"}' });
    fs.rmSync(path.join(noRuntime, "dithr.wasm"));
    assert.throws(() => generateSite(noRuntime), /no dithr\.wasm/);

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
