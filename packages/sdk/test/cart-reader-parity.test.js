"use strict";

// The SDK's cart reader (lib/cart-reader.js) and the engine's (src/cart_zip.c) must
// accept and refuse the same archives. This writes sample archives, opens each with
// both, and compares. The engine side is tests/cart_zip_check.c, which a debug build
// puts at build/<preset>/tests/cart_zip_check; set DTR_CART_ZIP_CHECK to use another.
// Without a built tool the test is skipped, unless DTR_CART_ZIP_CHECK_REQUIRED is set.

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");

const { readCartFile } = require("../lib/cart-reader.js");
const { writeZip } = require("../lib/cart-writer.js");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const FIXTURE = path.join(ROOT, "tests", "fixtures", "sdk-cart.dithr");

function findTool() {
    const exe = process.platform === "win32" ? "cart_zip_check.exe" : "cart_zip_check";
    const candidates = [process.env.DTR_CART_ZIP_CHECK];
    const build = path.join(ROOT, "build");
    if (fs.existsSync(build)) {
        for (const preset of fs.readdirSync(build)) {
            candidates.push(path.join(build, preset, "tests", exe));
            candidates.push(path.join(build, preset, "tests", "Debug", exe));
            candidates.push(path.join(build, preset, "tests", "Release", exe));
        }
    }
    return candidates.find((file) => file && fs.existsSync(file));
}

// The same writer as test/cart-reader.test.js
/**
 * A zip of stored entries with knobs for the hostile archives a reader
 * refuses, as tests/test_zip_writer.h writes them for the engine's tests.
 */
