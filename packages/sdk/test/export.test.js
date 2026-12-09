"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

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

    const file = fs.readFileSync(path.join(dir, "build", "space-game.dithr"));
    const text = file.toString("latin1");
    // Stored, so the built code and the exported cart.json are readable in it
    assert.match(text, /answer = 42/);
    assert.doesNotMatch(text, /stale: an old build/);
    assert.match(text, /"cartFormat": 1/);
    assert.doesNotMatch(text, /"editor"/);
    assert.doesNotMatch(text, /SECRET/);
    assert.match(text, /src\/main\.ts/);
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

test("export --sealed leaves out the source and minifies the code", (t) => {
    const dir = makeTsCart(t, {
        "cart.json": '{"title":"Sealed","code":"dist/main.js"}\n',
        "src/main.ts":
            "const longVariableName: number = 42;\n(globalThis as any).answer = longVariableName;\n",
        "package.json": "{}\n",
        "tsconfig.json": "{}\n",
    });

    const result = runExport(dir, "--cart", "--sealed");
    assert.equal(result.status, 0, result.stderr);
    const text = fs.readFileSync(path.join(dir, "build", "sealed.dithr")).toString("latin1");
    assert.match(text, /"sealed": true/);
    assert.match(text, /dist\/main\.js/);
    assert.doesNotMatch(text, /src\/main\.ts|package\.json|tsconfig\.json/);
    // Minified: the long local name is gone, the value kept
    assert.doesNotMatch(text, /longVariableName/);
    assert.match(text, /answer/);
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
        "cart.json": '{"title":"Web </script> Game","code":"dist/main.js"}\n',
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
        "dithr-web.js",
        "dithr.js",
        "dithr.wasm",
        "index.html",
        "web-script-game.dithr",
    ]);
    const html = fs.readFileSync(path.join(out, "index.html"), "utf-8");
    const config = html.match(/window\.__dithrWebConfig=(.*?);<\/script>/);
    assert.ok(config, html);
    assert.doesNotMatch(config[1], /<\/script>/);
    assert.deepEqual(JSON.parse(config[1]).carts, [
        { url: "web-script-game.dithr", title: "Web </script> Game" },
    ]);
    // The helper loads before the runtime, so its hook is in place in time
    assert.ok(html.indexOf("dithr-web.js") < html.indexOf('src="dithr.js"'));
    const cartFile = fs.readFileSync(path.join(out, "web-script-game.dithr")).toString("latin1");
    assert.match(cartFile, /answer = 42/);
});
