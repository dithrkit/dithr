"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { formatJson } = require("./json-format.js");

// Root-level project files that are never needed by the runtime
const DEV_ROOT_FILES = new Set([
    "eslint.config.js",
    "package-lock.json",
    "package.json",
    "tsconfig.json",
]);

// Root-level files with these extensions are treated as runtime data (for
// example save files or editor output read with sys.readFile)
const RUNTIME_DATA_EXTENSIONS = new Set([".hex", ".json", ".png", ".txt"]);

// cart.json keys whose values are not runtime file references. Carts made
// before 0.10 may still carry a buildCommand, which nothing runs any more.
// The editor section holds the editor's settings shared with the project.
const NON_RUNTIME_KEYS = new Set(["buildCommand", "code", "editor", "web"]);

function isWithin(parent, child) {
    const relative = path.relative(parent, child);
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function toPosix(relativePath) {
    return relativePath.split(path.sep).join("/");
}

function isRegularFile(fullPath) {
    try {
        return fs.lstatSync(fullPath).isFile();
    } catch {
        return false;
    }
}

function addFile(root, files, relativePath) {
    const fullPath = path.resolve(root, relativePath);
    if (!isWithin(root, fullPath) || !isRegularFile(fullPath)) {
        return false;
    }
    files.add(toPosix(path.relative(root, fullPath)));
    return true;
}

function addTree(root, files, dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        // Symlinks are skipped so nothing outside the cart is included
        if (entry.isDirectory()) {
            addTree(root, files, fullPath);
        } else if (entry.isFile()) {
            files.add(toPosix(path.relative(root, fullPath)));
        }
    }
}

function addReferencedFiles(root, files, value) {
    if (typeof value === "string") {
        addFile(root, files, value);
    } else if (Array.isArray(value)) {
        for (const item of value) addReferencedFiles(root, files, item);
    } else if (value !== null && typeof value === "object") {
        for (const [key, item] of Object.entries(value)) {
            if (!NON_RUNTIME_KEYS.has(key)) addReferencedFiles(root, files, item);
        }
    }
}

/**
 * List the files a cart needs at runtime, relative to the cart directory.
 *
 * Includes cart.json, the `code` entry point, everything under `assets/`,
 * files referenced from cart.json (sprite sheets, sound data, maps), and
 * root-level data files. Source code, tooling config, dotfiles and
 * dependencies are left out.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @returns {string[]}  Sorted POSIX-style relative paths
 */
function runtimeFiles(cartDir) {
    const root = path.resolve(cartDir);
    const cart = JSON.parse(fs.readFileSync(path.join(root, "cart.json"), "utf-8"));

    if (typeof cart.code !== "string" || cart.code.length === 0) {
        throw new Error("cart.json must define a non-empty code entry point");
    }

    const files = new Set(["cart.json"]);
    if (!addFile(root, files, cart.code)) {
        throw new Error(`Runtime path is missing or outside the cart: ${cart.code}`);
    }

    const assetsDir = path.join(root, "assets");
    if (fs.existsSync(assetsDir) && fs.lstatSync(assetsDir).isDirectory()) {
        addTree(root, files, assetsDir);
    }

    addReferencedFiles(root, files, cart);

    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isFile() || entry.name.startsWith(".") || DEV_ROOT_FILES.has(entry.name)) {
            continue;
        }
        if (RUNTIME_DATA_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
            files.add(entry.name);
        }
    }

    return [...files].sort();
}

/**
 * Check whether a request for `relPath` should be served from the cart.
 * Only runtime files qualify, so a dev server never hands out source,
 * dotfiles (.env, .git) or node_modules.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {string} relPath  Requested path relative to the cart directory
 * @returns {boolean}
 */
function isRuntimeFile(cartDir, relPath) {
    const wanted = path.posix.normalize(relPath.split(path.sep).join("/"));
    try {
        return runtimeFiles(cartDir).includes(wanted);
    } catch {
        // cart.json missing or mid-edit: serve nothing rather than everything
        return false;
    }
}

/** The cart file format exports write, and the newest the engine runs (CONSOLE_CART_FORMAT) */
const CART_FORMAT = 1;

/**
 * The text of cart.json as an export carries it: without its `editor`
 * section, the editor's settings shared with the project, which a player
 * never reads, and with `cartFormat`, so a player too old for the cart can say
 * so rather than run it wrongly. A sealed export also says `"sealed": true`;
 * an open one never does.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ sealed?: boolean }} [options]
 * @returns {string}
 */
function exportedCartJson(cartDir, { sealed = false } = {}) {
    const text = fs.readFileSync(path.join(path.resolve(cartDir), "cart.json"), "utf-8");
    const cart = JSON.parse(text);
    if (cart === null || typeof cart !== "object" || Array.isArray(cart)) {
        throw new Error("cart.json must hold an object");
    }
    delete cart.editor;
    cart.cartFormat = CART_FORMAT;
    if (sealed) cart.sealed = true;
    else delete cart.sealed;
    return formatJson(cart);
}

module.exports = { CART_FORMAT, runtimeFiles, isRuntimeFile, exportedCartJson };
