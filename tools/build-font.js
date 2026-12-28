#!/usr/bin/env node
"use strict";

// Write src/font.h, the built-in fonts as C tables, from the BDF files in
// src/fonts, and the few that the SDK draws a cartridge's text with
// (packages/sdk/lib/cartridge-font.json). src/font_stand_in.h has the letters
// past ASCII that the editor's text shows. Run it after changing one of them.
//
// Usage: node tools/build-font.js [--check]
//
// --check writes nothing, and fails when one of the files is not what the BDF files
// give.

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const FONT_DIR = path.join(ROOT, "src", "fonts");
const HEADER = path.join(ROOT, "src", "font.h");
const STAND_IN = path.join(ROOT, "src", "font_stand_in.h");
const CARTRIDGE = path.join(ROOT, "packages", "sdk", "lib", "cartridge-font.json");

const FIRST = 32;
const LAST = 127;

/** The last character: a corgi, sitting up in every style. A font may leave him out. */
const CORGI = 127;

/** Where the tables have the box for a character that a font does not have, after the last one. */
const MISSING = LAST + 1;

/** The most bits a row has: the tables are uint16_t. */
const MAX_W = 16;

/** ... and in a variable-width font, as the engine slants a glyph with a column more at each side. */
const MAX_VARIABLE_W = MAX_W - 2;

/** Rows a glyph has before its values go on two lines. */
const ONE_LINE_ROWS = 13;

/**
 * The sizes of mavee mono, in the order of dtr_font_size_t, then those of mavee,
 * which has no xs. `macro` is the size's part of the C names. A size with a
 * `slant` has styles: in italic its rows above the first number move a pixel to
 * the right, and those from the second on a pixel to the left. One with a `gap`
 * has a width for each glyph, and at least that many pixels after it.
 */
const FACES = [
    { size: "xs", file: "mavee-mono-xs.bdf", macro: "" },
    {
        size: "sm",
        file: "mavee-mono-sm.bdf",
        bold: "mavee-mono-sm-bold.bdf",
        macro: "SM_",
        slant: [4, 9],
    },
    {
        size: "md",
        file: "mavee-mono-md.bdf",
        bold: "mavee-mono-md-bold.bdf",
        macro: "MD_",
        slant: [4, 8],
    },
    {
        size: "lg",
        file: "mavee-mono-lg.bdf",
        bold: "mavee-mono-lg-bold.bdf",
        macro: "LG_",
        slant: [5, 10],
    },
    {
        size: "xl",
        file: "mavee-mono-xl.bdf",
        bold: "mavee-mono-xl-bold.bdf",
        macro: "XL_",
        slant: [6, 12],
    },
    {
        size: "sm",
        file: "mavee-sm.bdf",
        bold: "mavee-sm-bold.bdf",
        macro: "VAR_SM_",
        slant: [4, 9],
        gap: 1,
    },
    {
        size: "md",
        file: "mavee-md.bdf",
        bold: "mavee-md-bold.bdf",
        macro: "VAR_MD_",
        slant: [4, 8],
        gap: 2,
    },
    {
        size: "lg",
        file: "mavee-lg.bdf",
        bold: "mavee-lg-bold.bdf",
        macro: "VAR_LG_",
        slant: [5, 10],
        gap: 2,
    },
    {
        size: "xl",
        file: "mavee-xl.bdf",
        bold: "mavee-xl-bold.bdf",
        macro: "VAR_XL_",
        slant: [6, 12],
        gap: 2,
    },
];

/** The fonts on a cartridge: a title, a long title, and its author. */
const CARTRIDGE_FACES = {
    large: "mavee-xl-bold.bdf",
    medium: "mavee-lg-bold.bdf",
    small: "mavee-md.bdf",
};

/**
 * The fonts that the editor's text shows letters past ASCII with, since dithr's own
 * have none. They come from X11, where they are in the public domain.
 */
const STAND_IN_FACES = [
    { file: "x11/6x9.bdf", macro: "", what: "Latin, Greek, Cyrillic, signs" },
    { file: "x11/12x13ja-kana.bdf", macro: "KANA_", what: "Kana, and the signs beside them" },
];

/** The first character past ASCII that has a shape: the no-break space. */
const STAND_IN_FIRST = 0xa0;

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
 * The cell is the font's bounding box: `w` by `h` pixels, with `ascent` rows above
 * the baseline. `glyphs` maps a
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

/** Check that a font has every character: the corgi alone may be left out. */
function checkGlyphs(font, name) {
    for (let code = FIRST; code < CORGI; code++) {
        if (!font.glyphs.has(code)) {
            throw new Error(`${name}: no glyph for '${String.fromCharCode(code)}' (${code})`);
        }
    }
}

