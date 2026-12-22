"use strict";

/**
 * How large a project's cart file is, as `dithrkit export` packs it: the code
 * built and minified, and the cart's files packed. The cartridge picture is
 * the largest file a cart makes, the cart after a picture of it, and the
 * player opens one of at most 4 MiB. `dithrkit build` prints it, and the
 * editor's LIMITS page asks `dithrkit dev` for it.
 */

const fs = require("node:fs");
const path = require("node:path");
const { buildSync, detectBuild, makeBuildDir } = require("./build-helper.js");
const { readCartJson } = require("./cart-files.js");
const { MAX_PACKED_BYTES, packCartFile } = require("./cart-writer.js");
const { drawCartridge, readLabel } = require("./cartridge.js");

const MIB = 1024 * 1024;

/**
 * A size in MiB with two decimals, rounded up as the player rounds it, so
 * that a file just past 4 MiB does not show as 4.00.
 *
 * @param {number} bytes
 * @returns {string}
 */
function mibText(bytes) {
    return (Math.ceil((bytes * 100) / MIB) / 100).toFixed(2);
}

/**
 * Count a project's cart file. The code is built again, minified, in a
 * folder of its own, so the project's dist/ is left as it is.
 *
 * @param {string} cartDir  The project's folder (holds cart.json)
 * @param {{ code?: Buffer }} [options]  `code`: the code already built, to
 *   put in the cart without building it
 * @returns {{ cart: number, png: number, most: number }}  The bytes of the
 *   cart file, of the cartridge picture, and the most the player opens
 * @throws {Error}  When the code does not build, or the cart cannot be packed
 */
function measureCart(cartDir, options = {}) {
    const root = path.resolve(cartDir);
    let code = options.code;
    let build = null;

    try {
        if (!code && detectBuild(root)) {
            build = makeBuildDir();
            const outFile = path.join(build.dir, "main.js");
            if (!buildSync(root, { minify: true, outFile, quiet: true })) {
                throw new Error("The code does not build, so the cart file is not counted.");
            }
            code = fs.readFileSync(outFile);
        }
        const cart = readCartJson(root);
        const { file } = packCartFile(root, { code });
        // The cartridge picture is the picture, and the same file after it
        const picture = drawCartridge(cart, readLabel(root, cart));
        return { cart: file.length, png: picture.length + file.length, most: MAX_PACKED_BYTES };
    } finally {
        build?.dispose();
    }
}

/**
 * The line `dithrkit build` prints: how much of the most the cart file takes.
 *
 * @param {{ cart: number, png: number, most: number }} size
 * @returns {string}
 */
function sizeLine({ cart, png, most }) {
    return (
        `Cart file: ${mibText(cart)} of ${most / MIB} MiB, ` +
        `${mibText(png)} as a cartridge picture`
    );
}

module.exports = { MIB, measureCart, mibText, sizeLine };
