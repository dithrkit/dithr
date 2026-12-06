"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { unformattedFiles } = require("./prettier-check.js");

const DITHRKIT = path.resolve(__dirname, "..", "bin", "dithrkit.js");

for (const [label, args] of [
    ["JavaScript blank", []],
    ["TypeScript blank", ["--typescript"]],
    ["JavaScript platformer", ["--template", "platformer"]],
    ["TypeScript platformer", ["--typescript", "--template", "platformer"]],
]) {
    test(`create scaffolds a Prettier-formatted ${label} project`, async (t) => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-create-"));
        t.after(() => fs.rmSync(root, { recursive: true, force: true }));

        const result = spawnSync(process.execPath, [DITHRKIT, "create", "game", ...args], {
            cwd: root,
            encoding: "utf-8",
        });
        assert.equal(result.status, 0, result.stderr);

        const projectDir = path.join(root, "game");
        assert.deepEqual(await unformattedFiles(projectDir), []);

        const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf-8"));
        assert.equal(pkg.scripts["format:check"], "prettier --check .");
    });
}
