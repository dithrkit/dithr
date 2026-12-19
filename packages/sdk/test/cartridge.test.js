"use strict";

const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const test = require("node:test");

const { drawCartridge, drawable, fitText } = require("../lib/cartridge.js");
const FONTS = require("../lib/cartridge-font.json");
const { encodePng, isPng } = require("../lib/png.js");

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

test("encodePng writes over 256 colours as they are", () => {
    const pixels = Buffer.alloc(257 * 4);
    for (let i = 0; i < 257; i++) pixels.writeUInt32BE(((i << 8) | 0xff) >>> 0, i * 4);
    const [header, data] = chunks(encodePng(257, 1, pixels));
    assert.equal(header.data[9], 6);
    assert.equal(data.type, "IDAT");
    assert.deepEqual(zlib.inflateSync(data.data).subarray(1), pixels);
});

test("a cartridge is one picture whatever the cart's title and author are", () => {
    const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];
    const plain = drawCartridge({ title: "Game", author: "Somebody" });
    assert.deepEqual(size(plain), [720, 624]);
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
        assert.deepEqual(size(png), [720, 624]);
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
