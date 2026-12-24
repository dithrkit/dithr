"use strict";

// Opening a project or cart file that somebody else made: what the SDK refuses
// to write, run, bundle or ship.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { hasBinary } = require("../lib/binary.js");
const { buildSync, detectBuild } = require("../lib/build-helper.js");
const { readCartFile } = require("../lib/cart-reader.js");
const { cartFileList } = require("../lib/cart-writer.js");
const { exportedCartJson, isRuntimeFile, runtimeFiles } = require("../lib/cart-files.js");
const { findTsc } = require("../lib/dev-messages.js");
const { startedFromProject } = require("../lib/project-trust.js");
const { rawZip } = require("./raw-zip.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");

function tempDir(t, prefix = "dithr-stranger-") {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function writeFiles(dir, files) {
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

function run(cwd, ...args) {
    return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf-8", timeout: 60000 });
}

const GAME = "(globalThis as any).answer = 42;\n";

// S1: where the build may write

const HOSTILE_CODE = "dist/../../escaped.js";

function hostileProject(t) {
    const outer = tempDir(t);
    const project = path.join(outer, "project");
    writeFiles(project, {
        "cart.json": JSON.stringify({ title: "Hostile", code: HOSTILE_CODE }),
        "src/escaped.ts": GAME,
    });
    return { outer, project };
}

for (const command of [["build"], ["run"], ["export", "--cart"]]) {
    test(`${command[0]} refuses a code path that leaves dist/, and writes nothing`, (t) => {
        const { outer, project } = hostileProject(t);
        const result = run(project, ...command);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stderr, /not inside dist\//);
        assert.ok(!fs.existsSync(path.join(outer, "escaped.js")));
        assert.ok(!fs.existsSync(path.join(project, "build")));
    });
}

for (const command of [["build"], ["run"], ["export", "--cart"], ["dev"]]) {
    test(`${command[0]} refuses a project of a newer format, and writes nothing`, (t) => {
        const project = writeFiles(tempDir(t), {
            "cart.json": JSON.stringify({ title: "Newer", code: "dist/main.js", cartFormat: 4 }),
            "src/main.ts": GAME,
        });
        const result = run(project, ...command);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stderr, /cartFormat 4, made by a newer dithr\. This one opens up to 3/);
        assert.ok(!fs.existsSync(path.join(project, "dist")));
        assert.ok(!fs.existsSync(path.join(project, "build")));
    });
}

test("dev refuses a code path that leaves dist/, and writes nothing", (t) => {
    const { outer, project } = hostileProject(t);
    const result = run(project, "dev");
    assert.notEqual(result.status, 0);
    assert.ok(!fs.existsSync(path.join(outer, "escaped.js")));
    // What dev builds with is the same check
    assert.throws(() => detectBuild(project), /not inside dist\//);
});

test("detectBuild and buildSync refuse code that is not a string or not under dist/", (t) => {
    const dir = tempDir(t);
    writeFiles(dir, { "src/main.ts": GAME });
    for (const code of [5, ["dist/main.js"], { a: 1 }]) {
        fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify({ code }));
        assert.throws(() => detectBuild(dir), /code must be a string/);
    }
    for (const code of ["dist/", "dist/.", "dist/../x.js", "dist/a/../../x.js"]) {
        fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify({ code }));
        assert.throws(() => detectBuild(dir), /cart\.json: code/, code);
        assert.equal(buildSync(dir), false, code);
    }
    // Not a build output: nothing to build, nothing written
    fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify({ code: "../x.js" }));
    assert.equal(detectBuild(dir), null);
    // Inside dist/ is fine, in a folder of its own too
    fs.writeFileSync(path.join(dir, "cart.json"), JSON.stringify({ code: "dist/a/main.js" }));
    assert.equal(detectBuild(dir).outFile, path.join(dir, "dist", "a", "main.js"));
});

