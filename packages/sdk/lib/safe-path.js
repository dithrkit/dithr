"use strict";

// Paths in a folder somebody else made may hold symbolic links. Reading or
// writing through one reaches files outside the folder, so these helpers
// refuse any path that passes through a link.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/**
 * Whether `target` is `root` itself or inside it, by spelling.
 *
 * @param {string} root  Absolute path
 * @param {string} target  Absolute path
 */
function lexicallyInside(root, target) {
    const relative = path.relative(root, target);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * The first symbolic link on the way from `root` down to `target`, as a path,
 * or null when there is none (a part that does not exist yet is no link).
 * `root` itself is not looked at: the user chose it.
 *
 * @param {string} root  Absolute path
 * @param {string} target  Absolute path inside `root`
 * @returns {string | null}
 */
function findLink(root, target) {
    const relative = path.relative(root, target);
    if (relative === "") return null;
    let current = root;
    for (const part of relative.split(path.sep)) {
        current = path.join(current, part);
        let stat;
        try {
            stat = fs.lstatSync(current);
        } catch {
            return null;
        }
        if (stat.isSymbolicLink()) return current;
    }
    return null;
}

/**
 * Whether `target` is inside `root` with no symbolic link on the way, and
 * (when it exists) really lives in `root`.
 *
 * @param {string} root  Absolute path
 * @param {string} target  Absolute path
 * @returns {boolean}
 */
function isLinkFreeInside(root, target) {
    if (!lexicallyInside(root, target) || findLink(root, target) !== null) return false;
    try {
        return lexicallyInside(fs.realpathSync(root), fs.realpathSync(target));
    } catch {
        // Not there (yet): nothing to follow
        return true;
    }
}

/**
 * Refuse an output folder that reaches outside the project through a link.
 * A folder outside the project is the user's own choice and is allowed.
 *
 * @param {string} projectRoot
 * @param {string} outDir
 * @throws {Error} One line saying what to do
 */
function checkOutDir(projectRoot, outDir) {
    const root = path.resolve(projectRoot);
    const out = path.resolve(outDir);
    if (!lexicallyInside(root, out)) return;
    const link = findLink(root, out);
    if (link !== null) {
        throw new Error(
            `Refusing to write into ${out}: ${link} is a symbolic link. ` +
                "Delete it, or choose another --out folder.",
        );
    }
    if (!isLinkFreeInside(root, out)) {
        throw new Error(`Refusing to write into ${out}: it is not inside the project.`);
    }
}

/**
 * Check an output folder, create it, and check again.
 *
 * @param {string} projectRoot
 * @param {string} outDir
 */
function prepareOutDir(projectRoot, outDir) {
    checkOutDir(projectRoot, outDir);
    fs.mkdirSync(outDir, { recursive: true });
    checkOutDir(projectRoot, outDir);
}

/**
 * Create a cache folder (it is the user's own, outside any project).
 *
 * @param {string} dir
 */
function prepareCacheDir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

/**
 * Write a file without following a link at the destination: the data goes to
 * a new file beside it (never to an existing name), which is then renamed over
 * the destination, so a link there is replaced, not written through.
 *
 * @param {string} file
 * @param {string | Uint8Array} data
 * @param {{ mode?: number }} [options]  Exact permissions; default: as for any new file
 */
function writeFileSafe(file, data, { mode } = {}) {
    const dir = path.dirname(file);
    const suffix = crypto.randomBytes(6).toString("hex");
    const temp = path.join(dir, `.${path.basename(file)}.${suffix}.tmp`);
    let fd = null;
    try {
        fd = fs.openSync(temp, "wx", mode === undefined ? 0o666 : mode);
        fs.writeFileSync(fd, data);
        // On the temp file, before the rename; the final name is never chmod-ed
        if (mode !== undefined && process.platform !== "win32") fs.fchmodSync(fd, mode);
        fs.closeSync(fd);
        fd = null;
        fs.renameSync(temp, file);
    } catch (error) {
        if (fd !== null) fs.closeSync(fd);
        fs.rmSync(temp, { force: true });
        throw error;
    }
}

/**
 * Copy a file to `dest` the way writeFileSafe writes one.
 *
 * @param {string} source
 * @param {string} dest
 * @param {{ mode?: number }} [options]
 */
function copyFileSafe(source, dest, options) {
    writeFileSafe(dest, fs.readFileSync(source), options);
}

module.exports = {
    checkOutDir,
    copyFileSafe,
    findLink,
    isLinkFreeInside,
    lexicallyInside,
    prepareCacheDir,
    prepareOutDir,
    writeFileSafe,
};
