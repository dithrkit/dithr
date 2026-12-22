"use strict";

const zlib = require("node:zlib");
const { foldName } = require("./cart-files.js");
const { METHOD_DEFLATE, METHOD_STORE, nameProblem } = require("./cart-writer.js");
const { isPng } = require("./png.js");

// The engine's limits (CONSOLE_MAX_CART_* in src/console_defs.h)
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 4096;
// The largest cart file the engine opens, picture and all (CONSOLE_MAX_CART_PACKED_BYTES)
const MAX_CART_FILE_BYTES = 4 * 1024 * 1024;

/**
 * A size in MiB to one decimal, rounded up as the engine shows it, so a file
 * just over the cap doesn't show as 4.0.
 *
 * @param {number} bytes
 * @returns {string}
 */
function mibUp(bytes) {
    return (Math.ceil((bytes * 10) / (1024 * 1024)) / 10).toFixed(1);
}

/**
 * Why a cart file of this size can't run, in the engine's words, or "" if it can.
 *
 * @param {number} bytes
 * @returns {string}
 */
function cartFileSizeProblem(bytes) {
    return bytes > MAX_CART_FILE_BYTES
        ? `The cart file is ${mibUp(bytes)} MiB; the most a cart file may be is 4 MiB.`
        : "";
}

const EOCD_SIG = 0x06054b50;
const EOCD64_LOCATOR_SIG = 0x07064b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
// Encrypted, strongly encrypted, or with an encrypted central directory
const FLAGS_ENCRYPTED = 0x2041;

class CartFileError extends Error {}

function fail(message) {
    throw new CartFileError(message);
}

/** The end record: the last one whose comment reaches the end of the file */
function findEnd(buf) {
    if (buf.length < 22) return -1;
    const lowest = Math.max(0, buf.length - 22 - 0xffff);
    for (let pos = buf.length - 22; pos >= lowest; pos--) {
        if (
            buf.readUInt32LE(pos) === EOCD_SIG &&
            pos + 22 + buf.readUInt16LE(pos + 20) === buf.length
        ) {
            return pos;
        }
    }
    return -1;
}

/**
 * What deflated data unpacks to, or null unless it is exactly `size` bytes
 * and the data ends with them.
 *
 * @param {Buffer} packed
 * @param {number} size
 */
function inflate(packed, size) {
    try {
        // Stops past the size, so a small entry can't unpack to a huge one
        const { buffer, engine } = zlib.inflateRawSync(packed, {
            maxOutputLength: Math.max(1, size),
            info: true,
        });
        return buffer.length === size && engine.bytesWritten === packed.length ? buffer : null;
    } catch {
        return null;
    }
}

/**
 * Read a cart file, checking it as the engine does (src/cart_zip.c) before
 * anything in it is used: entries stored or deflated, nothing encrypted, nothing
 * overlapping or outside the file, no duplicate or unsafe names, no file
 * and folder of one name, no symbolic links, no Zip64, and within the limits.
 *
 * @param {Buffer} buf  The whole file
 * @returns {{ name: string, data: Buffer, isDir: boolean }[]}  In directory order
 */
