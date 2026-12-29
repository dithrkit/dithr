"use strict";

// The small games in the guides are there to be copied. This reads them from a guide, and checks
// and builds them as a new project would.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");
const { ESLint } = require("eslint");
const config = require("../configs/eslint.config.js");
const { buildSync } = require("../lib/build-helper.js");
const { scaffoldProject } = require("../lib/scaffold.js");

const SDK = path.resolve(__dirname, "..");

/** The files of the games in a guide of docs/, by name and text: each begins with a comment that names it */
function guideFiles(name) {
    const guide = fs.readFileSync(path.join(SDK, "..", "..", "docs", name), "utf8");
    return [...guide.replaceAll("\r\n", "\n").matchAll(/```ts\n\/\/ (src\/\S+)\n([^]*?)```/g)].map(
        (m) => [m[1], m[2]],
    );
}

/** A new project with one of the games. */
function project(t, files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-guide-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "game");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    scaffoldProject({ dir, name: "Game", safeName: "game", template: "blank" });
    const installed = path.join(dir, "node_modules", "@dithrkit", "sdk");
    for (const part of ["package.json", "configs", "types"]) {
        fs.cpSync(path.join(SDK, part), path.join(installed, part), { recursive: true });
    }
    for (const [name, text] of files) fs.writeFileSync(path.join(dir, name), text);
    return dir;
}

/** What it builds to, to run as a script: its functions are global then */
function bundle(t, files) {
    const dir = project(t, files);
    assert.equal(buildSync(dir, { quiet: true }), true);
    const text = fs.readFileSync(path.join(dir, "dist", "main.js"), "utf8");
    // Without the list of exports at the end
    return text.replace(/^export \{[^}]*\};?/m, "");
}

/** Whether it type-checks and passes lint */
async function check(t, files) {
    const file = path.join(project(t, files), "tsconfig.json");
    const parsed = ts.getParsedCommandLineOfConfigFile(file, {}, ts.sys);
    const errors = ts.getPreEmitDiagnostics(ts.createProgram(parsed.fileNames, parsed.options));
    assert.deepEqual(
        errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
        [],
    );
    const eslint = new ESLint({
        cwd: SDK,
        overrideConfigFile: true,
        overrideConfig: config.ts,
    });
    for (const [name, text] of files) {
        const [result] = await eslint.lintText(text, { filePath: path.join(SDK, name) });
        assert.deepEqual(
            result.messages.map((m) => `${name}:${m.line}: ${m.message}`),
            [],
        );
    }
}

module.exports = { guideFiles, bundle, check };
