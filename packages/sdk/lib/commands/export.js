#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { getBinaryPath, hasBinary, platformPackage } = require("../binary.js");
const { buildSync } = require("../build-helper.js");
const { checkScreen, missingFiles, readCartJson } = require("../cart-files.js");
const { cartFileList, cartFileName, writeCartFile } = require("../cart-writer.js");
const { drawCartridge, readLabel } = require("../cartridge.js");
const { writeDesktopArchive, writeDesktopExport } = require("../desktop-export.js");
const { NOTICES_NAME, noticesPath } = require("../notices.js");
const { getRuntimeBinary, resolveTargets, targetTable } = require("../runtime-source.js");
const { copyFileSafe, prepareOutDir, writeFileSafe } = require("../safe-path.js");
const {
    initializeShell,
    renderShell,
    resolveShellPath,
    webHelperPath,
} = require("../web-shell.js");
const { resolveWebConfig, webConfigScript } = require("../web-config.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit export [--cart] [--png] [--web] [--desktop] [options]");
    console.log("");
    console.log("Build the cart's code, then export the cart for distribution.");
    console.log("With no target, export --cart, --web and --desktop (for this system).");
    console.log("");
    console.log("Targets:");
    console.log("  --cart             Export as one cart file (build/<title>.dithr)");
    console.log("  --png              Export as a picture of a cartridge with the cart in it");
    console.log("                     (build/<title>.dithr.png)");
    console.log("  --web              Export as self-contained web app (WASM)");
    console.log("  --desktop          Export as standalone desktop app");
    console.log("");
    console.log("Options:");
    console.log("  --target <key>     With --desktop, export for another OS: one archive per");
    console.log("                     target (repeat the option or use a comma list).");
    console.log(
        `                     Keys: ${[...new Set([...targetTable().values()].map((t) => t.key))].join(", ")}`,
    );
    console.log(
        "  --source           With --cart or --png, put the source in, to share the project:",
    );
    console.log("                     dithrkit unpack makes a folder of it again");
    console.log("  --out, -o <dir>    Output folder, with one target (default: build,");
    console.log("                     build/web or build/desktop)");
    console.log("  --web-shell <path> Use a custom HTML shell for one web export");
    console.log("  --init-shell       Copy the editable default shell into the cart");
    console.log("  --force            Overwrite web/shell.html during --init-shell");
    console.log("  --help, -h         Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);

const targets = new Set();
let outDir = null;
let webShell = null;
let initShell = false;
let force = false;
let source = false;
let sealed = false;
const targetArgs = [];

for (let i = 0; i < args.length; i++) {
    if (args[i] === "--cart") targets.add("cart");
    else if (args[i] === "--png") targets.add("png");
    else if (args[i] === "--web") targets.add("web");
    else if (args[i] === "--desktop") targets.add("desktop");
    else if (args[i] === "--out" || args[i] === "-o") {
        outDir = args[++i];
        if (!outDir) usage();
    } else if (args[i] === "--web-shell") {
        webShell = args[++i];
        if (!webShell) usage();
    } else if (args[i] === "--init-shell") initShell = true;
    else if (args[i] === "--force") force = true;
    else if (args[i] === "--source") source = true;
    else if (args[i] === "--sealed") sealed = true;
    else if (args[i] === "--target") {
        const value = args[++i];
        if (!value) usage();
        targetArgs.push(value);
    } else {
        console.error(`Unknown option: ${args[i]}`);
        usage();
    }
}

if (source && (targets.size === 0 || targets.has("web") || targets.has("desktop"))) {
    console.error(
        "--source needs --cart or --png alone: web and desktop exports never hold the source.",
    );
    process.exit(1);
}
if (sealed) {
    if (source) {
        console.error("--sealed leaves the source out, and --source puts it in: use one.");
        process.exit(1);
    }
    console.log("--sealed is no longer needed: every export leaves the source out now.");
}

const explicitTargets = targets.size > 0;
if (targets.size === 0) {
    if (initShell) targets.add("web");
    else for (const target of ["cart", "web", "desktop"]) targets.add(target);
}
if (outDir && targets.size > 1) {
    console.error("--out needs one target: --cart, --png, --web or --desktop.");
    process.exit(1);
}
if ((webShell || initShell || force) && !targets.has("web")) {
    console.error("--web-shell, --init-shell, and --force require --web.");
    process.exit(1);
}

let desktopTargets = [];
if (targetArgs.length > 0) {
    if (!explicitTargets || !targets.has("desktop")) {
        console.error("--target requires --desktop.");
        process.exit(1);
    }
    try {
        desktopTargets = resolveTargets(targetArgs);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

const cartJson = path.resolve("cart.json");
if (!fs.existsSync(cartJson)) {
    console.error("No cart.json found in current directory.");
    process.exit(1);
}

let cart;
try {
    cart = readCartJson(path.dirname(cartJson));
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

if (initShell) {
    if (webShell) {
        console.error("--init-shell cannot be combined with --web-shell.");
        process.exit(1);
    }
    try {
        cart = initializeShell(cartJson, cart, force);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
    console.log("Web shell ready at web/shell.html and configured as web.shell");
    process.exit(0);
} else if (force) {
    console.error("--force requires --init-shell.");
    process.exit(1);
}

try {
    checkScreen(cart);
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

// The desktop export needs this system's runtime. Find out before anything is
// written: a named --desktop stops here, and with no target it is left out.
if (targets.has("desktop") && desktopTargets.length === 0) {
    if (!explicitTargets && !hasBinary()) {
        targets.delete("desktop");
        console.log("Skipping the desktop export: no dithr runtime for this system is installed.");
        console.log(`Install it to export for this system: npm install ${platformPackage()}`);
    } else {
        getBinaryPath(); // prints what to do and exits when there is none
    }
}

// Other systems' players are fetched first, so a failed download stops the
// export before the build or any file is written
if (desktopTargets.length > 0) {
    fetchRuntimes().then(run, (error) => {
        console.error(error.message);
        process.exit(1);
    });
} else {
    run([]);
}

function run(runtimes) {
    // Export the code as it is in src/ now, not whatever an earlier build left in dist/
    if (!buildSync(path.dirname(cartJson), { minify: !source })) {
        console.error("The build failed, so nothing was exported.");
        process.exit(1);
    }

    // Say what goes into the cart, so a stray file shows up before it is shared
    try {
        const shipped = cartFileList(path.dirname(cartJson), { source });
        console.log(`Files in the cart (${shipped.length}):`);
        for (const file of shipped) console.log(`  ${file}`);
        for (const file of missingFiles(cart, shipped)) {
            console.error(`Warning: cart.json names ${file}, which is not in the cart.`);
        }
    } catch (error) {
        console.error(error.message);
        if (/entry point|Runtime path/.test(error.message)) {
            console.error('If the entry point is a build output, run "dithrkit build" first.');
        }
        process.exit(1);
    }

    if (targets.has("cart")) exportCart(cart, outDir || path.resolve("build"));
    if (targets.has("png")) exportCart(cart, outDir || path.resolve("build"), { png: true });
    if (targets.has("web")) exportWeb(cart, outDir || path.resolve("build", "web"), webShell);
    if (targets.has("desktop") && desktopTargets.length === 0) {
        exportDesktop(cart, outDir || path.resolve("build", "desktop"));
    }
    if (desktopTargets.length > 0) {
        exportDesktopTargets(cart, outDir || path.resolve("build", "desktop"), runtimes);
    }
}

function exportCart(cart, out, { png = false } = {}) {
    let data;
    try {
        const dir = path.dirname(cartJson);
        const picture = png ? drawCartridge(cart, readLabel(dir, cart)) : undefined;
        data = writeCartFile(dir, { source, picture });
    } catch (error) {
        console.error(error.message);
        if (/entry point|Runtime path/.test(error.message)) {
            console.error('If the entry point is a build output, run "dithrkit build" first.');
        }
        process.exit(1);
    }
    const file = path.join(out, cartFileName(cart.title, { source, png }));
    try {
        prepareOutDir(path.dirname(cartJson), out);
        writeFileSafe(file, data);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
    const shown = path.relative(process.cwd(), file);
    console.log(
        `${png ? "Cartridge picture" : "Cart file"} created: ${shown.startsWith("..") ? file : shown}`,
    );
}

function exportWeb(cart, out, shellOverride) {
    let webConfig;
    try {
        webConfig = resolveWebConfig(cart);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }

    // Resolve WASM runtime
    let wasmPkg;
    try {
        wasmPkg = require("@dithrkit/wasm");
    } catch {
        console.error("@dithrkit/wasm is not installed.");
        console.error("Install it: npm install @dithrkit/wasm");
        process.exit(1);
    }

    if (!fs.existsSync(wasmPkg.jsPath) || !fs.existsSync(wasmPkg.wasmPath)) {
        console.error("WASM runtime files not found in @dithrkit/wasm.");
        console.error("The package may not have been built yet.");
        process.exit(1);
    }

    // The player page plays only the cart file beside it
    let data;
    try {
        data = writeCartFile(path.dirname(cartJson));
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
    const cartName = cartFileName(cart.title);
    const title = typeof cart.title === "string" ? cart.title : "";
    const scripts = [
        webConfigScript({ ...webConfig, carts: [{ url: cartName, title }] }),
        '<script src="dithr-web.js"></script>',
        '<script async src="dithr.js"></script>',
    ].join("\n");
    let html;
    try {
        const shellPath = resolveShellPath(cartJson, cart, shellOverride);
        html = renderShell(shellPath, cart.title, scripts);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }

    try {
        prepareOutDir(path.dirname(cartJson), out);
        copyFileSafe(wasmPkg.jsPath, path.join(out, "dithr.js"));
        copyFileSafe(wasmPkg.wasmPath, path.join(out, "dithr.wasm"));
        copyFileSafe(webHelperPath, path.join(out, "dithr-web.js"));
        copyFileSafe(noticesPath, path.join(out, NOTICES_NAME));
        writeFileSafe(path.join(out, cartName), data);
        writeFileSafe(path.join(out, "index.html"), html);
        // What earlier exports wrote, which this player never reads. Removing a
        // link removes the link, never what it points to.
        for (const stale of ["dithr.data", "dithr.data.js"]) {
            fs.rmSync(path.join(out, stale), { force: true });
        }
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }

    console.log(`Web export created in ${out}/`);
    console.log("Files:");
    console.log("  index.html");
    console.log("  dithr.js");
    console.log("  dithr.wasm");
    console.log("  dithr-web.js");
    console.log(`  ${cartName}`);
    console.log(`  ${NOTICES_NAME}`);
}

function exportDesktop(cart, out) {
    const binary = getBinaryPath();
    let written;
    try {
        written = writeDesktopExport(path.dirname(cartJson), out, binary, { title: cart.title });
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }

    console.log(`Desktop export created in ${out}/`);
    console.log("Files:");
    console.log(`  ${written.binaryName}`);
    console.log(`  ${written.cartName}`);
    console.log(`  ${NOTICES_NAME}`);
}

async function fetchRuntimes() {
    const { version } = require("../../package.json");
    const runtimes = [];
    for (const target of desktopTargets) {
        const runtime = await getRuntimeBinary(target, { version });
        const via = runtime.source === "download" ? "downloaded" : runtime.source;
        console.log(`Runtime for ${target.key}: ${target.pkg}@${runtime.version} (${via})`);
        runtimes.push(runtime);
    }
    return runtimes;
}

function exportDesktopTargets(cart, out, runtimes) {
    const written = [];
    try {
        desktopTargets.forEach((target, idx) => {
            written.push(
                writeDesktopArchive(path.dirname(cartJson), out, target, runtimes[idx].data, {
                    title: cart.title,
                }),
            );
        });
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
    console.log(`Desktop export created in ${out}/`);
    console.log("Files:");
    for (const item of written) console.log(`  ${path.basename(item.file)}`);
}
