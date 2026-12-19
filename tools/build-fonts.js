#!/usr/bin/env node
"use strict";

// Write src/font.h, the built-in fonts, from the BDF files in src/fonts.
//
// BDF is a plain-text format for bitmap fonts that font editors open. Change a
// letter there, run this, and commit both: building dithr does not need Node.
// tools/build-fonts.test.js checks that the two agree.
//
// Usage: node tools/build-fonts.js

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SOURCE_DIR = path.join(ROOT, "src", "fonts");
const HEADER = path.join(ROOT, "src", "font.h");

const FIRST = 32;
const LAST = 126;
/** The most pixels a row of a glyph has: rows are uint16_t. */
const MAX_WIDTH = 16;

// Each size: its file, what its names start with in C, and the empty columns at
// the right of each letter's advance that are not stored (a text's last letter
// is measured without them)
const FONTS = [
    { size: "xs", prefix: "DTR_FONT", gap: 1, about: "dithr's own font" },
    { size: "sm", prefix: "DTR_FONT_SM", gap: 0, about: "from the 6x9 font" },
    { size: "md", prefix: "DTR_FONT_MD", gap: 0, about: "from the 8x13 font" },
    { size: "lg", prefix: "DTR_FONT_LG", gap: 0, about: "from the 9x15 font" },
    { size: "xl", prefix: "DTR_FONT_XL", gap: 0, about: "from the 10x20 font" },
];

/** A character as an error message and a comment show it. */
function charName(code) {
    return `${code} '${String.fromCharCode(code)}'`;
}

/** Whole numbers of a BDF line, such as "BBX 6 9 0 -2"; throws unless there are `count`. */
function numbers(line, count, where) {
    const values = line.trim().split(/\s+/).slice(1).map(Number);
    if (values.length < count || values.slice(0, count).some((n) => !Number.isInteger(n))) {
        throw new Error(`${where}: "${line.trim()}" needs ${count} whole numbers`);
    }
    return values;
}

/**
 * Read a BDF font: its ascent and descent, and each glyph by its character
 * code, as its advance, its box and its rows of bits (the box's left column is
 * the highest bit of `box.w`).
 */
function parseBdf(text, name) {
    const lines = text.split(/\r?\n/);
    const font = { ascent: NaN, descent: NaN, glyphs: new Map() };
    let glyph = null;

    if (!/^STARTFONT\b/.test(lines[0])) throw new Error(`${name}: not a BDF font`);
    for (let at = 0; at < lines.length; at++) {
        const line = lines[at];
        const where = `${name}:${at + 1}`;
        const word = line.trim().split(/\s+/)[0];

        if (word === "FONT_ASCENT") [font.ascent] = numbers(line, 1, where);
        else if (word === "FONT_DESCENT") [font.descent] = numbers(line, 1, where);
        else if (word === "STARTCHAR") glyph = { code: -1, advance: NaN, box: null, rows: [] };
        else if (glyph === null) continue;
        else if (word === "ENCODING") [glyph.code] = numbers(line, 1, where);
        else if (word === "DWIDTH") [glyph.advance] = numbers(line, 1, where);
        else if (word === "BBX") {
            const [w, h, x, y] = numbers(line, 4, where);
            glyph.box = { w, h, x, y };
        } else if (word === "BITMAP") {
            if (glyph.box === null) throw new Error(`${where}: BITMAP before BBX`);
            const digits = Math.ceil(glyph.box.w / 8) * 2;
            for (let row = 0; row < glyph.box.h; row++) {
                const hex = (lines[++at] ?? "").trim();
                if (!/^[0-9A-Fa-f]+$/.test(hex) || hex.length !== digits) {
                    throw new Error(`${name}:${at + 1}: "${hex}" is not ${digits} hex digits`);
                }
                glyph.rows.push(parseInt(hex, 16) >>> (digits * 4 - glyph.box.w));
            }
        } else if (word === "ENDCHAR") {
            if (glyph.box === null || Number.isNaN(glyph.advance)) {
                throw new Error(`${where}: a glyph with no BBX or no DWIDTH`);
            }
            font.glyphs.set(glyph.code, glyph);
            glyph = null;
        }
    }
    if (Number.isNaN(font.ascent) || Number.isNaN(font.descent)) {
        throw new Error(`${name}: no FONT_ASCENT or FONT_DESCENT`);
    }
    return font;
}

/**
 * The rows of every glyph from FIRST to LAST in cells of one size, whatever box
 * the font editor gave each: bit (w - 1) is the cell's left column.
 */
