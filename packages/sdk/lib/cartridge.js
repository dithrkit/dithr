"use strict";

const { encodePng } = require("./png.js");
const FONTS = require("./cartridge-font.json");

// The picture a cart is shared in: a cartridge with a label, and the title and the
// author under it. It is drawn small and each pixel is then made SCALE wide, so that
// it stays sharp where a page shows it larger.
const WIDTH = 360;
const HEIGHT = 312;
const SCALE = 2;

// Where the label's art goes: the size of a screen, as a game has by default
const ART = { x: 20, y: 34, w: 320, h: 180 };
const STICKER = { x: 14, y: 28, w: 332, h: 250 };
const TEXT_WIDTH = STICKER.w - 24;

const BODY = 0x4a5068ff;
const BODY_LIGHT = 0x6c7391ff;
const BODY_DARK = 0x32364aff;
const EDGE = 0x1d1f2eff;
const PAPER = 0xf4efe3ff;
const PAPER_EDGE = 0xcfc7b4ff;
const INK = 0x23202eff;
const INK_SOFT = 0x6f6879ff;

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

/** The plastic: its grips, its edges, and the arrow that says which way it goes in. */
function drawBody(canvas) {
    canvas.box(0, 0, WIDTH, HEIGHT - 12, EDGE, 8);
    canvas.box(20, HEIGHT - 20, WIDTH - 40, 20, EDGE, 2);
    canvas.box(2, 2, WIDTH - 4, HEIGHT - 16, BODY_LIGHT, 7);
    canvas.box(4, 4, WIDTH - 6, HEIGHT - 18, BODY_DARK, 6);
    canvas.box(4, 4, WIDTH - 8, HEIGHT - 20, BODY, 6);
    canvas.box(22, HEIGHT - 14, WIDTH - 44, 12, BODY_DARK, 1);
    for (let y = 9; y < 22; y += 5) {
        canvas.box(90, y, WIDTH - 180, 1, BODY_LIGHT);
        canvas.box(90, y + 1, WIDTH - 180, 2, BODY_DARK);
    }
    for (let row = 0; row < 6; row++) {
        canvas.box(WIDTH / 2 - 6 + row, HEIGHT - 30 + row, 12 - row * 2, 1, BODY_DARK);
    }
    // The contacts
    for (let x = 38; x < WIDTH - 38; x += 12) canvas.box(x, HEIGHT - 10, 8, 8, 0xd9a441ff);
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

/** The sticker, with the title and the author at its foot. */
function drawSticker(canvas, title, author) {
    const { x, y, w, h } = STICKER;
    canvas.box(x - 1, y - 1, w + 2, h + 2, BODY_DARK, 4);
    canvas.box(x, y, w, h, PAPER_EDGE, 4);
    canvas.box(x, y, w, h - 2, PAPER, 4);

    const name = drawable(title);
    const large = fitCount(FONTS.large, name, TEXT_WIDTH) === name.length;
    const font = large ? FONTS.large : FONTS.medium;
    const shown = fitText(font, name, TEXT_WIDTH);
    const by = fitText(FONTS.small, drawable(author), TEXT_WIDTH);
    const gap = 4;
    const height = font.h + (by ? gap + FONTS.small.h : 0);
    const foot = ART.y + ART.h;
    const top = foot + Math.round((y + h - foot - height) / 2);
    drawText(canvas, font, shown, x + 12, top, INK);
    drawText(canvas, FONTS.small, by, x + 12, top + font.h + gap, INK_SOFT);
}

/**
 * Draw a cart's cartridge, as a PNG file.
 *
 * @param {{ title?: unknown, author?: unknown }} cart  Its cart.json
 * @returns {Buffer}
 */
function drawCartridge(cart) {
    const canvas = new Canvas(WIDTH, HEIGHT);
    drawBody(canvas);
    drawSticker(canvas, cart.title, cart.author);
    drawPlainArt(canvas, typeof cart.title === "string" ? cart.title : "");
    const picture = canvas.scaled(SCALE);
    return encodePng(picture.width, picture.height, picture.pixels);
}

module.exports = { drawCartridge, drawable, fitText };
