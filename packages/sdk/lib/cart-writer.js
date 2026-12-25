"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const {
    CART_FORMAT,
    exportedCartJson,
    foldName,
    isExcluded,
    iconFile,
    labelFile,
    readCartJson,
    runtimeFiles,
    shellFile,
} = require("./cart-files.js");

// The engine's limits (CONSOLE_MAX_CART_* in src/console_defs.h)
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 4096;
const MAX_NAME_BYTES = 255;
// The most a finished cart file may take, picture and all
// (CONSOLE_MAX_CART_PACKED_BYTES): the player refuses a larger one
const MAX_PACKED_BYTES = 4 * 1024 * 1024;

// Project files a cart with source carries beside its runtime files, so it can
// be unpacked into a project again. Not the lock file: it is large, and
// unpacking never trusts one.
const SOURCE_ROOT_FILES = ["package.json", "tsconfig.json"];

// How an entry is kept in the zip
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

// Default-ignorable code points: soft hyphen, combining grapheme joiner, Arabic
// letter mark, Hangul fillers, Mongolian and zero-width/bidi/format controls,
// word joiner and invisible operators, variation selectors, BOM, specials, tags
const INVISIBLE =
    /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8]|[\u{e0000}-\u{e0fff}]/u;

/**
 * Whether a path segment is a Windows device name, with or without an
 * extension ("nul", "NUL.txt", "com1.png", "nul .txt"). Mirrors
 * prv_reserved_name in src/cart_fs.c: the part before the first dot, without
 * trailing spaces, compared without regard to case.
 *
 * @param {string} segment
 */
function isDeviceName(segment) {
    const dot = segment.indexOf(".");
    const stem = (dot === -1 ? segment : segment.slice(0, dot)).replace(/ +$/, "");
    return /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)[1-9])$/i.test(stem);
}

/**
 * Why the engine would refuse an entry name, or null if it accepts it.
 * Mirrors dtr_cart_zip_name_ok in src/cart_zip.c, and refuses more: names that
 * some file systems read as another name (a trailing dot or space, invisible
 * characters that HFS+ ignores), which the engine, never writing, may accept.
 *
 * @param {string} name
 * @returns {string | null}
 */
function nameProblem(name) {
    if (name.length === 0) return "empty name";
    if (Buffer.byteLength(name, "utf-8") > MAX_NAME_BYTES) {
        return `longer than ${MAX_NAME_BYTES} bytes`;
    }
    if (name.startsWith("/")) return "starts with /";
    if (/[\u0000-\u001f\u007f]/.test(name)) return "has a control character";
    if (name.includes("\\")) return "has a \\";
    if (name.includes(":")) return "has a :";
    if (name.includes("..")) return "has ..";
    for (const segment of name.split("/")) {
        if (segment === "" || segment === ".") return "has an empty or . folder";
        // Windows drops a trailing dot or space, so "build." is "build" there
        if (/[. ]$/.test(segment)) return "has a name ending in . or a space";
        if (isDeviceName(segment)) return "has a name Windows reserves for a device";
    }
    if (/[<>"|?*]/.test(name)) return 'has a character Windows forbids (< > " | ? *)';
    if (INVISIBLE.test(name)) return "has an invisible character";
    return null;
}

/** Every regular file under `dir`, as POSIX paths relative to `root`; symlinks are skipped */
function treeFiles(root, dir) {
    const out = [];
    if (!fs.existsSync(dir) || !fs.lstatSync(dir).isDirectory()) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...treeFiles(root, full));
        else if (entry.isFile()) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
    return out;
}

/**
 * The files a cart file holds: the runtime files, and when asked for, the
 * project's source (src/), package files, label art, icon and web page too. Sorted,
 * without the files a cart file never holds.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ source?: boolean }} [options]
 * @returns {string[]}
 */
function cartFileList(cartDir, { source = false } = {}) {
    const root = path.resolve(cartDir);
    const files = new Set(runtimeFiles(root));
    if (source) {
        const cart = readCartJson(root);
        for (const named of [labelFile, iconFile, shellFile]) {
            const rel = named(root, cart);
            if (rel) files.add(rel);
        }
        for (const rel of treeFiles(root, path.join(root, "src"))) files.add(rel);
        for (const name of SOURCE_ROOT_FILES) {
            const full = path.join(root, name);
            if (fs.existsSync(full) && fs.lstatSync(full).isFile()) files.add(name);
        }
    }
    return [...files].filter((rel) => !isExcluded(rel)).sort();
}

/**
 * Check entries against the engine's rules, so a cart is refused here, with
 * the file named, rather than by the player.
 *
 * @param {{ name: string, data: Buffer }[]} entries
 */
function checkEntries(entries) {
    if (entries.length > MAX_ENTRIES) {
        throw new Error(
            `The cart has ${entries.length} files; a cart file holds at most ${MAX_ENTRIES}.`,
        );
    }
    const seen = new Map();
    let total = 0;
    for (const { name, data } of entries) {
        const problem = nameProblem(name);
        if (problem)
            throw new Error(`Cannot put ${JSON.stringify(name)} in a cart file: ${problem}.`);
        const folded = foldName(name);
        if (seen.has(folded)) {
            throw new Error(
                `Cannot put both ${seen.get(folded)} and ${name} in a cart file: ` +
                    "names that differ only in case clash on most systems.",
            );
        }
        seen.set(folded, name);
        if (data.length > MAX_FILE_BYTES) {
            throw new Error(`${name} is over 32 MiB, the most a file in a cart may be.`);
        }
        total += data.length;
    }
    if (total > MAX_TOTAL_BYTES) {
        throw new Error("The cart's files are over 64 MiB together, the most a cart file holds.");
    }
}

