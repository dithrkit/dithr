"use strict";

// Convert a text-format PICO-8 cartridge (.p8) into the files a dithr project
// keeps: sprites.hex, flags.hex, map.json, sfx.json and music.json, plus the
// Lua code as text. Pure functions: nothing here touches the disk.
//
// A .p8 file is a header followed by sections, each opened by a line such as
// `__gfx__`. Everything is hex text, so reading is defensive: a short section
// reads as zeros, a bad digit reads as 0, and anything unknown is skipped.

/** Largest .p8 file read (a real cartridge is well under 200 KiB). */
const MAX_P8_BYTES = 2 * 1024 * 1024;

const SECTION_NAMES = new Set([
    "lua",
    "gfx",
    "label",
    "gff",
    "map",
    "sfx",
    "music",
    "meta:title",
    "meta",
]);

const SHEET_SIZE = 128;
const SPRITE_FLAG_COUNT = 1024; // the flags file holds one byte per sprite of the default build
const FLAGS_A_LINE = 16; // on each line of it, as the editor saves it
const MAP_WIDTH = 128;
const MAP_HEIGHT = 64;
const SFX_SLOTS = 64;
const NOTES = 32;
const PATTERNS = 64;
const MAX_SPEED = 32; // dithr's slowest sfx speed

/** PICO-8 pitch 33 is A at 440 Hz; dithr's is 58. */
const PITCH_OFFSET = 25;

class P8Error extends Error {}

/**
 * Split a .p8 file into its sections' lines. The first line must be the
 * PICO-8 header. Only a known section name opens a section inside the Lua
 * code, which may hold any other text; elsewhere an unknown `__name__` line
 * opens a section that is skipped.
 *
 * @param {string} text
 * @returns {Map<string, string[]>}
 */
function splitSections(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    if (!/^pico-8 cartridge/i.test(lines[0] ?? "")) {
        throw new P8Error('it is not a PICO-8 text cartridge (no "pico-8 cartridge" header)');
    }
    const sections = new Map();
    let current = null;
    for (const line of lines.slice(1)) {
        const marker = /^__([a-z0-9_:]+)__$/.exec(line);
        if (marker && (SECTION_NAMES.has(marker[1]) || current !== "lua")) {
            // The first of a section's name wins, as in PICO-8's loader
            current = sections.has(marker[1]) ? null : marker[1];
            if (current !== null) sections.set(current, []);
            continue;
        }
        if (current !== null) sections.get(current).push(line);
    }
    // Blank lines at the end of a section separate it from the next
    for (const [name, body] of sections) {
        if (name === "lua") continue;
        while (body.length > 0 && body[body.length - 1].trim() === "") body.pop();
    }
    return sections;
}

/** Collects what is wrong with the input, one message each, in order. */
class Notes {
    constructor() {
        this.warnings = [];
        this.badDigits = new Set();
    }

    warn(message) {
        this.warnings.push(message);
    }

    /** Value of one hex digit; a bad one is 0 and is reported once per section. */
    digit(char, section) {
        const value = parseInt(char, 16);
        if (Number.isNaN(value)) {
            if (!this.badDigits.has(section)) {
                this.badDigits.add(section);
                this.warn(`__${section}__ has characters that are not hex digits; read as 0`);
            }
            return 0;
        }
        return value;
    }

    /** Value of `count` hex digits of `line` from `at`; digits past the end are 0. */
    hex(line, at, count, section) {
        let value = 0;
        for (let n = 0; n < count; n++) {
            const char = line[at + n];
            value = value * 16 + (char === undefined ? 0 : this.digit(char, section));
        }
        return value;
    }
}

const hex2 = (value) => value.toString(16).padStart(2, "0");

/** Bytes as the editor writes a .hex file: two digits each, `cols` of them on a line. */
function hexLines(bytes, cols) {
    const lines = [];
    for (let at = 0; at < bytes.length; at += cols) {
        lines.push(`${Array.from(bytes.slice(at, at + cols), hex2).join("")}\n`);
    }
    return lines.join("");
}

/** The 128x128 sheet as one nibble per pixel. */
function readGfx(lines, notes) {
    const pixels = new Uint8Array(SHEET_SIZE * SHEET_SIZE);
    if (lines.length > SHEET_SIZE) {
        notes.warn(`__gfx__ has ${lines.length} rows; only the first ${SHEET_SIZE} are used`);
    }
    for (let y = 0; y < Math.min(lines.length, SHEET_SIZE); y++) {
        const line = lines[y].trim();
        if (line.length > SHEET_SIZE) {
            notes.warn(`__gfx__ row ${y} is longer than ${SHEET_SIZE} pixels; the rest is ignored`);
        }
        for (let x = 0; x < Math.min(line.length, SHEET_SIZE); x++) {
            pixels[y * SHEET_SIZE + x] = notes.digit(line[x], "gfx");
        }
    }
    return pixels;
}

