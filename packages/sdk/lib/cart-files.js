"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { formatJson } = require("./json-format.js");
const { findLink } = require("./safe-path.js");

// cart.json keys whose values are not runtime file references. Carts made
// before 0.10 may still carry a buildCommand, which nothing runs any more.
// The editor section holds the editor's settings shared with the project, and label
// is the art of the picture that export --png makes, which no player reads. $schema
// is for the project's editor.
const NON_RUNTIME_KEYS = new Set(["$schema", "buildCommand", "code", "editor", "label", "web"]);

// The old Georgian capitals, U+10A0 to U+10C5, which HFS+ pairs with the modern
// letters at U+10D0 (Unicode pairs them with U+2D00, and U+10D0 with U+1C90)
const OLD_GEORGIAN = /[\u10a0-\u10c5]/g;

/**
 * A name as a case-insensitive, normalizing file system sees it, so two
 * spellings of one name compare equal ("node_moduleſ" is "node_modules" on
 * macOS and Windows). It folds more than any one file system does, so that
 * names one of them reads as the same never compare as different: lower case
 * first, as "ẞ" and "ß" are one name on APFS and only "ß" has an upper case
 * of two letters. test/fs-names.test.js tries it on the disk the tests run on.
 *
 * @param {string} name
 */
function foldName(name) {
    return name
        .normalize("NFKC")
        .toLowerCase()
        .toUpperCase()
        .replace(OLD_GEORGIAN, (letter) => String.fromCharCode(letter.charCodeAt(0) + 0xbf0))
        .toLowerCase();
}

/**
 * Whether a cart path is one a cart file never holds: dot files and folders
 * (including .dithr/), node_modules/ and build/. Compared as folded names.
 *
 * @param {string} relPath  POSIX-style path relative to the cart
 */
function isExcluded(relPath) {
    const segments = foldName(relPath).split("/");
    return (
        segments.some((segment) => segment.startsWith(".")) ||
        segments[0] === "node_modules" ||
        segments[0] === "build"
    );
}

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
    // A link in any folder of the path would reach files outside the cart
    if (
        !isWithin(root, fullPath) ||
        findLink(root, fullPath) !== null ||
        !isRegularFile(fullPath)
    ) {
        return false;
    }
    files.add(toPosix(path.relative(root, fullPath)));
    return true;
}

