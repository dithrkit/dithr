"use strict";

// What unpack does with a cart's package files, and where it writes.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { buildSync } = require("../lib/build-helper.js");
const { isRegistrySpec } = require("../lib/package-rewrite.js");
const { version: SDK_VERSION } = require("../package.json");
const { rawZip } = require("./raw-zip.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
const CART_JSON = Buffer.from('{"title":"P","code":"dist/main.js","cartFormat":1}\n');
const REGISTRY = "https://registry.npmjs.org/";

function tempDir(t) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-unpack-pkg-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function dithrkit(cwd, ...args) {
    return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf-8" });
}

function unpack(cwd, files, ...args) {
    const cartFile = path.join(cwd, "p.dithr");
    fs.writeFileSync(
        cartFile,
        rawZip([
            { name: "cart.json", data: CART_JSON },
            ...Object.entries(files).map(([name, text]) => ({ name, data: Buffer.from(text) })),
        ]),
    );
    return dithrkit(cwd, "unpack", cartFile, ...args);
}

function unpackedPackage(t, files) {
    const work = tempDir(t);
    const out = path.join(work, "out");
    const result = unpack(work, files, out);
    assert.equal(result.status, 0, result.stderr);
    const text = fs.readFileSync(path.join(out, "package.json"), "utf-8");
    const pkg = JSON.parse(text);
    // What every unpack adds (checked in unpack-hardening.test.js)
    delete pkg.gypfile;
    if (pkg.devDependencies?.["@dithrkit/sdk"] === `^${SDK_VERSION}`) {
        delete pkg.devDependencies["@dithrkit/sdk"];
        if (Object.keys(pkg.devDependencies).length === 0) delete pkg.devDependencies;
    }
    return { out, result, pkg };
}

// A lock whose registry address names a different package than its key
const SWAP_LOCK = JSON.stringify({
    lockfileVersion: 3,
    packages: {
        "node_modules/typescript": {
            resolved: `${REGISTRY}totally-not-ts/-/totally-not-ts-1.0.0.tgz`,
        },
    },
});

test("unpack never writes a lock file, and says so", (t) => {
    for (const name of [
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
        "pnpm-lock.yaml",
    ]) {
        const { out, result } = unpackedPackage(t, { "package.json": "{}", [name]: SWAP_LOCK });
        assert.ok(!fs.existsSync(path.join(out, name)), name);
        assert.ok(result.stdout.includes(`${name} left out; npm install makes a new one`), name);
    }
});

const HOSTILE = {
    "a workspaces field": [
        { workspaces: ["assets/kit"], devDependencies: { "@dithrkit/sdk": "^0.10.0" } },
        ["workspaces"],
    ],
    "a peerDependencies file: spec": [
        { peerDependencies: { typescript: "file:assets/ts" } },
        ["peerDependencies"],
    ],
    "optional and bundled dependencies": [
        {
            optionalDependencies: { x: "^1.0.0" },
            bundleDependencies: ["y"],
            bundledDependencies: ["y"],
        },
        ["optionalDependencies", "bundleDependencies", "bundledDependencies"],
    ],
    "overrides and resolutions": [
        { overrides: { typescript: "file:x" }, resolutions: { typescript: "file:x" } },
        ["overrides", "resolutions"],
    ],
    "bin, publishConfig, config and lifecycle scripts": [
        {
            bin: { x: "assets/x.js" },
            publishConfig: { registry: "https://example.com/" },
            config: { a: 1 },
            scripts: { postinstall: "node assets/x.js", preinstall: "x", start: "node x" },
        },
        [
            "bin",
            "publishConfig",
            "config",
            "scripts.postinstall",
            "scripts.preinstall",
            "scripts.start",
        ],
    ],
};

for (const [what, [source, expectDropped]] of Object.entries(HOSTILE)) {
    test(`unpack leaves ${what} out of package.json`, (t) => {
        const { pkg, result } = unpackedPackage(t, { "package.json": JSON.stringify(source) });
        const allowed = new Set(["devDependencies"]);
        for (const key of Object.keys(pkg)) assert.ok(allowed.has(key), key);
        assert.equal(pkg.scripts, undefined);
        for (const item of expectDropped) assert.ok(result.stdout.includes(item), item);
    });
}

test("unpack keeps only registry specs in dependencies and devDependencies", (t) => {
    const keep = {
        a: "^1.0.0",
        b: "~1.2.3",
        c: ">=1.0.0 <2.0.0",
        d: "1.x",
        e: "*",
        f: "latest",
        g: "next",
        h: "1.2.3 - 2.0.0",
        i: "^1.0.0 || ^2.0.0",
        "@scope/j": "5.0.0-beta.1",
    };
    const drop = {
        alias: "npm:other@1.0.0",
        swap: "https://example.com/x.tgz",
        file: "file:assets/x",
        link: "link:assets/x",
        gitp: "git+https://example.com/x.git",
        gh: "someone/x",
        ws: "workspace:*",
        path: "./assets/x",
        tar: "assets/x.tgz",
        tag: "file",
        two: "1.0.0 https://example.com/x.tgz",
        "../evil": "^1.0.0",
    };
    const { pkg, result } = unpackedPackage(t, {
        "package.json": JSON.stringify({
            dependencies: { ...keep, ...drop },
            devDependencies: drop,
        }),
    });
    assert.deepEqual(pkg.dependencies, keep);
    assert.equal(pkg.devDependencies, undefined);
    assert.ok(result.stdout.includes("dependencies.alias"));
});

test("unpack keeps the plain fields and the template's own scripts", (t) => {
    const { pkg } = unpackedPackage(t, {
        "package.json": JSON.stringify({
            name: "my-game",
            version: "1.2.3",
            description: "A game",
            private: true,
            type: "module",
            license: "MIT",
            author: "Me",
            scripts: { start: "dithrkit dev", build: "dithrkit build", test: "node x.js" },
            allowScripts: { esbuild: true },
        }),
    });
    assert.deepEqual(pkg, {
        name: "my-game",
        version: "1.2.3",
        description: "A game",
        private: true,
        type: "module",
        license: "MIT",
        author: "Me",
        scripts: { start: "dithrkit dev", build: "dithrkit build" },
        allowScripts: { esbuild: true },
    });
    const other = unpackedPackage(t, {
        "package.json": JSON.stringify({ allowScripts: { x: 1 } }),
    });
    assert.equal(other.pkg.allowScripts, undefined);
});

test("a nested package.json is rewritten too, and an unreadable one is left out", (t) => {
    const { out } = unpackedPackage(t, {
        "package.json": "{}",
        "assets/kit/package.json": JSON.stringify({ name: "@dithrkit/sdk", bin: { x: "x.js" } }),
        "assets/bad/package.json": "{ nope",
    });
    const kit = fs.readFileSync(path.join(out, "assets", "kit", "package.json"), "utf-8");
    assert.deepEqual(JSON.parse(kit), { name: "@dithrkit/sdk", gypfile: false });
    assert.ok(!fs.existsSync(path.join(out, "assets", "bad", "package.json")));
});

test("a created project keeps its package.json through export and unpack, without its lock", (t) => {
    const work = tempDir(t);
    assert.equal(dithrkit(work, "create", "game").status, 0);
    const project = path.join(work, "game");
    fs.writeFileSync(path.join(project, "package-lock.json"), SWAP_LOCK);
    const original = JSON.parse(fs.readFileSync(path.join(project, "package.json"), "utf-8"));
    assert.equal(dithrkit(project, "export", "--cart").status, 0);
    const out = path.join(work, "out");
    const result = dithrkit(work, "unpack", path.join(project, "build", "game.dithr"), out);
    assert.equal(result.status, 0, result.stderr);
    const unpacked = fs.readFileSync(path.join(out, "package.json"), "utf-8");
    assert.deepEqual(JSON.parse(unpacked), { ...original, gypfile: false });
    assert.ok(!fs.existsSync(path.join(out, "package-lock.json")));
    assert.ok(fs.existsSync(path.join(out, "src", "main.ts")));
    assert.ok(result.stdout.includes("package-lock.json left out"));
    assert.ok(!result.stdout.includes("package.json: left out"));
});

test("registry specs: ranges and tags in, everything else out", () => {
    for (const spec of ["^5.0.0", "5", "v1.2.3", "latest", "beta"]) {
        assert.ok(isRegistrySpec(spec), spec);
    }
    for (const spec of ["", "npm:x@1", "a:b", "x/y", " ^1", "1.0.0 foo", "github", 5, null]) {
        assert.ok(!isRegistrySpec(spec), String(spec));
    }
});

test("unpack refuses .npmrc", (t) => {
    const work = tempDir(t);
    const result = unpack(work, { ".npmrc": "registry=https://example.com/\n" }, "out");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.npmrc/);
    assert.deepEqual(fs.readdirSync(work), ["p.dithr"]);
});

