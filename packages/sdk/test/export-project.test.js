"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { buildSync } = require("../lib/build-helper.js");
const { ExportError, exportProject } = require("../lib/export-project.js");

const FILES = {
    "cart.json": '{"title":"Space Game!","code":"dist/main.js"}\n',
    "src/main.ts": "const answer: number = 42;\n(globalThis as any).answer = answer;\n",
};

function makeProject(t, files = FILES) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-export-project-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

test("exportProject writes the cart file and says where", (t) => {
    const dir = makeProject(t);
    const lines = [];
    const written = exportProject(dir, { targets: ["cart"], log: (line) => lines.push(line) });
    assert.deepEqual(written, [
        { target: "cart", dir: path.join(dir, "build"), files: ["space-game.dithr"] },
    ]);
    assert.ok(fs.existsSync(path.join(dir, "build", "space-game.dithr")));
    assert.ok(lines.includes("Files in the cart (2):"));
    // With how much of the most the player opens it takes, rounded up
    assert.ok(
        lines.includes(
            "Cart file created: " + path.join("build", "space-game.dithr") + ", 0.01 of 4 MiB",
        ),
    );
});

test("exportProject resolves outDir against the project, not the current folder", (t) => {
    const dir = makeProject(t);
    const written = exportProject(dir, { targets: ["cart"], outDir: "out" });
    assert.equal(written[0].dir, path.join(dir, "out"));
    assert.ok(fs.existsSync(path.join(dir, "out", "space-game.dithr")));
});

test("keepDist leaves dist/ alone and exports the same cart file", (t) => {
    const dir = makeProject(t);
    const twin = makeProject(t);
    assert.equal(buildSync(dir), true);
    const dist = path.join(dir, "dist", "main.js");
    const before = fs.readFileSync(dist);

    exportProject(dir, { targets: ["cart"], keepDist: true });
    assert.ok(fs.readFileSync(dist).equals(before));
    // Unminified, as the dev build left it
    assert.match(before.toString("utf-8"), /answer = 42/);

    exportProject(twin, { targets: ["cart"] });
    const name = path.join("build", "space-game.dithr");
    assert.ok(fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(twin, name))));
});

test("a failing build throws ExportError and writes nothing", (t) => {
    for (const keepDist of [false, true]) {
        const dir = makeProject(t, { ...FILES, "src/main.ts": "const = ;\n" });
        const dist = path.join(dir, "dist", "main.js");
        fs.mkdirSync(path.dirname(dist), { recursive: true });
        fs.writeFileSync(dist, "// earlier build\n");

        assert.throws(
            () => exportProject(dir, { targets: ["cart"], keepDist }),
            (error) =>
                error instanceof ExportError &&
                error.message === "The build failed, so nothing was exported.",
        );
        assert.equal(fs.existsSync(path.join(dir, "build")), false);
        if (keepDist) assert.equal(fs.readFileSync(dist, "utf-8"), "// earlier build\n");
    }
});

test("a missing web shell is an ExportError", (t) => {
    const dir = makeProject(t);
    assert.throws(
        () => exportProject(dir, { targets: ["web"], webShell: "nope.html" }),
        (error) => error instanceof ExportError && error.message.length > 0,
    );
});

test("keepDist puts the fresh build in the cart however cart.json spells the path", (t) => {
    for (const spelled of ["dist//main.js", "dist/./main.js"]) {
        const dir = makeProject(t, {
            ...FILES,
            "cart.json": JSON.stringify({ title: "Space Game!", code: spelled }) + "\n",
            "dist/main.js": "// the last dev build\n",
        });
        const twin = makeProject(t, {
            ...FILES,
            "cart.json": JSON.stringify({ title: "Space Game!", code: spelled }) + "\n",
        });
        exportProject(dir, { targets: ["cart"], keepDist: true });
        exportProject(twin, { targets: ["cart"] });
        const name = path.join("build", "space-game.dithr");
        assert.ok(
            fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(twin, name))),
            spelled,
        );
        assert.equal(
            fs.readFileSync(path.join(dir, "dist", "main.js"), "utf-8"),
            "// the last dev build\n",
        );
    }
});

test("a file written outside the project is named as its folder was", (t) => {
    const dir = makeProject(t);
    const lines = [];
    const out = path.join("..", path.basename(dir) + "-out");
    t.after(() => fs.rmSync(path.resolve(dir, out), { recursive: true, force: true }));
    exportProject(dir, { targets: ["cart"], outDir: out, log: (line) => lines.push(line) });
    assert.ok(
        lines.includes(
            "Cart file created: " + path.join(out, "space-game.dithr") + ", 0.01 of 4 MiB",
        ),
    );
});
