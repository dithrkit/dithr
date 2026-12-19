#!/usr/bin/env node
"use strict";

// Write src/font.h, the built-in fonts as C tables, from the BDF files in
// src/fonts. Run it after changing one of them.
//
// Usage: node tools/build-font.js [--check]
//
// --check writes nothing, and fails when src/font.h is not what the BDF files
// give.

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const FONT_DIR = path.join(ROOT, "src", "fonts");
const HEADER = path.join(ROOT, "src", "font.h");

const FIRST = 32;
const LAST = 126;

/** The most bits a row has: the tables are uint16_t. */
const MAX_W = 16;

/** Rows a glyph has before its values go on two lines. */
const ONE_LINE_ROWS = 13;

/** The sizes, in the order of dtr_font_size_t. `macro` is the size's part of the C names. */
const FACES = [
    { size: "xs", file: "dithr-xs.bdf", macro: "", about: "dithr's own font" },
    { size: "sm", file: "fixed-sm.bdf", macro: "SM_", about: "from the 6x9 font" },
    { size: "md", file: "fixed-md.bdf", macro: "MD_", about: "from the 8x13 font" },
    { size: "lg", file: "fixed-lg.bdf", macro: "LG_", about: "from the 9x15 font" },
    { size: "xl", file: "fixed-xl.bdf", macro: "XL_", about: "from the 10x20 font" },
];

/** The whole numbers after a BDF keyword: `count` of them, or an error. */
function numbers(words, count, where) {
    const found = words.slice(1, count + 1).map(Number);
    if (found.length < count || !found.every(Number.isInteger)) {
        throw new Error(`${where}: ${words[0]} needs ${count} whole numbers`);
    }
    return found;
}

/**
 * Read a BDF font into its cell and its glyphs.
 *
 * The cell is the font's bounding box: `w` by `h` pixels, `ascent` of its rows
 * above the baseline. `glyphs` maps a
 * character code to { advance, rows }, with one number a row of the cell, whose
 * bit (w - 1) is the leftmost pixel. A glyph may have a smaller box than the
 * font's, as font editors write them, and is put where it goes in the cell.
 */
function parseBdf(text, name) {
    const lines = text.split(/\r?\n/);
    const glyphs = new Map();
    let box = null;
    let glyph = null;

    for (let i = 0; i < lines.length; i++) {
        const where = `${name}:${i + 1}`;
        const words = lines[i].trim().split(/\s+/);

        if (words[0] === "FONTBOUNDINGBOX") {
            const [w, h, x, y] = numbers(words, 4, where);
            if (w < 1 || w > MAX_W || h < 1) {
                throw new Error(
                    `${where}: a cell is 1 to ${MAX_W} pixels wide, and 1 or more tall`,
                );
            }
            box = { w, h, x, y };
        } else if (words[0] === "STARTCHAR") {
            glyph = { code: -1, advance: -1, bbx: null };
        } else if (words[0] === "ENCODING" && glyph) {
            [glyph.code] = numbers(words, 1, where);
        } else if (words[0] === "DWIDTH" && glyph) {
            [glyph.advance] = numbers(words, 1, where);
        } else if (words[0] === "BBX" && glyph) {
            glyph.bbx = numbers(words, 4, where);
        } else if (words[0] === "BITMAP" && glyph) {
            if (!box || !glyph.bbx || glyph.advance < 0) {
                throw new Error(`${where}: FONTBOUNDINGBOX, DWIDTH and BBX go before BITMAP`);
            }
            const bitmap = lines.slice(i + 1, i + 1 + glyph.bbx[1]);
            const rows = placeGlyph(box, glyph.bbx, bitmap, where);
            // A code below 0 is a glyph with no character
            if (glyph.code >= 0) {
                if (glyphs.has(glyph.code)) {
                    throw new Error(`${where}: character ${glyph.code} is there twice`);
                }
                glyphs.set(glyph.code, { advance: glyph.advance, rows });
            }
            i += glyph.bbx[1];
            if ((lines[i + 1] ?? "").trim() !== "ENDCHAR") {
                throw new Error(
                    `${where}: the bitmap is not ${glyph.bbx[1]} rows, as its BBX says`,
                );
            }
            glyph = null;
        }
    }
    if (!box) {
        throw new Error(`${name}: no FONTBOUNDINGBOX`);
    }
    return { w: box.w, h: box.h, ascent: box.h + box.y, glyphs };
}

/** The rows of the font's cell for a glyph's own box and bitmap. */
function placeGlyph(box, [w, h, x, y], bitmap, where) {
    const rows = new Array(box.h).fill(0);
    const bytes = Math.ceil(w / 8);
    const left = x - box.x;
    const top = box.y + box.h - (y + h);

    bitmap.forEach((line, r) => {
        const hex = line.trim();
        if (!/^[0-9A-Fa-f]*$/.test(hex) || hex.length !== bytes * 2) {
            throw new Error(`${where}: row ${r + 1} is not ${bytes * 2} hex digits`);
        }
        for (let col = 0; col < w; col++) {
            const byte = parseInt(hex.slice((col >> 3) * 2, (col >> 3) * 2 + 2), 16);
            if (!(byte & (0x80 >> (col & 7)))) continue;
            if (left + col < 0 || left + col >= box.w || top + r < 0 || top + r >= box.h) {
                throw new Error(`${where}: row ${r + 1} has a pixel outside the font's cell`);
            }
            rows[top + r] |= 1 << (box.w - 1 - (left + col));
        }
    });
    return rows;
}

