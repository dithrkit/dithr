"use strict";

const zlib = require("node:zlib");

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOUR_INDEXED = 3;
const COLOUR_RGBA = 6;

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

    // Each row starts with the filter it uses: 0, none
    const rows = Buffer.alloc((rowBytes + 1) * height);
    for (let y = 0; y < height; y++) {
        source.copy(rows, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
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

module.exports = { encodePng, isPng };
