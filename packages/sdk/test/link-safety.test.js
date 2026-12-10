"use strict";

// A project or cart made by a stranger may hold symbolic links. Nothing may be
// written or read outside the project through one, and the local server must
// not hand files to other origins.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const { cartFileList, nameProblem } = require("../lib/cart-writer.js");
const { runtimeFiles } = require("../lib/cart-files.js");
const { writeDesktopExport } = require("../lib/desktop-export.js");
const { quoteForCd } = require("../lib/shell-quote.js");
const { createStaticHandler, isAllowedHost } = require("../lib/static-server.js");
const { resolveShellPath } = require("../lib/web-shell.js");
const { copyFileSafe, writeFileSafe } = require("../lib/safe-path.js");
const { rawZip } = require("./raw-zip.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
const SKIP_LINKS =
    process.platform === "win32" ? "creating links needs privilege on Windows" : false;

function tempDir(t) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dithr-links-")));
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

const VICTIM = "victim: must stay as it is\n";

/** A project beside a folder `outside` holding a file `victim.txt` */
function setup(t, extra = {}) {
    const outer = tempDir(t);
    const project = path.join(outer, "project");
    const outside = path.join(outer, "outside");
    writeFiles(project, {
        "cart.json": '{"title":"Linked","code":"dist/main.js"}\n',
        "src/main.ts": "(globalThis as any).answer = 42;\n",
        ...extra,
    });
    writeFiles(outside, { "victim.txt": VICTIM });
    return { outer, project, outside, victim: path.join(outside, "victim.txt") };
}

function run(cwd, ...args) {
    return spawnSync(process.execPath, [cli, ...args], {
        cwd,
        encoding: "utf-8",
        timeout: 60000,
        env: { ...process.env, NODE_PATH: fakeWasmRoot() },
    });
}

let fakeWasm = null;
/** A stand-in @dithrkit/wasm, found only when the real one is not installed */
function fakeWasmRoot() {
    if (fakeWasm) return fakeWasm;
    fakeWasm = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-fake-wasm-"));
    const pkg = path.join(fakeWasm, "@dithrkit", "wasm");
    writeFiles(pkg, {
        "dithr.js": "// js\n",
        "dithr.wasm": "wasm",
        "index.js": `exports.jsPath = ${JSON.stringify(path.join(pkg, "dithr.js"))};\nexports.wasmPath = ${JSON.stringify(path.join(pkg, "dithr.wasm"))};\n`,
    });
    test.after(() => fs.rmSync(fakeWasm, { recursive: true, force: true }));
    return fakeWasm;
}

function assertVictimIntact(victim) {
    assert.equal(fs.readFileSync(victim, "utf-8"), VICTIM);
}

// export: the output folder

for (const [target, args] of [
    ["--cart", ["--cart"]],
    ["--web", ["--web"]],
]) {
    test(
        `export ${target} refuses a build/ that is a link, and writes nothing through it`,
        { skip: SKIP_LINKS },
        (t) => {
            const { project, outside } = setup(t);
            fs.symlinkSync(outside, path.join(project, "build"));
            const result = run(project, "export", ...args);
            assert.equal(result.status, 1, result.stdout);
            assert.match(result.stderr, /Refusing to write into .*symbolic link/);
            assert.deepEqual(fs.readdirSync(outside), ["victim.txt"]);
        },
    );

    test(
        `export ${target} refuses an output folder that is a link inside the project`,
        { skip: SKIP_LINKS },
        (t) => {
            const { project, outside } = setup(t);
            fs.symlinkSync(outside, path.join(project, "dist-out"));
            const result = run(project, "export", ...args, "--out", "dist-out");
            assert.equal(result.status, 1, result.stdout);
            assert.match(result.stderr, /symbolic link/);
            assert.deepEqual(fs.readdirSync(outside), ["victim.txt"]);
        },
    );
}

test("export --web refuses a build/web that is a link", { skip: SKIP_LINKS }, (t) => {
    const { project, outside } = setup(t);
    fs.mkdirSync(path.join(project, "build"));
    fs.symlinkSync(outside, path.join(project, "build", "web"));
    const result = run(project, "export", "--web");
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /symbolic link/);
    assert.deepEqual(fs.readdirSync(outside), ["victim.txt"]);
});

test(
    "export --web replaces a link at an output file instead of writing through it",
    { skip: SKIP_LINKS },
    (t) => {
        const { project, victim } = setup(t);
        fs.mkdirSync(path.join(project, "build", "web"), { recursive: true });
        fs.symlinkSync(victim, path.join(project, "build", "web", "index.html"));
        fs.symlinkSync(victim, path.join(project, "build", "web", "dithr.data"));
        const result = run(project, "export", "--web");
        assert.equal(result.status, 0, result.stderr);
        assertVictimIntact(victim);
        const index = path.join(project, "build", "web", "index.html");
        assert.ok(!fs.lstatSync(index).isSymbolicLink());
        assert.match(fs.readFileSync(index, "utf-8"), /<canvas/);
        // A stale link is removed, not followed
        assert.ok(!fs.existsSync(path.join(project, "build", "web", "dithr.data")));
        assertVictimIntact(victim);
    },
);

