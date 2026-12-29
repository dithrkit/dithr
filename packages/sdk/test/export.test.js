"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { readCartFile } = require("../lib/cart-reader.js");
const { drawCartridge } = require("../lib/cartridge.js");
const { encodePng } = require("../lib/png.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

function makeTsCart(t, files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-export-cart-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

/** The files in an exported cart file, as text by name */
function readCart(dir, name) {
    const entries = readCartFile(fs.readFileSync(path.join(dir, "build", name)));
    return Object.fromEntries(entries.map((entry) => [entry.name, entry.data.toString("utf-8")]));
}

function runExport(dir, ...args) {
    return spawnSync(process.execPath, [cli, "export", ...args], { cwd: dir, encoding: "utf-8" });
}

test("export --cart builds the code first and writes build/<title>.dithr", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Space Game!","code":"dist/main.js","editor":{"indent":4}}\n',
        "src/main.ts": "const answer: number = 42;\n(globalThis as any).answer = answer;\n",
        "dist/main.js": "// stale: an old build that must not be exported\n",
        "package.json": "{}\n",
        ".env": "SECRET=1\n",
    });

    const result = runExport(dir, "--cart");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Cart file created: build[/\\]space-game\.dithr/);

    const cart = readCart(dir, "space-game.dithr");
    // No source, package files or dot files
    assert.deepEqual(Object.keys(cart), ["cart.json", "dist/main.js"]);
    assert.match(cart["dist/main.js"], /answer=/);
    assert.doesNotMatch(cart["dist/main.js"], /stale: an old build/);
    const json = JSON.parse(cart["cart.json"]);
    assert.equal(json.cartFormat, 4);
    assert.equal(json.sealed, true);
    assert.equal(json.editor, undefined);
});

test("export --png writes a picture with the same cart in it", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Space Game!","author":"Me","code":"dist/main.js"}\n',
        "src/main.ts": "const answer: number = 42;\n(globalThis as any).answer = answer;\n",
    });

    let result = runExport(dir, "--cart", "--png");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Cartridge picture created: build[/\\]space-game\.dithr\.png/);
    assert.deepEqual(readCart(dir, "space-game.dithr.png"), readCart(dir, "space-game.dithr"));

    // The picture is whole, and nothing is between it and the cart
    const file = fs.readFileSync(path.join(dir, "build", "space-game.dithr.png"));
    const picture = drawCartridge({ title: "Space Game!", author: "Me" });
    assert.ok(file.subarray(0, picture.length).equals(picture));
    assert.equal(file.toString("latin1", picture.length, picture.length + 4), "PK\x03\x04");

    result = runExport(dir, "--png", "--source", "--out", "shared");
    assert.equal(result.status, 0, result.stderr);
    const shared = fs.readFileSync(path.join(dir, "shared", "space-game-source.dithr.png"));
    assert.ok(readCartFile(shared).some((entry) => entry.name === "src/main.ts"));

    // Not among what export writes when no target is named
    fs.rmSync(path.join(dir, "build"), { recursive: true });
    runExport(dir);
    assert.ok(!fs.existsSync(path.join(dir, "build", "space-game.dithr.png")));
});

