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
const { drawCartridge } = require("../lib/cartridge.js");
const { deflated, rawZip } = require("./raw-zip.js");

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
    const built = candidates.filter((file) => file && fs.existsSync(file));
    if (built.includes(process.env.DTR_CART_ZIP_CHECK)) return process.env.DTR_CART_ZIP_CHECK;
    // The one built last: another preset's may be from an older engine
    return built.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}

/** Numbers from 0 up to `below`, the same ones every run */
function randomFrom(seed) {
    let state = seed;
    return (below) => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return Math.floor((state / 2 ** 32) * below);
    };
}

/**
 * Deflated entries: every way zlib packs data, then the same data damaged.
 * The engine has its own decompressor (src/inflate.c), which must agree with
 * zlib on which are good. The sizes and CRCs are right, so a damaged entry
 * is refused for its data, and one whose damage changes nothing is accepted.
 */
function addDeflated(add) {
    const random = randomFrom(1);
    const { Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE, Z_DEFAULT_STRATEGY } = zlib.constants;
    const contents = {
        empty: Buffer.alloc(0),
        "one byte": Buffer.from("a"),
        zeros: Buffer.alloc(70000),
        json: Buffer.from(
            JSON.stringify(Array.from({ length: 4000 }, () => random(4) * random(300))),
        ),
        noise: Buffer.from(Array.from({ length: 3000 }, () => random(256))),
        // A few values often and the rest seldom, which gives them long codes
        skewed: Buffer.from(
            Array.from({ length: 60000 }, () => Math.clz32(random(2 ** 31)) * 7 + random(2)),
        ),
        // Copies from as far back as they can be
        far: (() => {
            const block = Buffer.from(Array.from({ length: 32768 }, () => random(256)));
            return Buffer.concat([block, block]);
        })(),
    };
    for (const [what, data] of Object.entries(contents)) {
        for (const level of [0, 1, 9]) {
            for (const strategy of [Z_DEFAULT_STRATEGY, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE]) {
                const name = `deflated ${what}, level ${level}, strategy ${strategy}`;
                const entry = deflated("a", data, { level, strategy });
                add(name, rawZip([entry]));
                if (data.length > 20000 && level !== 9) continue;
                for (let run = 0; run < 12; run++) {
                    const packed = Buffer.from(entry.packed);
                    // Most damage near the start, where the codes are described
                    const at = random(run % 2 ? packed.length : Math.min(40, packed.length));
                    packed[at] ^= 1 << random(8);
                    add(`${name}, bit flipped at ${at} (${run})`, rawZip([{ ...entry, packed }]));
                }
                const cut = random(entry.packed.length);
                add(
                    `${name}, cut at ${cut}`,
                    rawZip([{ ...entry, packed: entry.packed.subarray(0, cut) }]),
                );
                add(
                    `${name}, with a byte more`,
                    rawZip([{ ...entry, packed: Buffer.concat([entry.packed, Buffer.alloc(1)]) }]),
                );
                if (data.length > 0) {
                    add(`${name}, size one less`, rawZip([{ ...entry, usize: data.length - 1 }]));
                }
                add(`${name}, size one more`, rawZip([{ ...entry, usize: data.length + 1 }]));
            }
        }
    }
    // Any bytes at all: what they unpack to is found by zlib, so the good ones are accepted
    for (let run = 0; run < 2000; run++) {
        const packed = Buffer.from(Array.from({ length: 1 + random(60) }, () => random(256)));
        packed[0] = (packed[0] & ~7) | 1 | (random(3) << 1);
        let data = Buffer.from("x");
        try {
            const got = zlib.inflateRawSync(packed, { info: true });
            data = got.buffer;
            add(
                `noise ${run}, up to its end`,
                rawZip([
                    {
                        name: "a",
                        data,
                        packed: packed.subarray(0, got.engine.bytesWritten),
                        method: 8,
                    },
                ]),
            );
        } catch {
            // zlib refuses it, and so should both readers
        }
        add(`noise ${run}`, rawZip([{ name: "a", data, packed, method: 8 }]));
    }
}

const text = (name, contents) => ({ name, data: Buffer.from(contents) });

/** A cart file of exactly this many bytes, holding one file */
function cartFileOf(bytes) {
    const around = rawZip([{ name: "big", data: Buffer.alloc(0) }]).length;
    return rawZip([{ name: "big", data: Buffer.alloc(bytes - around) }]);
}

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
    add("file at its limit", rawZip([deflated("big", Buffer.alloc(32 * 1024 * 1024))]));
    add("cart file at its limit", cartFileOf(4 * 1024 * 1024));

    const picture = Buffer.concat([Buffer.alloc(100, 1), good]);
    picture.writeUInt32LE(100 + good.readUInt32LE(good.length - 6), picture.length - 6);
    picture.writeUInt32LE(100, 100 + good.readUInt32LE(good.length - 6) + 42);
    add("something in front", picture);
    const hello = [{ name: "a.txt", data: Buffer.from("hello") }];
    add("after a cartridge picture", writeZip(hello, drawCartridge({ title: "Hello" })));
    add("the SDK's picture", fs.readFileSync(`${FIXTURE}.png`));
    addDeflated(add);

    // Refused
    add("cart file over its limit", cartFileOf(4 * 1024 * 1024 + 1));
    add("not a zip", Buffer.from("not a zip"));
    add("a picture without a cart", drawCartridge({ title: "Hello" }));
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
        "not deflated": { ...text("a", "x"), method: 8 },
        "unknown method": { ...text("a", "x"), method: 12 },
        "folder with packed data": { name: "d/", packed: Buffer.from([3, 0]), method: 8 },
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
    add("file over its limit", rawZip([deflated("big", Buffer.alloc(32 * 1024 * 1024 + 1))]));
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
        const engine = new Map();
        // A few hundred at a time: a command line has a longest length on Windows
        for (let from = 0; from < files.length; from += 200) {
            const run = spawnSync(
                tool,
                files.slice(from, from + 200).map(([, file]) => file),
                { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
            );
            assert.equal(run.status, 0, run.stderr);
            for (const line of run.stdout.split("\n")) {
                const [file, verdict] = line.split("\t");
                if (verdict) engine.set(file, verdict);
            }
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
