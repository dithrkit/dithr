"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { generatePackageLoader, packFiles } = require("../lib/packager.js");

test("packFiles packs only the listed files in sorted order", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-packager-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

    fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "cart.json"), "{}");
    fs.writeFileSync(path.join(dir, "dist", "main.js"), "game");
    fs.writeFileSync(path.join(dir, "src", "main.ts"), "source");

    const result = packFiles(dir, ["dist/main.js", "cart.json"], "/cart");

    assert.deepEqual(result.files, [
        { filename: "/cart/cart.json", start: 0, end: 2 },
        { filename: "/cart/dist/main.js", start: 2, end: 6 },
    ]);
    assert.equal(result.dataBuffer.toString(), "{}game");
});

test("packFiles packs the text given for a path in place of its file", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-packager-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

    fs.writeFileSync(path.join(dir, "cart.json"), '{"editor":{}}');
    fs.writeFileSync(path.join(dir, "main.js"), "game");

    const result = packFiles(dir, ["cart.json", "main.js"], "/cart", { "cart.json": "{}" });

    assert.deepEqual(result.files, [
        { filename: "/cart/cart.json", start: 0, end: 2 },
        { filename: "/cart/main.js", start: 2, end: 6 },
    ]);
    assert.equal(result.dataBuffer.toString(), "{}game");
});

test("generatePackageLoader uses valid exported FS paths", () => {
    const loader = generatePackageLoader("dithr.data", [
        { filename: "/cart/src/main.js", start: 0, end: 4 },
    ]);

    assert.match(loader, /Module\.FS\.createPath\('\/', 'cart', true, true\)/);
    assert.match(loader, /Module\.FS\.createPath\('\/cart', 'src', true, true\)/);
    assert.match(loader, /Module\.FS\.createDataFile/);
    assert.doesNotMatch(loader, /FS_createPath|FS_createDataFile|\/\/cart/);
});

/**
 * Run a generated loader against a fake Emscripten Module.
 * `respond` resolves or rejects the fetch when called.
 */
function loadWithFakeRuntime(files, bytes, { runDeps = true } = {}) {
    const vm = require("node:vm");
    const created = [];
    const deps = new Set();
    const errors = [];
    let respond = null;
    const Module = {
        preRun: [],
        FS: {
            createPath() {},
            createDataFile(dir, name, data) {
                created.push(`${dir}/${name}:${Buffer.from(data).toString()}`);
            },
        },
    };
    if (runDeps) {
        Module.addRunDependency = (id) => deps.add(id);
        Module.removeRunDependency = (id) => deps.delete(id);
    }
    const fetch = () =>
        new Promise((resolve, reject) => {
            respond = (ok) =>
                ok
                    ? resolve({ ok: true, arrayBuffer: () => Promise.resolve(bytes) })
                    : reject(new Error("offline"));
        });
    const context = {
        Module,
        fetch,
        ArrayBuffer,
        Uint8Array,
        Error,
        console: { error: (msg) => errors.push(msg) },
    };
    vm.runInNewContext(generatePackageLoader("dithr.data", files), context);
    return { Module, created, deps, errors, respond: (ok) => respond(ok) };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const LOADER_FILES = [{ filename: "/cart/cart.json", start: 0, end: 2 }];

test("package loader holds the runtime until data arrives after preRun", async () => {
    const run = loadWithFakeRuntime(LOADER_FILES, new Uint8Array([123, 125]).buffer);
    assert.equal(run.Module.preRun.length, 1);

    run.Module.preRun[0]();
    assert.equal(run.deps.size, 1, "startup must wait for the data file");
    assert.deepEqual(run.created, []);

    run.respond(true);
    await flush();
    assert.deepEqual(run.created, ["/cart/cart.json:{}"]);
    assert.equal(run.deps.size, 0);
});

test("package loader uses data that arrived before preRun", async () => {
    const run = loadWithFakeRuntime(LOADER_FILES, new Uint8Array([123, 125]).buffer);
    run.respond(true);
    await flush();

    run.Module.preRun[0]();
    assert.deepEqual(run.created, ["/cart/cart.json:{}"]);
    assert.equal(run.deps.size, 0);
});

test("package loader reports a failed download and does not start the cart", async () => {
    const run = loadWithFakeRuntime(LOADER_FILES, null);
    run.Module.preRun[0]();
    run.respond(false);
    await flush();

    assert.equal(run.deps.size, 1);
    assert.deepEqual(run.created, []);
    assert.match(run.errors.join("\n"), /Failed to load dithr\.data: offline/);
});

test("package loader still loads data when the runtime lacks run dependencies", async () => {
    // @dithrkit/wasm builds before 0.6.1 export only FS
    const run = loadWithFakeRuntime(LOADER_FILES, new Uint8Array([123, 125]).buffer, {
        runDeps: false,
    });
    assert.doesNotThrow(() => run.Module.preRun[0]());
    run.respond(true);
    await flush();
    assert.deepEqual(run.created, ["/cart/cart.json:{}"]);
});

test("package loader reports data it cannot unpack", async () => {
    const run = loadWithFakeRuntime(LOADER_FILES, new Uint8Array([1]).buffer);
    run.Module.FS.createDataFile = () => {
        throw new Error("bad data");
    };
    run.Module.preRun[0]();
    run.respond(true);
    await flush();

    assert.equal(run.deps.size, 1);
    assert.match(run.errors.join("\n"), /Failed to load dithr\.data: bad data/);
});
