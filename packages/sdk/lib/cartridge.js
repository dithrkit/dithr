"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { labelFile } = require("./cart-files.js");
const { LOGO } = require("./logo.js");
const { decodePng, encodePng } = require("./png.js");
const FONTS = require("./cartridge-font.json");

// The picture a cart is shared in: a slim black game card, with the label's art across
// it, the title and the author under that, and its contacts along the foot. It is drawn
// small and each pixel is then made SCALE wide, so that it stays sharp where a page
// shows it larger.
const WIDTH = 340;
const HEIGHT = 300;
const SCALE = 2;

// Where the label's art goes: the size of a screen, as a game has by default
const ART = { x: 10, y: 40, w: 320, h: 180 };
/** The largest label picture: as many pixels as the label shows, and a file with room for them */
const MAX_LABEL = { width: ART.w * SCALE, height: ART.h * SCALE };
const MAX_LABEL_BYTES = 1024 * 1024;

const TEXT_X = 14;
const TEXT_WIDTH = WIDTH - 2 * TEXT_X;

const BODY = 0x14151dff;
const EDGE = 0x2c2f3eff;
const SLOT = 0x0a0a10ff;
const CONTACT = 0xd9a441ff;
const LINE = 0xf4efe3ff;
const INK = 0xffffffff;
const INK_SOFT = 0x8b90a8ff;
const LIGHTS = [0xff5d73ff, 0xffb347ff, 0x5fd38dff, 0x4aa8ffff];

// The skies of a cart without art, top to bottom; its title picks one
const SKIES = [
    [0x1d2b53ff, 0x7e2553ff, 0xff77a8ff, 0xffec27ff],
    [0x10204cff, 0x1c5c8cff, 0x29adffff, 0xfff1e8ff],
    [0x1c1440ff, 0x4b2b8aff, 0xa06cd5ff, 0xffccaaff],
    [0x0b2b36ff, 0x008751ff, 0x8fd14fff, 0xfff6a3ff],
    [0x2b1027ff, 0xa1283fff, 0xff8a3cff, 0xffec9eff],
    [0x0c1f2eff, 0x14606bff, 0x3fb8afff, 0xffd6a5ff],
];

// The order in which a 4x4 block of pixels turns from one colour to the next
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

class Canvas {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.pixels = Buffer.alloc(width * height * 4);
    }

    set(x, y, colour) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
        this.pixels.writeUInt32BE(colour, (y * this.width + x) * 4);
    }

    /** A filled rectangle, its corners cut off by `cut` pixels. */
    box(x, y, w, h, colour, cut = 0) {
        for (let row = 0; row < h; row++) {
            const inset = Math.max(0, cut - row, cut - (h - 1 - row));
            for (let col = inset; col < w - inset; col++) this.set(x + col, y + row, colour);
        }
    }

    /** The picture with each pixel `scale` wide and tall. */
    scaled(scale) {
        const out = new Canvas(this.width * scale, this.height * scale);
        for (let y = 0; y < out.height; y++) {
            for (let x = 0; x < out.width; x++) {
                const from = (Math.floor(y / scale) * this.width + Math.floor(x / scale)) * 4;
                out.set(x, y, this.pixels.readUInt32BE(from));
            }
        }
        return out;
    }
}

/** A font's glyph: how far it moves the text, and a number a row of its cell. */
function glyph(font, char) {
    const [advance, ...rows] = font.glyphs[char].split(" ");
    return { advance: Number(advance), rows: rows.map((row) => parseInt(row, 16)) };
}

/**
 * Text as the fonts can draw it: on one line, with accents taken off, and without
 * the characters they don't have.
 */
function drawable(text) {
    return String(typeof text === "string" ? text : "")
        .normalize("NFKD")
        .replace(/\s+/g, " ")
        .replace(/[^ -~]/g, "")
        .replace(/ +/g, " ")
        .trim();
}

/** How many of the text's characters fit in `width`. */
function fitCount(font, text, width) {
    let used = 0;
    for (let i = 0; i < text.length; i++) {
        used += glyph(font, text[i]).advance;
        if (used > width) return i;
    }
    return text.length;
}

/** The text, cut short with "..." when it is wider than `width`. */
function fitText(font, text, width) {
    if (fitCount(font, text, width) === text.length) return text;
    const dots = 3 * glyph(font, ".").advance;
    return `${text.slice(0, fitCount(font, text, width - dots)).trimEnd()}...`;
}

function drawText(canvas, font, text, x, y, colour) {
    let left = x;
    for (const char of text) {
        const { advance, rows } = glyph(font, char);
        rows.forEach((bits, row) => {
            for (let col = 0; col < font.w; col++) {
                if (bits & (1 << (font.w - 1 - col))) canvas.set(left + col, y + row, colour);
            }
        });
        left += advance;
    }
}

/** The card itself: its edges, the lines round the art, its lights, the logo, and its contacts. */
function drawBody(canvas) {
    canvas.box(0, 0, WIDTH, HEIGHT, EDGE, 9);
    canvas.box(2, 2, WIDTH - 4, HEIGHT - 4, BODY, 8);
    canvas.box(ART.x, ART.y - 2, ART.w, ART.h + 4, LINE);
    LIGHTS.forEach((colour, i) => canvas.box(TEXT_X + i * 10, 17, 7, 9, colour));

    const logoX = WIDTH - TEXT_X - LOGO[0].length;
    LOGO.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
            if (row[x] === "#") canvas.set(logoX + x, 12 + y, LINE);
        }
    });

    canvas.box(ART.x, 270, ART.w, 24, SLOT);
    for (let x = 16; x < WIDTH - 16; x += 13) canvas.box(x, 272, 9, 22, CONTACT);
}

