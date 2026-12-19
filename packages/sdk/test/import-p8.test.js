"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { MAX_P8_BYTES, P8Error, convertP8 } = require("../lib/p8-import.js");

const DITHRKIT = path.resolve(__dirname, "..", "bin", "dithrkit.js");

const zeros = (count) => "0".repeat(count);
const hex2 = (value) => value.toString(16).padStart(2, "0");
/** Hex digits with a line break after every `digits` of them, as the editor writes a .hex file. */
const inLines = (hex, digits) => hex.replace(new RegExp(`.{${digits}}`, "g"), "$&\n");

/** A cartridge that uses every section, as PICO-8 saves one (LF line ends). */
function fixture() {
    const gfx = [];
    for (let row = 0; row < 128; row++) gfx.push(zeros(128));
    gfx[0] = `0123456789abcdef${zeros(112)}`;
    gfx[8] = `f${zeros(127)}`;
    gfx[64] = `1f2e3d${zeros(122)}`;
    gfx[65] = `${zeros(126)}01`; // the last byte of row 65 is map row 32, column 127
    const gff = [`0102ff${zeros(250)}`, zeros(256)];
    const map = [`0001020304${zeros(246)}`];
    for (let row = 1; row < 32; row++) map.push(zeros(256));
    const sfx = [
        // speed 8, loop notes 2 up to (not including) 6; a note, a rest, a custom instrument
        `00080206${"24351"}${"00000"}${"10a31"}${zeros(145)}`,
        // speed 64, filter bits set
        `02400000${"30670"}${zeros(155)}`,
        // the instrument sfx 2 stands in for: speed 1, one pulse note
        `00010000${"0c470"}${zeros(155)}`,
    ];
    const music = ["01 00014041", "02 00424344", "04 41424344", "05 01424344", "00 41424344"];
    return [
        "pico-8 cartridge // http://www.pico-8.com",
        "version 41",
        "__lua__",
        "x = 1",
        "print(x)",
        "",
        "__gfx__",
        ...gfx,
        "__label__",
        "0000",
        "__gff__",
        ...gff,
        "__map__",
        ...map,
        "__sfx__",
        ...sfx,
        "__music__",
        ...music,
        "__unknown__",
        "ignored",
        "",
    ].join("\n");
}