test(
    "a dist/ that is a link out of the project is refused",
    { skip: process.platform === "win32" },
    (t) => {
        const outer = tempDir(t);
        const project = path.join(outer, "project");
        const elsewhere = path.join(outer, "elsewhere");
        fs.mkdirSync(elsewhere);
        writeFiles(project, { "cart.json": '{"code":"dist/main.js"}', "src/main.ts": GAME });
        fs.symlinkSync(elsewhere, path.join(project, "dist"));
        assert.throws(() => detectBuild(project), /leads out of the project/);
        assert.equal(buildSync(project), false);
        assert.deepEqual(fs.readdirSync(elsewhere), []);
    },
);

// S2: the TypeScript compiler dev runs

test("findTsc runs only a compiler that really lives in the project's node_modules", (t) => {
    const outer = tempDir(t);
    const tscAt = (dir) => {
        writeFiles(dir, {
            "typescript/bin/tsc": "",
            "typescript/package.json": '{"name":"typescript"}',
        });
    };

    // In a folder above the project: not the project's own
    const above = path.join(outer, "above");
    tscAt(path.join(above, "node_modules"));
    writeFiles(path.join(above, "project"), { "tsconfig.json": "{}" });
    assert.match(findTsc(path.join(above, "project"), true).off, /not inside the project's own/);

    // In the project, but only by a link that leads out
    if (process.platform !== "win32") {
        const linked = path.join(outer, "linked");
        tscAt(path.join(outer, "elsewhere"));
        fs.mkdirSync(path.join(linked, "node_modules"), { recursive: true });
        fs.symlinkSync(
            path.join(outer, "elsewhere", "typescript"),
            path.join(linked, "node_modules", "typescript"),
        );
        writeFiles(linked, { "tsconfig.json": "{}" });
        assert.match(findTsc(linked, true).off, /not inside the project's own/);
    }

    // Really inside
    const own = path.join(outer, "own");
    tscAt(path.join(own, "node_modules"));
    writeFiles(own, { "tsconfig.json": "{}" });
    assert.equal(
        fs.realpathSync(findTsc(own, true).tsc),
        fs.realpathSync(path.join(own, "node_modules", "typescript", "bin", "tsc")),
    );
    // This test was not started from the project, so its compiler is not to run
    assert.match(findTsc(own).off, /not started from the project's own.*--trust-project/);
});

test("startedFromProject goes by the path the program was started by", (t) => {
    const outer = tempDir(t);
    const project = path.join(outer, "project");
    const bin = path.join("@dithrkit", "sdk", "bin", "dithrkit.js");
    const installed = path.join(outer, "global", "node_modules");
    writeFiles(project, { "cart.json": "{}" });
    writeFiles(installed, { "@dithrkit/sdk/bin/dithrkit.js": "" });

    // No node_modules, and then one with a link to an SDK installed elsewhere
    assert.equal(startedFromProject(project, path.join(installed, bin)), false);
    fs.mkdirSync(path.join(project, "node_modules", "@dithrkit"), { recursive: true });
    fs.symlinkSync(
        path.join(installed, "@dithrkit", "sdk"),
        path.join(project, "node_modules", "@dithrkit", "sdk"),
        "junction",
    );
    // That SDK, started from its own place, is still not the project's
    assert.equal(startedFromProject(project, path.join(installed, bin)), false);
    assert.equal(startedFromProject(project, path.join(outer, "bin", "dithrkit")), false);
    assert.equal(startedFromProject(project, path.join(project, "dithrkit.js")), false);
    for (const none of [undefined, ""]) assert.equal(startedFromProject(project, none), false);

    // Started by its path in the project, as `npm start` does
    for (const script of [bin, path.join(".bin", "dithrkit")]) {
        const started = path.join(project, "node_modules", script);
        assert.equal(startedFromProject(project, started), true, script);
        // Which says nothing of another project
        assert.equal(startedFromProject(path.join(outer, "global"), started), false);
    }

    // A node_modules that is a link to the one the program was started from
    const linked = path.join(outer, "linked");
    writeFiles(linked, { "cart.json": "{}" });
    fs.symlinkSync(installed, path.join(linked, "node_modules"), "junction");
    assert.equal(startedFromProject(linked, path.join(installed, bin)), false);
    assert.equal(startedFromProject(path.join(outer, "global"), path.join(installed, bin)), true);

    // A project reached by a link is the same project
    fs.symlinkSync(project, path.join(outer, "link"), "junction");
    const started = path.join(project, "node_modules", bin);
    assert.equal(startedFromProject(path.join(outer, "link"), started), true);
});

// S3: unpack

const CART_JSON = Buffer.from('{"title":"Stranger","code":"dist/main.js","cartFormat":1}\n');

for (const name of [
    ".npmrc",
    ".git/config",
    ".dithr/state.json",
    "node_modules/pkg/index.js",
    "build/web/index.html",
    "Node_Modules/pkg/index.js",
    "NODE_MODULES/typescript/bin/tsc",
    "node_moduleſ/typescript/bin/tsc",
    "Build/web/index.html",
    "buıld/x",
    "build／x",
    "src/.env",
]) {
    test(`unpack refuses a cart holding ${name}, and writes nothing`, (t) => {
        const work = tempDir(t);
        const cartFile = path.join(work, "stranger.dithr");
        fs.writeFileSync(
            cartFile,
            rawZip([
                { name: "cart.json", data: CART_JSON },
                { name: "dist/main.js", data: Buffer.from("1;\n") },
                { name: name, data: Buffer.from("x") },
            ]),
        );
        const out = path.join(work, "out");
        const result = run(work, "unpack", cartFile, out);
        assert.equal(result.status, 1, result.stdout);
        assert.ok(result.stderr.includes(JSON.stringify(name)), result.stderr);
        assert.ok(!fs.existsSync(out));
        // No staging folder is left beside it
        assert.deepEqual(fs.readdirSync(work).sort(), ["stranger.dithr"]);
    });
}

test("unpack refuses a folder entry that is a dot folder", (t) => {
    const work = tempDir(t);
    const cartFile = path.join(work, "stranger.dithr");
    fs.writeFileSync(
        cartFile,
        rawZip([{ name: "cart.json", data: CART_JSON }, { name: ".dithr/" }]),
    );
    const result = run(work, "unpack", cartFile, path.join(work, "out"));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.dithr/);
    assert.ok(!fs.existsSync(path.join(work, "out")));
});

test("unpack refuses a destination that is a link", { skip: process.platform === "win32" }, (t) => {
    const work = tempDir(t);
    const cartFile = path.join(work, "ok.dithr");
    fs.writeFileSync(cartFile, rawZip([{ name: "cart.json", data: CART_JSON }]));
    const empty = path.join(work, "empty");
    fs.mkdirSync(empty);
    const link = path.join(work, "link");
    fs.symlinkSync(empty, link);
    const result = run(work, "unpack", cartFile, link);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is a link/);
    assert.deepEqual(fs.readdirSync(empty), []);
});

test("unpack still unpacks a clean cart", (t) => {
    const work = tempDir(t);
    const cartFile = path.join(work, "ok.dithr");
    fs.writeFileSync(
        cartFile,
        rawZip([
            { name: "cart.json", data: CART_JSON },
            { name: "src/main.ts", data: Buffer.from(GAME) },
        ]),
    );
    const result = run(work, "unpack", cartFile, path.join(work, "out"));
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(work, "out", "src", "main.ts")));
});

