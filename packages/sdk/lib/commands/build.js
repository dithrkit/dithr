#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { detectBuild, findEsbuild, esbuildCommand } = require("../build-helper.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit build [options]");
    console.log("");
    console.log("Bundle cart TypeScript/JavaScript source via esbuild.");
    console.log("Reads cart.json in the current directory to determine the entry point.");
    console.log("");
    console.log("Options:");
    console.log("  --watch, -w   Watch for changes and rebuild");
    console.log("  --help, -h    Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);

const watchMode = args.includes("--watch") || args.includes("-w");
const cartPath = path.resolve("cart.json");

if (!fs.existsSync(cartPath)) {
    console.error("No cart.json found in current directory.");
    console.error("Run this command from the root of a dithr project.");
    process.exit(1);
}

const buildInfo = detectBuild(".");

if (!buildInfo) {
    console.log("Cart code entry does not use dist/. No build required.");
    process.exit(0);
}

const { srcEntry, outFile } = buildInfo;

// Ensure output directory exists
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const esbuildArgs = [
    srcEntry,
    "--bundle",
    "--format=esm",
    "--target=es2020",
    `--outfile=${outFile}`,
];

if (watchMode) {
    esbuildArgs.push("--watch");
}

// Find esbuild binary
const esbuildBin = findEsbuild();
if (!esbuildBin) {
    console.error("esbuild not found. Install @dithrkit/sdk or run npm install.");
    process.exit(1);
}

try {
    const { command, args } = esbuildCommand(esbuildBin, esbuildArgs);
    const result = spawnSync(command, args, {
        stdio: "inherit",
        cwd: process.cwd(),
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        process.exit(result.status || 1);
    }
} catch (err) {
    console.error(`Failed to run esbuild: ${err.message}`);
    process.exit(err.status || 1);
}