test("convertP8 converts every section exactly", () => {
    const result = convertP8(fixture());

    // sprites.hex: two digits a pixel, a line for each of the 128 rows of 128
    const pixels = new Uint8Array(128 * 128);
    for (let n = 0; n < 16; n++) pixels[n] = n;
    pixels[8 * 128] = 15;
    pixels.set([1, 15, 2, 14, 3, 13], 64 * 128);
    // "01" at the end of row 65 is pixel 0, then pixel 1
    pixels[65 * 128 + 127] = 1;
    assert.equal(result.files["sprites.hex"], inLines(Array.from(pixels, hex2).join(""), 256));
    assert.equal(result.files["sprites.hex"].split("\n").length, 128 + 1);

    // flags.hex: one byte for each of the 1024 sprites, 16 to a line
    assert.equal(result.files["flags.hex"], inLines(`0102ff${zeros(2048 - 6)}`, 32));

    // map.json: rows 0-31 from __map__, rows 32-63 from the sheet's lower half; tile = sprite + 1
    const map = JSON.parse(result.files["map.json"]);
    assert.deepEqual(Object.keys(map), ["name", "width", "height", "tileW", "tileH", "layers"]);
    assert.deepEqual([map.width, map.height, map.tileW, map.tileH], [128, 64, 8, 8]);
    assert.equal(map.layers.length, 1);
    const layer = map.layers[0];
    assert.deepEqual(Object.keys(layer), ["name", "type", "data", "width", "height"]);
    assert.equal(layer.type, "tilelayer");
    assert.equal(layer.data.length, 128 * 64);
    assert.deepEqual(layer.data.slice(0, 6), [0, 2, 3, 4, 5, 0]);
    assert.deepEqual(layer.data.slice(32 * 128, 32 * 128 + 4), [0xf1 + 1, 0xe2 + 1, 0xd3 + 1, 0]);
    // The last byte of sheet row 65 holds pixels (0, 1): the byte 0x10
    assert.equal(layer.data[33 * 128 - 1], 0x10 + 1);
    assert.equal(result.files["map.json"], JSON.stringify(map));

    // sfx.json: pitch + 25, loop end made inclusive, rests as zeros, custom instrument replaced
    const rest = [0, 0, 0, 0];
    const notes0 = [[61, 3, 5, 1], rest, [41, 4, 3, 1], ...Array(29).fill(rest)];
    const notes1 = [[73, 6, 7, 0], ...Array(31).fill(rest)];
    const notes2 = [[37, 4, 7, 0], ...Array(31).fill(rest)];
    assert.equal(
        result.files["sfx.json"],
        JSON.stringify([
            { i: 0, n: notes0, s: 8, ls: 2, le: 5 },
            { i: 1, n: notes1, s: 32, ls: 0, le: 0 },
            { i: 2, n: notes2, s: 1, ls: 0, le: 0 },
        ]),
    );

    // music.json: channel bytes with bit 6 set are off; flags 4 stop, 2 loop back, 1 loop start
    assert.equal(
        result.files["music.json"],
        JSON.stringify([
            { i: 0, ch: [0, 1, -1, -1], f: 1 },
            { i: 1, ch: [0, -1, -1, -1], f: 2 },
            { i: 2, ch: [-1, -1, -1, -1], f: 3 },
            { i: 3, ch: [1, -1, -1, -1], f: 3 },
        ]),
    );

    assert.equal(result.lua, "x = 1\nprint(x)");
    assert.deepEqual(result.warnings, [
        "sfx 0: custom instrument in 1 note, which dithr does not have; " +
            "the instrument's first waveform is used",
        "sfx 1: PICO-8's per-sound filter settings (noiz, buzz, detune, reverb, " +
            "dampen) are not converted",
        "sfx 1: speed 64 is above dithr's slowest, 32; set to 32",
        "music 3: stop is combined with a loop flag; only stop is kept",
        "music 3: loop start with stop; dithr keeps the stop, so this pattern is not a loop " +
            "start and the music ends after it",
        "music 0: its channels have different speeds (8, 32); dithr times the pattern by the slowest",
        "music 0: a channel's sound loops; dithr times the pattern by its slowest channel's " +
            "speed, as if nothing looped",
        "music 1: a channel's sound loops; dithr times the pattern by its slowest channel's " +
            "speed, as if nothing looped",
    ]);
});

test("convertP8 reads CRLF and CR line ends and a byte order mark the same", () => {
    const lf = convertP8(fixture());
    const crlf = convertP8(fixture().replace(/\n/g, "\r\n"));
    const cr = convertP8(`\uFEFF${fixture().replace(/\n/g, "\r")}`);
    assert.deepEqual(crlf, lf);
    assert.deepEqual(cr, lf);
});

test("convertP8 gives defaults for missing sections", () => {
    const result = convertP8("pico-8 cartridge // http://www.pico-8.com\nversion 41\n");
    assert.equal(result.files["sprites.hex"], inLines(zeros(128 * 128 * 2), 256));
    assert.equal(result.files["flags.hex"], inLines(zeros(2048), 32));
    assert.equal(result.files["sfx.json"], "[]");
    assert.equal(result.files["music.json"], "[]");
    assert.equal(result.lua, "");
    const map = JSON.parse(result.files["map.json"]);
    assert.ok(map.layers[0].data.every((tile) => tile === 0));
    assert.deepEqual(result.warnings, [
        "no __gfx__, __gff__, __map__, __sfx__, __music__, __lua__ section: defaults used",
    ]);
});

test("convertP8 reads short sections as zeros and bad hex digits as 0, with a warning", () => {
    const text = [
        "pico-8 cartridge // http://www.pico-8.com",
        "__gfx__",
        "12zz4",
        "__gff__",
        "01",
        "__sfx__",
        "00080000",
        "",
    ].join("\n");
    const result = convertP8(text);
    assert.equal(result.files["sprites.hex"].slice(0, 12), "010200000400");
    assert.equal(result.files["flags.hex"].slice(0, 4), "0100");
    assert.deepEqual(result.warnings, [
        "no __map__, __music__, __lua__ section: defaults used",
        "__gfx__ has characters that are not hex digits; read as 0",
        "sfx 0: the line is short; missing notes are silent",
    ]);
});

