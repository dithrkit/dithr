"use strict";

// More of what unpack refuses, leaves out and adds: spec kinds, tool
// configuration, root files, the SDK dependency and look-alike names.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { nameProblem } = require("../lib/cart-writer.js");
const { isRegistrySpec } = require("../lib/package-rewrite.js");
const { version: SDK_VERSION } = require("../package.json");
const { rawZip } = require("./raw-zip.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
const CART_JSON = '{"title":"P","code":"dist/main.js","cartFormat":1}\n';

function tempDir(t) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-unpack-hard-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function unpack(cwd, files, out) {
    const cartFile = path.join(cwd, "p.dithr");
    const all = { "cart.json": CART_JSON, ...files };
    fs.writeFileSync(
        cartFile,
        rawZip(Object.entries(all).map(([name, text]) => ({ name, data: Buffer.from(text) }))),
    );
    return spawnSync(process.execPath, [cli, "unpack", cartFile, out], {
        cwd,
        encoding: "utf-8",
    });
}

function unpacked(t, files) {
    const work = tempDir(t);
    const out = path.join(work, "out");
    const result = unpack(work, files, out);
    assert.equal(result.status, 0, result.stderr);
    const file = path.join(out, "package.json");
    const pkg = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf-8")) : null;
    return { out, result, pkg };
}

// Spec kinds as npm itself reads them (npm-package-arg, bundled with npm)
function loadNpa() {
    const dir = path.join(path.dirname(process.execPath), "..", "lib", "node_modules", "npm");
    try {
        return require(path.join(dir, "node_modules", "npm-package-arg"));
    } catch {
        return null;
    }
}

const TARBALL_SPECS = [
    "evil.tgz",
    "EVIL.TGZ",
    "x.tar",
    "a.tar.gz",
    "1.0.0-a.tgz",
    "1.0.0+b.tgz",
    "v1.0.0-x.tar.gz",
    "1 || 2-a.tar",
    "^1.0.0 sdk.tgz",
    "a.git",
    "latest.v2",
];

test("a spec that ends like a tarball, or has a dot in a tag, is never a registry spec", () => {
    for (const spec of TARBALL_SPECS) assert.ok(!isRegistrySpec(spec), spec);
});

test("every spec kept is a version, range or tag to npm itself", (t) => {
    const npa = loadNpa();
    const accepted = [
        "^1.0.0",
        "~1.2.3",
        "1.x",
        "*",
        "latest",
        "next",
        "5",
        "1.2.3 - 2.0.0",
        "^1 || ^2",
        ">=1 <2",
        "5.0.0-beta.1",
        "v1.2.3",
        "beta-2",
        "x",
    ];
    for (const spec of accepted) {
        assert.ok(isRegistrySpec(spec), spec);
        if (!npa) continue;
        const type = npa.resolve("@dithrkit/sdk", spec, "/proj").type;
        assert.ok(["version", "range", "tag"].includes(type), `${spec} is ${type}`);
    }
    if (!npa) t.diagnostic("npm-package-arg is not next to this node; kinds not checked");
    const refused = [
        ...TARBALL_SPECS,
        "file:x",
        "npm:y@1",
        "x/y",
        "git+ssh://h/x",
        "./a",
        "github",
    ];
    for (const spec of refused) assert.ok(!isRegistrySpec(spec), spec);
});

test("a dependency on a tarball is left out of package.json", (t) => {
    const { pkg } = unpacked(t, {
        "package.json": JSON.stringify({
            devDependencies: { "@dithrkit/sdk": "sdk.tgz", esbuild: "0.0.1-e.tgz", ok: "^1.0.0" },
        }),
    });
    assert.deepEqual(pkg.devDependencies, { ok: "^1.0.0", "@dithrkit/sdk": `^${SDK_VERSION}` });
});

test("every rewritten package.json says gypfile: false", (t) => {
    const { pkg, out } = unpacked(t, {
        "package.json": JSON.stringify({ gypfile: true, name: "x" }),
        "assets/kit/package.json": "{}",
    });
    assert.equal(pkg.gypfile, false);
    const kit = fs.readFileSync(path.join(out, "assets", "kit", "package.json"), "utf-8");
    assert.equal(JSON.parse(kit).gypfile, false);
    // Only the root gets the SDK
    assert.equal(JSON.parse(kit).devDependencies, undefined);
});

for (const name of [
    "binding.gyp",
    "src/binding.gyp",
    "src/eslint.config.js",
    "eslint.config.mjs",
    "a/b/Prettier.Config.mjs",
    "pnpm-workspace.yaml",
    "bunfig.toml",
    "src/package.yaml",
    "Package.JSON5",
    ".yarnrc.yml",
    ".pnpmfile.cjs",
]) {
    test(`unpack refuses a cart holding the tool configuration ${name}`, (t) => {
        const work = tempDir(t);
        const result = unpack(work, { [name]: "x" }, path.join(work, "out"));
        assert.equal(result.status, 1, result.stdout);
        assert.ok(result.stderr.includes(JSON.stringify(name)), result.stderr);
        assert.deepEqual(fs.readdirSync(work), ["p.dithr"]);
    });
}

test("only a few kinds of file are written at the root", (t) => {
    const kept = [
        "cart.json",
        "tsconfig.json",
        "README.md",
        "LICENSE",
        "CREDITS.txt",
        "palette.hex",
        "map.json",
        "tiles.png",
        "boom.wav",
        "song.ogg",
        "main.js",
    ];
    const lost = ["evil.js", "install.sh", "Makefile", "notes.txt", "run.bat", "x.node", "lib.ts"];
    const files = {
        "cart.json": JSON.stringify({ code: "main.js", cartFormat: 1 }),
        "package.json": "{}",
        "src/evil.js": "x",
    };
    for (const name of [...kept.filter((n) => n !== "cart.json"), ...lost]) files[name] = "x";
    const { out, result } = unpacked(t, files);
    for (const name of kept) assert.ok(fs.existsSync(path.join(out, name)), name);
    for (const name of lost) {
        assert.ok(!fs.existsSync(path.join(out, name)), name);
        assert.ok(result.stdout.includes(`${name} left out: not a file a cart needs at its root`));
    }
    assert.ok(fs.existsSync(path.join(out, "src", "evil.js")));
});

test("the SDK is added when package.json has none, and the hint cannot fetch another dithrkit", (t) => {
    let r = unpacked(t, { "package.json": '{"name":"x"}' });
    assert.deepEqual(r.pkg.devDependencies, { "@dithrkit/sdk": `^${SDK_VERSION}` });
    assert.ok(r.result.stdout.includes(`added @dithrkit/sdk ^${SDK_VERSION} to devDependencies`));
    assert.ok(r.result.stdout.includes("npx --no-install dithrkit dev"));
    assert.ok(!/^ {2}npx dithrkit/m.test(r.result.stdout));

    r = unpacked(t, {
        "package.json": JSON.stringify({
            scripts: { start: "dithrkit dev" },
            devDependencies: { "@dithrkit/sdk": "^0.9.0" },
        }),
    });
    assert.deepEqual(r.pkg.devDependencies, { "@dithrkit/sdk": "^0.9.0" });
    assert.ok(r.result.stdout.includes("  npm start"));
    assert.ok(!r.result.stdout.includes("added @dithrkit/sdk"));

    // No package.json at all: none is invented, and the hint still cannot reach the registry
    r = unpacked(t, {});
    assert.equal(r.pkg, null);
    assert.ok(r.result.stdout.includes("npx --no-install dithrkit dev"));
});

test("names a file system would read as another name are refused", (t) => {
    for (const name of [
        "build.",
        "src/a. /x.ts",
        "dir /x",
        "node_modules‍/x",
        "node​_modules/x",
        "a﻿b",
        "a­b",
        "a️b",
        "a⁠b",
        "a\u{e0001}b",
    ]) {
        assert.ok(nameProblem(name), JSON.stringify(name));
    }
    assert.equal(nameProblem("src/é.ts"), null);
    const work = tempDir(t);
    const result = unpack(work, { "node_modules‍/x": "x" }, path.join(work, "out"));
    assert.equal(result.status, 1);
    assert.deepEqual(fs.readdirSync(work), ["p.dithr"]);
});

test("no lock file is on disk after unpack, under any of its canonical names", (t) => {
    const lockNames = [
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
        "pnpm-lock.yaml",
        "bun.lock",
    ];
    const files = { "package.json": "{}" };
    for (const name of lockNames) files[name] = "{}";
    const { out } = unpacked(t, files);
    const found = fs.readdirSync(out, { recursive: true }).map((n) => path.basename(String(n)));
    for (const name of lockNames) assert.ok(!found.includes(name), name);
});
