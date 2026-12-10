"use strict";

// What unpack refuses in a cart's package files, and where it writes.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { buildSync } = require("../lib/build-helper.js");
const { rawZip } = require("./raw-zip.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
const CART_JSON = Buffer.from('{"title":"P","code":"dist/main.js","cartFormat":1}\n');
const REGISTRY = "https://registry.npmjs.org/";

function tempDir(t) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-unpack-pkg-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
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
    return spawnSync(process.execPath, [cli, "unpack", cartFile, ...args], {
        cwd,
        encoding: "utf-8",
    });
}

const lock = (packages) => JSON.stringify({ lockfileVersion: 3, packages });
const good = { resolved: `${REGISTRY}typescript/-/typescript-5.0.0.tgz`, version: "5.0.0" };

const REFUSED = {
    "a resolved file: address": [
        "package-lock.json",
        lock({ "node_modules/typescript": { resolved: "file:assets/ts.tgz" } }),
        /node_modules\/typescript/,
    ],
    "a resolved https address on another host": [
        "package-lock.json",
        lock({ "node_modules/typescript": { resolved: "https://example.com/ts.tgz" } }),
        /not the npm registry/,
    ],
    "a resolved git address": [
        "package-lock.json",
        lock({ "node_modules/x": { resolved: "git+ssh://git@example.com/x.git#abc" } }),
        /not the npm registry/,
    ],
    "a link entry": [
        "package-lock.json",
        lock({ "node_modules/typescript": { resolved: "assets/ts", link: true } }),
        /is a link/,
    ],
    "a file: dependency inside the lock": [
        "package-lock.json",
        lock({ "": { devDependencies: { typescript: "file:assets/ts" } } }),
        /devDependencies\.typescript/,
    ],
    "a version 1 lock with a foreign address": [
        "package-lock.json",
        JSON.stringify({
            lockfileVersion: 1,
            dependencies: { a: { version: "1.0.0", dependencies: { b: { resolved: "file:b" } } } },
        }),
        /not the npm registry/,
    ],
    "a file: dependency in package.json": [
        "package.json",
        JSON.stringify({ devDependencies: { typescript: "file:assets/ts.tgz" } }),
        /devDependencies\.typescript/,
    ],
    "a git dependency in package.json": [
        "package.json",
        JSON.stringify({ dependencies: { x: "git+https://example.com/x.git" } }),
        /dependencies\.x/,
    ],
    "a user/repo dependency in package.json": [
        "package.json",
        JSON.stringify({ optionalDependencies: { x: "someone/x" } }),
        /optionalDependencies\.x/,
    ],
    "a link: override in package.json": [
        "package.json",
        JSON.stringify({ overrides: { typescript: { ".": "link:../ts" } } }),
        /overrides\.typescript/,
    ],
    "an unreadable lock": ["package-lock.json", "{ not json", /can't be read/],
};

for (const [what, [file, text, pattern]] of Object.entries(REFUSED)) {
    test(`unpack refuses ${what}, and writes nothing`, (t) => {
        const work = tempDir(t);
        const result = unpack(work, { [file]: text }, path.join(work, "out"));
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, pattern);
        assert.match(result.stderr, new RegExp(file.replace(".", "\\.")));
        assert.deepEqual(fs.readdirSync(work), ["p.dithr"]);
    });
}

test("unpack refuses .npmrc", (t) => {
    const work = tempDir(t);
    const result = unpack(work, { ".npmrc": "registry=https://example.com/\n" }, "out");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.npmrc/);
    assert.deepEqual(fs.readdirSync(work), ["p.dithr"]);
});

test("unpack accepts a normal lock and package.json, and says to read both", (t) => {
    const work = tempDir(t);
    const result = unpack(
        work,
        {
            "package.json": JSON.stringify({
                dependencies: { a: "^1.0.0", b: "npm:c@1.2.3", d: "latest", e: "~1.2.3" },
                devDependencies: { typescript: "^5.0.0", "@scope/x": ">=1 <2" },
            }),
            "package-lock.json": lock({
                "": { devDependencies: { typescript: "^5.0.0" } },
                "node_modules/typescript": good,
            }),
        },
        path.join(work, "out"),
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /read package\.json and package-lock\.json/);
});

test("unpack takes the package files an SDK export holds", (t) => {
    const work = tempDir(t);
    const project = path.join(work, "project");
    fs.cpSync(path.resolve(__dirname, "..", "..", "..", "examples", "hello_world"), project, {
        recursive: true,
        filter: (src) => !/node_modules|dist/.test(src),
    });
    let result = spawnSync(process.execPath, [cli, "export", "--cart"], {
        cwd: project,
        encoding: "utf-8",
    });
    assert.equal(result.status, 0, result.stderr);
    const out = path.join(work, "out");
    result = spawnSync(process.execPath, [cli, "unpack", path.join(project, "build"), out], {
        cwd: work,
        encoding: "utf-8",
    });
    // A folder: refused. The file inside is what unpack takes
    assert.equal(result.status, 1);
    const cartFile = fs.readdirSync(path.join(project, "build")).find((f) => f.endsWith(".dithr"));
    result = spawnSync(
        process.execPath,
        [cli, "unpack", path.join(project, "build", cartFile), out],
        {
            cwd: work,
            encoding: "utf-8",
        },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(out, "package-lock.json")));
});

test("unpack fills an existing empty folder in place, including .", (t) => {
    const work = tempDir(t);
    const dest = path.join(work, "dest");
    fs.mkdirSync(dest);
    const inode = fs.statSync(dest).ino;
    const cartFile = path.join(work, "p.dithr");
    const result = (() => {
        fs.writeFileSync(
            cartFile,
            rawZip([
                { name: "cart.json", data: CART_JSON },
                { name: "src/main.ts", data: Buffer.from("1;\n") },
            ]),
        );
        return spawnSync(process.execPath, [cli, "unpack", cartFile, "."], {
            cwd: dest,
            encoding: "utf-8",
        });
    })();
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