test("convertP8 warns about a short sfx line and ignores sections past the limits", () => {
    const rows = Array(130).fill("1");
    const text = ["pico-8 cartridge", "__gfx__", ...rows, "__sfx__", "0008000000", ""].join("\n");
    const { warnings } = convertP8(text);
    assert.ok(warnings.includes("__gfx__ has 130 rows; only the first 128 are used"));
    assert.ok(warnings.includes("sfx 0: the line is short; missing notes are silent"));
});

test("convertP8 refuses text that is not a cartridge", () => {
    assert.throws(() => convertP8("hello"), P8Error);
    assert.throws(() => convertP8(""), P8Error);
});

test("convertP8 keeps a section name written in Lua code", () => {
    const text = "pico-8 cartridge\n__lua__\nlocal s = 1\n__bogus__\nprint(s)\n__gfx__\n00\n";
    assert.equal(convertP8(text).lua, "local s = 1\n__bogus__\nprint(s)");
});

/** Run `dithrkit import-p8` in a fresh folder. */
function run(t, args, setup) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-p8-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    if (setup) setup(root);
    const result = spawnSync(process.execPath, [DITHRKIT, "import-p8", ...args], {
        cwd: root,
        encoding: "utf-8",
    });
    return { root, ...result };
}

test("import-p8 makes a project the editor and engine can load", (t) => {
    const { root, status, stdout, stderr } = run(t, ["cart.p8"], (dir) =>
        fs.writeFileSync(path.join(dir, "cart.p8"), fixture()),
    );
    assert.equal(status, 0, stderr);
    const project = path.join(root, "cart");
    const result = convertP8(fixture());
    for (const [file, text] of Object.entries(result.files)) {
        assert.equal(fs.readFileSync(path.join(project, file), "utf-8"), text, file);
    }
    assert.equal(
        fs.readFileSync(path.join(project, "src", "pico8.lua.txt"), "utf-8"),
        "-- Lua code from cart.p8, to port to src/main.ts by hand\n\nx = 1\nprint(x)\n",
    );
    const cart = JSON.parse(fs.readFileSync(path.join(project, "cart.json"), "utf-8"));
    assert.equal(cart.title, "cart");
    assert.equal(cart.sprites.sheet, "sprites.hex");
    assert.equal(cart.sprites.flags, "flags.hex");
    assert.equal(cart.sprites.tileW, 8);
    assert.equal(cart.audio.sfx, "sfx.json");
    assert.equal(cart.audio.music, "music.json");
    assert.deepEqual(cart.maps, ["map.json"]);
    assert.equal(cart.code, "dist/main.js");
    // PICO-8's 16 colours
    const palette = fs.readFileSync(path.join(project, "palette.hex"), "utf-8").trim().split("\n");
    assert.equal(palette.length, 16);
    assert.equal(palette[8], "ff004d");
    assert.ok(fs.existsSync(path.join(project, "src", "main.ts")));
    assert.match(fs.readFileSync(path.join(project, ".prettierignore"), "utf-8"), /^map\.json$/m);
    assertEngineRanges(project);
    assert.match(stdout, /Imported cart\.p8 as dithr project "cart"/);
    assert.match(stdout, /8 warnings:/);
    assert.match(stdout, /sfx 1: speed 64/);
});

test("import-p8 names the project from the second argument", (t) => {
    const { root, status, stderr } = run(t, ["cart.p8", "my game"], (dir) =>
        fs.writeFileSync(path.join(dir, "cart.p8"), fixture()),
    );
    assert.equal(status, 0, stderr);
    const cart = JSON.parse(fs.readFileSync(path.join(root, "my_game", "cart.json"), "utf-8"));
    assert.equal(cart.title, "my game");
});

