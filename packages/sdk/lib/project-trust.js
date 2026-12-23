"use strict";

// Opening a project that somebody else made must not run its code. Some of what
// the SDK can use is code from the project's node_modules: its TypeScript
// compiler, and the player packages of other systems.

const fs = require("node:fs");
const path = require("node:path");

/** The option of `dev` and `export` with which the user says a project may run its code. */
const TRUST_OPTION = "--trust-project";

/** The real path of a folder, in the letter case the disk has it, or null. */
function realFolder(dir) {
    try {
        return fs.realpathSync.native(dir);
    } catch {
        return null;
    }
}

/**
 * Whether this program was started from the project's own node_modules, as
 * `npm start` and `npx dithrkit` do when the SDK is installed in the project.
 * The project's code already runs then, so using more of it gives it nothing.
 *
 * The path the program was started by is what counts, not where a link in it
 * leads: a project can hold a link to an SDK installed elsewhere. For the same
 * reason a node_modules that is itself a link never counts.
 *
 * @param {string} projectDir
 * @param {string | undefined} [script]  The path of the program that was started
 * @returns {boolean}
 */
function startedFromProject(projectDir, script = process.argv[1]) {
    if (typeof script !== "string" || script === "") return false;
    const project = realFolder(projectDir);
    if (project === null) return false;
    const modules = path.join(project, "node_modules");
    if (realFolder(modules) !== modules) return false;
    let dir = path.dirname(path.resolve(script));
    for (;;) {
        if (path.basename(dir) === "node_modules" && realFolder(dir) === modules) return true;
        const parent = path.dirname(dir);
        if (parent === dir) return false;
        dir = parent;
    }
}

module.exports = { TRUST_OPTION, startedFromProject };