/** Art for a cart that brings none: a low sun over the sea, in colours its title picks. */
function drawPlainArt(canvas, title) {
    let hash = 0;
    for (const char of title) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    const sky = SKIES[hash % SKIES.length];
    const sea = 126;
    const sun = { x: 160, y: 112, r: 46 };

    for (let y = 0; y < ART.h; y++) {
        // The sea shows the sky upside down
        const above = y < sea ? y : sea - 1 - (y - sea) * 2.2;
        const at = (Math.max(0, above) / sea) * (sky.length - 1);
        for (let x = 0; x < ART.w; x++) {
            const far = (x - sun.x) ** 2 + (y - sun.y) ** 2 <= sun.r ** 2;
            const step = DITHER[(y % 4) * 4 + (x % 4)] / 16;
            let colour = sky[Math.min(sky.length - 1, Math.floor(at + step))];
            if (y < sea && far) colour = 0xfff8e0ff;
            // The sun on the water: shorter streaks the closer they come
            const streak = y >= sea && (y - sea) % 5 < 2;
            const reach = sun.r - 4 - (y - sea) * 0.5;
            if (streak && Math.abs(x - sun.x + (((y * 7) % 9) - 4)) < reach) colour = 0xfff8e0ff;
            canvas.set(ART.x + x, ART.y + y, colour);
        }
    }
}

/**
 * The author's own art, in the finished picture: as large as fits, with its shape kept
 * and the card showing beside it. Each pixel gets the colours it covers, in their
 * shares, so art at a whole-number scale stays exactly as it was drawn.
 */
function drawArt(canvas, art) {
    const w = ART.w * SCALE;
    const h = ART.h * SCALE;
    const scale = Math.min(w / art.width, h / art.height);
    const wide = Math.max(1, Math.round(art.width * scale));
    const tall = Math.max(1, Math.round(art.height * scale));
    const left = ART.x * SCALE + Math.floor((w - wide) / 2);
    const top = ART.y * SCALE + Math.floor((h - tall) / 2);
    const back = [BODY >>> 24, (BODY >>> 16) & 0xff, (BODY >>> 8) & 0xff];
    canvas.box(ART.x * SCALE, ART.y * SCALE, w, h, BODY);

    const across = shares(art.width, wide);
    const down = shares(art.height, tall);
    for (let y = 0; y < tall; y++) {
        for (let x = 0; x < wide; x++) {
            const sum = [0, 0, 0];
            for (const [row, rowShare] of down[y]) {
                for (const [col, colShare] of across[x]) {
                    const at = (row * art.width + col) * 4;
                    const cover = art.pixels[at + 3] / 255;
                    for (let i = 0; i < 3; i++) {
                        const colour = art.pixels[at + i] * cover + back[i] * (1 - cover);
                        sum[i] += colour * rowShare * colShare;
                    }
                }
            }
            const [r, g, b] = sum.map((value) => Math.round(value));
            canvas.set(left + x, top + y, ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0);
        }
    }
}

/** For each of `to` places, the places out of `from` that it covers, and its share of each. */
function shares(from, to) {
    return Array.from({ length: to }, (_, i) => {
        const start = (i * from) / to;
        const end = ((i + 1) * from) / to;
        const covered = [];
        for (let place = Math.floor(start); place < end && place < from; place++) {
            const part = Math.min(end, place + 1) - Math.max(start, place);
            if (part > 1e-9) covered.push([place, part / (end - start)]);
        }
        return covered;
    });
}

/** The title, smaller when it is long, and the author. */
function drawNames(canvas, title, author) {
    const name = drawable(title);
    const large = fitCount(FONTS.large, name, TEXT_WIDTH) === name.length;
    const font = large ? FONTS.large : FONTS.medium;
    const by = drawable(author);
    const foot = 248; // of the title, whichever font it is in
    drawText(canvas, font, fitText(font, name, TEXT_WIDTH), TEXT_X, foot - font.h, INK);
    if (by) {
        const shown = fitText(FONTS.small, `by ${by}`, TEXT_WIDTH);
        drawText(canvas, FONTS.small, shown, TEXT_X, foot + 2, INK_SOFT);
    }
}

/**
 * Draw a cart's cartridge, as a PNG file.
 *
 * @param {{ title?: unknown, author?: unknown }} cart  Its cart.json
 * @param {{ width: number, height: number, pixels: Buffer } | null} [art]  The label's
 *     art, as decodePng gives it; one is drawn for a cart without
 * @returns {Buffer}
 */
function drawCartridge(cart, art = null) {
    const canvas = new Canvas(WIDTH, HEIGHT);
    drawBody(canvas);
    drawNames(canvas, cart.title, cart.author);
    if (!art) drawPlainArt(canvas, typeof cart.title === "string" ? cart.title : "");
    const picture = canvas.scaled(SCALE);
    if (art) drawArt(picture, art);
    return encodePng(picture.width, picture.height, picture.pixels);
}

/**
 * The label's art that cart.json names, or null when it names none.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ label?: unknown }} cart  Its cart.json
 * @throws {Error} One line naming the file and what is wrong with it
 */
function readLabel(cartDir, cart) {
    const label = labelFile(cartDir, cart);
    if (label === null) return null;
    const file = path.resolve(cartDir, label);
    if (fs.statSync(file).size > MAX_LABEL_BYTES) {
        const size = `${MAX_LABEL.width}x${MAX_LABEL.height}`;
        throw new Error(
            `The label picture ${label} is over 1 MiB: it can be at most ${size} pixels.`,
        );
    }
    try {
        return decodePng(fs.readFileSync(file), MAX_LABEL);
    } catch (error) {
        throw new Error(`Cannot use the label picture ${label}: ${error.message}.`);
    }
}

module.exports = { drawCartridge, drawable, fitText, readLabel, shares };