/** Check that every glyph of a fixed-width font has the same advance. */
function checkFixed(font, name) {
    const advance = font.glyphs.get(FIRST).advance;
    for (const [code, glyph] of font.glyphs) {
        if (code >= FIRST && code <= LAST && glyph.advance !== advance) {
            throw new Error(
                `${name}: '${String.fromCharCode(code)}' (${code}) advances ${glyph.advance}, ` +
                    `and the space ${advance}: the font is fixed-width`,
            );
        }
    }
}

/**
 * Check that each glyph of a variable-width font leaves `gap` pixels before the
 * next one, and that the digits have one width, so that a number does not move
 * as it counts.
 */
function checkVariable(font, gap, name) {
    if (font.w > MAX_VARIABLE_W) {
        throw new Error(`${name}: its cell is over ${MAX_VARIABLE_W} pixels wide`);
    }
    for (const [code, { advance, rows }] of font.glyphs) {
        if (code < FIRST || code > LAST) continue;
        const where = `${name}: '${String.fromCharCode(code)}' (${code})`;
        const bits = rows.reduce((all, row) => all | row, 0);
        const width = bits === 0 ? 0 : font.w - Math.log2(bits & -bits);
        if (advance < width + gap || advance > 255) {
            throw new Error(`${where} is ${width} wide and advances ${advance}: the gap is ${gap}`);
        }
        const digit = code >= 48 && code <= 57;
        if (digit && advance !== font.glyphs.get(48).advance) {
            throw new Error(`${where} advances ${advance}, and not as far as '0'`);
        }
    }
}

/**
 * Check that a bold font has the cell of its regular one, and digits as wide. So
 * in a fixed-width font all text takes the same room in bold, and in a
 * variable-width one a number does.
 */
function checkBold(bold, font, name) {
    const advance = (of) => of.glyphs.get(48).advance;
    if (bold.w !== font.w || bold.h !== font.h || advance(bold) !== advance(font)) {
        throw new Error(
            `${name}: its cell or the advance of its digits is not that of the regular font`,
        );
    }
}

/** Check that no character loses a pixel at the side of its cell in italic. */
function checkSlant(font, [upright, back], name) {
    for (const [code, { rows }] of font.glyphs) {
        if (code < FIRST || code > LAST || code === CORGI) continue;
        const cut = rows.some(
            (row, y) => (y < upright && row & 1) || (y >= back && row & (1 << (font.w - 1))),
        );
        if (cut) {
            throw new Error(
                `${name}: '${String.fromCharCode(code)}' (${code}) does not fit its cell in italic`,
            );
        }
    }
}

/**
 * The box that a font draws for a character it does not have: as large as its 'H',
 * with an X in it, or a stroke across it where there is no room for one.
 */
function missingGlyph(font) {
    const { advance, rows } = font.glyphs.get(72);
    const bits = rows.reduce((all, row) => all | row, 0);
    const top = rows.findIndex((row) => row !== 0);
    const height = rows.findLastIndex((row) => row !== 0) - top + 1;
    const right = bits === 0 ? 0 : Math.log2(bits & -bits);
    const width = bits === 0 ? 0 : 32 - Math.clz32(bits) - right;

    return {
        advance,
        rows: rows.map((_, y) => {
            const row = y - top;
            if (row < 0 || row >= height) return 0;
            if (row === 0 || row === height - 1) return ((1 << width) - 1) << right;
            const across = (row * (width - 1)) / (height - 1);
            const at = Math.round(across);
            let cross = (1 << at) | (1 << (width - 1 - at));
            // Halfway between two pixels, the stroke has neither, so that it stays even
            if (width <= 4) cross = across % 1 === 0.5 ? 0 : 1 << at;
            return (1 | (1 << (width - 1)) | cross) << right;
        }),
    };
}

/** A glyph's line in its table, or its two lines. */
function glyphLines(font, code) {
    const digits = font.w > 4 ? 3 : 1;
    const glyph = code === MISSING ? missingGlyph(font) : font.glyphs.get(code);
    const rows = glyph?.rows ?? new Array(font.h).fill(0);
    const cells = rows.map(
        (row) =>
            `0x${row
                .toString(16)
                .toUpperCase()
                .padStart(font.w > 12 ? 4 : digits, "0")}`,
    );
    const names = { [CORGI]: "the corgi", [MISSING]: "the box" };
    const char = names[code] ?? `'${String.fromCharCode(code)}'`;
    const note = `// ${String(code).padStart(3)} ${char}`;

    if (font.h <= ONE_LINE_ROWS) {
        return `    {${cells.join(",")}}, ${note}\n`;
    }
    const half = Math.ceil(font.h / 2);
    return (
        `    {${cells.slice(0, half).join(",")}, ${note}\n` +
        `     ${cells.slice(half).join(",")}},\n`
    );
}

