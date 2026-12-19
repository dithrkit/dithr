"use strict";

const zlib = require("node:zlib");

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOUR_GREY = 0;
const COLOUR_RGB = 2;
const COLOUR_INDEXED = 3;
const COLOUR_GREY_ALPHA = 4;
const COLOUR_RGBA = 6;

/** How many numbers a pixel has in each kind of picture, and the sizes they come in */
const KINDS = new Map([
    [COLOUR_GREY, { samples: 1, depths: [1, 2, 4, 8, 16] }],
    [COLOUR_RGB, { samples: 3, depths: [8, 16] }],
    [COLOUR_INDEXED, { samples: 1, depths: [1, 2, 4, 8] }],
    [COLOUR_GREY_ALPHA, { samples: 2, depths: [8, 16] }],
    [COLOUR_RGBA, { samples: 4, depths: [8, 16] }],
]);

const FILTER_NONE = 0;
const FILTER_SUB = 1;
const FILTER_UP = 2;
const FILTER_AVERAGE = 3;
const FILTER_PAETH = 4;

/** Whether a file starts as a PNG picture does. */
function isPng(buf) {
    return buf.subarray(0, SIGNATURE.length).equals(SIGNATURE);
}

/** One PNG chunk: its length, its type, its data, and a CRC of the last two. */
function chunk(type, data) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
}

/** PNG's guess at a byte: whichever of its three neighbours is nearest to left + up - corner. */
function paeth(left, up, corner) {
    const toLeft = Math.abs(up - corner);
    const toUp = Math.abs(left - corner);
    const toCorner = Math.abs(left + up - 2 * corner);
    if (toLeft <= toUp && toLeft <= toCorner) return left;
    return toUp <= toCorner ? up : corner;
}

/**
 * The picture as a list of at most 256 colours and one byte a pixel, or null
 * when it has more colours.
 */
function indexColours(pixels) {
    const found = new Map();
    const indices = Buffer.alloc(pixels.length / 4);
    for (let i = 0; i < indices.length; i++) {
        const colour = pixels.readUInt32BE(i * 4);
        let index = found.get(colour);
        if (index === undefined) {
            if (found.size === 256) return null;
            index = found.size;
            found.set(colour, index);
        }
        indices[i] = index;
    }
    return { colours: [...found.keys()], indices };
}

/**
 * Write a picture as a PNG file. One of 256 colours or fewer, as pixel art is,
 * is written as a list of colours, which makes the file far smaller.
 *
 * @param {number} width
 * @param {number} height
 * @param {Buffer} pixels  Four bytes a pixel: red, green, blue, alpha
 * @returns {Buffer}
 */
function encodePng(width, height, pixels) {
    const indexed = indexColours(pixels);
    const rowBytes = indexed ? width : width * 4;
    const source = indexed ? indexed.indices : pixels;

    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bits a sample
    header[9] = indexed ? COLOUR_INDEXED : COLOUR_RGBA;

    // Each row starts with the filter it uses. A list of colours packs best as it is;
    // in other pictures the difference from the pixel above is smaller.
    const rows = Buffer.alloc((rowBytes + 1) * height);
    for (let y = 0; y < height; y++) {
        const to = y * (rowBytes + 1);
        const from = y * rowBytes;
        rows[to] = indexed || y === 0 ? FILTER_NONE : FILTER_PAETH;
        for (let i = 0; i < rowBytes; i++) {
            let guess = 0;
            if (rows[to] === FILTER_PAETH) {
                const left = i >= 4 ? source[from + i - 4] : 0;
                const corner = i >= 4 ? source[from + i - 4 - rowBytes] : 0;
                guess = paeth(left, source[from + i - rowBytes], corner);
            }
            rows[to + 1 + i] = source[from + i] - guess;
        }
    }

    const chunks = [chunk("IHDR", header)];
    if (indexed) {
        const rgb = indexed.colours.flatMap((colour) => [
            colour >>> 24,
            (colour >>> 16) & 0xff,
            (colour >>> 8) & 0xff,
        ]);
        chunks.push(chunk("PLTE", Buffer.from(rgb)));
        chunks.push(chunk("tRNS", Buffer.from(indexed.colours.map((colour) => colour & 0xff))));
    }
    chunks.push(chunk("IDAT", zlib.deflateSync(rows, { level: 9 })));
    chunks.push(chunk("IEND", Buffer.alloc(0)));
    return Buffer.concat([SIGNATURE, ...chunks]);
}

/** A PNG's header, colours and packed pixels, with every chunk checked. */
function readChunks(buf) {
    const found = { header: null, colours: null, alpha: null, data: [] };
    let pos = SIGNATURE.length;
    for (;;) {
        if (pos + 12 > buf.length) throw new Error("the file is cut short");
        const end = pos + 8 + buf.readUInt32BE(pos);
        if (end + 4 > buf.length) throw new Error("the file is cut short");
        const type = buf.toString("latin1", pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, end);
        if (zlib.crc32(buf.subarray(pos + 4, end)) !== buf.readUInt32BE(end)) {
            throw new Error("the file is damaged");
        }
        if (type === "IHDR") found.header = data;
        else if (type === "PLTE") found.colours = data;
        else if (type === "tRNS") found.alpha = data;
        else if (type === "IDAT") found.data.push(data);
        else if (type === "IEND") return found;
        pos = end + 4;
    }
}