test(
    "export --cart replaces a link at the cart file instead of writing through it",
    { skip: SKIP_LINKS },
    (t) => {
        const { project, victim } = setup(t);
        fs.mkdirSync(path.join(project, "build"));
        fs.symlinkSync(victim, path.join(project, "build", "linked.dithr"));
        const result = run(project, "export", "--cart");
        assert.equal(result.status, 0, result.stderr);
        assertVictimIntact(victim);
        const file = path.join(project, "build", "linked.dithr");
        assert.ok(fs.lstatSync(file).isFile());
    },
);

test("export --cart to an --out folder outside the project is allowed", (t) => {
    const { outer, project } = setup(t);
    const elsewhere = path.join(outer, "somewhere");
    const result = run(project, "export", "--cart", "--out", elsewhere);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(elsewhere, "linked.dithr")));
});

// export --desktop (the function behind it, with a stand-in player)

test(
    "the desktop export refuses a linked output folder, and replaces a linked player",
    { skip: SKIP_LINKS },
    (t) => {
        const { project, outside, victim } = setup(t, { "dist/main.js": "// game\n" });
        const binary = path.join(path.dirname(project), "dithr");
        fs.writeFileSync(binary, "#!/bin/sh\n");

        fs.symlinkSync(outside, path.join(project, "build"));
        assert.throws(
            () => writeDesktopExport(project, path.join(project, "build", "desktop"), binary),
            /symbolic link/,
        );
        assert.deepEqual(fs.readdirSync(outside), ["victim.txt"]);
        fs.unlinkSync(path.join(project, "build"));

        const out = path.join(project, "build", "desktop");
        fs.mkdirSync(out, { recursive: true });
        fs.symlinkSync(victim, path.join(out, "dithr"));
        fs.symlinkSync(victim, path.join(out, "linked.dithr"));
        writeDesktopExport(project, out, binary, { title: "Linked" });
        assertVictimIntact(victim);
        assert.ok(fs.lstatSync(path.join(out, "dithr")).isFile());
        assert.equal(fs.statSync(path.join(out, "dithr")).mode & 0o777, 0o755);
    },
);

// export --init-shell

test(
    "--init-shell never writes through a link at web/shell.html or cart.json",
    { skip: SKIP_LINKS },
    (t) => {
        const { project, victim } = setup(t);
        fs.mkdirSync(path.join(project, "web"));
        fs.symlinkSync(victim, path.join(project, "web", "shell.html"));
        let result = run(project, "export", "--web", "--init-shell", "--force");
        assert.equal(result.status, 0, result.stderr);
        assertVictimIntact(victim);
        assert.ok(fs.lstatSync(path.join(project, "web", "shell.html")).isFile());

        // cart.json as a link: replaced by a file, the target untouched
        const other = setup(t);
        const real = path.join(other.outside, "cart.json");
        fs.copyFileSync(path.join(other.project, "cart.json"), real);
        const before = fs.readFileSync(real, "utf-8");
        fs.rmSync(path.join(other.project, "cart.json"));
        fs.symlinkSync(real, path.join(other.project, "cart.json"));
        result = run(other.project, "export", "--web", "--init-shell");
        assert.equal(result.status, 0, result.stderr);
        assert.equal(fs.readFileSync(real, "utf-8"), before);
        assert.ok(fs.lstatSync(path.join(other.project, "cart.json")).isFile());
    },
);

test("--init-shell refuses a web/ folder that is a link", { skip: SKIP_LINKS }, (t) => {
    const { project, outside } = setup(t);
    fs.symlinkSync(outside, path.join(project, "web"));
    const result = run(project, "export", "--web", "--init-shell");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /symbolic link/);
    assert.deepEqual(fs.readdirSync(outside), ["victim.txt"]);
});

// the shared writers

test("writeFileSafe replaces a link, cleans up its temp file, and sets the mode", (t) => {
    const dir = tempDir(t);
    const file = path.join(dir, "out.bin");
    writeFileSafe(file, "one");
    writeFileSafe(file, Buffer.from("two"));
    assert.equal(fs.readFileSync(file, "utf-8"), "two");
    // A directory at the target fails the rename: the temp file must not stay
    fs.mkdirSync(path.join(dir, "folder"));
    assert.throws(() => writeFileSafe(path.join(dir, "folder"), "x"));
    assert.deepEqual(fs.readdirSync(dir).sort(), ["folder", "out.bin"]);

    const source = path.join(dir, "src.bin");
    fs.writeFileSync(source, "player");
    copyFileSafe(source, path.join(dir, "copy"), { mode: 0o755 });
    if (process.platform !== "win32") {
        assert.equal(fs.statSync(path.join(dir, "copy")).mode & 0o777, 0o755);
    }
});

