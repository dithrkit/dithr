#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { CART_FORMAT, foldName, isExcluded } = require("../cart-files.js");
const { formatJson } = require("../json-format.js");
const { quoteForCd } = require("../shell-quote.js");
const { rewritePackageJson, TEMPLATE_SCRIPTS } = require("../package-rewrite.js");
const { version: SDK_VERSION } = require("../../package.json");
const { CartFileError, cartFileSizeProblem, readCartFile } = require("../cart-reader.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit unpack <game.dithr or game.dithr.png> [folder]");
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
// "game" for game.dithr and for game.dithr.png, the cart in a picture
const ownName = path.basename(cartFile, path.extname(cartFile));
const outDir = path.resolve(positional[1] ?? ownName.replace(/(?<=.)\.dithr[^.]*$/i, ""));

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
if (!stat.isFile()) stop(`${cartFile} is not a cart file the player could run.`);
// Before reading it, as the player does
if (cartFileSizeProblem(stat.size)) {
    stop(`Cannot unpack ${cartFile}: ${cartFileSizeProblem(stat.size)}`);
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
    stop(
        `Cannot unpack ${cartFile}: it was exported without its source, so it only plays. ` +
            "Its author can share one that unpacks with `dithrkit export --cart --source`.",
    );
}
// As the engine reads it: absent is 0, and null is no format
const format = cart.cartFormat === undefined ? 0 : cart.cartFormat;
if (!Number.isInteger(format) || format < 0 || format > CART_FORMAT) {
    stop(`Cannot unpack ${cartFile}: it needs a newer dithrkit (cartFormat ${String(format)}).`);
}

// A cart file never holds dot files, node_modules/ or build/ (the SDK's own
// exports leave them out), so a cart that does is refused, not trimmed
for (const entry of entries) {
    // isExcluded folds the name: on many systems Node_Modules/ is node_modules/
    if (isExcluded(entry.name.replace(/\/$/, ""))) {
        stop(
            `Cannot unpack ${cartFile}: it holds ${JSON.stringify(entry.name)}, ` +
                "which a cart file never does (dot files, node_modules/ and build/).",
        );
    }
}

// Files that make a tool run code the cart brought: the linter and formatter
// load their config from the nearest folder up (Prettier also reads a
// "prettier" key in package.yaml or package.json5), node-gyp builds a binding.gyp,
// and package managers read their workspace and settings files. SDK exports
// never hold them, so a cart that does is refused.
const TOOL_CONFIG =
    /^(?:eslint\.config\.(?:js|mjs|cjs|ts|mts|cts)|prettier\.config\.(?:js|mjs|cjs|ts|mts|cts)|package\.yaml|package\.json5|binding\.gyp|pnpm-workspace\.yaml|bunfig\.toml|\.yarnrc(?:\.yml)?|\.pnpmfile\.cjs)$/;
for (const entry of entries) {
    if (TOOL_CONFIG.test(foldName(entry.name.split("/").pop()))) {
        stop(
            `Cannot unpack ${cartFile}: it holds ${JSON.stringify(entry.name)}, ` +
                "a tool configuration that would run code from the cart.",
        );
    }
}

// What an install would fetch and run is set by package.json and the lock
// file, so neither is trusted: lock files are never written (npm resolves each
// name from the registry afresh), and package.json is rebuilt from the few
// fields that are safe (see package-rewrite.js)
const LOCK_FILES = new Set([
    "package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "bun.lock",
    "bun.lockb",
]);
const leftOut = [];
const written = [];
let rootScripts = null; // the scripts of the package.json written at the root
const ROOT_DATA = new Set([".json", ".hex", ".png", ".wav", ".ogg"]);
const ROOT_DOCS = /^(?:readme|licen[cs]e|credits|changelog|notice|authors)(?:\.(?:md|txt))?$/;
for (const entry of entries) {
    const base = foldName(entry.name.split("/").pop());
    const atRoot = !entry.name.includes("/");
    if (!entry.isDir && LOCK_FILES.has(base)) {
        leftOut.push(`${entry.name} left out; npm install makes a new one`);
    } else if (!entry.isDir && base === "package.json") {
        const { data, dropped, addedSdk } = rewritePackageJson(
            entry.data.toString("utf-8"),
            atRoot ? SDK_VERSION : undefined,
        );
        if (data === null) {
            leftOut.push(`${entry.name} left out: it can't be read`);
            continue;
        }
        if (dropped.length > 0) {
            leftOut.push(`${entry.name}: left out ${dropped.join(", ")}`);
        }
        if (addedSdk) {
            leftOut.push(`${entry.name}: added @dithrkit/sdk ^${SDK_VERSION} to devDependencies`);
        }
        if (atRoot) rootScripts = JSON.parse(data).scripts ?? {};
        written.push({ ...entry, data: Buffer.from(formatJson(JSON.parse(data))) });
    } else if (!entry.isDir && atRoot && !rootFileAllowed(entry.name, base)) {
        leftOut.push(`${entry.name} left out: not a file a cart needs at its root`);
    } else {
        written.push(entry);
    }
}