/** One byte per sprite, for the 256 sprites of a PICO-8 sheet. */
function readGff(lines, notes) {
    const flags = new Uint8Array(256);
    const joined = lines.map((line) => line.trim()).join("");
    if (joined.length > 512) notes.warn("__gff__ holds more than 256 flags; the rest is ignored");
    for (let n = 0; n < 256; n++) flags[n] = notes.hex(joined, n * 2, 2, "gff");
    return flags;
}

/**
 * The 128x64 map. Rows 0-31 are __map__; rows 32-63 are the lower half of the
 * sprite sheet, as in PICO-8, which keeps both in the same memory.
 */
function readMap(lines, pixels, notes) {
    const bytes = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
    if (lines.length > 32) {
        notes.warn(`__map__ has ${lines.length} rows; only the first 32 are used`);
    }
    for (let y = 0; y < Math.min(lines.length, 32); y++) {
        const line = lines[y].trim();
        for (let x = 0; x < MAP_WIDTH; x++)
            bytes[y * MAP_WIDTH + x] = notes.hex(line, x * 2, 2, "map");
    }
    // Memory 0x1000 on: byte k is the pixels (2k, 2k+1) from sheet row 64, low nibble first
    for (let k = 0; k < MAP_WIDTH * 32; k++) {
        bytes[32 * MAP_WIDTH + k] =
            pixels[64 * SHEET_SIZE + 2 * k] | (pixels[64 * SHEET_SIZE + 2 * k + 1] << 4);
    }
    return bytes;
}

/**
 * The first builtin waveform an instrument (a sound effect) plays, standing in
 * for the custom instrument a note asked for.
 */
function instrumentWave(instrument) {
    if (instrument) {
        for (const note of instrument.notes) {
            if (note.volume > 0 && note.wave < 8) return note.wave;
        }
    }
    return 0;
}

/** The 64 sfx lines: [mode, speed, loop start, loop end] and 32 notes of 5 digits. */
function readSfx(lines, notes) {
    const sfx = [];
    if (lines.length > SFX_SLOTS) {
        notes.warn(`__sfx__ has ${lines.length} lines; only the first ${SFX_SLOTS} are used`);
    }
    for (let id = 0; id < SFX_SLOTS; id++) {
        const line = (lines[id] ?? "").trim();
        if (line.length > 0 && line.length < 8 + NOTES * 5) {
            notes.warn(`sfx ${id}: the line is short; missing notes are silent`);
        }
        const entry = {
            mode: notes.hex(line, 0, 2, "sfx"),
            // A slot with no line is an empty one, which the editor times at 16
            speed: line === "" ? 16 : notes.hex(line, 2, 2, "sfx"),
            loopStart: notes.hex(line, 4, 2, "sfx"),
            loopEnd: notes.hex(line, 6, 2, "sfx"),
            notes: [],
        };
        for (let n = 0; n < NOTES; n++) {
            const at = 8 + n * 5;
            entry.notes.push({
                pitch: notes.hex(line, at, 2, "sfx"),
                wave: notes.hex(line, at + 2, 1, "sfx"),
                volume: notes.hex(line, at + 3, 1, "sfx"),
                effect: notes.hex(line, at + 4, 1, "sfx"),
            });
        }
        sfx.push(entry);
    }
    return sfx;
}

/**
 * A PICO-8 sfx as the editor's sfx.json entry, or null when it holds nothing.
 * Every field is within what src/synth_json.c accepts, which rejects the whole
 * file for one bad note.
 */
