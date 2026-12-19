"use strict";

const zlib = require("node:zlib");

/**
 * A zip of stored entries with knobs for the hostile archives a reader
 * refuses, as tests/test_zip_writer.h writes them for the engine's tests.
 * Unlike writeZip, it checks no names, so a test can hold any entry. An entry's
 * `packed` is what the file holds for it in place of `data`.
 */
function rawZip(entries) {
    const locals = [];
    const offsets = [];
    let offset = 0;
    for (const entry of entries) {
        const name = Buffer.isBuffer(entry.name) ? entry.name : Buffer.from(entry.name, "utf-8");
        const data = entry.data ?? Buffer.alloc(0);
        const packed = entry.packed ?? data;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(10, 4);
        local.writeUInt16LE(entry.flags ?? 0, 6);
        local.writeUInt16LE(entry.method ?? 0, 8);
        local.writeUInt32LE(zlib.crc32(data), 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(name.length, 26);
        offsets.push(offset);
        locals.push(local, name, packed);
        offset += 30 + name.length + packed.length;
    }
    const centrals = [];
    entries.forEach((entry, idx) => {
        const name = Buffer.isBuffer(entry.name) ? entry.name : Buffer.from(entry.name, "utf-8");
        const data = entry.data ?? Buffer.alloc(0);
        const packed = entry.packed ?? data;
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(entry.madeBy ?? 0, 4);
        central.writeUInt16LE(10, 6);
        central.writeUInt16LE(entry.flags ?? 0, 8);
        central.writeUInt16LE(entry.method ?? 0, 10);
        central.writeUInt32LE((zlib.crc32(data) ^ (entry.badCrc ? 1 : 0)) >>> 0, 16);
        central.writeUInt32LE(entry.csize ?? packed.length, 20);
        central.writeUInt32LE(entry.usize ?? data.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt16LE(entry.disk ?? 0, 34);
        central.writeUInt32LE(entry.attrs ?? 0, 38);
        const local = entry.localOf !== undefined ? offsets[entry.localOf] : offsets[idx];
        central.writeUInt32LE(entry.local ?? local, 42);
        centrals.push(central, name);
    });
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

/** An entry deflated by zlib, with the method that says so */
function deflated(name, data, options = { level: 9 }) {
    return { name, data, packed: zlib.deflateRawSync(data, options), method: 8 };
}

module.exports = { deflated, rawZip };
