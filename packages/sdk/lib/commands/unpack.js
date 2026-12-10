#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { CART_FORMAT } = require("../cart-files.js");
const { isExcluded } = require("../cart-writer.js");
const { CartFileError, MAX_CART_FILE_BYTES, readCartFile } = require("../cart-reader.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit unpack <game.dithr> [folder]");
    console.log("");
    console.log("Make a project folder from an open cart file, to open in the editor.");
    console.log("The folder must be new or empty (default: the file's name, here).");
    console.log("");
    console.log("Options:");
    console.log("  --help, -h    Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);
const positional = args.filter((arg) => !arg.startsWith("-"));
const unknown = args.find((arg) => arg.startsWith("-"));
if (unknown) {
    console.error(`Unknown option: ${unknown}`);
    usage();
}
if (positional.length < 1 || positional.length > 2) usage();

const cartFile = path.resolve(positional[0]);
const outDir = path.resolve(positional[1] ?? path.basename(cartFile, path.extname(cartFile)));

function stop(message) {
    console.error(message);
    process.exit(1);
}

let stat;
try {
    stat = fs.statSync(cartFile);
} catch {
    stop(`No cart file at ${cartFile}`);
}
if (stat.isDirectory()) stop(`${cartFile} is a folder already; open it with dithrkit dev.`);
if (!stat.isFile() || stat.size > MAX_CART_FILE_BYTES) {
    stop(`${cartFile} is not a cart file the player could run.`);
}

let entries;
try {
    entries = readCartFile(fs.readFileSync(cartFile));
} catch (error) {
    if (error instanceof CartFileError) stop(`Cannot unpack ${cartFile}: ${error.message}`);
    throw error;
}

const cartEntry = entries.find((entry) => entry.name === "cart.json" && !entry.isDir);
if (!cartEntry) stop(`Cannot unpack ${cartFile}: it has no cart.json.`);
let cart;
try {
    cart = JSON.parse(cartEntry.data.toString("utf-8"));
} catch {
    stop(`Cannot unpack ${cartFile}: its cart.json can't be read.`);
}
if (cart === null || typeof cart !== "object" || Array.isArray(cart)) {
    stop(`Cannot unpack ${cartFile}: its cart.json can't be read.`);
}
// As the engine reads it: any true-ish value seals the cart
if (cart.sealed) {
    stop(`Cannot unpack ${cartFile}: it is sealed. Its author left out the source; it only plays.`);
}
const format = cart.cartFormat ?? 0;
if (!Number.isInteger(format) || format < 0 || format > CART_FORMAT) {
    stop(`Cannot unpack ${cartFile}: it needs a newer dithrkit (cartFormat ${format}).`);
}

// A cart file never holds dot files, node_modules/ or build/ (the SDK's own
// exports leave them out), so a cart that does is refused, not trimmed
for (const entry of entries) {
    // Folded to lower case: on many systems Node_Modules/ is node_modules/
    if (isExcluded(entry.name.replace(/\/$/, "").toLowerCase())) {
        stop(
            `Cannot unpack ${cartFile}: it holds ${JSON.stringify(entry.name)}, ` +
                "which a cart file never does (dot files, node_modules/ and build/).",
        );
    }
}

let outStat = null;
try {
    outStat = fs.lstatSync(outDir);
} catch {
    // Does not exist yet: fine
}
if (outStat) {
    if (outStat.isSymbolicLink()) stop(`${outDir} is a link. Give a new or empty folder.`);
    if (!outStat.isDirectory() || fs.readdirSync(outDir).length > 0) {
        stop(`${outDir} is not empty. Give a new or empty folder.`);
    }
}

// Every name was checked against the engine's rules; check again that each
// lands inside the folder before writing anything
const targets = entries.map((entry) => {
    const target = path.join(outDir, ...entry.name.split("/"));
    const rel = path.relative(outDir, target);
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
        stop(
            `Cannot unpack ${cartFile}: ${JSON.stringify(entry.name)} would land outside ${outDir}.`,
        );
    }
    return { entry, target };
});

fs.mkdirSync(outDir, { recursive: true });
for (const { entry, target } of targets) {
    if (entry.isDir) {
        fs.mkdirSync(target, { recursive: true });
    } else {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        // "wx": never through anything already there, such as a link
        fs.writeFileSync(target, entry.data, { flag: "wx" });
    }
}
// The editor keeps its own state for the project here
fs.mkdirSync(path.join(outDir, ".dithr"), { recursive: true });

const shown = path.relative(process.cwd(), outDir) || ".";
console.log(`Unpacked ${entries.filter((e) => !e.isDir).length} files into ${shown}/`);
console.log("");
console.log("Before installing anything, read package.json: an install can run its scripts.");
console.log("Then:");
console.log(`  cd ${shown.includes(" ") ? JSON.stringify(shown) : shown}`);
console.log("  npm install");
console.log("  npx dithrkit dev");