function readCartFile(buf) {
    const tooBig = cartFileSizeProblem(buf.length);
    if (tooBig) fail(tooBig);
    const end = findEnd(buf);
    if (end < 0 && isPng(buf)) {
        fail(
            "The picture has no cart in it. Many sites and chat programs remove it " +
                "when they save a picture again: get the original file.",
        );
    }
    if (end < 0) fail("Not a cart file.");
    if (end >= 20 && buf.readUInt32LE(end - 20) === EOCD64_LOCATOR_SIG) {
        fail("Zip64 cart files are not supported.");
    }
    const count = buf.readUInt16LE(end + 10);
    const cdSize = buf.readUInt32LE(end + 12);
    const cdOff = buf.readUInt32LE(end + 16);
    if (
        buf.readUInt16LE(end + 4) !== 0 ||
        buf.readUInt16LE(end + 6) !== 0 ||
        buf.readUInt16LE(end + 8) !== count
    ) {
        fail("Cart files split over several files are not supported.");
    }
    if (cdOff + cdSize !== end) fail("The cart file is damaged.");
    if (count > MAX_ENTRIES) fail(`The cart file has more than ${MAX_ENTRIES} entries.`);

    const entries = [];
    let total = 0;
    let pos = cdOff;
    for (let i = 0; i < count; i++) {
        if (pos + 46 > end || buf.readUInt32LE(pos) !== CENTRAL_SIG)
            fail("The cart file is damaged.");
        const madeBy = buf.readUInt16LE(pos + 4);
        const flags = buf.readUInt16LE(pos + 8);
        const method = buf.readUInt16LE(pos + 10);
        const crc = buf.readUInt32LE(pos + 16);
        const csize = buf.readUInt32LE(pos + 20);
        const usize = buf.readUInt32LE(pos + 24);
        const nameLen = buf.readUInt16LE(pos + 28);
        const recEnd = pos + 46 + nameLen + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
        if (recEnd > end) fail("The cart file is damaged.");
        const disk = buf.readUInt16LE(pos + 34);
        const attrs = buf.readUInt32LE(pos + 38);
        const local = buf.readUInt32LE(pos + 42);
        const nameBytes = buf.subarray(pos + 46, pos + 46 + nameLen);
        const raw = nameBytes.toString("utf-8");
        const shown = JSON.stringify(raw);

        // Names must be exactly what they decode to: no bytes lost to bad UTF-8
        if (!Buffer.from(raw, "utf-8").equals(nameBytes)) fail(`Unsafe entry name: ${shown}.`);
        const isDir = raw.endsWith("/");
        const name = isDir ? raw.slice(0, -1) : raw;
        const problem = nameLen === 0 ? "empty name" : nameProblem(name);
        if (problem) fail(`Unsafe entry name ${shown}: ${problem}.`);
        if ((flags & FLAGS_ENCRYPTED) !== 0) fail(`Encrypted entry: ${shown}.`);
        if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) {
            fail("Zip64 cart files are not supported.");
        }
        if (method !== METHOD_STORE && method !== METHOD_DEFLATE)
            fail(`Unknown compression in ${shown}: export the cart again.`);
        if (
            (method === METHOD_STORE && csize !== usize) ||
            disk !== 0 ||
            (isDir && (usize !== 0 || csize !== 0))
        ) {
            fail(`Damaged entry: ${shown}.`);
        }
        if (madeBy >> 8 === 3 && ((attrs >>> 16) & 0xf000) === 0xa000)
            fail(`Symbolic link: ${shown}.`);

        if (local + 30 > cdOff || buf.readUInt32LE(local) !== LOCAL_SIG)
            fail(`Damaged entry: ${shown}.`);
        const dataOff = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        if (
            buf.readUInt16LE(local + 8) !== method ||
            (buf.readUInt16LE(local + 6) & FLAGS_ENCRYPTED) !== 0 ||
            buf.readUInt16LE(local + 26) !== nameLen ||
            dataOff + csize > cdOff ||
            !buf.subarray(local + 30, local + 30 + nameLen).equals(nameBytes)
        ) {
            fail(`Damaged entry: ${shown}.`);
        }
        if (usize > MAX_FILE_BYTES) fail(`Entry too large: ${shown}.`);
        total += usize;
        if (total > MAX_TOTAL_BYTES) fail("The cart file is too large unpacked.");

        const packed = buf.subarray(dataOff, dataOff + csize);
        const data = method === METHOD_DEFLATE && !isDir ? inflate(packed, usize) : packed;
        if (data === null || zlib.crc32(data) !== crc) fail(`Damaged entry: ${shown}.`);
        entries.push({ name, data, isDir, start: local, end: dataOff + csize });
        pos = recEnd;
    }
    if (pos !== end) fail("The cart file is damaged.");

    const byStart = [...entries].sort((a, b) => a.start - b.start);
    for (let i = 1; i < byStart.length; i++) {
        if (byStart[i].start < byStart[i - 1].end)
            fail(`Entries overlap: ${JSON.stringify(byStart[i].name)}.`);
    }

    // Names, folders and the folders paths go through: each spelt one way,
    // and no folder also a file
    const files = new Map();
    const folders = new Map();
    for (const entry of entries) {
        const folded = foldName(entry.name);
        if (files.has(folded) || (entry.isDir && folders.has(folded) && folders.get(folded).own)) {
            fail(`Duplicate entry: ${JSON.stringify(entry.name)}.`);
        }
        if (entry.isDir) {
            const seen = folders.get(folded);
            if (seen && seen.name !== entry.name)
                fail(`A folder spelt two ways: ${JSON.stringify(entry.name)}.`);
            folders.set(folded, { name: entry.name, own: true });
        } else {
            files.set(folded, entry.name);
        }
        const parts = entry.name.split("/");
        for (let depth = 1; depth < parts.length; depth++) {
            const folder = parts.slice(0, depth).join("/");
            const key = foldName(folder);
            const seen = folders.get(key);
            if (seen && seen.name !== folder)
                fail(`A folder spelt two ways: ${JSON.stringify(folder)}.`);
            if (!seen) folders.set(key, { name: folder, own: false });
        }
    }
    for (const [key, folder] of folders) {
        if (files.has(key))
            fail(`A file and a folder share a name: ${JSON.stringify(folder.name)}.`);
    }

    return entries.map(({ name, data, isDir }) => ({ name, data, isDir }));
}

module.exports = {
    CartFileError,
    MAX_CART_FILE_BYTES,
    cartFileSizeProblem,
    readCartFile,
};
