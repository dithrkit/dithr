"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

/**
 * Detect whether a cart project needs a build step (src/<name>.ts → dist/).
 * Returns { srcEntry, outFile } if a build is needed, or null otherwise.
 */
function detectBuild(cartDir) {
    const cartPath = path.resolve(cartDir, "cart.json");
    if (!fs.existsSync(cartPath)) return null;

    const cart = JSON.parse(fs.readFileSync(cartPath, "utf-8"));
    const codeEntry = cart.code || "dist/main.js";

    if (!codeEntry.startsWith("dist/")) return null;

    const base = path.basename(codeEntry, ".js");
    const srcEntry = path.resolve(cartDir, "src", `${base}.ts`);
    if (!fs.existsSync(srcEntry)) return null;

    return { srcEntry, outFile: path.resolve(cartDir, codeEntry) };
}

/**
 * Find the esbuild binary.
 * Returns the path to esbuild/bin/esbuild or null.
 */
function findEsbuild() {
    try {
        return require.resolve("esbuild/bin/esbuild");
    } catch {
        const localBin = path.resolve("node_modules", ".bin", "esbuild");
        if (fs.existsSync(localBin)) return localBin;
        return null;
    }
}

function esbuildCommand(esbuildBin, esbuildArgs, platform = process.platform) {
    return platform === "win32"
        ? { command: process.execPath, args: [esbuildBin, ...esbuildArgs] }
        : { command: esbuildBin, args: esbuildArgs };
}

/**
 * The one esbuild call every command makes for a cart: `dithrkit build`,
 * `dev`, `run` and `export` bundle the code the same way. A sealed export
 * also minifies it.
 *
 * @param {{ srcEntry: string, outFile: string }} info  From detectBuild
 * @param {{ minify?: boolean }} [options]
 * @returns {string[]}
 */
function esbuildArgs(info, { minify = false } = {}) {
    const args = [
        info.srcEntry,
        "--bundle",
        "--format=esm",
        "--target=es2020",
        `--outfile=${info.outFile}`,
    ];
    if (minify) args.push("--minify");
    return args;
}

/**
 * Run a synchronous esbuild build.
 * Returns true on success, false on failure.
 *
 * @param {string} cartDir
 * @param {{ minify?: boolean }} [options]
 */
function buildSync(cartDir, options = {}) {
    const info = detectBuild(cartDir);
    if (!info) return true; // no build needed

    const esbuildBin = findEsbuild();
    if (!esbuildBin) {
        console.error("esbuild not found. Install @dithrkit/sdk or run npm install.");
        return false;
    }

    fs.mkdirSync(path.dirname(info.outFile), { recursive: true });

    const { command, args } = esbuildCommand(esbuildBin, esbuildArgs(info, options));
    const result = spawnSync(command, args, {
        stdio: "inherit",
        cwd: cartDir,
    });

    return result.status === 0;
}

module.exports = { detectBuild, findEsbuild, esbuildArgs, esbuildCommand, buildSync };
