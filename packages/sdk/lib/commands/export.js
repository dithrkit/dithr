#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { getBinaryPath } = require("../binary.js");
const { buildSync } = require("../build-helper.js");
const { exportedCartJson, runtimeFiles } = require("../cart-files.js");
const { cartFileName, writeCartFile } = require("../cart-writer.js");
const { packFiles, generatePackageLoader } = require("../packager.js");
const {
    initializeShell,
    renderShell,
    resolveShellPath,
    webHelperPath,
} = require("../web-shell.js");
const { resolveWebConfig, webConfigScript } = require("../web-config.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit export [--cart] [--web] [--desktop] [options]");
    console.log("");
    console.log("Build the cart's code, then export the cart for distribution.");
    console.log("With no target, export all three (desktop for this system).");
    console.log("");
    console.log("Targets:");
    console.log("  --cart             Export as one cart file (build/<title>.dithr)");
    console.log("  --web              Export as self-contained web app (WASM)");
    console.log("  --desktop          Export as standalone desktop app");
    console.log("");
    console.log("Options:");
    console.log("  --sealed           Leave out the source and minify the code");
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
let sealed = false;

for (let i = 0; i < args.length; i++) {
    if (args[i] === "--cart") targets.add("cart");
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
    else if (args[i] === "--sealed") sealed = true;
    else {
        console.error(`Unknown option: ${args[i]}`);
        usage();
    }
}

if (targets.size === 0) {
    if (initShell) targets.add("web");
    else for (const target of ["cart", "web", "desktop"]) targets.add(target);
}
if (outDir && targets.size > 1) {
    console.error("--out needs one target: --cart, --web or --desktop.");
    process.exit(1);
}
if ((webShell || initShell || force) && !targets.has("web")) {
    console.error("--web-shell, --init-shell, and --force require --web.");
    process.exit(1);
}

const cartJson = path.resolve("cart.json");
if (!fs.existsSync(cartJson)) {
    console.error("No cart.json found in current directory.");
    process.exit(1);
}

let cart = JSON.parse(fs.readFileSync(cartJson, "utf-8"));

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

// Export the code as it is in src/ now, not whatever an earlier build left in dist/
if (!buildSync(path.dirname(cartJson), { minify: sealed })) {
    console.error("The build failed, so nothing was exported.");
    process.exit(1);
}

if (targets.has("cart")) exportCart(cart, outDir || path.resolve("build"));
if (targets.has("web")) exportWeb(cart, outDir || path.resolve("build", "web"), webShell);
if (targets.has("desktop")) exportDesktop(cart, outDir || path.resolve("build", "desktop"));

function exportCart(cart, out) {
    let data;
    try {
        data = writeCartFile(path.dirname(cartJson), { sealed });
    } catch (error) {
        console.error(error.message);
        if (/entry point|Runtime path/.test(error.message)) {
            console.error('If the entry point is a build output, run "dithrkit build" first.');
        }
        process.exit(1);
    }
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, cartFileName(cart.title));
    fs.writeFileSync(file, data);
    const shown = path.relative(process.cwd(), file);
    console.log(`Cart file created: ${shown.startsWith("..") ? file : shown}`);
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

    fs.mkdirSync(out, { recursive: true });

    // Copy WASM runtime files
    fs.copyFileSync(wasmPkg.jsPath, path.join(out, "dithr.js"));
    fs.copyFileSync(wasmPkg.wasmPath, path.join(out, "dithr.wasm"));
    fs.copyFileSync(webHelperPath, path.join(out, "dithr-web.js"));

    // Pack the cart's runtime files into .data file
    const cartDir = path.dirname(cartJson);
    const { dataBuffer, files } = packFiles(cartDir, listRuntimeFiles(cartDir), "/cart", {
        "cart.json": exportedCartJson(cartDir, { sealed }),
    });

    fs.writeFileSync(path.join(out, "dithr.data"), dataBuffer);

    // Generate package loader
    const loaderJs = generatePackageLoader("dithr.data", files);
    fs.writeFileSync(path.join(out, "dithr.data.js"), loaderJs);

    // Generate index.html from shell template
    const shellPath = resolveShellPath(cartJson, cart, shellOverride);
    const scripts = [
        webConfigScript(webConfig),
        '<script src="dithr.data.js"></script>',
        '<script src="dithr-web.js"></script>',
        '<script async src="dithr.js"></script>',
    ].join("\n");
    let html;
    try {
        html = renderShell(shellPath, cart.title, scripts);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }

    fs.writeFileSync(path.join(out, "index.html"), html);

    console.log(`Web export created in ${out}/`);
    console.log("Files:");
    console.log("  index.html");
    console.log("  dithr.js");
    console.log("  dithr.wasm");
    console.log("  dithr-web.js");
    console.log("  dithr.data");
    console.log("  dithr.data.js");
}

function exportDesktop(cart, out) {
    const cartDir = path.dirname(cartJson);
    const destCart = path.join(out, "cart");
    if (wouldReplaceCart(destCart, cartDir)) {
        console.error(`Refusing to export into ${out}: ${destCart} would replace the cart itself.`);
        console.error("Choose another --out folder.");
        process.exit(1);
    }

    const binary = getBinaryPath();

    fs.mkdirSync(out, { recursive: true });

    // Copy binary
    const binaryName = path.basename(binary);
    const destBinary = path.join(out, binaryName);
    fs.copyFileSync(binary, destBinary);

    // Make executable on Unix
    if (process.platform !== "win32") {
        fs.chmodSync(destBinary, 0o755);
    }

    // Copy the cart's runtime files
    fs.rmSync(destCart, { recursive: true, force: true });
    for (const relPath of listRuntimeFiles(cartDir)) {
        const destPath = path.join(destCart, ...relPath.split("/"));
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        if (relPath === "cart.json") {
            fs.writeFileSync(destPath, exportedCartJson(cartDir, { sealed }));
        } else {
            fs.copyFileSync(path.join(cartDir, ...relPath.split("/")), destPath);
        }
    }

    console.log(`Desktop export created in ${out}/`);
    console.log("Files:");
    console.log(`  ${binaryName}`);
    console.log("  cart/");
}

/**
 * True when clearing `destCart` would delete the cart folder (or a folder
 * containing it), e.g. `--out ..` run from a cart folder named `cart`.
 */
function wouldReplaceCart(destCart, cartDir) {
    // Nothing to delete if it does not exist. Otherwise compare the folders
    // themselves (device + inode), walking up from the cart, so symlinks
    // (macOS /var -> /private/var) and letter case on case-insensitive disks
    // (`Cart` vs `cart`) cannot hide a match.
    if (!fs.existsSync(destCart)) return false;
    const target = fs.statSync(destCart);
    let dir = fs.realpathSync(cartDir);
    for (;;) {
        const stat = fs.statSync(dir);
        if (stat.dev === target.dev && stat.ino === target.ino) return true;
        const parent = path.dirname(dir);
        if (parent === dir) return false;
        dir = parent;
    }
}

function listRuntimeFiles(cartDir) {
    try {
        return runtimeFiles(cartDir);
    } catch (error) {
        console.error(error.message);
        console.error('If the entry point is a build output, run "dithrkit build" first.');
        process.exit(1);
    }
}
