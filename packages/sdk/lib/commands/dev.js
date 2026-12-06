#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { getBinaryPath } = require("../binary.js");
const { detectBuild, findEsbuild, esbuildCommand } = require("../build-helper.js");
const { childExitCode, esbuildWatchArgs, onEsbuildBuild } = require("../child-process.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit dev [cart-dir] [options]");
    console.log("");
    console.log("Build TypeScript in watch mode and launch the native dithr runtime.");
    console.log("The runtime's built-in hot-reload picks up changes automatically.");
    console.log("");
    console.log("Options:");
    console.log("  --help, -h            Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);

let cartDir = ".";

for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-")) {
        cartDir = arg;
    }
}

const resolvedCartDir = path.resolve(cartDir);
const cartJson = path.join(resolvedCartDir, "cart.json");

if (!fs.existsSync(cartJson)) {
    console.error(`No cart.json found in ${resolvedCartDir}`);
    console.error(
        "Make sure you are in a dithr project directory, or pass the path as an argument.",
    );
    process.exit(1);
}

const binary = getBinaryPath();
if (!fs.existsSync(binary)) {
    console.error(`dithr binary not found at: ${binary}`);
    console.error(
        "Install the platform package for your OS:\n" +
            "  npm install @dithrkit/win32-x64   (Windows)\n" +
            "  npm install @dithrkit/linux-x64    (Linux)\n" +
            "  npm install @dithrkit/darwin-arm64  (macOS)",
    );
    process.exit(1);
}

const buildInfo = detectBuild(resolvedCartDir);
let esbuildProc = null;

function cleanup() {
    if (esbuildProc) {
        // esbuild --watch exits when its stdin closes
        esbuildProc.stdin.end();
        esbuildProc = null;
    }
}

process.on("SIGINT", () => {
    cleanup();
    process.exit(0);
});
process.on("SIGTERM", () => {
    cleanup();
    process.exit(0);
});

function launchRuntime() {
    console.log("[dev] Launching dithr runtime…");
    const child = spawn(binary, [cartJson], {
        stdio: "inherit",
        cwd: process.cwd(),
    });

    child.on("close", (code, signal) => {
        cleanup();
        process.exit(childExitCode(code, signal));
    });

    child.on("error", (err) => {
        console.error(`Failed to launch dithr: ${err.message}`);
        cleanup();
        process.exit(1);
    });
}

if (buildInfo) {
    // TypeScript project — start esbuild in watch mode, then launch runtime
    const esbuildBin = findEsbuild();
    if (!esbuildBin) {
        console.error("esbuild not found. Install @dithrkit/sdk or run npm install.");
        process.exit(1);
    }

    fs.mkdirSync(path.dirname(buildInfo.outFile), { recursive: true });

    console.log("[dev] Starting esbuild in watch mode…");
    const { command, args: commandArgs } = esbuildCommand(esbuildBin, esbuildWatchArgs(buildInfo));
    esbuildProc = spawn(command, commandArgs, {
        stdio: ["pipe", "inherit", "pipe"],
        cwd: resolvedCartDir,
    });

    // esbuild logs to stderr: pass it through, and start the runtime after
    // the first successful build (later builds are hot-reloaded by it)
    let launched = false;
    // Ending stdin after esbuild has exited raises EPIPE; nothing to do then
    esbuildProc.stdin.on("error", () => {});
    esbuildProc.stderr.on("data", (data) => process.stderr.write(data));
    onEsbuildBuild(esbuildProc.stderr, (ok) => {
        if (launched) return;
        if (!ok) {
            console.error("[dev] Build failed. Fix the errors and save to try again.");
            return;
        }
        launched = true;
        launchRuntime();
    });

    esbuildProc.on("error", (err) => {
        console.error(`Failed to start esbuild: ${err.message}`);
        process.exit(1);
    });

    esbuildProc.on("close", (code, signal) => {
        esbuildProc = null;
        if (!launched) {
            console.error("[dev] esbuild exited before a successful build.");
            process.exit(childExitCode(code, signal) || 1);
        }
    });
} else {
    // Plain JS project — just launch runtime directly
    launchRuntime();
}
