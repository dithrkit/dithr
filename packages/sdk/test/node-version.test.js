"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
    checkNodeVersion,
    isAtLeast,
    minimumNode,
    parseVersion,
} = require("../lib/node-version.js");

test("parseVersion reads plain, v-prefixed and range versions", () => {
    assert.deepEqual(parseVersion("20.11.0"), [20, 11, 0]);
    assert.deepEqual(parseVersion("v26.13.1"), [26, 13, 1]);
    assert.deepEqual(parseVersion(">=22.14.0"), [22, 14, 0]);
    assert.deepEqual(parseVersion("22"), [22, 0, 0]);
});

test("isAtLeast compares major, minor and patch", () => {
    assert.ok(isAtLeast("22.14.0", "22.14.0"));
    assert.ok(isAtLeast("22.14.1", "22.14.0"));
    assert.ok(isAtLeast("23.0.0", "22.14.0"));
    assert.ok(!isAtLeast("22.13.9", "22.14.0"));
    assert.ok(!isAtLeast("20.11.0", "22.14.0"));
});

test("minimumNode matches the SDK and create engines fields", () => {
    const sdk = require("../package.json");
    const create = require("../../create/package.json");
    assert.equal(`>=${minimumNode()}`, sdk.engines.node);
    assert.equal(create.engines.node, sdk.engines.node);
});

test("an old Node gets advice and exit code 1", () => {
    const lines = [];
    let code;
    const ok = checkNodeVersion({
        current: "20.11.0",
        error: (msg) => lines.push(msg),
        exit: (c) => {
            code = c;
        },
    });
    assert.equal(ok, false);
    assert.equal(code, 1);
    assert.match(
        lines.join("\n"),
        new RegExp(`needs Node.js ${minimumNode()} or newer; this is Node.js 20.11.0`),
    );
    assert.match(lines.join("\n"), /npm install again/);
});

test("a supported Node passes silently", () => {
    const ok = checkNodeVersion({
        current: minimumNode(),
        error: () => assert.fail("no output expected"),
        exit: () => assert.fail("no exit expected"),
    });
    assert.equal(ok, true);
});

test("dithrkit runs the check before any command", (t) => {
    if (!isAtLeast(process.versions.node, minimumNode())) {
        t.skip("this Node is too old for the CLI to start");
        return;
    }
    const bin = path.join(__dirname, "..", "bin", "dithrkit.js");
    const result = spawnSync(process.execPath, [bin, "--version"], { encoding: "utf-8" });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), require("../package.json").version);
});

test("npm create can load the check through the package exports", () => {
    const sdk = require("../package.json");
    assert.equal(sdk.exports["./lib/node-version.js"], "./lib/node-version.js");
    assert.match(
        require("node:fs").readFileSync(
            path.join(__dirname, "..", "..", "create", "index.js"),
            "utf-8",
        ),
        /require\("@dithrkit\/sdk\/lib\/node-version\.js"\)\.checkNodeVersion\(\)/,
    );
});