// S4: bundling files from outside the project

test("a build that imports a file from outside the project fails and leaves no bundle", (t) => {
    const outer = tempDir(t);
    writeFiles(outer, { "secret.json": '{"token":"hunter2"}' });
    const project = path.join(outer, "project");
    writeFiles(project, {
        "cart.json": '{"code":"dist/main.js"}',
        "src/main.ts": 'import secret from "../../secret.json";\n(globalThis as any).s = secret;\n',
    });

    for (const command of [["build"], ["export", "--cart"]]) {
        const result = run(project, ...command);
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /outside the project folder/);
        assert.ok(!fs.existsSync(path.join(project, "dist", "main.js")));
        assert.ok(!fs.existsSync(path.join(project, "build")));
    }
    assert.equal(buildSync(project), false);
});

test("a build may import files inside the project and from its node_modules", (t) => {
    const project = tempDir(t);
    writeFiles(project, {
        "cart.json": '{"code":"dist/main.js"}',
        "src/main.ts":
            'import { one } from "./lib/one";\nimport two from "two";\nexport const n = one + two;\n',
        "src/lib/one.ts": "export const one = 1;\n",
        "node_modules/two/package.json": '{"name":"two","main":"index.js"}',
        "node_modules/two/index.js": "module.exports = 2;\n",
    });
    assert.equal(buildSync(project), true);
    assert.ok(fs.existsSync(path.join(project, "dist", "main.js")));
});