/** A font's table. */
function tableSource(name, rows, font) {
    let out = "\n// clang-format off\n";
    out += `static const uint16_t ${name}[DTR_FONT_COUNT + 1][${rows}] = {\n`;
    for (let code = FIRST; code <= MISSING; code++) {
        out += glyphLines(font, code);
    }
    return `${out}};\n// clang-format on\n`;
}

/** The advances of a variable-width font. */
function advanceSource(name, font) {
    const space = font.glyphs.get(FIRST).advance;
    let out = "\n// clang-format off\n";
    out += `static const uint8_t ${name}[DTR_FONT_COUNT + 1] = {\n`;
    for (let code = FIRST; code <= LAST; code += 16) {
        const line = Array.from(
            { length: 16 },
            (_, i) => font.glyphs.get(code + i)?.advance ?? space,
        );
        out += `    ${line.join(",")}, // ${String(code).padStart(3)}\n`;
    }
    out += `    ${missingGlyph(font).advance}, // ${MISSING} the box\n`;
    return `${out}};\n// clang-format on\n`;
}

/** One size: its cell, and its tables. */
function faceSource(face, { font, bold }) {
    const name = `DTR_FONT_${face.macro}`;
    const gap = face.gap ?? font.glyphs.get(FIRST).advance - font.w;
    const values = [
        ["W", font.w],
        ["H", font.h],
        ["GAP", gap],
    ];
    if (face.slant) {
        values.push(["UPRIGHT", face.slant[0]], ["BACK", face.slant[1]]);
    }
    const wide = Math.max(...values.map(([key]) => key.length));
    const family = face.gap ? "mavee" : "mavee mono";
    let out = `// ${family}, ${face.size}${face.slant ? "" : ", which has no styles"}\n`;
    for (const [key, value] of values) {
        out += `#define ${name}${key.padEnd(wide)} ${value}\n`;
    }
    out += tableSource(`${name}DATA`, `${name}H`, font);
    if (bold) {
        out += tableSource(`${name}BOLD`, `${name}H`, bold);
    }
    if (face.gap) {
        out += advanceSource(`${name}ADVANCE`, font);
        out += advanceSource(`${name}BOLD_ADVANCE`, bold);
    }
    return `${out}\n`;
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
 * The families are dithr's own: mavee mono, and mavee (VAR), which has a width
 * for each glyph. Each size covers ASCII 32 (' ') through 126 ('~') and the corgi
 * at 127, one row of bits per glyph row: bit (W - 1) is the leftmost pixel and
 * bit 0 the rightmost. After them, at DTR_FONT_COUNT, is the box that is drawn for
 * any other character.
 *
 * In mavee mono GAP is how many pixels the text adds after each glyph: the cells
 * from sm up already hold the gap between letters and the space between lines. In
 * mavee ADVANCE is how far each glyph moves the text, with the GAP pixels after
 * it, and BOLD_ADVANCE the same in bold; W is the widest glyph of the two.
 *
 * DATA is the regular font and BOLD the bold one. Italic is either with its rows
 * above UPRIGHT a pixel to the right, and those from BACK on a pixel to the
 * left. In mavee mono no glyph reaches out of its cell by that; in mavee one may,
 * by a pixel at each side. The corgi and the box are never slanted.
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
#define DTR_FONT_CORGI ${CORGI}
#define DTR_FONT_COUNT (DTR_FONT_LAST - DTR_FONT_FIRST + 1)
// The rows of the tallest size
#define DTR_FONT_MAX_H ${Math.max(...fonts.map(({ font }) => font.h))}

${FACES.map((face, i) => faceSource(face, fonts[i])).join("")}#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_FONT_H_INCLUDED
`;
}

/** The tables of one of STAND_IN_FACES: its characters in order, and the rows of each. */
function standInSource({ file, macro, what }, font) {
    const name = `DTR_STAND_IN_${macro}`;
    const codes = [...font.glyphs.keys()]
        .filter((code) => code >= STAND_IN_FIRST && code <= 0xffff)
        .sort((a, b) => a - b);
    const hex = (value, digits) => `0x${value.toString(16).toUpperCase().padStart(digits, "0")}`;

    let out = `// ${what}: ${file}\n`;
    out += `#define ${name}W      ${font.w}\n`;
    out += `#define ${name}H      ${font.h}\n`;
    out += `#define ${name}ASCENT ${font.ascent}\n`;
    out += `#define ${name}COUNT  ${codes.length}\n`;
    out += "\n// clang-format off\n";
    out += `static const uint16_t ${name}CODES[${name}COUNT] = {\n`;
    for (let i = 0; i < codes.length; i += 12) {
        const line = codes.slice(i, i + 12).map((code) => hex(code, 4));
        out += `    ${line.join(",")},\n`;
    }
    out += "};\n\n";
    out += `static const uint16_t ${name}ROWS[${name}COUNT][${name}H] = {\n`;
    for (const code of codes) {
        const cells = font.glyphs.get(code).rows.map((row) => hex(row, Math.ceil(font.w / 4)));
        out += `    {${cells.join(",")}}, // U+${hex(code, 4).slice(2)}\n`;
    }
    return `${out}};\n// clang-format on\n\n`;
}