function rawZip(entries) {
    const locals = [];
    const offsets = [];
    let offset = 0;
    for (const entry of entries) {
        const name = Buffer.isBuffer(entry.name) ? entry.name : Buffer.from(entry.name, "utf-8");
        const data = entry.data ?? Buffer.alloc(0);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(10, 4);
        local.writeUInt16LE(entry.flags ?? 0, 6);
        local.writeUInt16LE(entry.method ?? 0, 8);
        local.writeUInt32LE(zlib.crc32(data), 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(name.length, 26);
        offsets.push(offset);
        locals.push(local, name, data);
        offset += 30 + name.length + data.length;
    }
    const centrals = [];
    entries.forEach((entry, idx) => {
        const name = Buffer.isBuffer(entry.name) ? entry.name : Buffer.from(entry.name, "utf-8");
        const data = entry.data ?? Buffer.alloc(0);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(entry.madeBy ?? 0, 4);
        central.writeUInt16LE(10, 6);
        central.writeUInt16LE(entry.flags ?? 0, 8);
        central.writeUInt16LE(entry.method ?? 0, 10);
        central.writeUInt32LE((zlib.crc32(data) ^ (entry.badCrc ? 1 : 0)) >>> 0, 16);
        central.writeUInt32LE(entry.csize ?? data.length, 20);
        central.writeUInt32LE(entry.usize ?? data.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt16LE(entry.disk ?? 0, 34);
        central.writeUInt32LE(entry.attrs ?? 0, 38);
        const local = entry.localOf !== undefined ? offsets[entry.localOf] : offsets[idx];
        central.writeUInt32LE(entry.local ?? local, 42);
        centrals.push(central, name);
    });
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

const text = (name, contents) => ({ name, data: Buffer.from(contents) });

function samples() {
    const good = writeZip([text("cart.json", "{}")]);
    const cases = new Map();
    const add = (name, buf) => cases.set(name, buf);

    // Accepted
    add("fixture", fs.readFileSync(FIXTURE));
    add("writer", writeZip([text("cart.json", "{}"), text("src/main.js", "let x = 1;")]));
    add("folders", rawZip([{ name: "assets/" }, text("assets/a.txt", "a")]));
    add("longest name", rawZip([text("x".repeat(255), "x")]));
    add(
        "unix file",
        rawZip([{ ...text("a", "b"), madeBy: 3 << 8, attrs: (0o100644 << 16) >>> 0 }]),
    );
    add(
        "link mode from another system",
        rawZip([{ ...text("a", "b"), attrs: (0o120777 << 16) >>> 0 }]),
    );
    add("empty archive", rawZip([]));
    const commented = Buffer.concat([good, Buffer.from("hi")]);
    commented.writeUInt16LE(2, good.length - 2);
    add("comment", commented);
    add("at the entry limit", rawZip(Array.from({ length: 4096 }, (_, i) => text(`f${i}`, ""))));
    add("file at its limit", rawZip([{ name: "big", data: Buffer.alloc(16 * 1024 * 1024) }]));

    // Refused
    add("not a zip", Buffer.from("not a zip"));
    add("empty file", Buffer.alloc(0));
    add("truncated", good.subarray(0, good.length - 1));
    add(
        "short comment",
        (() => {
            const short = Buffer.concat([good, Buffer.from("hi")]);
            short.writeUInt16LE(1, good.length - 2);
            return short;
        })(),
    );
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    const zip64 = Buffer.concat([
        good.subarray(0, good.length - 22),
        locator,
        good.subarray(good.length - 22),
    ]);
    zip64.writeUInt32LE(good.length - 22, zip64.length - 6);
    add("zip64 locator", zip64);
    for (const at of [4, 6, 10]) {
        const split = Buffer.from(good);
        split.writeUInt16LE(at === 10 ? 2 : 1, split.length - 22 + at);
        add(`split at ${at}`, split);
    }
    for (const delta of [1, -1, 0xffffffc0]) {
        const off = Buffer.from(good);
        off.writeUInt32LE((off.readUInt32LE(off.length - 10) + delta) >>> 0, off.length - 10);
        add(`directory offset ${delta}`, off);
    }
    const cdOff = good.readUInt32LE(good.length - 6);
    const unsigned = Buffer.from(good);
    unsigned.writeUInt32LE(0, cdOff);
    add("unsigned record", unsigned);
    for (const field of [28, 30, 32]) {
        const long = Buffer.from(good);
        long.writeUInt16LE(long.readUInt16LE(cdOff + field) + 1, cdOff + field);
        add(`record length field ${field}`, long);
    }
    const names = [
        "../x",
        "a/../../x",
        "/abs",
        "a\\b",
        "c:x",
        "a//b",
        "./a",
        "a/./b",
        "tab\there",
        "del\u007f",
        "x".repeat(256),
    ];
    for (const name of names)
        add(`name ${JSON.stringify(name)}`, rawZip([text("cart.json", "{}"), text(name, "x")]));
    add("name /", rawZip([{ name: "/" }]));
    add("name not utf-8", rawZip([{ name: Buffer.from([0x61, 0xff]), data: Buffer.from("x") }]));
    const entries = {
        "flag 1": { ...text("a", "x"), flags: 0x1 },
        "flag 0x40": { ...text("a", "x"), flags: 0x40 },
        "flag 0x2000": { ...text("a", "x"), flags: 0x2000 },
        deflated: { ...text("a", "x"), method: 8 },
        "usize 4G": { ...text("a", "x"), usize: 0xffffffff },
        "csize 4G": { ...text("a", "x"), csize: 0xffffffff },
        "local 4G": { ...text("a", "x"), local: 0xffffffff },
        "csize 0": { ...text("a", "x"), csize: 0 },
        "disk 1": { ...text("a", "x"), disk: 1 },
        "folder with data": { name: "d/", data: Buffer.from("x") },
        "bad crc": { ...text("a", "x"), badCrc: true },
        symlink: { ...text("a", "b"), madeBy: 3 << 8, attrs: (0o120777 << 16) >>> 0 },
    };
    for (const [name, entry] of Object.entries(entries)) add(name, rawZip([entry]));
    const one = rawZip([text("abc", "data")]);
    const one_cd = one.readUInt32LE(one.length - 6);
    const patches = {
        "local signature": [0, (b, at) => b.writeUInt32LE(0, at)],
        "local method": [8, (b, at) => b.writeUInt16LE(8, at)],
        "local flags": [6, (b, at) => b.writeUInt16LE(1, at)],
        "local name length": [26, (b, at) => b.writeUInt16LE(2, at)],
        "local name": [30, (b, at) => b.write("x", at)],
        "local extra length": [28, (b, at) => b.writeUInt16LE(10, at)],
        "local offset at directory": [one_cd + 42, (b, at) => b.writeUInt32LE(one_cd, at)],
        "local offset near end": [one_cd + 42, (b, at) => b.writeUInt32LE(one_cd - 29, at)],
        "local offset huge": [one_cd + 42, (b, at) => b.writeUInt32LE(0xfffffff0, at)],
    };
    for (const [name, [at, write]] of Object.entries(patches)) {
        const buf = Buffer.from(one);
        write(buf, at);
        add(name, buf);
    }
    const inner = rawZip([text("b", "")]).subarray(0, 31);
    add(
        "overlap in data",
        rawZip([
            { name: "a", data: inner },
            { ...text("b", ""), localOf: 0 },
        ]),
    );
    add(
        "overlap twice",
        rawZip([text("a", "x"), { name: "a", data: Buffer.from("x"), localOf: 0 }]),
    );
    add("case duplicate", rawZip([text("a.txt", "1"), text("A.TXT", "2")]));
    add("folder duplicate", rawZip([{ name: "d/" }, { name: "d/" }]));
    add("folder case clash", rawZip([text("Assets/a", "1"), text("assets/b", "2")]));
    add("file and folder", rawZip([text("a", "1"), text("a/b", "2")]));
    add("folder then file", rawZip([{ name: "a/" }, text("a", "1")]));
    add("too many entries", rawZip(Array.from({ length: 4097 }, (_, i) => text(`f${i}`, ""))));
    add("file over its limit", rawZip([{ name: "big", data: Buffer.alloc(16 * 1024 * 1024 + 1) }]));
    return cases;
}

test("the SDK's cart reader and the engine's accept and refuse the same archives", (t) => {
    const tool = findTool();
    // CI's engine jobs set this: there a missing tool is a failure, not a skip
    const named = process.env.DTR_CART_ZIP_CHECK;
    if (process.env.DTR_CART_ZIP_CHECK_REQUIRED && (!tool || (named && tool !== named))) {
        assert.fail(`no cart_zip_check at ${named ?? "build/<preset>/tests"}`);
    }
    if (!tool) {
        t.skip("tests/cart_zip_check is not built (cmake --build build/debug)");
        return;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-parity-"));
    try {
        const cases = samples();
        const files = [];
        for (const [name, buf] of cases) {
            const file = path.join(dir, `${files.length}.dithr`);
            fs.writeFileSync(file, buf);
            files.push([name, file]);
        }
        const run = spawnSync(
            tool,
            files.map(([, file]) => file),
            { encoding: "utf8" },
        );
        assert.equal(run.status, 0, run.stderr);
        const engine = new Map();
        for (const line of run.stdout.split("\n")) {
            const [file, verdict] = line.split("\t");
            if (verdict) engine.set(file, verdict);
        }
        // Where the two differ on purpose: the SDK extracts entries to disk, so it refuses
        // names that are not UTF-8; the engine reads entries by their bytes
        const known = new Set(["name not utf-8"]);
        const mismatches = [];
        let accepted = 0;
        for (const [name, file] of files) {
            let sdk = "ok";
            try {
                readCartFile(cases.get(name));
            } catch {
                sdk = "refused";
            }
            if (sdk === "ok") accepted++;
            if (known.has(name)) {
                assert.equal(sdk, "refused");
                assert.equal(engine.get(file), "ok");
            } else if (engine.get(file) !== sdk) {
                mismatches.push(`${name}: SDK ${sdk}, engine ${engine.get(file)}`);
            }
        }
        assert.deepEqual(mismatches, []);
        assert.ok(accepted >= 8 && accepted < files.length - 20, "the samples cover both verdicts");
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