/** The rows' bytes with their filters undone, and without the bytes that name them. */
function unfilter(rows, rowBytes, height, step) {
    const out = Buffer.alloc(rowBytes * height);
    for (let y = 0; y < height; y++) {
        const from = y * (rowBytes + 1);
        const to = y * rowBytes;
        const filter = rows[from];
        if (filter > FILTER_PAETH) throw new Error("the file is damaged");
        for (let i = 0; i < rowBytes; i++) {
            const left = i >= step ? out[to + i - step] : 0;
            const up = y > 0 ? out[to + i - rowBytes] : 0;
            const corner = i >= step && y > 0 ? out[to + i - step - rowBytes] : 0;
            let guess = 0;
            if (filter === FILTER_SUB) guess = left;
            else if (filter === FILTER_UP) guess = up;
            else if (filter === FILTER_AVERAGE) guess = (left + up) >> 1;
            else if (filter === FILTER_PAETH) guess = paeth(left, up, corner);
            out[to + i] = rows[from + 1 + i] + guess;
        }
    }
    return out;
}

/**
 * Read a PNG picture of any kind but an interlaced one. Colours of 16 bits a
 * sample keep their upper 8.
 *
 * @param {Buffer} buf  The whole file
 * @param {{ width: number, height: number }} [most]  The largest picture to read
 * @returns {{ width: number, height: number, pixels: Buffer }}  Four bytes a pixel,
 *     as encodePng takes them
 * @throws {Error} Why it can't be read, to follow the file's name
 */
function decodePng(buf, most = { width: Infinity, height: Infinity }) {
    if (!isPng(buf)) throw new Error("it is not a PNG file");
    const { header, colours, alpha, data } = readChunks(buf);
    if (!header || header.length !== 13) throw new Error("the file is damaged");
    const width = header.readUInt32BE(0);
    const height = header.readUInt32BE(4);
    const depth = header[8];
    const type = header[9];
    const kind = KINDS.get(type);
    if (!kind || !kind.depths.includes(depth) || width === 0 || height === 0) {
        throw new Error("the file is damaged");
    }
    if (width > most.width || height > most.height) {
        throw new Error(
            `it is ${width}x${height} pixels, and the most is ${most.width}x${most.height}`,
        );
    }
    if (header[12] !== 0) throw new Error("it is interlaced: save it without that");
    if (type === COLOUR_INDEXED && !colours) throw new Error("the file is damaged");

    const bits = depth * kind.samples;
    const rowBytes = Math.ceil((width * bits) / 8);
    const size = (rowBytes + 1) * height;
    let rows;
    try {
        // Stops past the size, so a small file can't unpack to a huge one
        rows = zlib.inflateSync(Buffer.concat(data), { maxOutputLength: size });
    } catch {
        throw new Error("the file is damaged");
    }
    if (rows.length !== size) throw new Error("the file is damaged");
    const bytes = unfilter(rows, rowBytes, height, Math.max(1, bits >> 3));

    /** The sample at a place in a row, as it is in the file */
    const sample = (y, index) => {
        const row = y * rowBytes;
        if (depth === 16) return bytes.readUInt16BE(row + index * 2);
        if (depth === 8) return bytes[row + index];
        const bit = index * depth;
        return (bytes[row + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    };
    const full = 2 ** depth - 1;
    const byte = (value) => (depth === 16 ? value >> 8 : Math.round((value * 255) / full));
    /** The one colour that is clear in a picture without alpha, when it names one */
    const clear = (count) =>
        alpha && alpha.length >= count * 2
            ? Array.from({ length: count }, (_, i) => alpha.readUInt16BE(i * 2))
            : null;
    const clearGrey = type === COLOUR_GREY ? clear(1) : null;
    const clearRgb = type === COLOUR_RGB ? clear(3) : null;

    const pixels = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = (y * width + x) * 4;
            const first = sample(y, x * kind.samples);
            if (type === COLOUR_INDEXED) {
                if (first * 3 + 3 > colours.length) throw new Error("the file is damaged");
                colours.copy(pixels, at, first * 3, first * 3 + 3);
                pixels[at + 3] = alpha && first < alpha.length ? alpha[first] : 255;
            } else if (type === COLOUR_GREY || type === COLOUR_GREY_ALPHA) {
                pixels.fill(byte(first), at, at + 3);
                pixels[at + 3] = 255;
                if (type === COLOUR_GREY_ALPHA) pixels[at + 3] = byte(sample(y, x * 2 + 1));
                else if (clearGrey && first === clearGrey[0]) pixels[at + 3] = 0;
            } else {
                const rest = [1, 2, 3].map((i) =>
                    i < kind.samples ? sample(y, x * kind.samples + i) : full,
                );
                const all = [first, ...rest];
                all.forEach((value, i) => (pixels[at + i] = byte(value)));
                if (clearRgb && clearRgb.every((value, i) => value === all[i])) pixels[at + 3] = 0;
            }
        }
    }
    return { width, height, pixels };
}

module.exports = { decodePng, encodePng, isPng };
