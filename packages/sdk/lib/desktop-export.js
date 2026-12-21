"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { writeTarGz, writeZipDeflated } = require("./archive.js");
const { cartFileName, writeCartFile } = require("./cart-writer.js");
const { NOTICES_NAME, noticesPath } = require("./notices.js");
const { checkOutDir, copyFileSafe, prepareOutDir, writeFileSafe } = require("./safe-path.js");

/**
 * The cart files already in a folder, other than `keep`: the player beside
 * them would find several and run none.
 *
 * @param {string} out
 * @param {string} keep  The cart file's name this export writes
 * @returns {string[]}
 */
function otherCartFiles(out, keep) {
    if (!fs.existsSync(out)) return [];
    return fs
        .readdirSync(out, { withFileTypes: true })
        .filter((entry) => !entry.isDirectory() && entry.name.toLowerCase().endsWith(".dithr"))
        .map((entry) => entry.name)
        .filter((name) => name.toLowerCase() !== keep.toLowerCase());
}

/**
 * Write a desktop export: the player, and beside it the cart file it runs
 * when started with no cart named, and the notices of what the player holds.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {string} out  The export's folder
 * @param {string} binary  The player to copy
 * @param {{ title?: unknown, code?: Buffer }} [options]  `code`: see writeCartFile
 * @returns {{ binaryName: string, cartName: string }}
 */
function writeDesktopExport(cartDir, out, binary, { title, code } = {}) {
    const cartName = cartFileName(title);
    checkOutDir(cartDir, out);
    const others = otherCartFiles(out, cartName);
    if (others.length > 0) {
        const error = new Error(
            `${out} already holds ${others.join(", ")}: the player runs its folder's only ` +
                "cart file. Delete it, or choose another --out folder.",
        );
        // For who says it another way: the editor has no --out to choose
        error.otherCarts = others;
        throw error;
    }
    // Check and write the whole cart before anything in out changes
    const data = writeCartFile(cartDir, { code });

    prepareOutDir(cartDir, out);
    const binaryName = path.basename(binary);
    // Replaces what is at the destination, a link included, and never writes through it
    copyFileSafe(binary, path.join(out, binaryName), { mode: 0o755 });
    writeFileSafe(path.join(out, cartName), data);
    copyFileSafe(noticesPath, path.join(out, NOTICES_NAME));
    return { binaryName, cartName };
}

/**
 * Write a desktop export for another operating system as one archive in
 * `out`: `<name>-<target>.zip` for Windows, `<name>-<target>.tar.gz` for the
 * rest (so the player keeps its executable bit). Inside is one folder,
 * `<name>-<target>/`, holding the player, the cart file and the notices.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {string} out  The export's folder
 * @param {{ key: string, binaryName: string, zip: boolean }} target
 * @param {Buffer} binary  The target's player
 * @param {{ title?: unknown, code?: Buffer }} [options]  `code`: see writeCartFile
 * @returns {{ file: string, folder: string, binaryName: string, cartName: string }}
 */
function writeDesktopArchive(cartDir, out, target, binary, { title, code } = {}) {
    const cartName = cartFileName(title);
    const stem = cartName.slice(0, -".dithr".length);
    const folder = `${stem}-${target.key}`;
    const file = path.join(out, `${folder}${target.zip ? ".zip" : ".tar.gz"}`);
    checkOutDir(cartDir, out);
    // Check and write the whole cart before anything in out changes
    const data = writeCartFile(cartDir, { code });
    const entries = [
        { name: `${folder}/`, mode: 0o755 },
        { name: `${folder}/${target.binaryName}`, data: binary, mode: 0o755 },
        { name: `${folder}/${cartName}`, data, mode: 0o644 },
        { name: `${folder}/${NOTICES_NAME}`, data: fs.readFileSync(noticesPath), mode: 0o644 },
    ];
    const archive = target.zip ? writeZipDeflated(entries) : writeTarGz(entries);
    prepareOutDir(cartDir, out);
    writeFileSafe(file, archive);
    return { file, folder, binaryName: target.binaryName, cartName };
}

module.exports = { otherCartFiles, writeDesktopArchive, writeDesktopExport };