function toCells(font, gap, name) {
    const h = font.ascent + font.descent;
    const advance = font.glyphs.get(FIRST)?.advance ?? NaN;
    const w = advance - gap;
    const cells = [];

    if (!(w >= 1 && w <= MAX_WIDTH)) {
        throw new Error(`${name}: a cell is 1 to ${MAX_WIDTH} pixels wide, not ${w}`);
    }
    for (let code = FIRST; code <= LAST; code++) {
        const glyph = font.glyphs.get(code);
        const rows = new Array(h).fill(0);

        if (!glyph) throw new Error(`${name}: no glyph for ${charName(code)}`);
        if (glyph.advance !== advance) {
            throw new Error(
                `${name}: ${charName(code)} is ${glyph.advance} wide and the space ${advance}; ` +
                    "the engine draws fixed-width fonts only",
            );
        }
        const { box } = glyph;
        glyph.rows.forEach((bits, at) => {
            const row = font.ascent - (box.y + box.h) + at;
            for (let col = 0; col < box.w; col++) {
                if (!((bits >>> (box.w - 1 - col)) & 1)) continue;
                const x = box.x + col;
                if (x < 0 || x >= w || row < 0 || row >= h) {
                    throw new Error(`${name}: ${charName(code)} has a pixel outside its cell`);
                }
                rows[row] |= 1 << (w - 1 - x);
            }
        });
        cells.push(rows);
    }
    return { w, h, ascent: font.ascent, cells };
}

/** A glyph as a line of the C table, or as lines of 8 rows when it is tall. */
function glyphText(rows, w, code) {
    const digits = Math.ceil(w / 4);
    const hex = rows.map((row) => `0x${row.toString(16).toUpperCase().padStart(digits, "0")}`);
    const comment = `// ${String(code).padStart(3)} '${String.fromCharCode(code)}'`;
    const perLine = rows.length > 13 ? 8 : rows.length;
    const lines = [];

    for (let at = 0; at < hex.length; at += perLine) {
        const last = at + perLine >= hex.length;
        const open = at === 0 ? "    {" : "     ";
        lines.push(open + hex.slice(at, at + perLine).join(",") + (last ? "}," : ","));
    }
    lines[0] += ` ${comment}`;
    return lines;
}

/** A size's constants and its table. */
function fontText({ size, prefix, gap, about }, { w, h, ascent, cells }) {
    const macros = [
        ["W", w],
        ["H", h],
        ["GAP", gap],
        ["ASCENT", ascent],
    ];
    return [
        `// ${size}: ${about}`,
        ...macros.map(
            ([name, value]) => `#define ${`${prefix}_${name}`.padEnd(prefix.length + 7)} ${value}`,
        ),
        "",
        "// clang-format off",
        `static const uint16_t ${prefix}_DATA[DTR_FONT_COUNT][${prefix}_H] = {`,
        ...cells.flatMap((rows, at) => glyphText(rows, w, FIRST + at)),
        "};",
        "// clang-format on",
        "",
    ];
}

/** The text of src/font.h, from the BDF files of a folder. */
function buildHeader(dir = SOURCE_DIR) {
    const fonts = FONTS.map((font) => {
        const name = `${font.size}.bdf`;
        const parsed = parseBdf(fs.readFileSync(path.join(dir, name), "utf8"), name);
        return { font, cells: toCells(parsed, font.gap, name) };
    });
    const tallest = Math.max(...fonts.map(({ cells }) => cells.h));

    return [
        "/**",
        " * \\file            font.h",
        " * \\brief           Built-in bitmap fonts for gfx.print, in five sizes",
        " *",
        " * Written by tools/build-fonts.js from the BDF files in src/fonts: change a",
        " * letter there, not here.",
        " *",
        ` * Each size covers ASCII ${FIRST} (' ') through ${LAST} ('~'), ${LAST - FIRST + 1} glyphs, one row of`,
        " * bits per glyph row: bit (W - 1) is the leftmost pixel and bit 0 the",
        " * rightmost. GAP is how many pixels the text adds after each glyph, and",
        " * ASCENT how many rows are above the baseline.",
        " *",
        " * xs is dithr's own 4x6 font. sm, md, lg and xl come from the X11 misc-fixed",
        " * fonts 6x9, 8x13, 9x15 and 10x20 (X.Org's font/misc-misc, \"Public domain",
        ' * font. Share and enjoy."). Their cells already hold the gap between letters',
        " * and the space between lines.",
        " */",
        "",
        "#ifndef DTR_FONT_H_INCLUDED",
        "#define DTR_FONT_H_INCLUDED",
        "",
        "#include <stdint.h>",
        "",
        "#ifdef __cplusplus",
        'extern "C" {',
        "#endif // __cplusplus",
        "",
        `#define DTR_FONT_FIRST ${FIRST}`,
        `#define DTR_FONT_LAST  ${LAST}`,
        "#define DTR_FONT_COUNT (DTR_FONT_LAST - DTR_FONT_FIRST + 1)",
        `#define DTR_FONT_MAX_H ${tallest} // the tallest size`,
        "",
        ...fonts.flatMap(({ font, cells }) => fontText(font, cells)),
        "#ifdef __cplusplus",
        "}",
        "#endif // __cplusplus",
        "",
        "#endif // DTR_FONT_H_INCLUDED",
        "",
    ].join("\n");
}

module.exports = { FONTS, HEADER, SOURCE_DIR, buildHeader, parseBdf, toCells };

if (require.main === module) {
    try {
        fs.writeFileSync(HEADER, buildHeader());
        console.log(`Wrote ${path.relative(process.cwd(), HEADER)}`);
    } catch (err) {
        console.error(`build-fonts: ${err.message}`);
        process.exit(1);
    }
}
