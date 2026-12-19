"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const {
    HEADER,
    buildHeader,
    checkBold,
    checkFont,
    checkSlant,
    parseBdf,
} = require("./build-font.js");

/** A font of 4x5 cells with two rows below the baseline, and the glyphs given. */
function bdf(...glyphs) {
    return ["STARTFONT 2.1", "FONTBOUNDINGBOX 4 5 0 -2", ...glyphs.flat(), "ENDFONT", ""].join(
        "\n",
    );
}

function glyph(code, bbx, rows, advance = 5) {
    return [
        `STARTCHAR U+${code}`,
        `ENCODING ${code}`,
        `DWIDTH ${advance} 0`,
        `BBX ${bbx}`,
        "BITMAP",
        ...rows,
        "ENDCHAR",
    ];
}

test("src/font.h is what the BDF files give", () => {
    const header = fs.readFileSync(HEADER, "utf8").replace(/\r\n/g, "\n");
    assert.ok(header === buildHeader(), "run node tools/build-font.js");
});

test("reads a glyph that fills the cell", () => {
    const font = parseBdf(bdf(glyph(65, "4 5 0 -2", ["60", "90", "F0", "90", "00"])), "a.bdf");
    assert.equal(font.w, 4);
    assert.equal(font.h, 5);
    assert.deepEqual(font.glyphs.get(65), { advance: 5, rows: [0x6, 0x9, 0xf, 0x9, 0x0] });
});

test("puts a glyph with a smaller box where it goes in the cell", () => {
    // Two pixels wide from the second column, one row above the baseline and one below
    const font = parseBdf(bdf(glyph(44, "2 2 1 -1", ["C0", "40"])), "a.bdf");
    assert.deepEqual(font.glyphs.get(44).rows, [0, 0, 0x6, 0x2, 0]);
});

test("reads a font saved with CRLF", () => {
    const text = bdf(glyph(65, "4 1 0 0", ["F0"])).replace(/\n/g, "\r\n");
    assert.deepEqual(parseBdf(text, "a.bdf").glyphs.get(65).rows, [0, 0, 0xf, 0, 0]);
});

test("leaves out a glyph with no character", () => {
    assert.equal(parseBdf(bdf(glyph(-1, "4 1 0 0", ["F0"])), "a.bdf").glyphs.size, 0);
});

test("refuses a damaged font, and says where", () => {
    const bad = [
        [["STARTFONT 2.1"].join("\n"), /no FONTBOUNDINGBOX/],
        ["FONTBOUNDINGBOX 17 5 0 0", /a\.bdf:1: a cell is 1 to 16 pixels wide/],
        ["FONTBOUNDINGBOX 4 five 0 0", /needs 4 whole numbers/],
        [bdf(glyph(65, "4 1 0 0", ["F0F0"])), /row 1 is not 2 hex digits/],
        [bdf(glyph(65, "4 2 0 0", ["F0"])), /row 2 is not 2 hex digits/],
        [bdf(glyph(65, "4 1 0 0", ["F0", "F0"])), /not 1 rows, as its BBX says/],
        [bdf(glyph(65, "4 1 2 0", ["F0"])), /a pixel outside the font's cell/],
        [bdf(glyph(65, "4 1 0 3", ["F0"])), /a pixel outside the font's cell/],
        [
            bdf(glyph(65, "4 1 0 0", ["F0"]), glyph(65, "4 1 0 0", ["F0"])),
            /character 65 is there twice/,
        ],
    ];
    for (const [text, message] of bad) {
        assert.throws(() => parseBdf(text, "a.bdf"), message);
    }
});

test("needs every character, each as wide as the others", () => {
    const all = Array.from({ length: 95 }, (_, i) => glyph(32 + i, "4 1 0 0", ["F0"]));
    checkFont(parseBdf(bdf(...all), "a.bdf"), "a.bdf");

    const gone = all.filter((_, i) => i !== 33);
    assert.throws(() => checkFont(parseBdf(bdf(...gone), "a.bdf"), "a.bdf"), /no glyph for 'A'/);

    const wide = all.with(33, glyph(65, "4 1 0 0", ["F0"], 6));
    assert.throws(
        () => checkFont(parseBdf(bdf(...wide), "a.bdf"), "a.bdf"),
        /'A' \(65\) advances 6, and the space 5/,
    );
});

test("the corgi may be left out", () => {
    const all = Array.from({ length: 96 }, (_, i) => glyph(32 + i, "4 1 0 0", ["F0"]));
    checkFont(parseBdf(bdf(...all), "a.bdf"), "a.bdf");
    checkFont(parseBdf(bdf(...all.slice(0, 95)), "a.bdf"), "a.bdf");
});

test("a bold font has the room of its regular one", () => {
    const font = parseBdf(bdf(glyph(32, "4 1 0 0", ["00"])), "a.bdf");
    const wide = parseBdf(bdf(glyph(32, "4 1 0 0", ["00"], 6)), "b.bdf");
    checkBold(font, font, "b.bdf");
    assert.throws(() => checkBold(wide, font, "b.bdf"), /b\.bdf: its cell or its advance/);
});

test("italic keeps every pixel in the cell, and leaves the corgi alone", () => {
    const slant = [1, 4];
    const ok = (...glyphs) => checkSlant(parseBdf(bdf(...glyphs), "a.bdf"), slant, "a.bdf");

    // The first row moves to the right, the last to the left, and those between stay
    ok(glyph(65, "4 5 0 -2", ["E0", "F0", "F0", "F0", "70"]));
    ok(glyph(127, "4 5 0 -2", ["F0", "F0", "F0", "F0", "F0"]));
    assert.throws(
        () => ok(glyph(65, "4 5 0 -2", ["10", "00", "00", "00", "00"])),
        /'A' \(65\) does not fit its cell in italic/,
    );
    assert.throws(
        () => ok(glyph(66, "4 5 0 -2", ["00", "00", "00", "00", "80"])),
        /'B' \(66\) does not fit its cell in italic/,
    );
});