function addTree(root, files, dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        // Dot files (.env, .git, editor leftovers) are never part of a cart
        if (entry.name.startsWith(".")) continue;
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
 * @param {string} root  Directory containing cart.json
 * @returns {Record<string, any>}
 * @throws {Error} One line naming cart.json when it can't be read
 */
function readCartJson(root) {
    let cart;
    try {
        cart = JSON.parse(fs.readFileSync(path.join(root, "cart.json"), "utf-8"));
    } catch (error) {
        throw new Error(`cart.json: ${error.message}`, { cause: error });
    }
    if (cart === null || typeof cart !== "object" || Array.isArray(cart)) {
        throw new Error("cart.json must hold an object");
    }
    checkFormat(cart);
    return cart;
}

/**
 * Throw unless this dithrkit knows the cart's format, as the engine refuses
 * it: `cartFormat` is absent (0), or a whole number from 0 to CART_FORMAT.
 *
 * @param {Record<string, any>} cart  A cart.json
 * @throws {Error} With `code` "CART_FORMAT", saying what to do
 */
function checkFormat(cart) {
    const format = cart.cartFormat === undefined ? 0 : cart.cartFormat;
    if (Number.isInteger(format) && format >= 0 && format <= CART_FORMAT) return;
    const error =
        Number.isInteger(format) && format > CART_FORMAT
            ? new Error(
                  `cart.json: the project is cartFormat ${format}, made by a newer dithr. ` +
                      `This one opens up to ${CART_FORMAT}: update it with ` +
                      "npm install --save-dev @dithrkit/sdk@latest",
              )
            : new Error(
                  `cart.json: cartFormat must be a whole number of 0 or more, not ${typeof format === "number" ? String(format) : JSON.stringify(format)}.`,
              );
    error.code = "CART_FORMAT";
    throw error;
}

/**
 * The files cart.json names for the game's assets that an export doesn't have:
 * the game plays without them.
 *
 * @param {Record<string, any>} cart  A cart.json
 * @param {string[]} shipped  The files of the export
 * @returns {string[]}  As cart.json spells them
 */
function missingFiles(cart, shipped) {
    const { audio, display, fonts, maps, scenes, sprites } = cart;
    const named = [display?.palette, sprites?.sheet, sprites?.flags, audio?.sfx, audio?.music];
    for (const list of [maps, fonts, scenes]) if (Array.isArray(list)) named.push(...list);
    const files = new Set(shipped);
    return named.filter(
        (file) =>
            typeof file === "string" &&
            file !== "" &&
            !files.has(path.posix.normalize(file.replaceAll("\\", "/"))),
    );
}

/** Whether a path in the cart is there with exactly that spelling, on every system */
function spelledSo(root, relativePath) {
    let dir = root;
    for (const part of relativePath.split("/")) {
        const names = fs.readdirSync(dir).map((name) => name.normalize("NFC"));
        if (!names.includes(part.normalize("NFC"))) return false;
        dir = path.join(dir, part);
    }
    return true;
}

/**
 * A picture cart.json names, as a path relative to the cart directory, or null when it
 * names none. It has to be one that a cart with its source can hold, and that is found
 * again once that cart is unpacked.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {unknown} value  What cart.json has for it
 * @param {string} key  Where it has it, for the errors
 * @param {string} what  What the picture is, for the errors
 * @returns {string | null}  A POSIX-style path
 * @throws {Error} One line naming the picture and what is wrong with it
 */
function pictureFile(cartDir, value, key, what) {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value !== "string" || !/[^/\\]\.png$/i.test(value) || value.includes("\0")) {
        throw new Error(`${key} in cart.json must be the name of a file ending in .png.`);
    }
    const root = path.resolve(cartDir);
    const rel = path.posix.normalize(value.replaceAll("\\", "/"));
    const full = path.resolve(root, rel);
    // cart.json may be a stranger's: stay in the project
    if (/^(?:\/|[a-z]:)/i.test(rel) || !isWithin(root, full) || findLink(root, full) !== null) {
        throw new Error(
            `${key} in cart.json must be a path from cart.json to a file in the project, ` +
                `not reached through a link: ${value}`,
        );
    }
    if (isExcluded(rel)) {
        throw new Error(
            `${key} in cart.json can't be a dot file, or in a dot folder, node_modules/ ` +
                `or build/, which a cart never holds: ${value}`,
        );
    }
    if (!isRegularFile(full) || !spelledSo(root, rel)) {
        throw new Error(`There is no ${what} at ${value}.`);
    }
    return rel;
}

/** The label's art that cart.json names, as pictureFile gives it. */
function labelFile(cartDir, cart) {
    return pictureFile(cartDir, cart.label, "label", "label picture");
}

/** The icon of the game's web page that cart.json names, as pictureFile gives it. */
function iconFile(cartDir, cart) {
    return pictureFile(cartDir, cart.web?.icon, "web.icon", "icon");
}

/**
 * The page cart.json names for web exports, as a path relative to the cart
 * directory. Null when it names none, or none that a cart with its source can hold:
 * a web export says what is wrong with it.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ web?: { shell?: unknown } }} cart  Its cart.json
 * @returns {string | null}  A POSIX-style path
 */
function shellFile(cartDir, cart) {
    const shell = cart.web?.shell;
    if (typeof shell !== "string" || shell.includes("\0")) return null;
    const root = path.resolve(cartDir);
    const files = new Set();
    addFile(root, files, shell.replaceAll("\\", "/"));
    const [rel] = files;
    // One spelt in another way is not found on every system, and its name could clash
    return rel !== undefined && !isExcluded(rel) && spelledSo(root, rel) ? rel : null;
}

// The engine's limits (CONSOLE_FB_* in src/console_defs.h)
const SCREEN = { width: 320, height: 180 };
const MIN_SIDE = 64;
const MAX_LONG = 640;
const MAX_SHORT = 480;

/** A side as the engine reads it: the default for a missing one or an object, with no fraction. */
function sideOf(value, missing) {
    try {
        return Math.trunc(Number(value ?? missing)) || 0;
    } catch {
        return missing;
    }
}

