#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const {
    checkInputs,
    detectBuild,
    esbuildArgs,
    esbuildCommand,
    findEsbuild,
    makeMetafile,
    reportOutsideInputs,
} = require("../build-helper.js");
const { checkScreen, readCartJson } = require("../cart-files.js");
const { warnStrangeKeys } = require("../cart-keys.js");
const { MIB, measureCart, sizeLine } = require("../cart-size.js");
const { childExitCode, onEsbuildBuild } = require("../child-process.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit build [options]");
    console.log("");
    console.log("Bundle the cart's TypeScript (src/) into its dist/ folder via esbuild.");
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

let buildInfo;
try {
    const cart = readCartJson(".");
    checkScreen(cart);
    warnStrangeKeys(cart);
    buildInfo = detectBuild(".");
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

if (!buildInfo) {
    console.log("Cart code entry does not use dist/. No build required.");
    process.exit(0);
}

const { outFile } = buildInfo;

// Ensure output directory exists
fs.mkdirSync(path.dirname(outFile), { recursive: true });

// Find esbuild binary
const esbuildBin = findEsbuild();
if (!esbuildBin) {
    console.error("esbuild not found. Install @dithrkit/sdk or run npm install.");
    process.exit(1);
}

// esbuild lists the files it read here; they must all be inside the project
const meta = makeMetafile();
process.on("exit", () => meta.dispose());
const buildArgs = esbuildArgs(buildInfo, { metafile: meta.file });

if (watchMode) {
    buildArgs.push("--watch");
    const { command, args: commandArgs } = esbuildCommand(esbuildBin, buildArgs);
    const child = spawn(command, commandArgs, { stdio: ["inherit", "inherit", "pipe"] });
    // Ctrl+C: stop esbuild and remove the temporary folder ("exit" does not run for a signal)
    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.on(signal, () => {
            child.kill();
            meta.dispose();
            process.exit(signal === "SIGINT" ? 130 : 143);
        });
    }
    child.stderr.on("data", (data) => process.stderr.write(data));
    onEsbuildBuild(child.stderr, (ok) => {
        if (!ok) return;
        const outside = checkInputs(meta.file, process.cwd(), outFile);
        if (outside.length > 0) reportOutsideInputs(outside);
    });
    child.on("error", (err) => {
        console.error(`Failed to run esbuild: ${err.message}`);
        process.exit(1);
    });
    child.on("close", (code, signal) => process.exit(childExitCode(code, signal)));
} else {
    try {
        const { command, args: commandArgs } = esbuildCommand(esbuildBin, buildArgs);
        const result = spawnSync(command, commandArgs, {
            stdio: "inherit",
            cwd: process.cwd(),
        });
        if (result.error) {
            throw result.error;
        }
        if (result.status !== 0) {
            process.exit(result.status || 1);
        }
        const outside = checkInputs(meta.file, process.cwd(), outFile);
        if (outside.length > 0) {
            reportOutsideInputs(outside);
            process.exit(1);
        }
    } catch (err) {
        console.error(`Failed to run esbuild: ${err.message}`);
        process.exit(err.status || 1);
    }
    reportSize();
}

/**
 * Say how much of the most the player opens the cart file takes, as export
 * would pack it; and warn when an export of it would be refused. The build
 * is done either way.
 */
function reportSize() {
    let size;
    try {
        size = measureCart(".");
    } catch (err) {
        console.error(`The cart file was not counted: ${err.message}`);
        return;
    }
    console.log(sizeLine(size));
    const most = `${size.most / MIB} MiB`;
    if (size.cart > size.most) {
        console.error(
            `Warning: the cart file is past the ${most} the player opens: export refuses it.`,
        );
    } else if (size.png > size.most) {
        console.error(
            `Warning: as a cartridge picture the cart is past the ${most} the player opens: ` +
                "export --png refuses it.",
        );
    }
}
