"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");

const { CartFileError, MAX_CART_FILE_BYTES, readCartFile } = require("../lib/cart-reader.js");
const { writeZip } = require("../lib/cart-writer.js");

const FIXTURE = path.resolve(__dirname, "..", "..", "..", "tests", "fixtures", "sdk-cart.dithr");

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

function refuses(buf, pattern) {
    assert.throws(
        () => readCartFile(buf),
        (error) => error instanceof CartFileError && pattern.test(error.message),
    );
}

const text = (name, contents) => ({ name, data: Buffer.from(contents) });

test("readCartFile reads what the writer writes, and the engine's fixture", () => {
    const entries = [
        text("cart.json", "{}"),
        text("src/main.ts", "let x = 1;"),
        text("é.txt", "u"),
    ];
    const read = readCartFile(writeZip(entries));
    assert.deepEqual(
        read.map(({ name, data, isDir }) => [name, data.toString(), isDir]),
        [
            ["cart.json", "{}", false],
            ["src/main.ts", "let x = 1;", false],
            ["é.txt", "u", false],
        ],
    );

    const fixture = readCartFile(fs.readFileSync(FIXTURE));
    assert.deepEqual(
        fixture.map((entry) => entry.name),
        ["assets/snd/é.txt", "cart.json", "main.js"],
    );
});

test("readCartFile reads folder entries and a comment after the end record", () => {
    const buf = rawZip([{ name: "assets/" }, text("assets/a.txt", "a")]);
    const commented = Buffer.concat([buf, Buffer.from("hi")]);
    commented.writeUInt16LE(2, buf.length - 2);
    for (const zip of [buf, commented]) {
        const read = readCartFile(zip);
        assert.deepEqual(
            read.map((entry) => [entry.name, entry.isDir]),
            [
                ["assets", true],
                ["assets/a.txt", false],
            ],
        );
    }
    // A comment that doesn't reach the end of the file is not an end record's
    const short = Buffer.concat([buf, Buffer.from("hi")]);
    short.writeUInt16LE(1, buf.length - 2);
    refuses(short, /Not a cart file/);
});

test("readCartFile refuses what isn't a whole, plain cart file", () => {
    refuses(Buffer.from("not a zip"), /Not a cart file/);
    refuses(Buffer.alloc(0), /Not a cart file/);
    const good = writeZip([text("cart.json", "{}")]);
    refuses(good.subarray(0, good.length - 1), /Not a cart file/);
    refuses(Buffer.alloc(MAX_CART_FILE_BYTES + 1), /too large/);

    // Zip64: a locator before the end record
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    const end = good.subarray(good.length - 22);
    const zip64 = Buffer.concat([good.subarray(0, good.length - 22), locator, Buffer.from(end)]);
    zip64.writeUInt32LE(good.length - 22, zip64.length - 6);
    refuses(zip64, /Zip64/);

    // Split over disks
    for (const at of [4, 6]) {
        const split = Buffer.from(good);
        split.writeUInt16LE(1, split.length - 22 + at);
        refuses(split, /split/);
    }
    const counts = Buffer.from(good);
    counts.writeUInt16LE(2, counts.length - 22 + 10);
    refuses(counts, /split/);

    // The directory doesn't end where the end record starts
    for (const delta of [1, -1, 0xffffffc0]) {
        const off = Buffer.from(good);
        off.writeUInt32LE((off.readUInt32LE(off.length - 10) + delta) >>> 0, off.length - 10);
        refuses(off, /damaged/);
    }
    // More records than the end record counts
    const fewer = writeZip([text("a", "1"), text("b", "2")]);
    fewer.writeUInt16LE(1, fewer.length - 22 + 8);
    fewer.writeUInt16LE(1, fewer.length - 22 + 10);
    refuses(fewer, /damaged/);
    // Fewer records than the end record counts
    const more = Buffer.from(good);
    more.writeUInt16LE(2, more.length - 22 + 8);
    more.writeUInt16LE(2, more.length - 22 + 10);
    refuses(more, /cart file is damaged/);
    // A record without its signature, or whose name runs into the end record
    const cdOff = good.readUInt32LE(good.length - 6);
    const unsigned = Buffer.from(good);
    unsigned.writeUInt32LE(0, cdOff);
    refuses(unsigned, /cart file is damaged/);
    // A record that starts in reach of the end record
    const tail = Buffer.concat([
        good.subarray(0, good.length - 22),
        Buffer.from([0x50, 0x4b, 0x01, 0x02]),
        good.subarray(good.length - 22),
    ]);
    tail.writeUInt16LE(2, tail.length - 22 + 8);
    tail.writeUInt16LE(2, tail.length - 22 + 10);
    tail.writeUInt32LE(tail.readUInt32LE(tail.length - 10) + 4, tail.length - 10);
    refuses(tail, /cart file is damaged/);
    for (const field of [28, 30, 32]) {
        const long = Buffer.from(good);
        long.writeUInt16LE(long.readUInt16LE(cdOff + field) + 1, cdOff + field);
        refuses(long, /cart file is damaged/);
    }
});