function convertSfx(id, src, sfxList, notes) {
    let custom = 0;
    let clamped = false;
    const out = [];
    let sounds = false;
    // PICO-8's "length mode": a loop end of 0 with a loop start N makes the sound N notes long
    const length = src.loopEnd === 0 && src.loopStart > 0 ? Math.min(src.loopStart, NOTES) : NOTES;
    for (let n = 0; n < NOTES; n++) {
        const note = src.notes[n];
        if (note.volume === 0 || n >= length) {
            out.push([0, 0, 0, 0]);
            continue;
        }
        sounds = true;
        let wave = note.wave;
        if (wave >= 8) {
            custom++;
            wave = instrumentWave(sfxList[wave - 8]);
        }
        if (note.volume > 7 || note.effect > 7) clamped = true;
        out.push([
            Math.min(note.pitch, 63) + PITCH_OFFSET,
            wave,
            Math.min(note.volume, 7),
            Math.min(note.effect, 7),
        ]);
    }
    if (custom > 0) {
        notes.warn(
            `sfx ${id}: custom instrument in ${custom} note${custom === 1 ? "" : "s"}, ` +
                "which dithr does not have; the instrument's first waveform is used",
        );
    }
    if (clamped) notes.warn(`sfx ${id}: a volume or effect above 7 is set to 7`);
    if (src.mode & ~1) {
        notes.warn(
            `sfx ${id}: PICO-8's per-sound filter settings (noiz, buzz, detune, reverb, ` +
                "dampen) are not converted",
        );
    }
    let speed = src.speed;
    if (speed === 0) speed = 1;
    if (speed > MAX_SPEED) {
        notes.warn(
            `sfx ${id}: speed ${speed} is above dithr's slowest, ${MAX_SPEED}; set to ${MAX_SPEED}`,
        );
        speed = MAX_SPEED;
    }
    if (length < NOTES) {
        notes.warn(
            `sfx ${id}: it is ${length} notes long (loop end 0, loop start ${length}); the ` +
                `later notes are rests, but dithr's music times it over all ${NOTES} notes`,
        );
    }
    // PICO-8 loops notes [start, end) and not at all unless end > start; dithr loops [ls, le]
    let loopStart = 0;
    let loopEnd = 0;
    if (src.loopEnd > src.loopStart) {
        loopStart = Math.min(src.loopStart, NOTES - 1);
        loopEnd = Math.min(src.loopEnd, NOTES) - 1;
        if (loopEnd === 0) {
            notes.warn(`sfx ${id}: a loop of the first note alone can't be expressed; no loop`);
        }
    }
    // The editor leaves out an empty slot of the default speed; any other speed times music
    if (!sounds && loopEnd === 0 && src.speed === 16) return null;
    return { i: id, n: out, s: speed, ls: loopStart, le: loopEnd };
}

/** The 64 music lines: `ff aabbccdd`; a channel byte with bit 6 set is off. */
function convertMusic(lines, notes) {
    const out = [];
    const picoFlags = [];
    if (lines.length > PATTERNS) {
        notes.warn(`__music__ has ${lines.length} lines; only the first ${PATTERNS} are used`);
    }
    for (let id = 0; id < Math.min(lines.length, PATTERNS); id++) {
        const line = lines[id].trim();
        const flags = notes.hex(line, 0, 2, "music");
        const channels = [];
        for (let c = 0; c < 4; c++) {
            const value = notes.hex(line.slice(3), c * 2, 2, "music");
            channels.push(value & 0x40 ? -1 : value & 0x3f);
        }
        // PICO-8 flags: 1 loop start, 2 loop back, 4 stop. dithr holds one of them
        let f = 0;
        if (flags & 4) f = 3;
        else if (flags & 2) f = 2;
        else if (flags & 1) f = 1;
        picoFlags[id] = flags;
        if (flags & 4 && flags & 3) {
            notes.warn(`music ${id}: stop is combined with a loop flag; only stop is kept`);
        }
        if (flags & ~7) notes.warn(`music ${id}: unknown flag bits are ignored`);
        if (f === 0 && channels.every((ch) => ch < 0)) continue;
        out.push({ i: id, ch: channels, f });
    }
    checkMusic(out, picoFlags, notes);
    return out;
}

/** Where dithr's loop back goes: the nearest pattern above with a loop start, else 0. */
function dithrLoopTarget(out, id) {
    for (let idx = id - 1; idx >= 0; idx--) {
        if (out.some((pat) => pat.i === idx && pat.f === 1)) return idx;
    }
    return 0;
}

/** Warn where dithr plays a converted pattern differently from PICO-8. */
function checkMusic(out, picoFlags, notes) {
    for (const pat of out) {
        const flags = picoFlags[pat.i];
        if (flags & 1 && flags & 4) {
            notes.warn(
                `music ${pat.i}: loop start with stop; dithr keeps the stop, so this pattern is ` +
                    "not a loop start and the music ends after it",
            );
        }
        if (pat.f !== 2) continue;
        // PICO-8 jumps to the nearest loop start at or above the pattern, else 0
        let target = 0;
        for (let idx = pat.i; idx >= 0; idx--) {
            if (picoFlags[idx] & 1) {
                target = idx;
                break;
            }
        }
        const actual = dithrLoopTarget(out, pat.i);
        if (target === actual) continue;
        notes.warn(
            target === pat.i
                ? `music ${pat.i}: loops on itself in PICO-8; in dithr it loops back to pattern ${actual}`
                : `music ${pat.i}: loops back to pattern ${target} in PICO-8; in dithr it loops ` +
                      `back to pattern ${actual}`,
        );
    }
}

