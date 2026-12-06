#!/usr/bin/env node
/**
 * @file  stage-wasm-package.js
 * @brief Copies a cart-free WASM build into packages/wasm/bin.
 *
 * `dithrkit export --web` and `dithrkit watch` take the runtime from
 * @dithrkit/wasm, which is packages/wasm in this repo. Run this after
 * building with `-DDTR_WASM_CART_DIR=` to test those commands against
 * local engine changes.
 *
 * Usage: node tools/stage-wasm-package.js [build-dir]  (default: build/wasm-package)
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const FILES = ["dithr.js", "dithr.wasm"];
const DEFAULT_OUT = path.resolve(__dirname, "..", "packages", "wasm", "bin");

/**
 * Copy the runtime files from a WASM build directory.
 *
 * @param {string} buildDir
 * @param {string} [outDir]
 * @returns {string[]} Paths written
 */
function stageWasmPackage(buildDir, outDir = DEFAULT_OUT) {
    const missing = FILES.filter((f) => !fs.existsSync(path.join(buildDir, f)));
    if (missing.length > 0) {
        throw new Error(`${buildDir} has no ${missing.join(" or ")}. Build it first.`);
    }
    // A build with a preloaded cart writes dithr.data next to the runtime;
    // shipping that runtime would load its cart instead of the exported one
    if (fs.existsSync(path.join(buildDir, "dithr.data"))) {
        throw new Error(
            `${buildDir} was built with a cart (dithr.data exists). ` +
                "Configure it with -DDTR_WASM_CART_DIR= and rebuild.",
        );
    }

    fs.mkdirSync(outDir, { recursive: true });
    return FILES.map((f) => {
        const dest = path.join(outDir, f);
        fs.copyFileSync(path.join(buildDir, f), dest);
        return dest;
    });
}

function main() {
    const buildDir = path.resolve(process.argv[2] || path.join("build", "wasm-package"));
    try {
        for (const file of stageWasmPackage(buildDir)) {
            console.log(`Staged ${path.relative(process.cwd(), file)}`);
        }
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = { stageWasmPackage };
