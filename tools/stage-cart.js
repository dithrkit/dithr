#!/usr/bin/env node
/**
 * @file  stage-cart.js
 * @brief Copies only the runtime files from a cart into a staging directory.
 *
 * Usage: node tools/stage-cart.js <cart-dir> <output-dir>
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { runtimeFiles } = require("../packages/sdk/lib/cart-files.js");

function stageCart(sourceDir, outputDir) {
    const sourceRoot = path.resolve(sourceDir);
    const outputRoot = path.resolve(outputDir);
    const files = runtimeFiles(sourceRoot);

    fs.rmSync(outputRoot, { recursive: true, force: true });
    fs.mkdirSync(outputRoot, { recursive: true });
    for (const relPath of files) {
        const outputPath = path.join(outputRoot, ...relPath.split("/"));
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.copyFileSync(path.join(sourceRoot, ...relPath.split("/")), outputPath);
    }
}

function main() {
    const sourceDir = process.argv[2];
    const outputDir = process.argv[3];
    if (!sourceDir || !outputDir || process.argv.length !== 4) {
        console.error("Usage: stage-cart.js <cart-dir> <output-dir>");
        process.exit(1);
    }

    stageCart(sourceDir, outputDir);
}

if (require.main === module) {
    main();
}

module.exports = { stageCart };
