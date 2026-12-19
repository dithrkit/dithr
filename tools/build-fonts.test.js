"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const { HEADER, buildHeader, parseBdf, toCells } = require("./build-fonts.js");

/** A font of 4x5 cells whose glyphs are all empty but one, given as its lines. */
function makeBdf(code, glyph) {
    const lines = ["STARTFONT 2.1", "FONT_ASCENT 4", "FONT_DESCENT 1"];
    for (let at = 32; at <= 126; at++) {
        const own = at === code ? glyph : ["DWIDTH 4 0", "BBX 0 0 0 0", "BITMAP"];
        lines.push(`STARTCHAR ${at}`, `ENCODING ${at}`, ...own, "ENDCHAR");
    }
    return [...lines, "ENDFONT"];
}

function cellsOf(glyph, gap = 0) {
    return toCells(parseBdf(makeBdf(65, glyph).join("\n"), "t.bdf"), gap, "t.bdf");
}

test("src/font.h is what its sources make: run node tools/build-fonts.js", () => {
    const header = fs.readFileSync(HEADER, "utf8").replace(/\r\n/g, "\n");
    assert.ok(header === buildHeader(), "src/font.h and src/fonts/*.bdf do not agree");
});

test("a glyph is put in its cell, whatever box the font editor gave it", () => {
    // Two columns by three rows, one to the right, down to a row below the baseline
    const font = cellsOf(["DWIDTH 4 0", "BBX 2 3 1 -1", "BITMAP", "80", "C0", "40"]);

    assert.deepEqual({ w: font.w, h: font.h, ascent: font.ascent }, { w: 4, h: 5, ascent: 4 });
    assert.deepEqual(font.cells[65 - 32], [0, 0, 0b0100, 0b0110, 0b0010]);
    assert.equal(font.cells.length, 95);
});

test("a box wider than a byte, and the gap left out of the cell", () => {
    const wide = makeBdf(65, ["DWIDTH 10 0", "BBX 9 1 0 0", "BITMAP", "8080"])
        .join("\r\n")
        .replaceAll("DWIDTH 4 0", "DWIDTH 10 0");
    const font = toCells(parseBdf(wide, "t.bdf"), 1, "t.bdf");

    assert.equal(font.w, 9);
    assert.deepEqual(font.cells[65 - 32], [0, 0, 0, 0b100000001, 0]);
});

test("what the engine cannot draw is refused, and says which letter", () => {
    const wrong = [
        [["DWIDTH 5 0", "BBX 0 0 0 0", "BITMAP"], /65 'A' is 5 wide and the space 4/],
        [["DWIDTH 4 0", "BBX 2 1 3 0", "BITMAP", "40"], /65 'A' has a pixel outside its cell/],
        [["DWIDTH 4 0", "BBX 1 1 0 -2", "BITMAP", "80"], /65 'A' has a pixel outside its cell/],
        [["DWIDTH 4 0", "BBX 2 2 0 0", "BITMAP", "80"], /"ENDCHAR" is not 2 hex digits/],
        [["DWIDTH 4 0", "BITMAP"], /BITMAP before BBX/],
        [["BBX 0 0 0 0", "BITMAP"], /no BBX or no DWIDTH/],
        [["DWIDTH 4 0", "BBX 1 1 x 0", "BITMAP", "80"], /needs 4 whole numbers/],
    ];
    for (const [glyph, message] of wrong) assert.throws(() => cellsOf(glyph), message);

    const missing = makeBdf(65, [])
        .join("\n")
        .replace("ENCODING 65\n", "ENCODING 200\nDWIDTH 4 0\nBBX 0 0 0 0\n");
    assert.throws(() => toCells(parseBdf(missing, "t.bdf"), 0, "t.bdf"), /no glyph for 65 'A'/);
    assert.throws(() => parseBdf("hello", "t.bdf"), /not a BDF font/);
    assert.throws(() => parseBdf("STARTFONT 2.1\nENDFONT", "t.bdf"), /no FONT_ASCENT/);
});
