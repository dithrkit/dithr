"use strict";

// Small, strict readers and writers for the archives a cross-OS desktop
// export deals in: a runtime package's .tgz (read) and the export's own
// .tar.gz and .zip (written). Node built-ins only.

const zlib = require("node:zlib");

const BLOCK = 512;
/** 1980-01-01 00:00 UTC, so the same input always gives the same bytes. */
const FIXED_MTIME = 315532800;

/** Limits for reading a package tarball: it holds a binary of a few MiB. */
const DEFAULT_LIMITS = {
    /** Unpacked size of the whole tar stream */
    maxTotal: 512 * 1024 * 1024,
    /** Size of one entry that is kept */
    maxFile: 256 * 1024 * 1024,
    /** Entries in the tar */
    maxEntries: 1000,
};

/**
 * Read a NUL- or space-padded octal field.
 * @param {Buffer} block
 * @param {number} start
 * @param {number} length
 * @returns {number}
 */
function octal(block, start, length) {
    const field = block.subarray(start, start + length);
    // The base-256 form marks itself with the high bit: not something to accept
    if (field[0] & 0x80) throw new Error("tar entry uses an unsupported number format");
    const text = field
        .toString("latin1")
        .replace(/[\0 ]+$/, "")
        .replace(/^ +/, "");
    if (text === "") return 0;
    if (!/^[0-7]+$/.test(text)) throw new Error("tar header has a bad number");
    return parseInt(text, 8);
}

/**
 * @param {Buffer} block
 * @param {number} start
 * @param {number} length
 * @returns {string}
 */
function cstring(block, start, length) {
    const field = block.subarray(start, start + length);
    const end = field.indexOf(0);
    return field.subarray(0, end < 0 ? length : end).toString("utf-8");
}

/**
 * Whether an entry name stays inside `package/`: relative, no `..`, no
 * backslash, no empty or NUL parts.
 * @param {string} name
 * @returns {boolean}
 */
function insidePackage(name) {
    if (name.includes("\0") || name.includes("\\") || name.startsWith("/")) return false;
    if (/^[a-zA-Z]:/.test(name)) return false;
    const parts = name.replace(/\/$/, "").split("/");
    if (parts.some((part) => part === "" || part === "." || part === "..")) return false;
    return parts[0] === "package" && (parts.length > 1 || name.endsWith("/"));
}

/**
 * Parse a pax extended header body into its key/value records.
 * @param {Buffer} body
 * @returns {Map<string, string>}
 */
function paxRecords(body) {
    const records = new Map();
    let pos = 0;
    while (pos < body.length) {
        const space = body.indexOf(0x20, pos);
        if (space < 0) throw new Error("tar has a bad extended header");
        const length = Number(body.subarray(pos, space).toString("latin1"));
        if (!Number.isInteger(length) || length <= space - pos + 1 || pos + length > body.length) {
            throw new Error("tar has a bad extended header");
        }
        const record = body.subarray(space + 1, pos + length - 1).toString("utf-8");
        const eq = record.indexOf("=");
        if (eq < 0) throw new Error("tar has a bad extended header");
        records.set(record.slice(0, eq), record.slice(eq + 1));
        pos += length;
    }
    return records;
}

/**
 * Read the wanted files out of an npm package tarball (.tgz), refusing the
 * whole archive when any entry is a link or device, has an absolute or `..`
 * path, or lies outside `package/`. Only files `wanted` accepts are kept.
 *
 * @param {Buffer} tgz
 * @param {(name: string) => boolean} wanted  Takes the path with `package/` cut off
 * @param {Partial<typeof DEFAULT_LIMITS>} [limits]
 * @returns {Map<string, { data: Buffer, mode: number }>}  Keyed by the path inside package/
 */
function readPackageTgz(tgz, wanted, limits = {}) {
    const max = { ...DEFAULT_LIMITS, ...limits };
    let tar;
    try {
        tar = zlib.gunzipSync(tgz, { maxOutputLength: max.maxTotal });
    } catch (error) {
        throw new Error(`the package is not a valid gzip file (${error.message})`);
    }

    const found = new Map();
    let pos = 0;
    let entries = 0;
    let pax = null;
    let sawEnd = false;
    while (pos + BLOCK <= tar.length) {
        const header = tar.subarray(pos, pos + BLOCK);
        pos += BLOCK;
        if (header.every((byte) => byte === 0)) {
            sawEnd = true;
            break;
        }
        let sum = 0;
        for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : header[i];
        if (sum !== octal(header, 148, 8)) throw new Error("tar header checksum is wrong");

        if (++entries > max.maxEntries) throw new Error("tar holds too many entries");
        const type = String.fromCharCode(header[156] || 0x30);
        let size = octal(header, 124, 12);
        const mode = octal(header, 100, 8);
        let name = cstring(header, 0, 100);
        const prefix = cstring(header, 345, 155);
        // Only the POSIX magic ("ustar\0") has a prefix field; GNU headers use those bytes otherwise
        if (prefix !== "" && header.toString("latin1", 257, 263) === "ustar\0") {
            name = `${prefix}/${name}`;
        }

        if (type === "x" || type === "g") {
            if (size > 1024 * 1024) throw new Error("tar extended header is too large");
            const body = tar.subarray(pos, pos + size);
            if (body.length < size) throw new Error("tar is cut short");
            pos += Math.ceil(size / BLOCK) * BLOCK;
            const records = paxRecords(body);
            if (type === "x") pax = records;
            continue;
        }
        if (pax) {
            if (pax.has("path")) name = pax.get("path");
            if (pax.has("size")) size = Number(pax.get("size"));
            for (const key of ["linkpath"]) {
                if (pax.has(key)) throw new Error("tar holds a link");
            }
            pax = null;
            if (!Number.isSafeInteger(size) || size < 0) throw new Error("tar has a bad size");
        }

        if (type === "1" || type === "2") throw new Error(`tar holds a link: ${name}`);
        if (type !== "0" && type !== "5") {
            throw new Error(`tar holds an entry that is not a file or folder: ${name}`);
        }
        if (!insidePackage(name)) throw new Error(`tar entry is outside package/: ${name}`);
        if (type === "5") {
            if (size !== 0) throw new Error(`tar folder has data: ${name}`);
            continue;
        }

        if (pos + size > tar.length) throw new Error("tar is cut short");
        const inner = name.slice("package/".length);
        if (wanted(inner)) {
            if (size > max.maxFile) throw new Error(`tar entry is too large: ${name}`);
            if (found.has(inner)) throw new Error(`tar holds ${name} twice`);
            found.set(inner, { data: Buffer.from(tar.subarray(pos, pos + size)), mode });
        }
        pos += Math.ceil(size / BLOCK) * BLOCK;
    }
    if (!sawEnd) throw new Error("tar is cut short");
    return found;
}