/** Check that a font has every character, each with the same advance, as the engine needs. */
function checkFont(font, name) {
    const advance = font.glyphs.get(FIRST)?.advance;
    for (let code = FIRST; code <= LAST; code++) {
        const glyph = font.glyphs.get(code);
        if (!glyph) {
            throw new Error(`${name}: no glyph for '${String.fromCharCode(code)}' (${code})`);
        }
        if (glyph.advance !== advance) {
            throw new Error(
                `${name}: '${String.fromCharCode(code)}' (${code}) advances ${glyph.advance}, ` +
                    `and the space ${advance}: the built-in fonts are fixed-width`,
            );
        }
    }
}

/** A glyph's line in its table, or its two lines. */
function glyphLines(font, code) {
    const digits = font.w > 4 ? 3 : 1;
    const { rows } = font.glyphs.get(code);
    const cells = rows.map(
        (row) =>
            `0x${row
                .toString(16)
                .toUpperCase()
                .padStart(font.w > 12 ? 4 : digits, "0")}`,
    );
    const note = `// ${String(code).padStart(3)} '${String.fromCharCode(code)}'`;

    if (font.h <= ONE_LINE_ROWS) {
        return `    {${cells.join(",")}}, ${note}\n`;
    }
    const half = Math.ceil(font.h / 2);
    return (
        `    {${cells.slice(0, half).join(",")}, ${note}\n` +
        `     ${cells.slice(half).join(",")}},\n`
    );
}

/** One size: its cell, and its table. */
function faceSource(face, font) {
    const name = `DTR_FONT_${face.macro}`;
    const gap = font.glyphs.get(FIRST).advance - font.w;
    let out = `// ${face.size}: ${face.about}\n`;
    out += `#define ${name}W      ${font.w}\n#define ${name}H      ${font.h}\n`;
    out += `#define ${name}GAP    ${gap}\n#define ${name}ASCENT ${font.ascent}\n`;
    out += "\n// clang-format off\n";
    out += `static const uint16_t ${name}DATA[DTR_FONT_COUNT][${name}H] = {\n`;
    for (let code = FIRST; code <= LAST; code++) {
        out += glyphLines(font, code);
    }
    return `${out}};\n// clang-format on\n\n`;
}

/** src/font.h for fonts read with parseBdf, one for each of FACES. */
function headerSource(fonts) {
    return `/**
 * \\file            font.h
 * \\brief           Built-in bitmap fonts for gfx.print, in five sizes
 *
 * Written by tools/build-font.js from the BDF files in src/fonts: change those,
 * not this file.
 *
 * Each size covers ASCII 32 (' ') through 126 ('~'), 95 glyphs, one row of
 * bits per glyph row: bit (W - 1) is the leftmost pixel and bit 0 the
 * rightmost. GAP is how many pixels the text adds after each glyph, and
 * ASCENT how many rows are above the baseline.
 *
 * xs is dithr's own 4x6 font: its glyphs are 4 pixels wide and 6 tall, and
 * the text adds a 1-pixel gap after each. sm, md, lg and xl come from the
 * X11 misc-fixed fonts 6x9, 8x13, 9x15 and 10x20 (X.Org's font/misc-misc,
 * "Public domain font. Share and enjoy."). Their cells already hold the gap
 * between letters and the space between lines, so text adds none.
 */

#ifndef DTR_FONT_H_INCLUDED
#define DTR_FONT_H_INCLUDED

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

// The characters that every size covers
#define DTR_FONT_FIRST ${FIRST}
#define DTR_FONT_LAST  ${LAST}
#define DTR_FONT_COUNT (DTR_FONT_LAST - DTR_FONT_FIRST + 1)
// The rows of the tallest size
#define DTR_FONT_MAX_H ${Math.max(...fonts.map((font) => font.h))}

${FACES.map((face, i) => faceSource(face, fonts[i])).join("")}#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_FONT_H_INCLUDED
`;
}

/** Read the fonts in `dir` and give what src/font.h is to hold. */
function buildHeader(dir = FONT_DIR) {
    const fonts = FACES.map(({ file }) => {
        const font = parseBdf(fs.readFileSync(path.join(dir, file), "utf8"), file);
        checkFont(font, file);
        return font;
    });
    return headerSource(fonts);
}

module.exports = { FACES, HEADER, buildHeader, checkFont, parseBdf };

if (require.main === module) {
    try {
        const source = buildHeader();
        if (!process.argv.includes("--check")) {
            fs.writeFileSync(HEADER, source);
        } else if (fs.readFileSync(HEADER, "utf8").replace(/\r\n/g, "\n") !== source) {
            throw new Error("src/font.h is out of date: run node tools/build-font.js");
        }
    } catch (err) {
        console.error(`error: ${err.message}`);
        process.exit(1);
    }
}
