"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");

const {
    cartFileList,
    cartFileName,
    nameProblem,
    writeCartFile,
    writeZip,
} = require("../lib/cart-writer.js");

// The cart file the C tests read (tests/test_cart_zip.c), from this writer.
// DITHR_WRITE_FIXTURE=1 writes it again.
const FIXTURE = path.resolve(__dirname, "..", "..", "..", "tests", "fixtures", "sdk-cart.dithr");
const FIXTURE_ENTRIES = [
    { name: "assets/snd/é.txt", data: Buffer.from("unicode\n") },
    {
        name: "cart.json",
        data: Buffer.from('{"title":"Fixture","code":"main.js","cartFormat":1}\n'),
    },
    { name: "main.js", data: Buffer.from("globalThis.fixture = 1;\n") },
    // Compressed; the others are too small to gain from it
    { name: "map.json", data: Buffer.from(`[${"0,1,2,".repeat(500)}0]\n`) },
];

/** Read a zip the way the engine does, checking what the writer promises */
function readZip(buf) {
    const end = buf.length - 22;
    assert.equal(buf.readUInt32LE(end), 0x06054b50);
    const count = buf.readUInt16LE(end + 10);
    const cdSize = buf.readUInt32LE(end + 12);
    const cdOff = buf.readUInt32LE(end + 16);
    assert.equal(cdOff + cdSize, end);
    const entries = [];
    let pos = cdOff;
    for (let i = 0; i < count; i++) {
        assert.equal(buf.readUInt32LE(pos), 0x02014b50);
        const method = buf.readUInt16LE(pos + 10);
        const crc = buf.readUInt32LE(pos + 16);
        const csize = buf.readUInt32LE(pos + 20);
        const usize = buf.readUInt32LE(pos + 24);
        const nameLen = buf.readUInt16LE(pos + 28);
        const local = buf.readUInt32LE(pos + 42);
        const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf-8");
        assert.equal(buf.readUInt32LE(local), 0x04034b50);
        const dataOff = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const packed = buf.subarray(dataOff, dataOff + csize);
        const data = method === 8 ? zlib.inflateRawSync(packed) : packed;
        assert.equal(data.length, usize);
        // Stored only when compressing it gains nothing
        if (method === 8) assert.ok(csize < usize);
        else assert.equal(method, 0);
        assert.equal(buf.readUInt16LE(local + 8), method);
        assert.equal(buf.readUInt32LE(local + 18), csize);
        assert.equal(buf.readUInt32LE(local + 22), usize);
        assert.equal(zlib.crc32(data), crc);
        entries.push({ name, data: Buffer.from(data) });
        pos += 46 + nameLen;
    }
    return entries;
}

function makeProject(t, files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cart-writer-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [rel, contents] of Object.entries(files)) {
        const full = path.join(dir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, contents);
    }
    return dir;
}

test("the C reader is tested on a cart file from this writer", () => {
    const written = writeZip(FIXTURE_ENTRIES);
    if (process.env.DITHR_WRITE_FIXTURE === "1") fs.writeFileSync(FIXTURE, written);
    // Not byte for byte: another version of zlib may compress a little differently
    assert.deepEqual(readZip(fs.readFileSync(FIXTURE)), FIXTURE_ENTRIES);
    assert.deepEqual(readZip(written), FIXTURE_ENTRIES);
    assert.deepEqual(writeZip(FIXTURE_ENTRIES), written);
    assert.ok(written.length < 1000, "the map is compressed");
    // Non-ASCII names are marked UTF-8
    assert.equal(written.readUInt16LE(6) & 0x0800, 0x0800);
});

test("writeZip writes the same bytes every time", () => {
    assert.deepEqual(writeZip(FIXTURE_ENTRIES), writeZip(FIXTURE_ENTRIES));
    assert.equal(readZip(writeZip([])).length, 0);
});

