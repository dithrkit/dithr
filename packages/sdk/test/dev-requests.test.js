"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { buildSync } = require("../lib/build-helper.js");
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
    assert.equal(helloLine(), '{"reply":{"hello":["export"]}}\n');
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