test("import-p8 writes no Lua file for a cartridge without code", (t) => {
    const { root, status, stderr } = run(t, ["a.p8"], (dir) =>
        fs.writeFileSync(path.join(dir, "a.p8"), "pico-8 cartridge\n__gfx__\n00\n"),
    );
    assert.equal(status, 0, stderr);
    assert.deepEqual(fs.readdirSync(path.join(root, "a", "src")), ["main.ts"]);
});

test("import-p8 refuses a .p8.png picture cartridge", (t) => {
    const { root, status, stderr } = run(t, ["game.p8.png"], (dir) =>
        fs.writeFileSync(path.join(dir, "game.p8.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    );
    assert.equal(status, 1);
    assert.match(stderr, /picture cartridge/);
    assert.match(stderr, /save game\.p8/);
    assert.deepEqual(fs.readdirSync(root), ["game.p8.png"]);
});

test("import-p8 refuses a PNG renamed to .p8", (t) => {
    const { root, status, stderr } = run(t, ["game.p8"], (dir) =>
        fs.writeFileSync(path.join(dir, "game.p8"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0])),
    );
    assert.equal(status, 1);
    assert.match(stderr, /PNG picture/);
    assert.deepEqual(fs.readdirSync(root), ["game.p8"]);
});

test("import-p8 refuses other file types and a missing file", (t) => {
    const other = run(t, ["game.txt"], (dir) => fs.writeFileSync(path.join(dir, "game.txt"), "x"));
    assert.equal(other.status, 1);
    assert.match(other.stderr, /not a PICO-8 text cartridge/);
    const missing = run(t, ["nope.p8"]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /No file at/);
});

test("import-p8 refuses a file that is not a cartridge, leaving no folder", (t) => {
    const { root, status, stderr } = run(t, ["game.p8"], (dir) =>
        fs.writeFileSync(path.join(dir, "game.p8"), "just some text\n"),
    );
    assert.equal(status, 1);
    assert.match(stderr, /Cannot import game\.p8: it is not a PICO-8 text cartridge/);
    assert.deepEqual(fs.readdirSync(root), ["game.p8"]);
});

test("import-p8 refuses an oversized file", (t) => {
    const { root, status, stderr } = run(t, ["big.p8"], (dir) => {
        const text = `pico-8 cartridge\n__lua__\n${"x".repeat(MAX_P8_BYTES)}\n`;
        fs.writeFileSync(path.join(dir, "big.p8"), text);
    });
    assert.equal(status, 1);
    assert.match(stderr, /larger than 2 MiB/);
    assert.deepEqual(fs.readdirSync(root), ["big.p8"]);
});

test("import-p8 refuses a project folder that exists, and leaves it alone", (t) => {
    const { root, status, stderr } = run(t, ["game.p8"], (dir) => {
        fs.writeFileSync(path.join(dir, "game.p8"), fixture());
        fs.mkdirSync(path.join(dir, "game"));
        fs.writeFileSync(path.join(dir, "game", "keep.txt"), "mine");
    });
    assert.equal(status, 1);
    assert.match(stderr, /Directory already exists/);
    assert.deepEqual(fs.readdirSync(path.join(root, "game")), ["keep.txt"]);
});

test("import-p8 --help and usage errors", (t) => {
    const help = run(t, ["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Usage: dithrkit import-p8 <game\.p8> \[name\]/);
    const none = run(t, []);
    assert.equal(none.status, 1);
    const bad = run(t, ["--nope"]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Unknown option: --nope/);
});

/** The limits src/synth_json.c and src/map_json.c enforce, which reject a whole file. */
function assertEngineRanges(project) {
    const read = (file) => fs.readFileSync(path.join(project, file), "utf-8");
    assert.match(read("sprites.hex"), /^([0-9a-f]{256}\n){128}$/);
    assert.match(read("flags.hex"), /^([0-9a-f]{32}\n){64}$/);
    for (const entry of JSON.parse(read("sfx.json"))) {
        assert.ok(entry.i >= 0 && entry.i <= 63);
        assert.ok(entry.s >= 1 && entry.s <= 32);
        assert.ok(entry.ls >= 0 && entry.ls <= 31);
        assert.ok(entry.le >= 0 && entry.le <= 31);
        assert.equal(entry.n.length, 32);
        for (const [pitch, wave, volume, effect] of entry.n) {
            assert.ok(pitch >= 0 && pitch <= 96);
            assert.ok(wave >= 0 && wave <= 7);
            assert.ok(volume >= 0 && volume <= 7);
            assert.ok(effect >= 0 && effect <= 7);
        }
    }
    for (const entry of JSON.parse(read("music.json"))) {
        assert.ok(entry.i >= 0 && entry.i <= 63);
        assert.ok(entry.f >= 0 && entry.f <= 3);
        assert.equal(entry.ch.length, 4);
        for (const sfx of entry.ch) assert.ok(sfx >= -1 && sfx <= 63);
    }
    const map = JSON.parse(read("map.json"));
    assert.ok(map.width >= 1 && map.width <= 4096 && map.height >= 1 && map.height <= 4096);
    assert.ok(map.layers.length <= 8);
    for (const layer of map.layers) {
        assert.equal(layer.data.length, map.width * map.height);
        assert.ok(layer.data.every((tile) => Number.isInteger(tile)));
    }
}

/** A cartridge from a sfx section and a music section, each a list of lines. */
function cart(sfx, music = []) {
    return ["pico-8 cartridge", "__sfx__", ...sfx, "__music__", ...music, ""].join("\n");
}

/** One sfx line: speed, loop start and end, and notes as 5-digit strings; the rest are rests. */
function sfxLine(speed, loopStart, loopEnd, notes = []) {
    const head = [0, speed, loopStart, loopEnd].map(hex2).join("");
    return head + notes.join("") + zeros(5 * (32 - notes.length));
}

test("convertP8 does not take quadratic time on a long run of whitespace", () => {
    const text = `pico-8 cartridge\n__lua__\n${" ".repeat(1024 * 1024)}x${" ".repeat(1024 * 1024)}\n`;
    const start = Date.now();
    const result = convertP8(text);
    assert.ok(Date.now() - start < 2000);
    assert.equal(result.lua, `${" ".repeat(1024 * 1024)}x`);
});

test("convertP8 warns that a pattern flagged loop start and loop back loops on itself", () => {
    // Patterns 0 and 1 play sfx 0; pattern 2 is both start and back (flags 3)
    const sfx = [sfxLine(16, 0, 0, ["24351"])];
    const music = ["00 00414243", "00 00414243", "03 00414243"];
    const result = convertP8(cart(sfx, music));
    assert.equal(
        result.files["music.json"],
        '[{"i":0,"ch":[0,-1,-1,-1],"f":0},{"i":1,"ch":[0,-1,-1,-1],"f":0},' +
            '{"i":2,"ch":[0,-1,-1,-1],"f":2}]',
    );
    assert.deepEqual(result.warnings, [
        "no __gfx__, __gff__, __map__, __lua__ section: defaults used",
        "music 2: loops on itself in PICO-8; in dithr it loops back to pattern 0",
    ]);
});

test("convertP8 names the pattern dithr loops back to when a loop start is above", () => {
    // Loop start at 1; pattern 3 has start and back, so dithr jumps to the start at 1, not 3
    const sfx = [sfxLine(16, 0, 0, ["24351"])];
    const music = ["00 00414243", "01 00414243", "00 00414243", "03 00414243"];
    const { warnings } = convertP8(cart(sfx, music));
    assert.ok(
        warnings.includes(
            "music 3: loops on itself in PICO-8; in dithr it loops back to pattern 1",
        ),
    );
});

test("convertP8 warns that loop start with stop loses the loop start", () => {
    const sfx = [sfxLine(16, 0, 0, ["24351"])];
    // Pattern 0 is a loop start, 1 is start+stop (5), 2 loops back: to 1 in PICO-8
    const music = ["01 00414243", "05 00414243", "02 00414243"];
    const result = convertP8(cart(sfx, music));
    assert.equal(
        result.files["music.json"],
        '[{"i":0,"ch":[0,-1,-1,-1],"f":1},{"i":1,"ch":[0,-1,-1,-1],"f":3},' +
            '{"i":2,"ch":[0,-1,-1,-1],"f":2}]',
    );
    assert.deepEqual(result.warnings.slice(1), [
        "music 1: stop is combined with a loop flag; only stop is kept",
        "music 1: loop start with stop; dithr keeps the stop, so this pattern is not a loop " +
            "start and the music ends after it",
        "music 2: loops back to pattern 1 in PICO-8; in dithr it loops back to pattern 0",
    ]);
});

test("convertP8 sets a volume or effect digit above 7 to 7, with one warning for the sound", () => {
    // Notes: volume 9, effect 8; volume f; a normal one
    const sfx = [sfxLine(16, 0, 0, ["0c398", "0c3f0", "0c351"])];
    const result = convertP8(cart(sfx));
    const entry = JSON.parse(result.files["sfx.json"])[0];
    assert.deepEqual(entry.n.slice(0, 3), [
        [37, 3, 7, 7],
        [37, 3, 7, 0],
        [37, 3, 5, 1],
    ]);
    assert.deepEqual(
        result.warnings.filter((warning) => warning.startsWith("sfx 0")),
        ["sfx 0: a volume or effect above 7 is set to 7"],
    );
});

test("convertP8 keeps pitch within 96", () => {
    const sfx = [sfxLine(16, 0, 0, ["ff371"])];
    const entry = JSON.parse(convertP8(cart(sfx)).files["sfx.json"])[0];
    assert.equal(entry.n[0][0], 88);
});

test("convertP8 warns about a loop of the first note alone", () => {
    const sfx = [sfxLine(16, 0, 1, ["24351", "26351"])];
    const result = convertP8(cart(sfx));
    const entry = JSON.parse(result.files["sfx.json"])[0];
    assert.deepEqual([entry.ls, entry.le], [0, 0]);
    assert.ok(
        result.warnings.includes(
            "sfx 0: a loop of the first note alone can't be expressed; no loop",
        ),
    );
});

test("convertP8 makes the notes after a length-mode sound's end rests, with a warning", () => {
    // Loop end 0 with loop start 2: the sound is 2 notes long
    const sfx = [sfxLine(8, 2, 0, ["24351", "26351", "28351", "2a351"])];
    const result = convertP8(cart(sfx));
    const entry = JSON.parse(result.files["sfx.json"])[0];
    assert.deepEqual(entry.n.slice(0, 4), [
        [61, 3, 5, 1],
        [63, 3, 5, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ]);
    assert.deepEqual([entry.s, entry.ls, entry.le], [8, 0, 0]);
    assert.ok(
        result.warnings.includes(
            "sfx 0: it is 2 notes long (loop end 0, loop start 2); the later notes are rests, " +
                "but dithr's music times it over all 32 notes",
        ),
    );
});

test("convertP8 warns when a pattern's channels differ in speed or loop", () => {
    const sfx = [sfxLine(8, 0, 0, ["24351"]), sfxLine(16, 0, 4, ["24351"])];
    const music = ["00 00014041", "00 00004041"];
    const { warnings } = convertP8(cart(sfx, music));
    assert.ok(
        warnings.includes(
            "music 0: its channels have different speeds (8, 16); dithr times the pattern by the slowest",
        ),
    );
    assert.ok(warnings.some((warning) => warning.startsWith("music 0: a channel's sound loops")));
    assert.ok(!warnings.some((warning) => warning.startsWith("music 1")));
});

test("convertP8 keeps a silent sound of a speed other than 16, and drops one of 16", () => {
    // Slot 0: silent speed 16 (dropped); slot 1: silent speed 4; slot 2: silent, looped
    const sfx = [sfxLine(16, 0, 0), sfxLine(4, 0, 0), sfxLine(16, 0, 3)];
    const entries = JSON.parse(convertP8(cart(sfx)).files["sfx.json"]);
    assert.deepEqual(
        entries.map((entry) => [entry.i, entry.s, entry.ls, entry.le]),
        [
            [1, 4, 0, 0],
            [2, 16, 0, 2],
        ],
    );
    assert.ok(entries[0].n.every((note) => note.every((value) => value === 0)));
});