test("nameProblem matches the engine's name rule", () => {
    for (const name of ["cart.json", "src/main.ts", "a.b/c", ".hidden"]) {
        assert.equal(nameProblem(name), null, name);
    }
    for (const name of [
        "",
        "/abs",
        "a\\b",
        "C:x",
        "a..b",
        "../x",
        "a//b",
        "./a",
        "a/./b",
        "a\tb",
        "x".repeat(256),
    ]) {
        assert.notEqual(nameProblem(name), null, JSON.stringify(name));
    }
    assert.equal(nameProblem("é".repeat(127)), null);
    assert.notEqual(nameProblem("é".repeat(128)), null);
});

test("writeZip refuses what the engine would refuse, naming the file", () => {
    const entry = (name, size = 1) => ({ name, data: Buffer.alloc(size) });

    assert.throws(() => writeZip([entry("a:b")]), /"a:b".*has a :/);
    assert.throws(() => writeZip([entry("Sheet.png"), entry("sheet.png")]), /differ only in case/);
    assert.throws(
        () => writeZip([entry("big.bin", 32 * 1024 * 1024 + 1)]),
        /big\.bin is over 32 MiB/,
    );
    assert.throws(
        () => writeZip(Array.from({ length: 4097 }, (_, i) => entry(`f${i}`, 0))),
        /4097 files/,
    );
    assert.doesNotThrow(() => writeZip([entry("ok.bin", 32 * 1024 * 1024)]));
});

test("writeCartFile refuses a cart file over 4 MiB, naming the largest files", (t) => {
    const noise = (kib) => crypto.randomBytes(kib * 1024);
    const dir = makeProject(t, {
        "cart.json": JSON.stringify({ title: "T", code: "main.js" }),
        "main.js": "game",
        "assets/big.png": noise(2304),
        "assets/small.png": noise(256),
        "assets/long.wav": noise(1792),
    });
    assert.throws(
        () => writeCartFile(dir),
        /would take 4\.3 MiB; the most is 4 MiB\. .*assets\/big\.png \(2\.3 MiB\), assets\/long\.wav/,
    );
    // What counts is the size compressed
    fs.writeFileSync(path.join(dir, "assets", "big.png"), Buffer.alloc(9 * 1024 * 1024));
    assert.ok(writeCartFile(dir).length < 4 * 1024 * 1024);
});

test("writeCartFile counts the picture a cart is put in", (t) => {
    const dir = makeProject(t, {
        "cart.json": JSON.stringify({ title: "T", code: "main.js" }),
        "main.js": "game",
        "assets/big.png": crypto.randomBytes(3 * 1024 * 1024),
    });
    const alone = writeCartFile(dir);
    const room = 4 * 1024 * 1024 - alone.length;
    assert.equal(writeCartFile(dir, { picture: Buffer.alloc(room) }).length, 4 * 1024 * 1024);
    assert.throws(() => writeCartFile(dir, { picture: Buffer.alloc(room + 1) }), /4\.1 MiB/);
});

test("cartFileList holds the runtime files, and with source the source and package files", (t) => {
    const dir = makeProject(t, {
        "cart.json": JSON.stringify({
            title: "T",
            code: "dist/main.js",
            sprites: { sheet: "art/sheet.png" },
        }),
        "dist/main.js": "game",
        "src/main.ts": "source",
        "src/lib/util.ts": "util",
        "src/.secret": "no",
        "art/sheet.png": "png",
        "assets/music.json": "{}",
        "assets/.DS_Store": "no",
        "package.json": "{}",
        "package-lock.json": "{}",
        "tsconfig.json": "{}",
        "eslint.config.js": "tooling",
        "notes.md": "not runtime",
        ".env": "SECRET=1",
        ".dithr/editor.json": "{}",
        "node_modules/x/index.js": "dependency",
        "build/old.dithr": "old export",
    });
    fs.symlinkSync(path.join(dir, "notes.md"), path.join(dir, "src", "link.ts"));

    const runtime = ["art/sheet.png", "assets/music.json", "cart.json", "dist/main.js"];
    assert.deepEqual(cartFileList(dir), runtime);
    assert.deepEqual(cartFileList(dir, { source: true }), [
        ...runtime,
        "package.json",
        "src/lib/util.ts",
        "src/main.ts",
        "tsconfig.json",
    ]);
});