// cart-files: a linked folder in the path

test("a linked folder in a path is not packed", { skip: SKIP_LINKS }, (t) => {
    const { project, outside } = setup(t, { "dist/main.js": "// game\n" });
    writeFiles(outside, { id_rsa: "secret" });
    fs.symlinkSync(outside, path.join(project, "data"));
    fs.writeFileSync(
        path.join(project, "cart.json"),
        JSON.stringify({ title: "L", code: "dist/main.js", sprites: "data/id_rsa" }),
    );
    assert.deepEqual(runtimeFiles(project), ["cart.json", "dist/main.js"]);
    assert.ok(!cartFileList(project).some((name) => name.startsWith("data/")));
});

test("a code entry reached through a linked folder is refused", { skip: SKIP_LINKS }, (t) => {
    const { project, outside } = setup(t);
    writeFiles(outside, { "main.js": "// elsewhere\n" });
    fs.symlinkSync(outside, path.join(project, "dist"));
    assert.throws(() => runtimeFiles(project), /missing or outside the cart/);
});

// serve

function listen(t, handler) {
    return new Promise((resolve) => {
        const server = http.createServer(handler);
        t.after(() => server.close());
        server.listen(0, "127.0.0.1", () => resolve(server.address().port));
    });
}

function get(port, urlPath, headers = {}) {
    return new Promise((resolve, reject) => {
        const req = http.get(
            { host: "127.0.0.1", port, path: urlPath, headers, agent: false },
            (res) => {
                const chunks = [];
                res.on("data", (chunk) => chunks.push(chunk));
                res.on("end", () =>
                    resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }),
                );
                res.on("error", reject);
            },
        );
        req.on("error", reject);
    });
}

test("the Host check allows this machine and refuses other names", () => {
    for (const host of ["localhost:8080", "LOCALHOST", "127.0.0.1:1", "[::1]:8080"]) {
        assert.equal(isAllowedHost(host, "127.0.0.1"), true, host);
    }
    for (const host of [
        "evil.example",
        "evil.example:8080",
        "localhost.evil.example",
        "",
        undefined,
        "[::1",
    ]) {
        assert.equal(isAllowedHost(host, "127.0.0.1"), false, String(host));
    }
    // A named address that was asked for
    assert.equal(isAllowedHost("192.168.1.5:8080", "192.168.1.5"), true);
    assert.equal(isAllowedHost("192.168.1.6:8080", "192.168.1.5"), false);
    // Every interface: numbers, not names
    assert.equal(isAllowedHost("192.168.1.5:8080", "0.0.0.0"), true);
    assert.equal(isAllowedHost("evil.example", "0.0.0.0"), false);
});

test("serve answers files, refuses links and foreign hosts, and survives an unreadable file", async (t) => {
    const outer = tempDir(t);
    const root = path.join(outer, "web");
    const secret = path.join(outer, "secret");
    writeFiles(root, { "index.html": "<html>home</html>", "a/b.txt": "b" });
    writeFiles(secret, { id_rsa: "private" });
    const port = await listen(t, createStaticHandler({ root, host: "127.0.0.1" }));

    let res = await get(port, "/");
    assert.equal(res.status, 200);
    assert.equal(res.body, "<html>home</html>");
    assert.equal((await get(port, "/a/b.txt")).status, 200);
    assert.equal((await get(port, "/missing")).status, 404);
    assert.equal((await get(port, "/..%2fsecret%2fid_rsa")).status, 403);

    res = await get(port, "/", { Host: "evil.example" });
    assert.equal(res.status, 403);
    assert.equal((await get(port, "/", { Host: `localhost:${port}` })).status, 200);

    if (!SKIP_LINKS) {
        fs.symlinkSync(secret, path.join(root, "h"));
        fs.symlinkSync(path.join(secret, "id_rsa"), path.join(root, "k.txt"));
        res = await get(port, "/h/id_rsa");
        assert.equal(res.status, 403);
        assert.doesNotMatch(res.body, /private/);
        res = await get(port, "/k.txt");
        assert.equal(res.status, 403);
        assert.doesNotMatch(res.body, /private/);
    }

    if (process.platform !== "win32" && process.getuid && process.getuid() !== 0) {
        fs.writeFileSync(path.join(root, "locked.txt"), "x");
        fs.chmodSync(path.join(root, "locked.txt"), 0);
        for (const encoding of ["", "gzip"]) {
            res = await get(port, "/locked.txt", { "Accept-Encoding": encoding });
            assert.equal(res.status, 500);
        }
        // Still serving
        assert.equal((await get(port, "/a/b.txt")).status, 200);
    }
});

