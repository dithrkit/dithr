"use strict";

const assert = require("node:assert/strict");
const { ESLint } = require("eslint");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const config = require("../configs/eslint.config.js");
const test = require("node:test");

test("JavaScript config permits dithr lifecycle entry points", async () => {
    const eslint = new ESLint({
        cwd: path.resolve(__dirname, ".."),
        overrideConfigFile: true,
        overrideConfig: config.js,
    });
    const [result] = await eslint.lintText(
        "function _init() {}\nfunction _update(_dt) {}\nfunction _draw() {}\n",
        { filePath: path.resolve(__dirname, "..", "src", "main.js") },
    );

    assert.equal(
        result.errorCount,
        0,
        result.messages.map((message) => message.message).join("\n"),
    );
    assert.equal(result.warningCount, 0);
});

test("scaffolded JavaScript and TypeScript projects share the build command", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-scaffold-scripts-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    for (const [name, args] of [
        ["js-game", []],
        ["ts-game", ["--typescript"]],
    ]) {
        const result = spawnSync(
            process.execPath,
            [path.resolve(__dirname, "..", "bin", "dithrkit.js"), "create", name, ...args],
            { cwd: root, encoding: "utf-8" },
        );
        assert.equal(result.status, 0, result.stderr);

        const pkg = JSON.parse(fs.readFileSync(path.join(root, name, "package.json"), "utf-8"));
        assert.equal(pkg.scripts.build, "dithrkit build");
        assert.equal(typeof pkg.scripts.lint, "string");
        assert.equal(typeof pkg.scripts["format:check"], "string");
        assert.deepEqual(pkg.allowScripts, { esbuild: true });
    }
});

test("SDK web shell keeps the canvas within the viewport", () => {
    const sdkShell = fs.readFileSync(
        path.resolve(__dirname, "..", "templates", "shell.html"),
        "utf-8",
    );

    assert.match(sdkShell, /id="dithr-container"/);
    assert.match(sdkShell, /data-dithr-fullscreen/);
    assert.match(sdkShell, /max-width:\s*100vw/);
    assert.match(sdkShell, /max-height:\s*calc\(100vh/);
    assert.match(
        fs.readFileSync(path.resolve(__dirname, "..", "templates", "dithr-web.js"), "utf-8"),
        /ResizeObserver/,
    );
});

test("engine WASM builds generate their shell from the SDK shell and helper", () => {
    const cmake = fs.readFileSync(
        path.resolve(__dirname, "..", "..", "..", "CMakeLists.txt"),
        "utf-8",
    );

    assert.match(cmake, /packages\/sdk\/templates\/shell\.html/);
    assert.match(cmake, /packages\/sdk\/templates\/dithr-web\.js/);
    assert.ok(
        !fs.existsSync(
            path.resolve(__dirname, "..", "..", "..", "tools", "templates", "shell.html"),
        ),
    );
});
