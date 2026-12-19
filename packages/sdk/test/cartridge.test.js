"use strict";

const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const test = require("node:test");

const { drawCartridge, drawable, fitText } = require("../lib/cartridge.js");
const FONTS = require("../lib/cartridge-font.json");
const { decodePng, encodePng, isPng } = require("../lib/png.js");

/** A PNG's chunks, after checking each one's CRC */
function chunks(png) {
    const out = [];
    let pos = 8;
    while (pos < png.length) {
        const size = png.readUInt32BE(pos);
        const end = pos + 8 + size;
        assert.equal(zlib.crc32(png.subarray(pos + 4, end)), png.readUInt32BE(end));
        out.push({
            type: png.toString("latin1", pos + 4, pos + 8),
            data: png.subarray(pos + 8, end),
        });
        pos = end + 4;
    }
    return out;
}

test("encodePng writes few colours as a list of them", () => {
    const pixels = Buffer.from("ff0000ff00ff0080ff0000ff00000000", "hex");
    const png = encodePng(2, 2, pixels);
    assert.ok(isPng(png));
    const [header, colours, alpha, data, end] = chunks(png);
    assert.equal(header.type, "IHDR");
    assert.equal(header.data.toString("hex"), "00000002000000020803000000");
    assert.equal(colours.data.toString("hex"), "ff000000ff00000000");
    assert.equal(alpha.data.toString("hex"), "ff8000");
    assert.equal(zlib.inflateSync(data.data).toString("hex"), "000001000002");
    assert.equal(end.type, "IEND");
});