test("cartFileList holds the page that web.shell names, with source alone", (t) => {
    const listed = (shell, options) => {
        const dir = makeProject(t, {
            "cart.json": JSON.stringify({ code: "main.js", web: { shell } }),
            "main.js": "game",
            "web/shell.html": "<canvas id=canvas>",
            "web/other.html": "another page",
            "build/shell.html": "never in a cart",
        });
        return cartFileList(dir, options).filter((rel) => rel.endsWith(".html"));
    };
    assert.deepEqual(listed("web/shell.html"), []);
    assert.deepEqual(listed("web/shell.html", { source: true }), ["web/shell.html"]);
    assert.deepEqual(listed("web\\shell.html", { source: true }), ["web/shell.html"]);
    // One that is not there, is spelt in another way, is outside, can't be in a cart, or is no name
    for (const shell of [
        "web/gone.html",
        "web/Shell.html",
        "../shell.html",
        "build/shell.html",
        "web",
        "",
        7,
    ]) {
        assert.deepEqual(listed(shell, { source: true }), [], String(shell));
    }
});

test("writeCartFile carries the exported cart.json", (t) => {
    const dir = makeProject(t, {
        "cart.json": JSON.stringify({ title: "T", code: "main.js", editor: { indent: 4 } }),
        "main.js": "game",
    });
    const entries = readZip(writeCartFile(dir));
    assert.deepEqual(
        entries.map((e) => e.name),
        ["cart.json", "main.js"],
    );
    const cart = JSON.parse(entries[0].data.toString("utf-8"));
    assert.equal(cart.cartFormat, 3);
    assert.equal(cart.editor, undefined);
});

test("cartFileName makes a file name from the title", () => {
    assert.equal(cartFileName("My Game!"), "my-game.dithr");
    assert.equal(cartFileName("  Café  Crème "), "cafe-creme.dithr");
    assert.equal(cartFileName("../../etc/passwd"), "etc-passwd.dithr");
    assert.equal(cartFileName("!!!"), "cart.dithr");
    assert.equal(cartFileName(undefined), "cart.dithr");
    assert.equal(cartFileName("My Game!", { source: true }), "my-game-source.dithr");
    assert.equal(cartFileName("a".repeat(100)), `${"a".repeat(64)}.dithr`);
});

test("a cart file without its source says it is sealed, and one with it does not", (t) => {
    const dir = makeProject(t, {
        "cart.json": JSON.stringify({ title: "T", code: "dist/main.js" }),
        "dist/main.js": "game",
        "src/main.ts": "source",
        "assets/a.png": "png",
        "package.json": "{}",
        "tsconfig.json": "{}",
    });

    const sealedCart = readZip(writeCartFile(dir));
    assert.deepEqual(
        sealedCart.map((e) => e.name),
        ["assets/a.png", "cart.json", "dist/main.js"],
    );
    assert.equal(JSON.parse(sealedCart[1].data.toString("utf-8")).sealed, true);

    // Whatever the project's cart.json says
    fs.writeFileSync(
        path.join(dir, "cart.json"),
        JSON.stringify({ title: "T", code: "dist/main.js", sealed: true }),
    );
    const open = readZip(writeCartFile(dir, { source: true }));
    assert.ok(open.some((e) => e.name === "src/main.ts"));
    const openCart = JSON.parse(open.find((e) => e.name === "cart.json").data.toString("utf-8"));
    assert.equal(openCart.sealed, undefined);
});
