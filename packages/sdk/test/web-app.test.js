"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { decodePng, encodePng } = require("../lib/png.js");
const {
    appFiles,
    appTags,
    hasManifest,
    previewTags,
    readIcon,
    withHeadTags,
} = require("../lib/web-app.js");
const { defaultShellPath, renderShell } = require("../lib/web-shell.js");

const fileOf = (files, name) => files.find((file) => file.name === name).data;
const manifestOf = (cart) => JSON.parse(fileOf(appFiles(cart), "manifest.json"));

test("the manifest makes each game's folder an app of its own, with what Android asks for", () => {
    const manifest = manifestOf({ title: "Game", description: "Fun" });
    assert.equal(manifest.name, "Game");
    assert.equal(manifest.description, "Fun");
    // An `id` would count from the site's root, and be the same for every game there
    assert.equal(manifest.id, undefined);
    assert.deepEqual([manifest.start_url, manifest.scope], ["./", "./"]);
    assert.equal(manifest.display, "fullscreen");
    for (const size of ["192x192", "512x512"]) {
        for (const purpose of ["any", "maskable"]) {
            assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === purpose));
        }
    }
    assert.equal(manifestOf({ title: 7 }).name, "dithr");
});

test("a phone is held the way the game's screen is, unless that turns with it", () => {
    const held = (display) => manifestOf({ display }).orientation;
    assert.equal(held(undefined), "landscape");
    assert.equal(held({ width: 180, height: 320 }), "portrait");
    assert.equal(held({ width: 200, height: 200 }), undefined);
    assert.equal(held({ width: 320, height: 180, scaleMode: "expand" }), undefined);
});

test("icons fill their size with the art's own colours, and the page's behind clear parts", () => {
    // 16x16: red on the left, clear on the right
    const pixels = Buffer.alloc(16 * 16 * 4);
    for (let i = 0; i < 256; i++) if (i % 16 < 8) pixels.writeUInt32BE(0xff0000ff, i * 4);
    const files = appFiles({}, { width: 16, height: 16, pixels });
    for (const size of [180, 192, 512]) {
        const icon = decodePng(fileOf(files, `icon-${size}.png`));
        assert.deepEqual([icon.width, icon.height], [size, size]);
        const at = (x) => icon.pixels.toString("hex", x * 4, x * 4 + 4);
        // The two meet in the middle of the icon, sharply
        assert.deepEqual(
            [at(0), at(size / 2 - 1), at(size / 2), at(size - 1)],
            ["ff0000ff", "ff0000ff", "111111ff", "111111ff"],
        );
    }
    // Without art, dithr's own
    for (const { name, data } of appFiles({})) {
        if (name.endsWith(".png")) assert.equal(`icon-${decodePng(data).width}.png`, name);
    }
});

test("the icon cart.json names has to be a square picture in the project", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-icon-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const write = (name, w, h) =>
        fs.writeFileSync(path.join(dir, name), encodePng(w, h, Buffer.alloc(w * h * 4)));
    write("good.png", 32, 32);
    write("wide.png", 32, 16);
    write("small.png", 8, 8);
    write("large.png", 513, 513);
    fs.writeFileSync(path.join(dir, "fake.png"), "GIF89a");
    fs.writeFileSync(path.join(dir, "heavy.png"), Buffer.alloc(1024 * 1024 + 1));

    const read = (icon) => readIcon(dir, { web: { icon } });
    assert.equal(read("good.png").width, 32);
    for (const none of [undefined, null, ""]) assert.equal(read(none), null);
    assert.equal(readIcon(dir, {}), null);
    for (const [icon, why] of [
        ["wide.png", /it is 32x16 pixels, and has to be square/],
        ["small.png", /from 16 to 512 pixels a side/],
        ["large.png", /it is 513x513 pixels, and the most is 512x512/],
        ["fake.png", /Cannot use the icon fake\.png: it is not a PNG file/],
        ["heavy.png", /over 1 MiB/],
        ["none.png", /There is no icon at none\.png/],
        ["../good.png", /web\.icon in cart\.json must be a path .* in the project/],
        ["good.svg", /web\.icon in cart\.json must be the name of a file ending in \.png/],
    ]) {
        assert.throws(() => read(icon), why);
    }
});

test("tags go at the end of a page's head, safe to have any title", () => {
    const shell = renderShell(defaultShellPath, "x", "");
    assert.equal(hasManifest(shell), false);
    const title = 'A "$&" <b>';
    const html = withHeadTags(shell, [...appTags({ title }), ...previewTags({ title })]);
    assert.ok(hasManifest(html));
    assert.ok(html.indexOf('rel="manifest"') < html.indexOf("</head>"));
    assert.ok(html.includes('content="A &quot;$&amp;&quot; &lt;b&gt;" />'));
    assert.equal(
        html.replace(/ {8}<(?:link|meta) .*(?:manifest|icon|theme|apple|og:|twitter).*\n/g, ""),
        shell,
    );
    assert.equal(withHeadTags("<canvas>", ["<meta />"]), null);
    assert.ok(hasManifest("<link href=a.json rel=manifest>"));
});

test("a page's own icon, description and preview stay the only ones", () => {
    const tags = [
        ...appTags({ title: "Game" }),
        ...previewTags({ title: "Game", description: "Fun" }),
    ];
    const added = (head) => {
        const html = withHeadTags(`<head>${head}</head>`, tags);
        return html.slice(`<head>${head}`.length);
    };
    assert.match(added(""), /rel="icon"[^]*name="description"[^]*og:title[^]*twitter:card/);
    for (const icon of [
        '<link rel="icon" href="a.ico">',
        "<link href=a.ico rel='shortcut icon'>",
    ]) {
        assert.doesNotMatch(added(icon), /rel="icon"/);
        assert.match(added(icon), /rel="apple-touch-icon"/);
    }
    // An iPhone's icon is not the tab's
    assert.match(added('<link rel="apple-touch-icon" href="a.png">'), /rel="icon"/);
    const described = added('<meta name="description" content="Mine">');
    assert.doesNotMatch(described, /name="description"/);
    assert.match(described, /og:description/);
    const previewed = added('<meta property="og:image" content="https://a.example/b.png">');
    assert.doesNotMatch(previewed, /og:|twitter:/);
    assert.match(previewed, /name="description"/);
});
