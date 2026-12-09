"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { buildSync, detectBuild, esbuildArgs, esbuildCommand } = require("../lib/build-helper.js");

test("buildSync runs the installed esbuild executable", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-build-helper-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(path.join(root, "cart.json"), JSON.stringify({ code: "dist/main.js" }));
    fs.writeFileSync(path.join(root, "src", "main.ts"), "export function answer() { return 42; }");

    assert.equal(buildSync(root), true);
    assert.match(fs.readFileSync(path.join(root, "dist", "main.js"), "utf-8"), /answer/);
});

test("detectBuild builds only TypeScript sources", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-build-helper-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(path.join(root, "cart.json"), JSON.stringify({ code: "dist/main.js" }));
    fs.writeFileSync(path.join(root, "src", "main.js"), "function _draw() {}");
    assert.equal(detectBuild(root), null);

    fs.writeFileSync(path.join(root, "src", "main.ts"), "export function _draw() {}");
    assert.deepEqual(detectBuild(root), {
        srcEntry: path.join(root, "src", "main.ts"),
        outFile: path.join(root, "dist", "main.js"),
    });
});

test("Windows esbuild launch uses Node for the JavaScript launcher", () => {
    const result = esbuildCommand(
        "C:\\project\\node_modules\\esbuild\\bin\\esbuild",
        ["a.ts"],
        "win32",
    );

    assert.equal(result.command, process.execPath);
    assert.deepEqual(result.args, ["C:\\project\\node_modules\\esbuild\\bin\\esbuild", "a.ts"]);
});

test("Unix esbuild launch uses the launcher directly", () => {
    const result = esbuildCommand("/project/node_modules/esbuild/bin/esbuild", ["a.ts"], "linux");

    assert.equal(result.command, "/project/node_modules/esbuild/bin/esbuild");
    assert.deepEqual(result.args, ["a.ts"]);
});

test("esbuildArgs is one call for every command, minified only when asked", () => {
    const info = { srcEntry: "src/main.ts", outFile: "dist/main.js" };

    assert.deepEqual(esbuildArgs(info), [
        "src/main.ts",
        "--bundle",
        "--format=esm",
        "--target=es2020",
        "--outfile=dist/main.js",
    ]);
    assert.deepEqual(esbuildArgs(info, { minify: true }), [...esbuildArgs(info), "--minify"]);
});