test("readCartFile refuses unsafe names", () => {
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
    for (const name of names) {
        refuses(rawZip([text("cart.json", "{}"), text(name, "x")]), /Unsafe entry name/);
    }
    refuses(rawZip([{ name: "/" }]), /Unsafe entry name/);
    // Bytes that aren't UTF-8 would be written under another name
    refuses(rawZip([{ name: Buffer.from([0x61, 0xff]), data: Buffer.from("x") }]), /Unsafe/);
    // 255 bytes is the longest a name may be
    assert.equal(readCartFile(rawZip([text("x".repeat(255), "x")])).length, 1);
});

test("readCartFile refuses entries the engine refuses", () => {
    const cases = [
        [{ ...text("a", "x"), flags: 0x1 }, /Encrypted/],
        [{ ...text("a", "x"), flags: 0x40 }, /Encrypted/],
        [{ ...text("a", "x"), flags: 0x2000 }, /Encrypted/],
        [{ ...text("a", "x"), method: 8 }, /Compressed/],
        [{ ...text("a", "x"), usize: 0xffffffff }, /Zip64/],
        [{ ...text("a", "x"), csize: 0xffffffff }, /Zip64/],
        [{ ...text("a", "x"), local: 0xffffffff }, /Zip64/],
        [{ ...text("a", "x"), csize: 0 }, /Damaged/],
        [{ ...text("a", "x"), disk: 1 }, /Damaged/],
        [{ name: "d/", data: Buffer.from("x") }, /Damaged/],
        [{ ...text("a", "x"), badCrc: true }, /Damaged/],
        [{ ...text("a", "b"), madeBy: 3 << 8, attrs: (0o120777 << 16) >>> 0 }, /Symbolic link/],
    ];
    for (const [entry, pattern] of cases) refuses(rawZip([entry]), pattern);
    // A link's mode means nothing from a system other than Unix
    assert.equal(
        readCartFile(rawZip([{ ...text("a", "b"), attrs: (0o120777 << 16) >>> 0 }])).length,
        1,
    );
    // Regular Unix files are fine
    assert.equal(
        readCartFile(rawZip([{ ...text("a", "b"), madeBy: 3 << 8, attrs: (0o100644 << 16) >>> 0 }]))
            .length,
        1,
    );
});

