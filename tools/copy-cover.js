#!/usr/bin/env node

/**
 * @file  copy-cover.js
 * @brief Copies a cart's label picture and its icon beside its exported cart file,
 *        where generate-pages-index.js finds them.
 *
 * Usage:
 *   node tools/copy-cover.js <cartDir> <cartsDir>
 *
 * An exported cart leaves both behind with the source, so a site of carts needs them as
 * files of their own. A cart that names neither copies nothing.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { iconFile, labelFile, readCartJson } = require("../packages/sdk/lib/cart-files.js");
const { cartFileName } = require("../packages/sdk/lib/cart-writer.js");

/**
 * @param {string} cartDir   The project, with cart.json
 * @param {string} cartsDir  Where its cart file was exported to
 * @returns {string[]}  The paths of the copies
 */
function copyCover(cartDir, cartsDir) {
    const cart = readCartJson(cartDir);
    const stem = path.parse(cartFileName(cart.title)).name;
    const copies = [
        [labelFile(cartDir, cart), `${stem}.png`],
        [iconFile(cartDir, cart), `${stem}-icon.png`],
    ].filter(([file]) => file !== null);
    return copies.map(([file, name]) => {
        const out = path.join(cartsDir, name);
        fs.copyFileSync(path.join(cartDir, file), out);
        return out;
    });
}

if (require.main === module) {
    const [cartDir, cartsDir] = process.argv.slice(2);
    if (!cartDir || !cartsDir) {
        console.error("Usage: node tools/copy-cover.js <cartDir> <cartsDir>");
        process.exit(1);
    }
    const copies = copyCover(cartDir, cartsDir);
    if (copies.length === 0) console.log(`${cartDir} has no label and no icon`);
    for (const out of copies) console.log(`Copied ${out}`);
}

module.exports = { copyCover };
