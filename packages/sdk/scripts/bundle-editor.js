#!/usr/bin/env node
"use strict";

// Bundles the editor (packages/editor) into the SDK's editor/ folder, which
// `dithr-dev --editor` runs. npm runs this before packing the SDK.

const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const EDITOR_DIR = path.resolve(__dirname, "..", "..", "editor");

/**
 * Bundle the editor into `outDir` as main.js, beside a cart.json that names it.
 *
 * @param {string} outDir - Folder to write; created if missing.
 * @param {string} [editorDir] - The editor's package folder.
 */
function bundleEditor(outDir, editorDir = EDITOR_DIR) {
    const cart = JSON.parse(fs.readFileSync(path.join(editorDir, "cart.json"), "utf8"));

    fs.mkdirSync(outDir, { recursive: true });
    esbuild.buildSync({
        entryPoints: [path.join(editorDir, "src", "main.ts")],
        bundle: true,
        format: "esm",
        target: "es2020",
        outfile: path.join(outDir, "main.js"),
        logLevel: "warning",
    });
    cart.code = "main.js";
    fs.writeFileSync(path.join(outDir, "cart.json"), `${JSON.stringify(cart, null, 2)}\n`);
}

module.exports = { bundleEditor };

if (require.main === module) {
    bundleEditor(path.resolve(__dirname, "..", "editor"));
}
