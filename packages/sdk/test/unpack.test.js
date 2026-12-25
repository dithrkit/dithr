"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { writeZip } = require("../lib/cart-writer.js");
const { drawCartridge } = require("../lib/cartridge.js");
const { version: SDK_VERSION } = require("../package.json");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

function tempDir(t, prefix) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function makeCart(t, files) {
    const dir = tempDir(t, "dithr-unpack-cart-");
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

function run(cwd, ...args) {
    return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf-8" });
}

/** Every file under dir, relative, with its contents */
function tree(dir) {
    const out = {};
    for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const full = path.join(entry.parentPath, entry.name);
        out[path.relative(dir, full).split(path.sep).join("/")] = fs.readFileSync(full, "utf-8");
    }
    return out;
}

const PROJECT = {
    "cart.json": '{"title":"Round Trip","code":"dist/main.js","editor":{"indent":4}}\n',
    "src/main.ts": "const answer: number = 42;\n(globalThis as any).answer = answer;\n",
    "src/lib/util.ts": "export const one = 1;\n",
    // As unpack writes it, so a second export gives the same cart file
    "package.json": `{\n  "name": "round-trip",\n  "devDependencies": {\n    "@dithrkit/sdk": "^${SDK_VERSION}"\n  },\n  "gypfile": false\n}\n`,
    "tsconfig.json": "{}\n",
    ".env": "SECRET=1\n",
};

test("unpack makes a project from an exported cart file", (t) => {
    const project = makeCart(t, {
        ...PROJECT,
        "cart.json":
            '{"title":"Round Trip","code":"dist/main.js","web":{"shell":"web/shell.html"}}\n',
        "web/shell.html": "<canvas id=canvas>\n",
    });
    let result = run(project, "export", "--cart", "--source");
    assert.equal(result.status, 0, result.stderr);

    const work = tempDir(t, "dithr-unpack-out-");
    const cartFile = path.join(project, "build", "round-trip-source.dithr");
    result = run(work, "unpack", cartFile);
    assert.equal(result.status, 0, result.stderr);
    // The default folder is named for the file, here
    const out = path.join(work, "round-trip-source");
    assert.match(result.stdout, /Unpacked \d+ files into round-trip-source\//);
    assert.match(result.stdout, /read package\.json/);
    assert.match(result.stdout, /dithrkit dev/);
    assert.ok(fs.statSync(path.join(out, ".dithr")).isDirectory());
    // Nothing installed
    assert.ok(!fs.existsSync(path.join(out, "node_modules")));

    const files = tree(out);
    assert.deepEqual(Object.keys(files).sort(), [
        "cart.json",
        "dist/main.js",
        "package.json",
        "src/lib/util.ts",
        "src/main.ts",
        "tsconfig.json",
        "web/shell.html",
    ]);
    for (const name of ["src/main.ts", "src/lib/util.ts", "package.json", "tsconfig.json"]) {
        assert.equal(files[name], PROJECT[name]);
    }
    assert.match(files["dist/main.js"], /answer = 42/);
    assert.equal(JSON.parse(files["cart.json"]).cartFormat, 3);

    // The project builds and exports again, to the same files
    result = run(out, "export", "--cart", "--source");
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
        fs.readFileSync(path.join(out, "build", "round-trip-source.dithr")),
        fs.readFileSync(cartFile),
    );
});

test("unpack keeps a page at the root when cart.json names it for web exports", (t) => {
    for (const [shell, kept] of [
        ["shell.html", true],
        [".\\shell.html", true],
        ["web/other.html", false],
    ]) {
        const project = makeCart(t, {
            ...PROJECT,
            "cart.json": JSON.stringify({ title: "Page", code: "dist/main.js", web: { shell } }),
            "shell.html": "<canvas id=canvas>\n",
        });
        let result = run(project, "export", "--cart", "--source");
        assert.equal(result.status, 0, result.stderr);
        const work = tempDir(t, "dithr-unpack-shell-");
        result = run(work, "unpack", path.join(project, "build", "page-source.dithr"));
        assert.equal(result.status, 0, result.stderr);
        assert.equal(fs.existsSync(path.join(work, "page-source", "shell.html")), kept, shell);
    }
});

test("unpack writes into a named folder that is new or empty", (t) => {
    const work = tempDir(t, "dithr-unpack-named-");
    const cartFile = path.join(work, "game.dithr");
    fs.writeFileSync(
        cartFile,
        writeZip([
            { name: "cart.json", data: Buffer.from('{"code":"main.js","cartFormat":1}') },
            { name: "main.js", data: Buffer.from("// game\n") },
        ]),
    );

    fs.mkdirSync(path.join(work, "empty"));
    let result = run(work, "unpack", "game.dithr", "empty");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(work, "empty", "main.js"), "utf-8"), "// game\n");

    result = run(work, "unpack", "game.dithr", "new/deeper");
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(work, "new", "deeper", "cart.json")));

    // A folder with anything in it, even a dot file, is left alone
    fs.mkdirSync(path.join(work, "busy"));
    fs.writeFileSync(path.join(work, "busy", ".keep"), "");
    result = run(work, "unpack", "game.dithr", "busy");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not empty/);
    assert.deepEqual(fs.readdirSync(path.join(work, "busy")), [".keep"]);
    // ...and so is a file
    result = run(work, "unpack", "game.dithr", "game.dithr");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is not empty/);
});

