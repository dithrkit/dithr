"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { hasBinary, platformPackage } = require("../lib/binary.js");
const { buildSync } = require("../lib/build-helper.js");
const { exportNeeds } = require("../lib/export-project.js");
const {
    answerRequest,
    helloLine,
    onRequests,
    replyLine,
    serveRequests,
    REQUEST_PREFIX,
} = require("../lib/dev-requests.js");

const FILES = {
    "cart.json": '{"title":"Space Game!","code":"dist/main.js"}\n',
    "src/main.ts": "const answer: number = 42;\n(globalThis as any).answer = answer;\n",
};

function makeProject(t, files = FILES) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-dev-requests-")));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

test("the prefix of a request is the engine's", () => {
    const header = fs.readFileSync(path.join(__dirname, "../../../src/dev_msg.h"), "utf-8");
    assert.ok(header.includes(`#define DTR_DEV_REQUEST_PREFIX ${JSON.stringify(REQUEST_PREFIX)}`));
    // A reply starts with what the engine looks for, whatever it holds
    const prefix = /#define DTR_DEV_REPLY_PREFIX (".*")/.exec(header);
    assert.ok(replyLine({ id: 1 }).startsWith(JSON.parse(prefix[1])));
    assert.equal(helloLine(), '{"reply":{"hello":["export","can-export"]}}\n');
});

test("requests are taken out of what the runtime prints, and the rest is passed on", () => {
    const stream = new PassThrough();
    const requests = [];
    let passed = "";
    onRequests(
        stream,
        (request) => requests.push(request),
        (text) => (passed += text),
    );

    stream.write("The game started\ndithr-req");
    stream.write('uest: {"id":1,"do":"export","target":"cart"}\nsecond ');
    assert.deepEqual(requests, [{ id: 1, do: "export", target: "cart" }]);
    assert.equal(passed, "The game started\n");
    // Windows writes \r\n; a request that is no JSON is only text
    stream.write('line\r\ndithr-request: {"id":2}\r\ndithr-request: {oops\nlast');
    assert.deepEqual(requests[1], { id: 2 });
    assert.equal(passed, "The game started\nsecond line\r\ndithr-request: {oops\n");
    stream.end();
    return new Promise((resolve) => stream.on("end", resolve)).then(() => {
        assert.equal(passed.endsWith("\nlast"), true);
        assert.equal(requests.length, 2);
    });
});

test("an export for the editor answers where it is and leaves dist/ alone", (t) => {
    const dir = makeProject(t);
    assert.equal(buildSync(dir), true);
    const dist = path.join(dir, "dist", "main.js");
    const before = fs.readFileSync(dist);
    const lines = [];

    const reply = answerRequest(dir, { id: 7, do: "export", target: "cart" }, (line) =>
        lines.push(line),
    );
    const size = fs.statSync(path.join(dir, "build", "space-game.dithr")).size;
    assert.deepEqual(reply, {
        id: 7,
        ok: true,
        dir: "build",
        files: ["space-game.dithr"],
        bytes: size,
    });
    assert.ok(size > 0);
    assert.ok(fs.readFileSync(dist).equals(before));
    assert.ok(lines.includes("Files in the cart (2):"));
});

test("an export that fails answers why", (t) => {
    const dir = makeProject(t, { ...FILES, "src/main.ts": "const = ;\n" });
    fs.mkdirSync(path.join(dir, "dist"));
    fs.writeFileSync(path.join(dir, "dist", "main.js"), "// the last good build\n");

    assert.deepEqual(answerRequest(dir, { id: 3, do: "export", target: "cart" }), {
        id: 3,
        ok: false,
        error: "The build failed, so nothing was exported.",
        reason: "build",
    });
    assert.equal(fs.existsSync(path.join(dir, "build")), false);
});

test("what cannot be done is answered too", (t) => {
    const dir = makeProject(t);
    assert.deepEqual(answerRequest(dir, { id: 4, do: "export", target: "tape" }), {
        id: 4,
        ok: false,
        error: 'No such export: "tape"',
    });
    assert.deepEqual(answerRequest(dir, { id: 5, do: "publish" }), {
        id: 5,
        ok: false,
        error: 'dithrkit dev cannot do that: "publish"',
    });
    assert.deepEqual(answerRequest(dir, "nonsense"), {
        id: undefined,
        ok: false,
        error: "dithrkit dev cannot do that: nothing",
    });
    assert.equal(fs.existsSync(path.join(dir, "build")), false);
});

