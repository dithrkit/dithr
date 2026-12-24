#!/usr/bin/env node

/**
 * @file  copy-cover.js
 * @brief Copies a cart's label picture beside its exported cart file, where
 *        generate-pages-index.js finds it.
 *
 * Usage:
 *   node tools/copy-cover.js <cartDir> <cartsDir>
 *
 * An exported cart leaves its label picture behind with the source, so a page that
 * lists carts needs it as a file of its own. A cart without a label copies nothing.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { labelFile, readCartJson } = require("../packages/sdk/lib/cart-files.js");
const { cartFileName } = require("../packages/sdk/lib/cart-writer.js");

/**
 * @param {string} cartDir   The project, with cart.json
 * @param {string} cartsDir  Where its cart file was exported to
 * @returns {string | null}  The path of the copy, or null without a label
 */
function copyCover(cartDir, cartsDir) {
    const cart = readCartJson(cartDir);
    const label = labelFile(cartDir, cart);
    if (label === null) return null;
    const name = `${path.parse(cartFileName(cart.title)).name}.png`;
    const out = path.join(cartsDir, name);
    fs.copyFileSync(path.join(cartDir, label), out);
    return out;
}

if (require.main === module) {
    const [cartDir, cartsDir] = process.argv.slice(2);
    if (!cartDir || !cartsDir) {
        console.error("Usage: node tools/copy-cover.js <cartDir> <cartsDir>");
        process.exit(1);
    }
    const out = copyCover(cartDir, cartsDir);
    console.log(out === null ? `${cartDir} has no label` : `Copied ${out}`);
}

module.exports = { copyCover };