test("export --png puts the picture cart.json names on the label", (t) => {
    const files = { "main.js": "// plain JavaScript: nothing to build\n" };
    const art = { width: 320, height: 180, pixels: Buffer.alloc(320 * 180 * 4, 0xcc) };
    const cart = { title: "Art", code: "main.js", label: "art/label.png" };
    const dir = makeTsCart(t, {
        ...files,
        "cart.json": JSON.stringify(cart),
        "art/label.png": encodePng(art.width, art.height, art.pixels),
        "art/fake.png": "GIF89a",
        "art/wide.png": encodePng(641, 360, Buffer.alloc(641 * 360 * 4)),
        "art/heavy.png": Buffer.alloc(1024 * 1024 + 1),
        "art/label": "a picture with no .png to its name",
        ".art/label.png": "in a dot folder",
    });
    let result = runExport(dir, "--png");
    assert.equal(result.status, 0, result.stderr);
    const file = fs.readFileSync(path.join(dir, "build", "art.dithr.png"));
    const picture = drawCartridge(cart, art);
    assert.ok(file.subarray(0, picture.length).equals(picture));
    assert.deepEqual(Object.keys(readCart(dir, "art.dithr.png")), ["cart.json", "main.js"]);

    for (const [label, why] of [
        ["nowhere.png", /no label picture at nowhere\.png/],
        ["art/Label.png", /no label picture at art\/Label\.png/],
        [`${"long".repeat(2000)}.png`, /no label picture/],
        ["../label.png", /a file in the project/],
        [path.join(dir, "art", "label.png"), /a path from cart\.json/],
        [".art/label.png", /dot folder/],
        ["build/label.png", /build/],
        ["art/label", /ending in \.png/],
        ["nul\0.png", /ending in \.png/],
        ["art/fake.png", /Cannot use the label picture art\/fake\.png: it is not a PNG file/],
        ["art/wide.png", /it is 641x360 pixels, and the most is 640x360/],
        ["art/heavy.png", /over 1 MiB: it can be at most 640x360 pixels/],
        [7, /ending in \.png/],
    ]) {
        fs.rmSync(path.join(dir, "build"), { recursive: true, force: true });
        fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify({ ...cart, label }));
        result = runExport(dir, "--png");
        assert.equal(result.status, 1);
        assert.match(result.stderr, why);
        assert.ok(!fs.existsSync(path.join(dir, "build")));
        // A project that is shared holds it, whole or not; a game never does
        if (!/fake|wide|heavy/.test(label)) {
            result = runExport(dir, "--cart", "--source");
            assert.equal(result.status, 1);
            assert.match(result.stderr, why);
        }
        assert.equal(runExport(dir, "--cart").status, 0);
    }
});

test("export stops when the build fails, and writes nothing", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Broken","code":"dist/main.js"}\n',
        "src/main.ts": "const = ;\n",
    });

    const result = runExport(dir, "--cart");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /The build failed, so nothing was exported/);
    assert.ok(!fs.existsSync(path.join(dir, "build")));
});

test("build, run and export name a cart.json that can't be read", (t) => {
    const dir = makeTsCart(t, { "cart.json": "{}", "src/main.ts": "export {};\n" });

    for (const [text, said] of [
        ['{"title":"Bad" "code":"dist/main.js"}', /^cart\.json: [^\n]*JSON[^\n]*$/],
        ["null", /^cart\.json must hold an object$/],
    ]) {
        fs.writeFileSync(path.join(dir, "cart.json"), text);
        for (const args of [["build"], ["run"], ["export", "--cart"]]) {
            const result = spawnSync(process.execPath, [cli, ...args], {
                cwd: dir,
                encoding: "utf-8",
            });
            assert.equal(result.status, 1, args.join(" "));
            assert.match(result.stderr.trim(), said);
        }
    }
});

test("export warns of files cart.json names that are not in the cart", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": JSON.stringify({
            title: "Gone",
            code: "dist/main.js",
            sprites: { sheet: "gone.hex", flags: "./flags.hex" },
            maps: ["map.json", "cave.json"],
            fonts: ["fonts\\talk.json"],
        }),
        "src/main.ts": "export {};\n",
        "flags.hex": "00\n",
        "map.json": "{}\n",
        "fonts/talk.json": "{}\n",
    });

    const result = runExport(dir, "--cart");
    assert.equal(result.status, 0, result.stderr);
    const warned = [...result.stderr.matchAll(/Warning: cart\.json names (\S+),/g)];
    const expected = ["gone.hex", "cave.json"];
    // A backslash is part of a name outside Windows
    if (process.platform !== "win32") expected.push("fonts\\talk.json");
    assert.deepEqual(
        warned.map(([, file]) => file),
        expected,
    );
});

test("build, run and export refuse a screen the player would not use", (t) => {
    const dir = makeTsCart(t, {
        "cart.json":
            '{"title":"Big","code":"dist/main.js","display":{"width":1280,"height":720}}\n',
        "src/main.ts": "export {};\n",
    });

    for (const args of [["build"], ["run"], ["run", "--no-build"], ["export"]]) {
        const result = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf-8" });
        assert.equal(result.status, 1, args.join(" "));
        assert.equal(
            result.stderr.trim(),
            "display in cart.json asks for a 1280x720 screen. It can be 64x64 to 640x480, " +
                "either way up: change display.width and display.height.",
        );
    }
    assert.ok(!fs.existsSync(path.join(dir, "build")));
    assert.ok(!fs.existsSync(path.join(dir, "dist")));
});

