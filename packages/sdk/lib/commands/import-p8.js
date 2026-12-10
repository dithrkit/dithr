#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { formatJson } = require("../json-format.js");
const { MAX_P8_BYTES, P8Error, convertP8 } = require("../p8-import.js");
const { writeFileSafe } = require("../safe-path.js");
const { quoteForCd } = require("../shell-quote.js");
const { scaffoldProject } = require("../scaffold.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit import-p8 <game.p8> [name]");
    console.log("");
    console.log("Make a new dithr project from a text-format PICO-8 cartridge: its 16");
    console.log("colours, sprites, flags, map, sound effects and music. The Lua code is");
    console.log("kept as src/pico8.lua.txt, to port to TypeScript by hand.");
    console.log("The project folder must not exist (default name: the file's name).");
    console.log("");
    console.log("Only .p8 files are read, not .p8.png. In PICO-8, save one as .p8 with");
    console.log("  save game.p8");
    console.log("");
    console.log("Options:");
    console.log("  --help, -h    Show help");
    process.exit(exitCode);
}

function stop(message) {
    console.error(message);
    process.exit(1);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);
const unknown = args.find((arg) => arg.startsWith("-"));
if (unknown) {
    console.error(`Unknown option: ${unknown}`);
    usage();
}
if (args.length < 1 || args.length > 2) usage();

const source = path.resolve(args[0]);
const base = path.basename(source);
if (/\.p8\.png$/i.test(base) || /\.png$/i.test(base)) {
    stop(
        `${base} is a PICO-8 picture cartridge, which dithrkit does not read. ` +
            "Open it in PICO-8 and save it as text: save game.p8",
    );
}
if (!/\.p8$/i.test(base)) stop(`${base} is not a PICO-8 text cartridge (.p8).`);

let stat;
try {
    stat = fs.statSync(source);
} catch {
    stop(`No file at ${source}`);
}
if (!stat.isFile()) stop(`${source} is not a file.`);
if (stat.size > MAX_P8_BYTES) {
    stop(
        `${base} is larger than ${MAX_P8_BYTES / 1024 / 1024} MiB, too big for a PICO-8 cartridge.`,
    );
}
const bytes = fs.readFileSync(source);
// A picture cartridge renamed to .p8
if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    stop(`${base} is a PNG picture, not a text cartridge. Save it from PICO-8 as .p8.`);
}

const name = args[1] ?? base.replace(/\.p8$/i, "");
const safeName = name.replace(/[^a-zA-Z0-9_-]/g, "_");
const dir = path.resolve(safeName);
if (fs.existsSync(dir)) stop(`Directory already exists: ${dir}`);

let converted;
try {
    converted = convertP8(bytes.toString("utf-8"));
} catch (error) {
    if (error instanceof P8Error) stop(`Cannot import ${base}: ${error.message}`);
    throw error;
}

scaffoldProject({ dir, name, safeName, template: "blank" });

// The scaffold's palette.hex already holds PICO-8's 16 colours
for (const [file, text] of Object.entries(converted.files)) {
    writeFileSafe(path.join(dir, file), text);
}
if (converted.lua !== "") {
    writeFileSafe(
        path.join(dir, "src", "pico8.lua.txt"),
        `-- Lua code from ${base}, to port to src/main.ts by hand\n\n${converted.lua}\n`,
    );
}
// The editor saves these three as compact JSON, which Prettier would reformat
writeFileSafe(
    path.join(dir, ".prettierignore"),
    ["# Written by the editor as it saves them", "map.json", "music.json", "sfx.json", ""].join(
        "\n",
    ),
);

const cartFile = path.join(dir, "cart.json");
const cart = JSON.parse(fs.readFileSync(cartFile, "utf-8"));
cart.sprites = { ...cart.sprites, sheet: "sprites.hex", flags: "flags.hex" };
cart.audio = { ...cart.audio, sfx: "sfx.json", music: "music.json" };
cart.maps = ["map.json"];
writeFileSafe(cartFile, formatJson(cart));

console.log(`Imported ${base} as dithr project "${name}" in ${dir}/`);
console.log("");
for (const line of converted.summary) console.log(`  ${line}`);
if (converted.warnings.length > 0) {
    console.log("");
    console.log(
        `${converted.warnings.length} warning${converted.warnings.length === 1 ? "" : "s"}:`,
    );
    for (const warning of converted.warnings) console.log(`  - ${warning}`);
}
console.log("");
console.log("Next steps:");
console.log(`  cd ${quoteForCd(safeName)}`);
console.log("  npm install");
console.log("  npm start");
if (converted.lua !== "") console.log("  (then port src/pico8.lua.txt into src/main.ts)");
