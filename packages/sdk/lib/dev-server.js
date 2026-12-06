"use strict";

const path = require("node:path");

const TEMP_EXTS = new Set([".tmp", ".swp", ".bak", ".crswap"]);

/**
 * Whether a change reported by `fs.watch(dir, { recursive: true })` should be
 * ignored: editor temp/backup files, dotfiles and dot folders (`.git`),
 * `node_modules`, and anything under one of `ignoredDirs` (such as the
 * watcher's own build output, which would otherwise trigger a rebuild loop).
 *
 * @param {string | null} filename  Path relative to the watched folder
 * @param {string[]} [ignoredDirs]  Folders, relative to the watched folder
 * @returns {boolean}
 */
function isIgnoredWatchPath(filename, ignoredDirs = []) {
    if (!filename) return true;
    const rel = filename.replace(/\\/g, "/");
    const parts = rel.split("/").filter((p) => p !== "");
    if (parts.length === 0) return true;
    if (parts.some((p) => p.startsWith(".") || p === "node_modules")) return true;

    for (const dir of ignoredDirs) {
        const prefix = dir.replace(/\\/g, "/").replace(/\/+$/, "");
        if (prefix === "" || prefix === ".") continue;
        if (rel === prefix || rel.startsWith(`${prefix}/`)) return true;
    }

    const base = parts[parts.length - 1];
    if (base.endsWith("~")) return true;
    return TEMP_EXTS.has(path.extname(base).toLowerCase());
}

/**
 * Report a server listen error and exit. A port that is already in use gets
 * a hint instead of a stack trace.
 *
 * @param {import("node:http").Server} server
 * @param {number} port
 * @param {string} hint  How to choose another port, e.g. "pass --port <n>"
 * @returns {void}
 */
function exitOnListenError(server, port, hint) {
    server.on("error", (err) => {
        if (err.code === "EADDRINUSE") {
            console.error(`Port ${port} is already in use. Stop the other server or ${hint}.`);
        } else {
            console.error(`Could not start the server on port ${port}: ${err.message}`);
        }
        process.exit(1);
    });
}

module.exports = { isIgnoredWatchPath, exitOnListenError };
