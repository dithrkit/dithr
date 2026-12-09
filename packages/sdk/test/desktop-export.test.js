"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { readCartFile } = require("../lib/cart-reader.js");
const { otherCartFiles, writeDesktopExport } = require("../lib/desktop-export.js");

function tempDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-desktop-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function makeProject(root) {
    const cartDir = path.join(root, "project");
    fs.mkdirSync(path.join(cartDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(cartDir, "cart.json"), '{"title":"Desk Top","code":"main.js"}\n');
    fs.writeFileSync(path.join(cartDir, "main.js"), "// game\n");
    fs.writeFileSync(path.join(cartDir, "src", "main.ts"), "// source\n");
    const binary = path.join(root, "dithr");
    fs.writeFileSync(binary, "#!/bin/sh\n");
    return { cartDir, binary };
}

test("the desktop export puts the player beside one cart file", (t) => {
    const root = tempDir(t);
    const { cartDir, binary } = makeProject(root);
    const out = path.join(root, "out");

    const written = writeDesktopExport(cartDir, out, binary, { title: "Desk Top" });
    assert.deepEqual(written, { binaryName: "dithr", cartName: "desk-top.dithr" });
    assert.deepEqual(fs.readdirSync(out).sort(), ["desk-top.dithr", "dithr"]);
    if (process.platform !== "win32") {
        assert.equal(fs.statSync(path.join(out, "dithr")).mode & 0o777, 0o755);
    }
    const names = readCartFile(fs.readFileSync(path.join(out, "desk-top.dithr"))).map(
        (entry) => entry.name,
    );
    assert.deepEqual(names, ["cart.json", "main.js", "src/main.ts"]);

    // Again, over itself: the same files
    writeDesktopExport(cartDir, out, binary, { title: "Desk Top" });
    assert.deepEqual(fs.readdirSync(out).sort(), ["desk-top.dithr", "dithr"]);

    // Sealed: no source
    writeDesktopExport(cartDir, out, binary, { title: "Desk Top", sealed: true });
    const sealed = readCartFile(fs.readFileSync(path.join(out, "desk-top.dithr")));
    assert.deepEqual(
        sealed.map((entry) => entry.name),
        ["cart.json", "main.js"],
    );
    assert.equal(JSON.parse(sealed[0].data.toString()).sealed, true);
});

test("the desktop export won't leave two cart files beside the player", (t) => {
    const root = tempDir(t);
    const { cartDir, binary } = makeProject(root);
    const out = path.join(root, "out");
    fs.mkdirSync(path.join(out, "folder.dithr"), { recursive: true });
    fs.writeFileSync(path.join(out, "Desk-Top.DITHR"), "old");
    // The same name in another case is this export's own file, replaced
    assert.deepEqual(otherCartFiles(out, "desk-top.dithr"), []);

    fs.writeFileSync(path.join(out, "old-title.dithr"), "old");
    assert.deepEqual(otherCartFiles(out, "desk-top.dithr"), ["old-title.dithr"]);
    assert.throws(
        () => writeDesktopExport(cartDir, out, binary, { title: "Desk Top" }),
        /already holds old-title\.dithr/,
    );
    // Nothing was written
    assert.ok(!fs.existsSync(path.join(out, "dithr")));
    assert.equal(otherCartFiles(path.join(root, "nowhere"), "x.dithr").length, 0);
});

test("the desktop export checks the cart before writing anything", (t) => {
    const root = tempDir(t);
    const { cartDir, binary } = makeProject(root);
    fs.writeFileSync(
        path.join(cartDir, "cart.json"),
        '{"title":"Clash","code":"main.js","maps":["Level.json","level.json"]}\n',
    );
    fs.writeFileSync(path.join(cartDir, "Level.json"), "{}");
    fs.writeFileSync(path.join(cartDir, "level.json"), "{}");
    const out = path.join(root, "out");
    assert.throws(() => writeDesktopExport(cartDir, out, binary, { title: "Clash" }), /case/);
    assert.ok(!fs.existsSync(out));
});