test("unpack opens a cart in a picture, and says when a picture has none", (t) => {
    const project = makeCart(t, PROJECT);
    let result = run(project, "export", "--png", "--source");
    assert.equal(result.status, 0, result.stderr);
    const made = path.join(project, "build", "round-trip-source.dithr.png");

    const work = tempDir(t, "dithr-unpack-png-");
    result = run(work, "unpack", made);
    assert.equal(result.status, 0, result.stderr);
    const unpacked = path.join(work, "round-trip-source", "src", "main.ts");
    assert.equal(fs.readFileSync(unpacked, "utf-8"), PROJECT["src/main.ts"]);

    // As a browser names a second download, and as a person may name it
    for (const [name, folder] of [
        ["again.dithr (1).png", "again"],
        ["my-game-1.5.png", "my-game-1.5"],
    ]) {
        fs.copyFileSync(made, path.join(work, name));
        result = run(work, "unpack", name);
        assert.equal(result.status, 0, result.stderr);
        assert.ok(fs.existsSync(path.join(work, folder, "cart.json")), folder);
    }
    result = run(work, "dev", "my-game-1.5.png");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /dithrkit unpack my-game-1\.5\.png/);

    // As a site leaves it that saves pictures again: the picture, and no cart
    const bare = path.join(work, "bare.png");
    fs.writeFileSync(bare, drawCartridge({ title: "Round Trip" }));
    result = run(work, "unpack", bare);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /The picture has no cart in it/);
    assert.ok(!fs.existsSync(path.join(work, "bare")));
});

test("unpack refuses carts without their source, newer formats and broken files, writing nothing", (t) => {
    const work = tempDir(t, "dithr-unpack-refuse-");
    const cases = [
        ['{"code":"main.js","cartFormat":1,"sealed":true}', /without its source/],
        ['{"code":"main.js","sealed":1}', /without its source/],
        ['{"code":"main.js","cartFormat":4}', /newer dithrkit/],
        ['{"code":"main.js","cartFormat":-1}', /newer dithrkit/],
        ['{"code":"main.js","cartFormat":"1"}', /newer dithrkit/],
        ['{"code":"main.js","cartFormat":null}', /newer dithrkit/],
        ["{not json", /can't be read/],
        ["[1]", /can't be read/],
        ["null", /can't be read/],
    ];
    for (const [json, pattern] of cases) {
        fs.writeFileSync(
            path.join(work, "x.dithr"),
            writeZip([
                { name: "cart.json", data: Buffer.from(json) },
                { name: "main.js", data: Buffer.from("//") },
            ]),
        );
        const result = run(work, "unpack", "x.dithr");
        assert.equal(result.status, 1, json);
        assert.match(result.stderr, pattern, json);
        assert.ok(!fs.existsSync(path.join(work, "x")), json);
    }

    fs.writeFileSync(
        path.join(work, "x.dithr"),
        writeZip([{ name: "main.js", data: Buffer.from("//") }]),
    );
    let result = run(work, "unpack", "x.dithr");
    assert.match(result.stderr, /no cart\.json/);
    // The player opens a cart file of at most 4 MiB, picture and all
    fs.writeFileSync(path.join(work, "x.dithr"), Buffer.alloc(4 * 1024 * 1024 + 1));
    result = run(work, "unpack", "x.dithr");
    assert.match(
        result.stderr,
        /Cannot unpack .*x\.dithr: The cart file is 4\.1 MiB; the most a cart file may be is 4 MiB/,
    );
    fs.writeFileSync(path.join(work, "x.dithr"), Buffer.alloc(4 * 1024 * 1024));
    result = run(work, "unpack", "x.dithr");
    assert.match(result.stderr, /Cannot unpack .*Not a cart file/);
    fs.writeFileSync(path.join(work, "x.dithr"), "not a zip");
    result = run(work, "unpack", "x.dithr");
    assert.match(result.stderr, /Cannot unpack .*Not a cart file/);
    assert.ok(!fs.existsSync(path.join(work, "x")));

    result = run(work, "unpack", "missing.dithr");
    assert.match(result.stderr, /No cart file at/);
    result = run(work, "unpack", ".");
    assert.match(result.stderr, /is a folder already/);
    result = run(work, "unpack");
    assert.equal(result.status, 1);
    assert.match(result.stdout, /Usage: dithrkit unpack/);
    result = run(work, "unpack", "x.dithr", "--force");
    assert.match(result.stderr, /Unknown option: --force/);
    result = run(work, "unpack", "--help");
    assert.equal(result.status, 0);
});

test("dev points cart files at unpack", (t) => {
    const work = tempDir(t, "dithr-unpack-dev-");
    fs.writeFileSync(path.join(work, "game.dithr"), "");
    const result = run(work, "dev", "game.dithr");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /opens project folders/);
    assert.match(result.stderr, /dithrkit unpack game\.dithr/);
});