test("the web shell named in cart.json must stay in the project", { skip: SKIP_LINKS }, (t) => {
    const { project, outside } = setup(t);
    writeFiles(project, { "web/shell.html": "<canvas id=canvas>" });
    const cartPath = path.join(project, "cart.json");
    const shellFor = (shell, override) => resolveShellPath(cartPath, { web: { shell } }, override);

    assert.equal(shellFor("web/shell.html"), path.join(project, "web", "shell.html"));
    for (const bad of ["../outside/victim.txt", path.join(outside, "victim.txt"), "."]) {
        assert.throws(() => shellFor(bad), /must be a file inside the project/, bad);
    }
    fs.symlinkSync(outside, path.join(project, "linked"));
    assert.throws(() => shellFor("linked/victim.txt"), /must be a file inside the project/);
    // The user's own --web-shell is theirs to choose
    const mine = path.join(outside, "victim.txt");
    assert.equal(shellFor("web/shell.html", mine), mine);
});

// unpack and cart writing: names Windows would not take

test("nameProblem refuses Windows device names in any segment, with or without an extension", () => {
    for (const name of [
        "con",
        "CON.png",
        "Prn.txt",
        "aux",
        "nul",
        "NUL.tar.gz",
        "com1",
        "COM9.json",
        "lpt1.txt",
        "LPT9",
        "conin$",
        "CONOUT$.txt",
        "clock$",
        "nul .txt",
        "assets/aux/music.json",
        "assets/sfx/con.json",
        "a/b/NUL",
    ]) {
        assert.match(nameProblem(name) ?? "", /device/, name);
    }
});

test("nameProblem refuses characters Windows forbids", () => {
    for (const ch of ["<", ">", '"', "|", "?", "*"]) {
        assert.match(nameProblem(`assets/a${ch}b.png`) ?? "", /Windows forbids/, ch);
    }
});

test("nameProblem still accepts ordinary names that only look like devices", () => {
    for (const name of [
        "console.png",
        "aux_data.json",
        "com10.txt",
        "com0.txt",
        "null.png",
        "lpt.txt",
        "con-1.png",
        "assets/prn_dump/x.json",
        "cart.json",
    ]) {
        assert.equal(nameProblem(name), null, name);
    }
});

test("unpack refuses a cart with a device name or forbidden character", (t) => {
    const dir = tempDir(t);
    for (const [index, name] of ["assets/NUL.txt", "assets/a|b.png"].entries()) {
        const cartFile = path.join(dir, `p${index}.dithr`);
        fs.writeFileSync(
            cartFile,
            rawZip(
                [
                    ["cart.json", '{"code":"main.js"}'],
                    ["main.js", "//"],
                    [name, "x"],
                ].map(([entry, text]) => ({ name: entry, data: Buffer.from(text) })),
            ),
        );
        const out = path.join(dir, `out${index}`);
        const result = spawnSync(process.execPath, [cli, "unpack", cartFile, out], {
            cwd: dir,
            encoding: "utf-8",
        });
        assert.notEqual(result.status, 0, name);
        assert.ok(!fs.existsSync(out), name);
    }
});

// unpack: the cd hint

test("the cd hint is bare only for a plain name, and quoted for a shell otherwise", () => {
    assert.equal(quoteForCd("my-game", "linux"), "my-game");
    assert.equal(quoteForCd("../a/b_c.d", "darwin"), "../a/b_c.d");
    assert.equal(quoteForCd("$(touch pwned)", "linux"), "'$(touch pwned)'");
    assert.equal(quoteForCd("a b", "linux"), "'a b'");
    assert.equal(quoteForCd("it's", "linux"), "'it'\\''s'");
    assert.equal(quoteForCd("`id`;x", "linux"), "'`id`;x'");
    assert.equal(quoteForCd("-rf", "linux"), "'-rf'");
    assert.equal(quoteForCd("a b", "win32"), '"a b"');
    assert.equal(quoteForCd("a&b", "win32"), null);
    assert.equal(quoteForCd('a"b', "win32"), null);
    assert.equal(quoteForCd("%PATH%", "win32"), null);
});

test("unpack prints a quoted cd for a cart file with a shell word in its name", (t) => {
    if (process.platform === "win32") return;
    const dir = tempDir(t);
    const cartFile = path.join(dir, "$(touch pwned).dithr");
    fs.writeFileSync(
        cartFile,
        rawZip(
            [
                ["cart.json", '{"code":"main.js"}'],
                ["main.js", "//"],
            ].map(([name, text]) => ({ name, data: Buffer.from(text) })),
        ),
    );
    const result = spawnSync(process.execPath, [cli, "unpack", cartFile], {
        cwd: dir,
        encoding: "utf-8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^ {2}cd '\$\(touch pwned\)'$/m);
});