/** What src/font_stand_in.h is to hold. */
function buildStandIn(dir = FONT_DIR) {
    const faces = STAND_IN_FACES.map((face) =>
        standInSource(
            face,
            parseBdf(fs.readFileSync(path.join(dir, face.file), "utf8"), face.file),
        ),
    );
    return `/**
 * \\file            font_stand_in.h
 * \\brief           The letters past ASCII that the editor's text shows
 *
 * Written by tools/build-font.js from the BDF files in src/fonts/x11: change those,
 * not this file. They are fonts of X11, in the public domain.
 *
 * dithr's own fonts have ASCII only, and a game gets a box for any other letter.
 * The editor shows these shapes in place of the box. Only builds with DEV_BUILD
 * have them. CODES has the characters in order, for a binary search, and ROWS one
 * row of bits per glyph row: bit (W - 1) is the leftmost pixel. ASCENT rows are
 * above the baseline.
 */

#ifndef DTR_FONT_STAND_IN_H_INCLUDED
#define DTR_FONT_STAND_IN_H_INCLUDED

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

${faces.join("")}#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_FONT_STAND_IN_H_INCLUDED
`;
}

/** Read a font of 95 characters, or 96 with the corgi. */
function readFont(dir, file) {
    const font = parseBdf(fs.readFileSync(path.join(dir, file), "utf8"), file);
    checkGlyphs(font, file);
    return font;
}

/** Read the fonts in `dir` and give what src/font.h is to hold. */
function buildHeader(dir = FONT_DIR) {
    const fonts = FACES.map((face) => {
        const font = readFont(dir, face.file);
        const bold = face.bold && readFont(dir, face.bold);
        if (bold) {
            checkBold(bold, font, face.bold);
        }
        if (face.gap) {
            checkVariable(font, face.gap, face.file);
            checkVariable(bold, face.gap, face.bold);
            return { font, bold };
        }
        checkFixed(font, face.file);
        if (!bold) return { font };

        checkFixed(bold, face.bold);
        checkSlant(font, face.slant, face.file);
        checkSlant(bold, face.slant, face.bold);
        return { font, bold };
    });
    return headerSource(fonts);
}

/**
 * What packages/sdk/lib/cartridge-font.json is to hold: for each font its cell, and
 * for each character its advance and then its rows, in hex, as parseBdf gives them.
 */
function buildCartridgeFont(dir = FONT_DIR) {
    const faces = Object.entries(CARTRIDGE_FACES).map(([name, file]) => {
        const font = readFont(dir, file);
        const glyphs = {};
        for (let code = FIRST; code < CORGI; code++) {
            const { advance, rows } = font.glyphs.get(code);
            const hex = rows.map((row) => row.toString(16));
            glyphs[String.fromCharCode(code)] = [advance, ...hex].join(" ");
        }
        return [name, { w: font.w, h: font.h, glyphs }];
    });
    return `${JSON.stringify(Object.fromEntries(faces), null, 2)}\n`;
}

module.exports = {
    CARTRIDGE,
    FACES,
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
};

if (require.main === module) {
    try {
        const check = process.argv.includes("--check");
        for (const [file, source] of [
            [HEADER, buildHeader()],
            [STAND_IN, buildStandIn()],
            [CARTRIDGE, buildCartridgeFont()],
        ]) {
            if (!check) {
                fs.writeFileSync(file, source);
            } else if (fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== source) {
                const name = path.relative(ROOT, file).split(path.sep).join("/");
                throw new Error(`${name} is out of date: run node tools/build-font.js`);
            }
        }
    } catch (err) {
        console.error(`error: ${err.message}`);
        process.exit(1);
    }
}