/**
 * Check that the game gets the screen its cart.json asks for: the engine plays
 * one that is too small or too large at 320x180.
 *
 * @param {unknown} cart  A cart.json
 * @throws {Error} One line with the size and the sizes there are
 */
function checkScreen(cart) {
    const display = cart?.display;
    const width = sideOf(display?.width, SCREEN.width);
    const height = sideOf(display?.height, SCREEN.height);
    const long = Math.max(width, height);
    const short = Math.min(width, height);

    if (short >= MIN_SIDE && short <= MAX_SHORT && long <= MAX_LONG) return;
    throw new Error(
        `display in cart.json asks for a ${width}x${height} screen. It can be ` +
            `${MIN_SIDE}x${MIN_SIDE} to ${MAX_LONG}x${MAX_SHORT}, either way up: ` +
            "change display.width and display.height.",
    );
}

/**
 * List the files a cart needs at runtime, relative to the cart directory.
 *
 * Includes cart.json, the `code` entry point, everything under `assets/`
 * except dot files and the label's art, and the files cart.json names (sprite
 * sheets, sound data, maps). Any other file beside cart.json, and source code, tooling config,
 * dot files and dependencies, are left out.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @returns {string[]}  Sorted POSIX-style relative paths
 */
function runtimeFiles(cartDir) {
    const root = path.resolve(cartDir);
    const cart = readCartJson(root);

    if (typeof cart.code !== "string" || cart.code.length === 0) {
        throw new Error("cart.json must define a non-empty code entry point");
    }

    const files = new Set(["cart.json"]);
    if (!addFile(root, files, cart.code)) {
        throw new Error(`Runtime path is missing or outside the cart: ${cart.code}`);
    }
    if (isExcluded(toPosix(path.relative(root, path.resolve(root, cart.code))))) {
        throw new Error(`Runtime path is missing or outside the cart: ${cart.code}`);
    }

    const assetsDir = path.join(root, "assets");
    if (fs.existsSync(assetsDir) && fs.lstatSync(assetsDir).isDirectory()) {
        addTree(root, files, assetsDir);
    }
    // The label's art and the icon are the project's, not the game's, unless it names them too
    for (const picture of [cart.label, cart.web?.icon]) {
        if (typeof picture === "string") {
            files.delete(path.posix.normalize(picture.replaceAll("\\", "/")));
        }
    }

    addReferencedFiles(root, files, cart);

    return [...files].filter((rel) => !isExcluded(rel)).sort();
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

/**
 * The cart format new projects and exports carry, and the newest this dithrkit
 * and the engine (CONSOLE_CART_FORMAT) open
 */
const CART_FORMAT = 5;

/**
 * The text of cart.json as an export carries it: without its `editor`
 * section, the editor's settings shared with the project, which a player
 * never reads, nor a leftover `buildCommand`, and with `cartFormat`, so a player
 * too old for the cart can say so rather than run it wrongly. An export without
 * its source also says `"sealed": true`, which keeps it out of the editor and
 * `dithrkit unpack`; one with its source never does.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ source?: boolean }} [options]
 * @returns {string}
 */
function exportedCartJson(cartDir, { source = false } = {}) {
    const cart = readCartJson(path.resolve(cartDir));
    delete cart.editor;
    // Where the project's editor finds the schema: not in the cart
    delete cart.$schema;
    // Nothing runs it any more; older carts may still carry one
    delete cart.buildCommand;
    cart.cartFormat = CART_FORMAT;
    if (source) {
        delete cart.sealed;
    } else {
        cart.sealed = true;
        // Their pictures stay behind with the source
        delete cart.label;
        if (cart.web && typeof cart.web === "object") {
            delete cart.web.icon;
            if (Object.keys(cart.web).length === 0) delete cart.web;
        }
    }
    return formatJson(cart);
}

module.exports = {
    CART_FORMAT,
    foldName,
    isExcluded,
    runtimeFiles,
    isRuntimeFile,
    labelFile,
    iconFile,
    checkScreen,
    checkFormat,
    readCartJson,
    shellFile,
    missingFiles,
    exportedCartJson,
};