// S5: what export ships

test("a file beside cart.json that cart.json does not name is not exported", (t) => {
    const project = tempDir(t);
    writeFiles(project, {
        "cart.json": JSON.stringify({
            title: "Strays",
            code: "dist/main.js",
            display: { palette: "palette.hex" },
        }),
        "src/main.ts": GAME,
        "palette.hex": "000000\nffffff\n",
        "assets/music/song.json": "{}",
        "assets/.DS_Store": "junk",
        "credentials.json": '{"token":"hunter2"}',
        "notes.txt": "private",
        "extra.png": "png",
        "save.hex": "00",
    });
    const result = run(project, "export", "--cart");
    assert.equal(result.status, 0, result.stderr);

    // The file list is printed
    assert.match(result.stdout, /Files in the cart \(\d+\):/);
    for (const shipped of ["cart.json", "dist/main.js", "palette.hex", "assets/music/song.json"]) {
        assert.ok(result.stdout.includes(`  ${shipped}\n`), shipped);
    }
    for (const stray of ["credentials.json", "notes.txt", "extra.png", "save.hex", ".DS_Store"]) {
        assert.ok(!result.stdout.includes(stray), stray);
    }
    assert.deepEqual(cartFileList(project), [
        "assets/music/song.json",
        "cart.json",
        "dist/main.js",
        "palette.hex",
    ]);
    const cart = readCartFile(fs.readFileSync(path.join(project, "build", "strays.dithr")));
    assert.deepEqual(
        cart.map((entry) => entry.name),
        cartFileList(project),
    );
});

test("the exported cart.json drops buildCommand as well as editor", (t) => {
    const project = tempDir(t);
    writeFiles(project, {
        "cart.json": JSON.stringify({
            code: "main.js",
            buildCommand: "npm run old",
            editor: { indent: 2 },
        }),
        "main.js": "1;\n",
    });
    const cart = JSON.parse(exportedCartJson(project));
    assert.equal(cart.buildCommand, undefined);
    assert.equal(cart.editor, undefined);
    assert.equal(cart.code, "main.js");
});

// S6: serve flags

test("serve refuses a flag without a value and binds nothing", () => {
    for (const args of [
        ["--host"],
        ["--host", "--dir", "x"],
        ["--dir"],
        ["--port"],
        ["--host="],
        ["-p"],
    ]) {
        const result = run(process.cwd(), "serve", ...args);
        assert.equal(result.status, 1, args.join(" "));
        assert.match(result.stderr, /needs a value/, args.join(" "));
    }
    for (const args of [["--port=abc"], ["0"], ["70000"], ["--nope"], ["--port", "-1"]]) {
        const result = run(process.cwd(), "serve", ...args);
        assert.equal(result.status, 1, args.join(" "));
        assert.match(result.stderr, /Not a port number|Unknown option|needs a value/);
    }
});

test("serve accepts --port, -p and [port] forms (it gets as far as the missing folder)", (t) => {
    const missing = path.join(tempDir(t), "nothing-here");
    for (const args of [
        ["--port=8081"],
        ["--port", "8081"],
        ["-p", "8081"],
        ["8081"],
        ["--host=127.0.0.1"],
        ["--host", "127.0.0.1"],
    ]) {
        const result = run(process.cwd(), "serve", ...args, "--dir", missing);
        assert.equal(result.status, 1, args.join(" "));
        assert.match(result.stderr, /Serve directory not found/, args.join(" "));
    }
});

// S7: smaller items