test("readCartFile refuses local headers that don't match their records", () => {
    const good = rawZip([text("abc", "data")]);
    const cdOff = good.readUInt32LE(good.length - 6);
    const patch = (at, write) => {
        const buf = Buffer.from(good);
        write(buf, at);
        return buf;
    };
    refuses(
        patch(0, (b) => b.writeUInt32LE(0, 0)),
        /Damaged/,
    );
    refuses(
        patch(8, (b, at) => b.writeUInt16LE(8, at)),
        /Damaged/,
    );
    refuses(
        patch(6, (b, at) => b.writeUInt16LE(1, at)),
        /Damaged/,
    );
    refuses(
        patch(26, (b, at) => b.writeUInt16LE(2, at)),
        /Damaged/,
    );
    // A shorter name with an extra field, so the data still starts in place
    refuses(
        patch(26, (b, at) => {
            b.writeUInt16LE(2, at);
            b.writeUInt16LE(1, at + 2);
        }),
        /Damaged/,
    );
    refuses(
        patch(30, (b, at) => b.write("x", at)),
        /Damaged/,
    );
    // An extra field that pushes the data past the directory
    refuses(
        patch(28, (b, at) => b.writeUInt16LE(10, at)),
        /Damaged/,
    );
    // A local header at or past the directory
    refuses(
        patch(cdOff + 42, (b, at) => b.writeUInt32LE(cdOff, at)),
        /Damaged/,
    );
    refuses(
        patch(cdOff + 42, (b, at) => b.writeUInt32LE(cdOff - 29, at)),
        /Damaged/,
    );
    refuses(
        patch(cdOff + 42, (b, at) => b.writeUInt32LE(0xfffffff0, at)),
        /Damaged/,
    );
    // Data running into the directory, with a CRC to match what it would read
    refuses(
        patch(28, (b, at) => {
            b.writeUInt16LE(4, at);
            b.writeUInt32LE(zlib.crc32(b.subarray(cdOff, cdOff + 4)), cdOff + 16);
        }),
        /Damaged/,
    );
});

test("readCartFile refuses overlapping entries", () => {
    // The second record points into the first entry's data, at a header made to fit
    const inner = rawZip([text("b", "")]).subarray(0, 31);
    refuses(
        rawZip([
            { name: "a", data: inner },
            { ...text("b", ""), localOf: 0 },
        ]),
        /damaged|Damaged|overlap/,
    );
    refuses(rawZip([text("a", "x"), { ...text("a", "x"), localOf: 0 }]), /overlap|Duplicate/);
    const twice = rawZip([text("a", "x"), { name: "a", data: Buffer.from("x"), localOf: 0 }]);
    refuses(twice, /overlap/);
});

test("readCartFile refuses clashing names", () => {
    refuses(rawZip([text("a.txt", "1"), text("A.TXT", "2")]), /Duplicate/);
    refuses(rawZip([{ name: "d/" }, { name: "D/" }]), /Duplicate|two ways/);
    refuses(rawZip([{ name: "d/" }, { name: "d/" }]), /Duplicate/);
    refuses(rawZip([text("Assets/a", "1"), text("assets/b", "2")]), /two ways/);
    refuses(rawZip([text("x/Deep/a", "1"), text("x/deep/b", "2")]), /two ways/);
    refuses(rawZip([{ name: "Assets/" }, text("assets/b", "2")]), /two ways/);
    refuses(rawZip([text("assets/b", "2"), { name: "Assets/" }]), /two ways/);
    refuses(rawZip([text("a", "1"), text("a/b", "2")]), /share a name/);
    refuses(rawZip([text("a/b", "2"), text("A", "1")]), /share a name/);
    refuses(rawZip([{ name: "a/" }, text("a", "1")]), /share a name|Duplicate/);
    // One folder spelt one way, as a folder entry and in paths, is fine
    const read = readCartFile(rawZip([{ name: "a/" }, text("a/b", "1"), text("a/c/d", "2")]));
    assert.equal(read.length, 3);
});

test("readCartFile enforces the engine's limits", () => {
    const big = Buffer.alloc(16 * 1024 * 1024 + 1);
    refuses(rawZip([{ name: "big", data: big }]), /too large/);
    const full = Buffer.alloc(16 * 1024 * 1024);
    const four = [0, 1, 2, 3].map((idx) => ({ name: `f${idx}`, data: full }));
    assert.equal(readCartFile(rawZip(four)).length, 4);
    refuses(rawZip([...four, text("one", "x")]), /too large unpacked/);

    const many = Array.from({ length: 4097 }, (_, idx) => ({ name: `e${idx}` }));
    refuses(rawZip(many), /more than 4096/);
    assert.equal(readCartFile(rawZip(many.slice(0, 4096))).length, 4096);
});