/** A PNG of any kind, from its rows as they are in the file, each with its filter first */
function png({ width, height, depth = 8, type, rows, colours, alpha, interlace = 0 }) {
    const chunk = (name, data) => {
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length, 0);
        out.write(name, 4, "latin1");
        data.copy(out, 8);
        out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
        return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([depth, type, 0, 0, interlace], 8);
    const packed = zlib.deflateSync(Buffer.from(rows.flat()));
    return Buffer.concat([
        Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
        chunk("IHDR", header),
        chunk("tEXt", Buffer.from("Comment\0anything")),
        ...(colours ? [chunk("PLTE", Buffer.from(colours))] : []),
        ...(alpha ? [chunk("tRNS", Buffer.from(alpha))] : []),
        // Pixels may be split over several chunks
        chunk("IDAT", packed.subarray(0, 5)),
        chunk("IDAT", packed.subarray(5)),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

const hex = (picture) => decodePng(png(picture)).pixels.toString("hex");

test("a picture of over 256 colours reads back as it was written", () => {
    const pixels = Buffer.alloc(40 * 30 * 4);
    for (let i = 0; i < pixels.length; i++) pixels[i] = (i * i * 7 + (i >> 5)) & 0xff;
    const file = encodePng(40, 30, pixels);
    assert.equal(chunks(file)[0].data[9], 6);
    assert.deepEqual(decodePng(file), { width: 40, height: 30, pixels });
});

test("decodePng reads every kind of picture", () => {
    const one = { width: 2, height: 1 };
    assert.equal(hex({ ...one, type: 2, rows: [[0, 1, 2, 3, 4, 5, 6]] }), "010203ff040506ff");
    assert.equal(hex({ ...one, type: 0, rows: [[0, 7, 9]] }), "070707ff090909ff");
    assert.equal(hex({ ...one, type: 4, rows: [[0, 7, 8, 9, 10]] }), "070707080909090a");
    // Packed bits, scaled up to 0 to 255
    assert.equal(hex({ ...one, depth: 1, type: 0, rows: [[0, 0x40]] }), "000000ffffffffff");
    assert.equal(hex({ ...one, depth: 2, type: 0, rows: [[0, 0x60]] }), "555555ffaaaaaaff");
    const colours = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const listed = { ...one, type: 3, colours, alpha: [9] };
    assert.equal(hex({ ...listed, depth: 4, rows: [[0, 0x20]] }), "070809ff01020309");
    // 16 bits a sample keep the upper 8
    const deep = [0, 1, 99, 2, 99, 3, 99, 4, 0, 5, 0, 6, 0];
    assert.equal(hex({ ...one, depth: 16, type: 2, rows: [deep] }), "010203ff040506ff");
    // One colour named as the clear one
    const clear = { alpha: [0, 4, 0, 5, 0, 6], rows: [[0, 1, 2, 3, 4, 5, 6]] };
    assert.equal(hex({ ...one, type: 2, ...clear }), "010203ff04050600");
    assert.equal(hex({ ...one, type: 0, alpha: [0, 7], rows: [[0, 7, 9]] }), "07070700090909ff");
});

test("decodePng undoes every filter", () => {
    const rows = [
        [1, 10, 5, 5],
        [2, 1, 1, 1],
        [3, 5, 5, 5],
        [4, 1, 1, 1],
    ];
    const grey = [...Buffer.from(hex({ width: 3, height: 4, type: 0, rows }), "hex")];
    assert.deepEqual(
        grey.filter((_, i) => i % 4 === 0),
        [10, 15, 20, 11, 16, 21, 10, 18, 24, 11, 19, 25],
    );
});

test("decodePng says why it can't read a file", () => {
    const good = { width: 2, height: 1, type: 0, rows: [[0, 1, 2]] };
    const refuses = (file, why) => assert.throws(() => decodePng(file), why);
    refuses(Buffer.from("GIF89a"), /not a PNG/);
    refuses(png(good).subarray(0, 60), /cut short/);
    refuses(png({ ...good, interlace: 1 }), /interlaced/);
    const most = { width: 640, height: 360 };
    for (const size of [
        { width: 641, height: 1 },
        { width: 1, height: 361 },
    ]) {
        assert.throws(() => decodePng(png({ ...good, ...size }), most), /the most is 640x360/);
    }
    const broken = png(good);
    broken[20] ^= 1;
    refuses(broken, /damaged/);
    for (const change of [
        { rows: [[0, 1]] },
        { rows: [[0, 1, 2, 3]] },
        { rows: [[5, 1, 2]] },
        { width: 0 },
        { depth: 3 },
        { type: 3 },
        { type: 3, colours: [1, 2, 3] },
        { rows: [new Array(100000).fill(0)] },
    ]) {
        refuses(png({ ...good, ...change }), /damaged/);
    }
});

/** A colour of a picture, as hex digits */
const pixel = ({ width, pixels }, x, y) =>
    pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4).toString("hex");

/** Art of one colour a half, side by side */
function halves(width, height) {
    const pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        pixels.writeUInt32BE(i % width < width / 2 ? 0xff0000ff : 0x0000ffff, i * 4);
    }
    return { width, height, pixels };
}

test("a cart's own art fills the label, or fits in it whole", () => {
    const body = "14151dff";
    // The label's corners in the picture: (20, 80) and (659, 439)
    for (const [w, h] of [
        [320, 180],
        [640, 360],
        [160, 90],
    ]) {
        const drawn = decodePng(drawCartridge({ title: "Game" }, halves(w, h)));
        assert.equal(pixel(drawn, 20, 80), "ff0000ff");
        assert.equal(pixel(drawn, 339, 439), "ff0000ff");
        assert.equal(pixel(drawn, 340, 80), "0000ffff");
        assert.equal(pixel(drawn, 659, 439), "0000ffff");
    }
    // A square: 360 pixels wide in the middle, and the card beside it
    const square = decodePng(drawCartridge({ title: "Game" }, halves(50, 50)));
    assert.equal(pixel(square, 159, 200), body);
    assert.equal(pixel(square, 160, 200), "ff0000ff");
    assert.equal(pixel(square, 519, 200), "0000ffff");
    assert.equal(pixel(square, 520, 200), body);
    // Clear art shows the card, and any size at all is drawn
    const clear = { width: 1, height: 1, pixels: Buffer.alloc(4) };
    assert.equal(pixel(decodePng(drawCartridge({}, clear)), 340, 260), body);
    drawCartridge({}, halves(640, 1));
    drawCartridge({}, halves(1, 360));
});

test("a cartridge is one picture whatever the cart's title and author are", () => {
    const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];
    const plain = drawCartridge({ title: "Game", author: "Somebody" });
    assert.deepEqual(size(plain), [680, 600]);
    assert.deepEqual(drawCartridge({ title: "Game", author: "Somebody" }), plain);
    assert.notDeepEqual(drawCartridge({ title: "Other", author: "Somebody" }), plain);
    const odd = [
        {},
        { title: 7, author: null },
        { title: "ゼルダ" },
        { title: { toString: 1 } },
        { title: "x".repeat(200000) },
    ];
    for (const cart of odd) {
        const png = drawCartridge(cart);
        assert.deepEqual(size(png), [680, 600]);
        assert.equal(chunks(png).at(-1).type, "IEND");
    }
});

test("text on a cartridge keeps what the fonts have, and is cut to fit", () => {
    assert.equal(drawable("  Pokémon\n ★ Blue "), "Pokemon Blue");
    assert.equal(drawable(undefined), "");
    assert.equal(fitText(FONTS.large, "Short", 300), "Short");
    const cut = fitText(FONTS.large, "A title that goes on for too long", 150);
    assert.match(cut, /^A title .*[^ ]\.\.\.$/);
});
