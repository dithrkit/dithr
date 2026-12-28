"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const {
    CARTRIDGE,
    HEADER,
    STAND_IN,
    buildCartridgeFont,
    buildHeader,
    buildStandIn,
    checkBold,
    checkFixed,
    checkGlyphs,
    checkSlant,
    checkVariable,
    missingGlyph,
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

test("src/font_stand_in.h is what the BDF files give, with its characters in order", () => {
    const header = fs.readFileSync(STAND_IN, "utf8").replace(/\r\n/g, "\n");
    assert.ok(header === buildStandIn(), "run node tools/build-font.js");

    const [, table] = /CODES\[\w+\] = \{([^}]+)\}/.exec(header);
    const codes = table.match(/0x\w+/g).map(Number);
    assert.ok(codes.length > 1000);
    assert.equal(codes[0], 0xa0);
    assert.ok(codes.every((code, i) => i === 0 || code > codes[i - 1]));
});

test("the SDK's cartridge fonts are what the BDF files give", () => {
    const json = fs.readFileSync(CARTRIDGE, "utf8").replace(/\r\n/g, "\n");
    assert.ok(json === buildCartridgeFont(), "run node tools/build-font.js");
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
    const check = (...glyphs) => {
        const font = parseBdf(bdf(...glyphs), "a.bdf");
        checkGlyphs(font, "a.bdf");
        checkFixed(font, "a.bdf");
    };
    check(...all);

    const gone = all.filter((_, i) => i !== 33);
    assert.throws(() => check(...gone), /no glyph for 'A'/);

    const wide = all.with(33, glyph(65, "4 1 0 0", ["F0"], 6));
    assert.throws(() => check(...wide), /'A' \(65\) advances 6, and the space 5/);
});

test("the corgi may be left out", () => {
    const all = Array.from({ length: 96 }, (_, i) => glyph(32 + i, "4 1 0 0", ["F0"]));
    checkGlyphs(parseBdf(bdf(...all), "a.bdf"), "a.bdf");
    checkGlyphs(parseBdf(bdf(...all.slice(0, 95)), "a.bdf"), "a.bdf");
});

test("the box for a missing character is as large as an H, and advances as far", () => {
    const box = (w, h, rows) => {
        const text = bdf(glyph(72, `${w} ${h} 0 0`, rows, 7)).replace(
            "BOX 4 5 0 -2",
            "BOX 8 9 0 -2",
        );
        return missingGlyph(parseBdf(text, "a.bdf"));
    };
    const H = (n) => new Array(n).fill("88");

    // An X in it, and nothing below the baseline
    const wide = box(5, 6, H(6));
    assert.equal(wide.advance, 7);
    assert.deepEqual(
        wide.rows.map((row) => row.toString(2).padStart(8, "0").replaceAll("0", ".")),
        ["........", "11111...", "11.11...", "1.1.1...", "1.1.1...", "11.11...", "11111..."].concat(
            "........",
            "........",
        ),
    );
    // Too narrow for one: a stroke across
    assert.deepEqual(
        box(4, 5, new Array(5).fill("90")).rows.map((row) => row >> 4),
        [0, 0, 0xf, 0xb, 0x9, 0xd, 0xf, 0, 0],
    );
});

test("a bold font has the cell of its regular one, and digits as wide", () => {
    const font = parseBdf(bdf(glyph(48, "4 1 0 0", ["F0"]), glyph(65, "4 1 0 0", ["F0"])), "a.bdf");
    const wide = parseBdf(bdf(glyph(48, "4 1 0 0", ["F0"], 6)), "b.bdf");
    checkBold(font, font, "b.bdf");
    assert.throws(() => checkBold(wide, font, "b.bdf"), /b\.bdf: its cell or the advance of its/);
    assert.throws(() => checkBold({ ...font, w: 5 }, font, "b.bdf"), /b\.bdf: its cell/);

    // A letter may be wider in bold, in a font that has a width for each
    const letter = bdf(glyph(48, "4 1 0 0", ["F0"]), glyph(65, "4 1 0 0", ["F0"], 6));
    checkBold(parseBdf(letter, "b.bdf"), font, "b.bdf");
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

test("a variable-width font leaves the gap after each glyph, and has digits of one width", () => {
    const check = (...glyphs) => checkVariable(parseBdf(bdf(...glyphs), "a.bdf"), 1, "a.bdf");
    const zero = glyph(48, "4 1 0 0", ["F0"], 5);

    // "i" is one pixel wide, and the space has no pixels
    check(zero, glyph(49, "2 1 1 0", ["C0"], 5), glyph(105, "1 1 0 0", ["80"], 2));
    check(zero, glyph(32, "4 1 0 0", ["00"], 1));
    assert.throws(
        () => check(zero, glyph(65, "4 1 0 0", ["F0"], 4)),
        /'A' \(65\) is 4 wide and advances 4: the gap is 1/,
    );
    assert.throws(() => check(zero, glyph(65, "4 1 0 0", ["F0"], 256)), /advances 256/);
    assert.throws(
        () => check(zero, glyph(49, "2 1 0 0", ["C0"], 3)),
        /'1' \(49\) advances 3, and not as far as '0'/,
    );

    const wide = { w: 15, h: 1, glyphs: new Map() };
    assert.throws(() => checkVariable(wide, 1, "a.bdf"), /its cell is over 14 pixels wide/);
});