/**
 * @param {Buffer} block
 * @param {number} start
 * @param {number} length
 * @param {number} value
 */
function putOctal(block, start, length, value) {
    block.write(value.toString(8).padStart(length - 1, "0"), start, "latin1");
}

/**
 * One ustar header block.
 * @param {string} name
 * @param {number} size
 * @param {number} mode
 * @param {boolean} isDir
 * @returns {Buffer}
 */
function tarHeader(name, size, mode, isDir) {
    const nameBytes = Buffer.from(name, "utf-8");
    let base = name;
    let prefix = "";
    if (nameBytes.length > 100) {
        const cut = name.lastIndexOf("/", name.length - 1 - (isDir ? 1 : 0));
        base = name.slice(cut + 1);
        prefix = name.slice(0, cut);
        if (cut < 0 || Buffer.byteLength(base) > 100 || Buffer.byteLength(prefix) > 155) {
            throw new Error(`Path too long for a tar archive: ${name}`);
        }
    }
    const header = Buffer.alloc(BLOCK);
    header.write(base, 0, "utf-8");
    putOctal(header, 100, 8, mode);
    putOctal(header, 108, 8, 0);
    putOctal(header, 116, 8, 0);
    putOctal(header, 124, 12, size);
    putOctal(header, 136, 12, FIXED_MTIME);
    header.fill(0x20, 148, 156);
    header.write(isDir ? "5" : "0", 156, "latin1");
    header.write("ustar\0", 257, "latin1");
    header.write("00", 263, "latin1");
    header.write(prefix, 345, "utf-8");
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "latin1");
    return header;
}

/**
 * A tar archive. A name ending in "/" is a folder. Times are fixed.
 * @param {{ name: string, data?: Buffer, mode: number }[]} entries
 * @returns {Buffer}
 */
function writeTar(entries) {
    const parts = [];
    for (const { name, data = Buffer.alloc(0), mode } of entries) {
        const isDir = name.endsWith("/");
        parts.push(tarHeader(name, isDir ? 0 : data.length, mode, isDir));
        if (!isDir) {
            parts.push(data);
            const pad = (BLOCK - (data.length % BLOCK)) % BLOCK;
            if (pad > 0) parts.push(Buffer.alloc(pad));
        }
    }
    parts.push(Buffer.alloc(BLOCK * 2));
    return Buffer.concat(parts);
}

/**
 * A gzipped tar archive.
 * @param {{ name: string, data?: Buffer, mode: number }[]} entries
 * @returns {Buffer}
 */
function writeTarGz(entries) {
    return zlib.gzipSync(writeTar(entries), { level: 9 });
}

/**
 * A zip archive of deflated entries that carries each entry's Unix mode. A
 * name ending in "/" is a folder. Times are fixed.
 * @param {{ name: string, data?: Buffer, mode: number }[]} entries
 * @returns {Buffer}
 */
function writeZipDeflated(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const { name, data = Buffer.alloc(0), mode } of entries) {
        const isDir = name.endsWith("/");
        const raw = isDir ? Buffer.alloc(0) : data;
        const packed = isDir ? raw : zlib.deflateRawSync(raw, { level: 9 });
        const method = isDir ? 0 : 8;
        const nameBytes = Buffer.from(name, "utf-8");
        const crc = zlib.crc32(raw);
        const flags = /^[\x20-\x7e]*$/.test(name) ? 0 : 0x0800;

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(flags, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt16LE(0, 10);
        local.writeUInt16LE(0x21, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(nameBytes.length, 26);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE((3 << 8) | 20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(flags, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt16LE(0, 12);
        central.writeUInt16LE(0x21, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(nameBytes.length, 28);
        const type = isDir ? 0o040000 : 0o100000;
        central.writeUInt32LE(((type | mode) << 16) >>> 0, 38);
        central.writeUInt32LE(offset, 42);

        locals.push(local, nameBytes, packed);
        centrals.push(central, nameBytes);
        offset += 30 + nameBytes.length + packed.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

module.exports = { DEFAULT_LIMITS, readPackageTgz, writeTar, writeTarGz, writeZipDeflated };