test("the runtime's requests are answered on its standard input, and its other lines printed", (t) => {
    const dir = makeProject(t);
    // As under dithrkit dev, which starts the editor after its first build
    assert.equal(buildSync(dir), true);
    const child = { stdout: new PassThrough(), stdin: new PassThrough() };
    const said = { log: [], error: [], passed: "" };
    let answers = "";
    child.stdin.setEncoding("utf8");
    child.stdin.on("data", (chunk) => (answers += chunk));
    serveRequests(child, dir, {
        log: (line) => said.log.push(line),
        error: (line) => said.error.push(line),
        passOn: (text) => (said.passed += text),
    });

    child.stdout.write('hello\ndithr-request: {"id":1,"do":"export","target":"cart"}\n');
    child.stdout.write('dithr-request: {"id":2,"do":"export","target":"tape"}\n');
    return new Promise((resolve) => setImmediate(resolve)).then(() => {
        const [first, second] = answers
            .trimEnd()
            .split("\n")
            .map((line) => JSON.parse(line).reply);
        assert.equal(first.id, 1);
        assert.equal(first.ok, true);
        assert.deepEqual(first.files, ["space-game.dithr"]);
        assert.deepEqual(second, { id: 2, ok: false, error: 'No such export: "tape"' });
        assert.equal(said.passed, "hello\n");
        assert.deepEqual(said.error, ['No such export: "tape"']);
        assert.ok(said.log.includes("Files in the cart (2):"));

        // The runtime gone: a request is still done, and nothing is written to what is closed
        child.stdin.destroy();
        child.stdout.write('dithr-request: {"id":3,"do":"export","target":"tape"}\n');
        return new Promise((resolve) => setImmediate(resolve)).then(() => {
            assert.equal(said.error.length, 2);
        });
    });
});

test("what each export needs installed is a command to run, and nothing when it is there", (t) => {
    const dir = makeProject(t);
    const there = path.join(dir, "cart.json");
    const pkg = platformPackage();
    const gone = () => {
        throw new Error("Cannot find module");
    };

    assert.deepEqual(
        exportNeeds({ web: () => ({ jsPath: there, wasmPath: there }), desktop: () => there }),
        {},
    );
    assert.deepEqual(exportNeeds({ web: gone, desktop: gone }), {
        web: "npm install @dithrkit/wasm",
        desktop: `npm install ${pkg}`,
    });
    // Installed, but not whole
    const missing = path.join(dir, "none");
    assert.deepEqual(
        exportNeeds({ web: () => ({ jsPath: there, wasmPath: missing }), desktop: () => missing }),
        { web: "npm install --force @dithrkit/wasm", desktop: `npm install --force ${pkg}` },
    );

    // The editor asks before it lets a row be pressed
    const reply = answerRequest(dir, { id: 8, do: "can-export" });
    assert.deepEqual(Object.keys(reply), ["id", "ok", "needs"]);
    assert.equal(reply.ok, true);
    assert.deepEqual(reply.needs, exportNeeds());
});

test("the cartridge picture is exported for the editor too", (t) => {
    const dir = makeProject(t);
    assert.equal(buildSync(dir), true);
    const reply = answerRequest(dir, { id: 1, do: "export", target: "png" });
    assert.equal(reply.ok, true);
    assert.equal(reply.dir, "build");
    assert.deepEqual(reply.files, ["space-game.dithr.png"]);
    assert.equal(reply.bytes, fs.statSync(path.join(dir, "build", "space-game.dithr.png")).size);
});

test("why an export failed names files from the project's folder", (t) => {
    const dir = makeProject(t, {
        ...FILES,
        "cart.json":
            '{"title":"Space Game!","code":"dist/main.js","web":{"shell":"web/none.html"}}\n',
    });
    assert.equal(buildSync(dir), true);
    const reply = answerRequest(dir, { id: 2, do: "export", target: "web" });
    assert.equal(reply.ok, false);
    assert.equal(reply.error.includes(dir), false, reply.error);
});

test("a desktop folder that holds another cart file says so in the editor's words", (t) => {
    if (!hasBinary()) {
        t.skip("no dithr runtime for this system is installed");
        return;
    }
    const dir = makeProject(t);
    assert.equal(buildSync(dir), true);
    fs.mkdirSync(path.join(dir, "build", "desktop"), { recursive: true });
    fs.writeFileSync(path.join(dir, "build", "desktop", "old.dithr"), "");
    assert.deepEqual(answerRequest(dir, { id: 3, do: "export", target: "desktop" }), {
        id: 3,
        ok: false,
        error: "build/desktop already holds old.dithr: delete it first",
        reason: "other-carts",
        hint: "The player runs the only cart file in its folder",
    });

    // Without it, the player, the cart file and the notices
    fs.rmSync(path.join(dir, "build", "desktop", "old.dithr"));
    const reply = answerRequest(dir, { id: 4, do: "export", target: "desktop" });
    assert.equal(reply.ok, true);
    assert.equal(reply.dir, "build/desktop");
    assert.equal(reply.files.length, 3);
    assert.ok(reply.files.includes("space-game.dithr"));
});