/** Warn where a pattern's timing differs: dithr lasts speed / 4 seconds of its slowest sfx. */
function checkTiming(music, sfx, notes) {
    const byId = new Map(sfx.map((entry) => [entry.i, entry]));
    for (const pat of music) {
        const used = pat.ch.filter((ch) => ch >= 0).map((ch) => byId.get(ch));
        const speeds = new Set(used.map((entry) => entry?.s ?? 16));
        if (speeds.size > 1) {
            notes.warn(
                `music ${pat.i}: its channels have different speeds (${[...speeds].sort((a, b) => a - b).join(", ")}); ` +
                    "dithr times the pattern by the slowest",
            );
        }
        if (used.some((entry) => entry && entry.le > 0)) {
            notes.warn(
                `music ${pat.i}: a channel's sound loops; dithr times the pattern by its ` +
                    "slowest channel's speed, as if nothing looped",
            );
        }
    }
}

/**
 * Convert the text of a .p8 file.
 *
 * @param {string} text
 * @returns {{ files: Record<string, string>, lua: string, warnings: string[], summary: string[] }}
 *   `files` maps a project path to its contents, in the editor's exact formats
 * @throws {P8Error} When the text is not a PICO-8 cartridge
 */
function convertP8(text) {
    const sections = splitSections(text);
    const notes = new Notes();
    const missing = ["gfx", "gff", "map", "sfx", "music", "lua"].filter(
        (name) => !sections.has(name),
    );
    if (missing.length > 0) {
        notes.warn(`no ${missing.map((name) => `__${name}__`).join(", ")} section: defaults used`);
    }

    const pixels = readGfx(sections.get("gfx") ?? [], notes);
    const flags = readGff(sections.get("gff") ?? [], notes);
    const mapBytes = readMap(sections.get("map") ?? [], pixels, notes);
    const sfxSrc = readSfx(sections.get("sfx") ?? [], notes);

    const sheet = hexLines(pixels, SHEET_SIZE);
    const flagText = hexLines(
        Array.from({ length: SPRITE_FLAG_COUNT }, (_, n) => flags[n] ?? 0),
        FLAGS_A_LINE,
    );

    // The editor's tile numbers are sprite + 1, with 0 for an empty cell. PICO-8 never draws
    // sprite 0 from the map, so its cell 0 is the empty cell.
    const data = Array.from(mapBytes, (tile) => (tile === 0 ? 0 : tile + 1));
    const map = {
        name: "map",
        width: MAP_WIDTH,
        height: MAP_HEIGHT,
        tileW: 8,
        tileH: 8,
        layers: [{ name: "Base", type: "tilelayer", data, width: MAP_WIDTH, height: MAP_HEIGHT }],
    };

    const sfx = [];
    for (let id = 0; id < SFX_SLOTS; id++) {
        const entry = convertSfx(id, sfxSrc[id], sfxSrc, notes);
        if (entry) sfx.push(entry);
    }
    const music = convertMusic(sections.get("music") ?? [], notes);
    checkTiming(music, sfx, notes);

    const lua = (sections.get("lua") ?? []).join("\n").trimEnd();
    const sprites = Array.from({ length: 256 }, (_, n) => n).filter((n) => {
        const x = (n % 16) * 8;
        const y = Math.floor(n / 16) * 8;
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                if (pixels[(y + row) * SHEET_SIZE + x + col] !== 0) return true;
            }
        }
        return false;
    }).length;

    return {
        files: {
            "sprites.hex": sheet,
            "flags.hex": flagText,
            "map.json": JSON.stringify(map),
            "sfx.json": JSON.stringify(sfx),
            "music.json": JSON.stringify(music),
        },
        lua,
        warnings: notes.warnings,
        summary: [
            `${sprites} of 256 sprites drawn`,
            `${flags.filter((flag) => flag !== 0).length} sprites with flags`,
            `map ${MAP_WIDTH}x${MAP_HEIGHT}, ${mapBytes.filter((tile) => tile !== 0).length} cells filled`,
            `${sfx.length} sound effects`,
            `${music.length} music patterns`,
            `${lua === "" ? 0 : lua.split("\n").length} lines of Lua`,
        ],
    };
}

module.exports = { MAX_P8_BYTES, P8Error, PITCH_OFFSET, convertP8, splitSections };