test("export --cart --out writes into that folder; --out needs one target", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Plain","code":"main.js"}\n',
        "main.js": "// plain JavaScript: nothing to build\n",
    });

    let result = runExport(dir, "--cart", "--out", "dist-carts");
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(dir, "dist-carts", "plain.dithr")));

    result = runExport(dir, "--cart", "--web", "--out", "x");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--out needs one target/);

    result = runExport(dir, "--cart", "--bogus");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown option: --bogus/);

    result = runExport(dir, "--cart", "--web-shell", "shell.html");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /require --web/);
});

test("export --cart refuses a cart the player would refuse, naming the file", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Clash","code":"main.js","maps":["Level.json","level.json"]}\n',
        "main.js": "// game\n",
        "Level.json": "{}",
        "level.json": "{}",
    });
    // On a case-insensitive disk the two names are one file: nothing to clash
    if (fs.readdirSync(dir).filter((name) => name.toLowerCase() === "level.json").length < 2) {
        t.diagnostic("filesystem is case-insensitive; skipped");
        return;
    }
    const result = runExport(dir, "--cart");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Level\.json and level\.json/);
});

test("export minifies the code; --source keeps it readable and puts the source in", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Share Me","code":"dist/main.js"}\n',
        "src/main.ts":
            "const longVariableName: number = 42;\n(globalThis as any).answer = longVariableName;\n",
        "package.json": "{}\n",
        "package-lock.json": "{}\n",
        "tsconfig.json": "{}\n",
    });

    let result = runExport(dir, "--cart");
    assert.equal(result.status, 0, result.stderr);
    let cart = readCart(dir, "share-me.dithr");
    // Minified: the long local name is gone, the value kept
    assert.doesNotMatch(cart["dist/main.js"], /longVariableName/);
    assert.match(cart["dist/main.js"], /answer/);

    result = runExport(dir, "--cart", "--source");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Cart file created: build[/\\]share-me-source\.dithr/);
    cart = readCart(dir, "share-me-source.dithr");
    assert.deepEqual(Object.keys(cart), [
        "cart.json",
        "dist/main.js",
        "package.json",
        "src/main.ts",
        "tsconfig.json",
    ]);
    assert.match(cart["dist/main.js"], /longVariableName/);
    assert.equal(JSON.parse(cart["cart.json"]).sealed, undefined);
});

test("--source is for --cart and --png alone, and --sealed does nothing now", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Plain","code":"main.js"}\n',
        "main.js": "// plain JavaScript: nothing to build\n",
    });
    for (const args of [[], ["--web"], ["--desktop"], ["--cart", "--web"]]) {
        const result = runExport(dir, ...args, "--source");
        assert.equal(result.status, 1);
        assert.match(result.stderr, /--source needs --cart or --png alone/);
    }
    let result = runExport(dir, "--cart", "--source", "--sealed");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /use one/);
    assert.ok(!fs.existsSync(path.join(dir, "build")));

    result = runExport(dir, "--cart", "--sealed");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /--sealed is no longer needed/);
    assert.equal(JSON.parse(readCart(dir, "plain.dithr")["cart.json"]).sealed, true);
});

function wasmInstalled() {
    try {
        const pkg = require("@dithrkit/wasm");
        return fs.existsSync(pkg.jsPath) && fs.existsSync(pkg.wasmPath);
    } catch {
        return false;
    }
}

