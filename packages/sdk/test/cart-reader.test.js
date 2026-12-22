"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");

const {
    CartFileError,
    MAX_CART_FILE_BYTES,
    cartFileSizeProblem,
    readCartFile,
} = require("../lib/cart-reader.js");
const { writeZip } = require("../lib/cart-writer.js");
const { deflated, rawZip } = require("./raw-zip.js");

const FIXTURE = path.resolve(__dirname, "..", "..", "..", "tests", "fixtures", "sdk-cart.dithr");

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
        ["assets/snd/é.txt", "cart.json", "main.js", "map.json"],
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
    // At most 4 MiB, picture and all, said as the player says it
    refuses(
        Buffer.alloc(MAX_CART_FILE_BYTES + 1),
        /The cart file is 4\.1 MiB; the most a cart file may be is 4 MiB\./,
    );
    refuses(Buffer.alloc(MAX_CART_FILE_BYTES), /Not a cart file/);
    assert.equal(cartFileSizeProblem(MAX_CART_FILE_BYTES), "");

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
        [{ ...text("a", "x"), method: 12 }, /Unknown compression/],
        [{ ...text("a", "x"), method: 8 }, /Damaged/],
        [{ ...text("a", "x"), usize: 2 }, /Damaged/],
        [{ name: "d/", packed: Buffer.from([3, 0]), method: 8 }, /Damaged/],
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

test("readCartFile unpacks deflated entries, and only whole ones", () => {
    const data = Buffer.from("hello hello hello hello");
    const entry = deflated("a.txt", data);
    const [read] = readCartFile(rawZip([entry]));
    assert.deepEqual(read, { name: "a.txt", data, isDir: false });
    assert.equal(readCartFile(rawZip([deflated("empty", Buffer.alloc(0))]))[0].data.length, 0);

    const { packed } = entry;
    const broken = [
        { packed: packed.subarray(0, packed.length - 1) },
        { packed: Buffer.concat([packed, Buffer.from([0])]) },
        { packed: Buffer.alloc(0) },
        { packed: Buffer.from([7, 0]) },
        { usize: data.length - 1 },
        { usize: data.length + 1 },
        { usize: 0 },
        { badCrc: true },
    ];
    for (const change of broken) refuses(rawZip([{ ...entry, ...change }]), /Damaged/);
});

test("readCartFile reads a cart file with a picture in front of it", () => {
    const png = Buffer.from("\x89PNG\r\n\x1a\n and the rest of a picture", "latin1");
    const buf = Buffer.concat([png, rawZip([text("cart.json", "{}")])]);
    const end = buf.length - 22;
    const cdOff = buf.readUInt32LE(end + 16) + png.length;
    buf.writeUInt32LE(cdOff, end + 16);
    buf.writeUInt32LE(png.length, cdOff + 42);
    assert.equal(readCartFile(buf)[0].name, "cart.json");
});

test("readCartFile enforces the engine's limits", () => {
    const big = Buffer.alloc(32 * 1024 * 1024 + 1);
    const full = Buffer.alloc(32 * 1024 * 1024);
    // What counts is the size unpacked, however small the file is
    refuses(rawZip([deflated("big", big)]), /Entry too large/);
    const packed = [0, 1].map((idx) => deflated(`f${idx}`, full));
    assert.equal(readCartFile(rawZip(packed)).length, 2);
    refuses(rawZip([...packed, text("one", "x")]), /too large unpacked/);

    const many = Array.from({ length: 4097 }, (_, idx) => ({ name: `e${idx}` }));
    refuses(rawZip(many), /more than 4096/);
    assert.equal(readCartFile(rawZip(many.slice(0, 4096))).length, 4096);
});