/** Whether a file at the project's root may be written (the rest is left out) */
function rootFileAllowed(name, base) {
    if (base === "cart.json" || base === "tsconfig.json" || ROOT_DOCS.test(base)) return true;
    if (ROOT_DATA.has(path.extname(base))) return true;
    // Code at the root only when cart.json names it as the cart's code, and a page
    // when it names it for web exports
    if (path.extname(base) === ".html") return isNamed(name, cart.web?.shell);
    return name === cart.code && path.extname(base) === ".js";
}

/** Whether a value of cart.json names this file, with either separator, or "./" before it */
function isNamed(name, value) {
    return typeof value === "string" && path.posix.normalize(value.replaceAll("\\", "/")) === name;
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

// Write into a new folder beside the destination and look at what is really on
// disk before moving it into place: a file system may treat two spellings of a
// name as one (a case-insensitive one reads "node_moduleſ" as "node_modules")
fs.mkdirSync(path.dirname(outDir), { recursive: true });
// (inside an existing destination, so a parent we cannot write to is no obstacle)
const staging = fs.mkdtempSync(
    path.join(outStat ? outDir : path.dirname(outDir), ".dithr-unpack-"),
);
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        fs.rmSync(staging, { recursive: true, force: true });
        process.exit(signal === "SIGINT" ? 130 : 143);
    });
}

function refuse(message) {
    fs.rmSync(staging, { recursive: true, force: true });
    stop(message);
}

/** The first path under root that a cart folder never holds, as it is on disk */
function diskProblem(root) {
    for (const name of ["node_modules", "build"]) {
        if (fs.existsSync(path.join(root, name))) return name;
    }
    for (const entry of fs.readdirSync(root, { recursive: true })) {
        const rel = String(entry).split(path.sep).join("/");
        if (isExcluded(rel)) return rel;
        const base = foldName(rel.split("/").pop());
        if (LOCK_FILES.has(base) || TOOL_CONFIG.test(base)) return rel;
    }
    return null;
}

try {
    // Every name was checked against the engine's rules; check again that each
    // lands inside the folder before writing anything
    const targets = written.map((entry) => {
        const target = path.join(staging, ...entry.name.split("/"));
        const rel = path.relative(staging, target);
        if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
            refuse(
                `Cannot unpack ${cartFile}: ${JSON.stringify(entry.name)} would land outside ${outDir}.`,
            );
        }
        return { entry, target };
    });

    for (const { entry, target } of targets) {
        if (entry.isDir) {
            fs.mkdirSync(target, { recursive: true });
        } else {
            fs.mkdirSync(path.dirname(target), { recursive: true });
            // "wx": never through anything already there, such as a link
            fs.writeFileSync(target, entry.data, { flag: "wx" });
        }
    }
    // Read back what is on disk: two names that one file system treats as the
    // same would show up as one file holding the other's bytes
    for (const { entry, target } of targets) {
        if (!entry.isDir && !fs.readFileSync(target).equals(entry.data)) {
            refuse(
                `Cannot unpack ${cartFile}: ${JSON.stringify(entry.name)} did not read back as written.`,
            );
        }
    }
    const problem = diskProblem(staging);
    if (problem) {
        refuse(`Cannot unpack ${cartFile}: it would write ${JSON.stringify(problem)} to disk.`);
    }
    // The editor keeps its own state for the project here
    fs.mkdirSync(path.join(staging, ".dithr"), { recursive: true });

    // Folders made by mkdtemp are private (0700); a new project folder gets the
    // mode mkdir would give it
    fs.chmodSync(staging, 0o777 & ~process.umask());
    if (outStat) {
        // An existing folder (even the current one) stays: its contents move in
        // In a fixed order; an interrupted unpack can leave some of it moved
        for (const name of fs.readdirSync(staging).sort()) {
            fs.renameSync(path.join(staging, name), path.join(outDir, name));
        }
        fs.rmdirSync(staging);
    } else {
        fs.renameSync(staging, outDir);
    }
} catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
}

const shown = path.relative(process.cwd(), outDir) || ".";
console.log(`Unpacked ${written.filter((e) => !e.isDir).length} files into ${shown}/`);
console.log("");
for (const line of leftOut) console.log(`  ${line}`);
if (leftOut.length > 0) console.log("");
console.log("Before installing anything, read package.json: an install can run its scripts.");
console.log("Then:");
// The name comes from the cart file's name: quote it, never paste it as it is
const cdTarget = quoteForCd(shown);
console.log(
    cdTarget === null ? `  (open the folder ${JSON.stringify(shown)})` : `  cd ${cdTarget}`,
);
console.log("  npm install");
// Never a bare `npx dithrkit`: without the SDK installed, npx could fetch the
// registry's package of that name
console.log(
    rootScripts && rootScripts.start === TEMPLATE_SCRIPTS.start
        ? "  npm start"
        : "  npx --no-install dithrkit dev",
);