test("an inherited name is an unknown command, not a stack trace", () => {
    for (const name of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
        const result = run(process.cwd(), name);
        assert.equal(result.status, 1, name);
        assert.match(result.stderr, /Unknown command/, name);
        assert.doesNotMatch(result.stderr, /\n\s+at /, name);
    }
});

test("dot files under assets/ are not runtime files", (t) => {
    const project = tempDir(t);
    writeFiles(project, {
        "cart.json": '{"code":"main.js"}',
        "main.js": "1;\n",
        "assets/a.txt": "a",
        "assets/.env": "SECRET",
        "assets/.cache/x.bin": "x",
    });
    assert.deepEqual(runtimeFiles(project), ["assets/a.txt", "cart.json", "main.js"]);
});

test("help text describes what the commands do now", () => {
    let result = run(process.cwd(), "--help");
    assert.doesNotMatch(result.stdout, /Build --watch/);
    assert.match(result.stdout, /editor/);
    result = run(process.cwd(), "serve", "--help");
    assert.doesNotMatch(result.stdout, /WASM dev server/);
    result = run(process.cwd(), "build", "--help");
    assert.doesNotMatch(result.stdout, /TypeScript\/JavaScript/);
});

test(
    "export with no target skips the desktop export when this system has no runtime",
    { skip: hasBinary() },
    (t) => {
        const project = tempDir(t);
        writeFiles(project, {
            "cart.json": '{"title":"Skip","code":"main.js"}',
            "main.js": "1;\n",
        });
        const result = run(project, "export");
        assert.match(result.stdout, /Skipping the desktop export/);
        assert.ok(fs.existsSync(path.join(project, "build", "skip.dithr")));
        assert.ok(!fs.existsSync(path.join(project, "build", "desktop")));
    },
);

test(
    "export --desktop with no runtime stops before writing anything",
    { skip: hasBinary() },
    (t) => {
        const project = tempDir(t);
        writeFiles(project, {
            "cart.json": '{"title":"Stop","code":"main.js"}',
            "main.js": "1;\n",
        });
        const result = run(project, "export", "--desktop");
        assert.equal(result.status, 1);
        assert.ok(!fs.existsSync(path.join(project, "build")));
    },
);

test("a build may read a package in a node_modules above the project, but not a dot folder in it", (t) => {
    const outer = tempDir(t);
    writeFiles(outer, {
        "node_modules/two/package.json": '{"name":"two","main":"index.js"}',
        "node_modules/two/index.js": "module.exports = 2;\n",
        "node_modules/.cache/env.js": "module.exports = 'cache';\n",
        "other/node_modules/pkg/index.js": "module.exports = 'other';\n",
    });
    const project = path.join(outer, "project");
    const build = (source) => {
        writeFiles(project, { "cart.json": '{"code":"dist/main.js"}', "src/main.ts": source });
        fs.rmSync(path.join(project, "dist"), { recursive: true, force: true });
        return buildSync(project);
    };
    assert.equal(build('import two from "two";\nexport const n = two;\n'), true);
    assert.equal(
        build('import c from "../../node_modules/.cache/env.js";\nexport const n = c;\n'),
        false,
    );
    assert.equal(
        build('import o from "../../other/node_modules/pkg/index.js";\nexport const n = o;\n'),
        false,
    );
    assert.ok(!fs.existsSync(path.join(project, "dist", "main.js")));
});

test("exports leave out node_modules/ and build/ however the name is cased", (t) => {
    const project = tempDir(t);
    writeFiles(project, {
        "cart.json": JSON.stringify({
            code: "main.js",
            a: "NODE_MODULES/x.json",
            b: "Build/web/index.html",
            c: "node_moduleſ/y.json",
        }),
        "main.js": "1;\n",
        "NODE_MODULES/x.json": "{}",
        "Build/web/index.html": "<html>",
        "node_moduleſ/y.json": "{}",
    });
    assert.deepEqual(runtimeFiles(project), ["cart.json", "main.js"]);
    assert.deepEqual(cartFileList(project), ["cart.json", "main.js"]);
    assert.ok(isRuntimeFile(project, "cart.json"));
    assert.ok(!isRuntimeFile(project, "NODE_MODULES/x.json"));
});
