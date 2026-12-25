#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { getBinaryPath } = require("../binary.js");
const {
    checkInputs,
    detectBuild,
    esbuildCommand,
    findEsbuild,
    makeMetafile,
    reportOutsideInputs,
} = require("../build-helper.js");
const {
    childExitCode,
    esbuildWatchArgs,
    onEsbuildBuild,
    stopTree,
} = require("../child-process.js");
const { readCartJson } = require("../cart-files.js");
const { devRuntimeArgs, editorBundle } = require("../editor.js");
const {
    createDevChannel,
    findTsc,
    formatMessage,
    messageBatch,
    onTscCheck,
    tscWatchArgs,
} = require("../dev-messages.js");
const { helloLine, serveRequests } = require("../dev-requests.js");
const { TRUST_OPTION } = require("../project-trust.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit dev [cart-dir] [options]");
    console.log("");
    console.log("Build TypeScript in watch mode and open the project in the dithr editor.");
    console.log("Play runs the game beside the editor; saved changes reload it as it runs.");
    console.log("The project's TypeScript compiler checks types in the background; build");
    console.log("results and type errors show in the editor's console panel. EXPORT on the");
    console.log("CART page of the editor's settings exports the game, as dithrkit export does.");
    console.log("");
    console.log("Options:");
    console.log("  --trust-project       Check types with the project's own TypeScript, which is");
    console.log("                        code of the project's, even when dithrkit was started");
    console.log("                        from outside the project");
    console.log("  --help, -h            Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);

let cartDir = ".";
const trustProject = args.includes(TRUST_OPTION);

for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-")) {
        cartDir = arg;
    }
}

const resolvedCartDir = path.resolve(cartDir);
const cartJson = path.join(resolvedCartDir, "cart.json");

if (fs.existsSync(resolvedCartDir) && fs.statSync(resolvedCartDir).isFile()) {
    console.error(`dithrkit dev opens project folders, not files: ${resolvedCartDir}`);
    if (/\.(?:dithr|png)$/i.test(resolvedCartDir)) {
        console.error(`To edit a cart file, run: dithrkit unpack ${cartDir}`);
    }
    process.exit(1);
}
if (!fs.existsSync(cartJson)) {
    console.error(`No cart.json found in ${resolvedCartDir}`);
    console.error(
        "Make sure you are in a dithr project directory, or pass the path as an argument.",
    );
    process.exit(1);
}

// A project of a newer format would only stop the editor with a line in its log.
// Any other fault in cart.json is the editor's to show.
try {
    readCartJson(resolvedCartDir);
} catch (error) {
    if (error.code === "CART_FORMAT") {
        console.error(error.message);
        process.exit(1);
    }
}

const binary = getBinaryPath(require, { dev: true });
const editorDir = editorBundle();
if (!editorDir) {
    console.error(
        "The editor is missing from @dithrkit/sdk. Reinstall it: npm install @dithrkit/sdk",
    );
    process.exit(1);
}

let buildInfo;
try {
    buildInfo = detectBuild(resolvedCartDir);
} catch (error) {
    console.error(error.message);
    process.exit(1);
}
// Where esbuild lists the files each build read, to keep them inside the project
const meta = buildInfo ? makeMetafile() : null;
process.on("exit", () => meta?.dispose());
// Build results and type errors for the editor's console panel
const channel = createDevChannel();
// The first line the editor gets: what it can ask for
channel.send("hello", helloLine());
let esbuildProc = null;
let tscProc = null;

function cleanup() {
    if (esbuildProc) {
        // esbuild --watch exits when its stdin closes
        esbuildProc.stdin.end();
        esbuildProc = null;
    }
    if (tscProc) {
        stopTree(tscProc);
        tscProc = null;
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
    console.log("[dev] Opening the editor…");
    const child = spawn(binary, devRuntimeArgs(cartJson, editorDir), {
        // The runtime reads console panel messages on its standard input, and
        // writes the editor's requests among what it prints
        stdio: ["pipe", "pipe", "inherit"],
        cwd: process.cwd(),
    });
    channel.attach(child.stdin);
    serveRequests(child, resolvedCartDir);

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
    const { command, args: commandArgs } = esbuildCommand(
        esbuildBin,
        esbuildWatchArgs(buildInfo, { metafile: meta.file }),
    );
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
    onEsbuildBuild(esbuildProc.stderr, (ok, messages) => {
        if (ok) {
            const outside = checkInputs(meta.file, resolvedCartDir, buildInfo.outFile);
            if (outside.length > 0) {
                reportOutsideInputs(outside);
                ok = false;
                messages = [
                    ...messages,
                    {
                        level: "error",
                        text: `The build read files outside the project: ${outside.join(", ")}`,
                    },
                ];
            }
        }
        channel.send("build", messageBatch("build", messages));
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
        esbuildProc = null;
        cleanup();
        process.exit(1);
    });

    esbuildProc.on("close", (code, signal) => {
        esbuildProc = null;
        if (!launched) {
            console.error("[dev] esbuild exited before a successful build.");
            cleanup();
            process.exit(childExitCode(code, signal) || 1);
        }
    });
    startTypeCheck();
} else {
    // Plain JS project — just launch runtime directly
    launchRuntime();
}

/**
 * Check types in the background with the project's own TypeScript compiler.
 * Type errors never stop the build or the game: esbuild does not check types.
 */
function startTypeCheck() {
    const found = findTsc(resolvedCartDir, trustProject || undefined);
    if (found.off) {
        console.log(`[dev] ${found.off}`);
        channel.send("types", messageBatch("types", [], found.off));
        return;
    }
    tscProc = spawn(process.execPath, tscWatchArgs(found.tsc), {
        stdio: ["ignore", "pipe", "inherit"],
        cwd: resolvedCartDir,
    });
    let lastCount = 0;
    onTscCheck(tscProc.stdout, (messages) => {
        const summary = messages.length === 0 ? "No type errors" : undefined;
        channel.send("types", messageBatch("types", messages, summary));
        // The terminal shows the errors too, and when they are gone
        for (const msg of messages) console.log(`[types] ${formatMessage(msg)}`);
        if (messages.length > 0 || lastCount > 0) {
            const count = messages.length;
            console.log(
                `[types] ${count === 0 ? "No" : count} type error${count === 1 ? "" : "s"}`,
            );
        }
        lastCount = messages.length;
    });
    const proc = tscProc;
    tscProc.on("error", (err) => {
        const text = `Type checking is off: ${err.message}`;
        console.error(`[dev] ${text}`);
        channel.send("types", messageBatch("types", [], text));
        if (tscProc === proc) tscProc = null;
    });
    // tsc --watch runs until cleanup() stops it: anything else ends type checking
    tscProc.on("exit", (code, signal) => {
        if (tscProc !== proc) return;
        tscProc = null;
        const text = `Type checking stopped: the TypeScript compiler exited (${signal || `code ${code}`})`;
        console.error(`[dev] ${text}`);
        channel.send("types", messageBatch("types", [], text));
    });
}