test("export --web writes a player page that lists the one cart file beside it", (t) => {
    if (!wasmInstalled()) {
        t.skip("@dithrkit/wasm is not installed");
        return;
    }
    const dir = makeTsCart(t, {
        "cart.json": JSON.stringify({
            title: "Web </script> Game",
            description: "Jump & run",
            code: "dist/main.js",
            web: { icon: "icon.png" },
        }),
        "icon.png": encodePng(16, 16, Buffer.alloc(16 * 16 * 4, 0xcc)),
        "src/main.ts": "(globalThis as any).answer = 42;\n",
    });
    const out = path.join(dir, "build", "web");
    fs.mkdirSync(out, { recursive: true });
    // Left by an earlier export, which this player never reads
    fs.writeFileSync(path.join(out, "dithr.data"), "old");
    fs.writeFileSync(path.join(out, "dithr.data.js"), "old");

    const result = runExport(dir, "--web");
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(out).sort(), [
        "NOTICES.txt",
        "dithr-sw.js",
        "dithr-web.js",
        "dithr.js",
        "dithr.wasm",
        "icon-180.png",
        "icon-192.png",
        "icon-512.png",
        "index.html",
        "manifest.json",
        "web-script-game.dithr",
    ]);
    // The notices of what the player holds go with it, as they are in the SDK
    assert.deepEqual(
        fs.readFileSync(path.join(out, "NOTICES.txt")),
        fs.readFileSync(require("../lib/notices.js").noticesPath),
    );
    const html = fs.readFileSync(path.join(out, "index.html"), "utf-8");
    const config = html.match(/window\.__dithrWebConfig=(.*?);<\/script>/);
    assert.ok(config, html);
    assert.doesNotMatch(config[1], /<\/script>/);
    assert.deepEqual(JSON.parse(config[1]).carts, [
        { url: "web-script-game.dithr", title: "Web </script> Game" },
    ]);
    assert.equal(JSON.parse(config[1]).offline, "dithr-sw.js");
    // The helper loads before the runtime, so its hook is in place in time
    assert.ok(html.indexOf('src="dithr-web.js?') < html.indexOf('src="dithr.js?'));
    // Their addresses have the version of the three together, and the helper gives it the player
    const { version } = JSON.parse(config[1]);
    assert.match(version, /^[0-9a-f]{10}$/);
    for (const file of ["dithr-web.js", "dithr.js"])
        assert.ok(html.includes(`${file}?v=${version}"`));
    const cart = readCart(dir, path.join("web", "web-script-game.dithr"));
    assert.deepEqual(Object.keys(cart), ["cart.json", "dist/main.js"]);
    assert.match(cart["dist/main.js"], /answer=42/);

    // What a phone installs it by, and what a link to it shows
    const manifest = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf-8"));
    assert.equal(manifest.name, "Web </script> Game");
    assert.match(html, /<link rel="manifest" href="manifest\.json" \/>/);
    assert.match(html, /<meta property="og:description" content="Jump &amp; run" \/>/);

    // A page of one's own gets the same, unless it says itself what it is
    const canvas = '<canvas id="canvas"></canvas>{{{ DITHR_SCRIPTS }}}';
    for (const [head, tagged, warned] of [
        ["<head><title>x</title></head>", true, false],
        ['<head><link rel="manifest" href="my.json"></head>', false, false],
        ["", false, true],
    ]) {
        fs.writeFileSync(path.join(dir, "shell.html"), head + canvas);
        const own = runExport(dir, "--web", "--web-shell", "shell.html");
        assert.equal(own.status, 0, own.stderr);
        const page = fs.readFileSync(path.join(out, "index.html"), "utf-8");
        assert.equal(page.includes('href="manifest.json"'), tagged, head);
        assert.equal(/no <\/head>/.test(own.stderr), warned, head);
    }

    // ... and then an export leaves its files alone, whatever they are called
    fs.writeFileSync(
        path.join(dir, "shell.html"),
        `<head><link rel="manifest" href="manifest.json"></head>${canvas}`,
    );
    for (const name of ["manifest.json", "icon-192.png"]) {
        fs.writeFileSync(path.join(out, name), "mine");
    }
    const kept = runExport(dir, "--web", "--web-shell", "shell.html");
    assert.equal(kept.status, 0, kept.stderr);
    assert.doesNotMatch(kept.stdout, /manifest\.json|icon-192/);
    for (const name of ["manifest.json", "icon-192.png"]) {
        assert.equal(fs.readFileSync(path.join(out, name), "utf-8"), "mine");
    }

    // An icon that can't be used stops the export before anything is written
    fs.rmSync(out, { recursive: true });
    fs.writeFileSync(path.join(dir, "icon.png"), encodePng(20, 16, Buffer.alloc(20 * 16 * 4)));
    const bad = runExport(dir, "--web");
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Cannot use the icon icon\.png: it is 20x16 pixels, .* square/);
    assert.ok(!fs.existsSync(out));
});