/**
 * Write entries as a zip archive, the cart file format. Each entry is
 * compressed, or stored as it is when that is no larger. The same entries give
 * the same bytes with the same version of Node: times are fixed at 1980-01-01
 * and entries are written in the order given.
 *
 * @param {{ name: string, data: Buffer }[]} entries
 * @param {Buffer} [front]  What the file starts with, before the zip
 * @returns {Buffer}
 */
function writeZip(entries, front = Buffer.alloc(0)) {
    checkEntries(entries);
    const locals = [];
    const centrals = [];
    let offset = front.length; // a zip's offsets count from the start of the file

    for (const { name, data } of entries) {
        const nameBytes = Buffer.from(name, "utf-8");
        const crc = zlib.crc32(data);
        const deflated = zlib.deflateRawSync(data, { level: 9 });
        const smaller = deflated.length < data.length;
        const packed = smaller ? deflated : data;
        const method = smaller ? METHOD_DEFLATE : METHOD_STORE;
        const needed = smaller ? 20 : 10; // the zip version that can read it
        // Bit 11: the name is UTF-8
        const flags = /^[\x20-\x7e]*$/.test(name) ? 0 : 0x0800;

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(needed, 4);
        local.writeUInt16LE(flags, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt16LE(0, 10); // time 00:00
        local.writeUInt16LE(0x21, 12); // date 1980-01-01
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBytes.length, 26);
        local.writeUInt16LE(0, 28);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE((3 << 8) | 20, 4); // made by Unix, zip 2.0
        central.writeUInt16LE(needed, 6);
        central.writeUInt16LE(flags, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt16LE(0, 12);
        central.writeUInt16LE(0x21, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBytes.length, 28);
        central.writeUInt16LE(0, 30); // extra
        central.writeUInt16LE(0, 32); // comment
        central.writeUInt16LE(0, 34); // disk
        central.writeUInt16LE(0, 36); // internal attributes
        central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // a regular file, rw-r--r--
        central.writeUInt32LE(offset, 42);

        locals.push(local, nameBytes, packed);
        centrals.push(central, nameBytes);
        offset += 30 + nameBytes.length + packed.length;
    }

    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    end.writeUInt16LE(0, 20);
    return Buffer.concat([front, ...locals, directory, end]);
}

/**
 * Pack a cart project's cart file, as writeCartFile does, however large it is:
 * the file and its entries unpacked, for a count of its size.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ source?: boolean, picture?: Buffer, code?: Buffer }} [options]  As writeCartFile's
 * @returns {{ file: Buffer, entries: { name: string, data: Buffer }[] }}
 */
function packCartFile(cartDir, options = {}) {
    const root = path.resolve(cartDir);
    // As the list names it: cart.json may spell the path another way (dist//main.js)
    const codeEntry = options.code
        ? path
              .relative(root, path.resolve(root, String(readCartJson(root).code ?? "dist/main.js")))
              .split(path.sep)
              .join("/")
        : null;
    const entries = cartFileList(root, options).map((name) => ({
        name,
        data:
            name === "cart.json"
                ? Buffer.from(exportedCartJson(root, options), "utf-8")
                : name === codeEntry
                  ? options.code
                  : fs.readFileSync(path.join(root, ...name.split("/"))),
    }));
    return { file: writeZip(entries, options.picture), entries };
}

/**
 * Make a cart project's cart file: its exported cart.json and runtime files,
 * and when asked for, its source and package files. With a picture, the file is
 * that picture with the cart after it: a PNG is read from its start, and a zip
 * from its end.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ source?: boolean, picture?: Buffer, code?: Buffer }} [options]  `code`
 *   is put in the cart in place of the code entry's file (cart.json's `code`,
 *   default dist/main.js), for a build kept out of the project's dist/
 * @returns {Buffer}
 * @throws {Error}  When the file would be larger than the player opens
 */
function writeCartFile(cartDir, options = {}) {
    const { file, entries } = packCartFile(cartDir, options);
    if (file.length > MAX_PACKED_BYTES) {
        // Rounded up, as the player shows it, so a file just over shows as 4.1
        const mib = (bytes) => `${(Math.ceil((bytes * 10) / (1024 * 1024)) / 10).toFixed(1)} MiB`;
        const largest = [...entries]
            .sort((a, b) => b.data.length - a.data.length)
            .slice(0, 3)
            .map(({ name, data }) => `${name} (${mib(data.length)})`);
        throw new Error(
            `The cart file would take ${mib(file.length)}; the most is 4 MiB. ` +
                `Its largest files, unpacked: ${largest.join(", ")}.`,
        );
    }
    return file;
}

/**
 * A file name for a cart file from the cart's title: "My Game!" gives
 * "my-game.dithr"; a title with no letters or digits gives "cart.dithr". With
 * source it is "my-game-source.dithr", so neither export replaces the other. A
 * cart in a picture has ".png" after that, so that other programs show it.
 *
 * @param {unknown} title
 * @param {{ source?: boolean, png?: boolean }} [options]
 * @returns {string}
 */
function cartFileName(title, { source = false, png = false } = {}) {
    const slug = String(typeof title === "string" ? title : "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 64)
        .replace(/-+$/, "");
    return `${slug || "cart"}${source ? "-source" : ""}.dithr${png ? ".png" : ""}`;
}

module.exports = {
    isDeviceName,
    CART_FORMAT,
    METHOD_DEFLATE,
    METHOD_STORE,
    MAX_PACKED_BYTES,
    cartFileList,
    cartFileName,
    isExcluded,
    nameProblem,
    packCartFile,
    writeCartFile,
    writeZip,
};