test("unpack fills an existing empty folder in place, including .", (t) => {
    const work = tempDir(t);
    const dest = path.join(work, "dest");
    fs.mkdirSync(dest);
    const inode = fs.statSync(dest).ino;
    const cartFile = path.join(work, "p.dithr");
    fs.writeFileSync(
        cartFile,
        rawZip([
            { name: "cart.json", data: CART_JSON },
            { name: "src/main.ts", data: Buffer.from("1;\n") },
        ]),
    );
    const result = dithrkit(dest, "unpack", cartFile, ".");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.statSync(dest).ino, inode);
    assert.deepEqual(fs.readdirSync(dest).sort(), [".dithr", "cart.json", "src"]);
});

test(
    "a new project folder gets the mode mkdir would give it",
    { skip: process.platform === "win32" },
    (t) => {
        const work = tempDir(t);
        const result = unpack(work, {}, path.join(work, "out"));
        assert.equal(result.status, 0, result.stderr);
        const mode = fs.statSync(path.join(work, "out")).mode & 0o777;
        assert.equal(mode, 0o777 & ~process.umask());
    },
);

test("a build may read pnpm's .pnpm layout, but not other dot folders in node_modules", (t) => {
    const outer = tempDir(t);
    const write = (rel, text) => {
        const full = path.join(outer, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, text);
    };
    write("node_modules/.pnpm/foo@1.0.0/node_modules/foo/index.js", "module.exports = 1;\n");
    write("node_modules/.cache/node_modules/bar/index.js", "module.exports = 2;\n");
    write("node_modules/.vite/env.js", "module.exports = 3;\n");
    const project = path.join(outer, "project");
    write("project/cart.json", '{"code":"dist/main.js"}');
    const build = (entry) => {
        write("project/src/main.ts", `import x from "${entry}";\nexport const n = x;\n`);
        fs.rmSync(path.join(project, "dist"), { recursive: true, force: true });
        return buildSync(project);
    };
    assert.equal(build("../../node_modules/.pnpm/foo@1.0.0/node_modules/foo/index.js"), true);
    assert.equal(build("../../node_modules/.cache/node_modules/bar/index.js"), false);
    assert.equal(build("../../node_modules/.vite/env.js"), false);
});
