"use strict";

const { foldName } = require("./cart-files.js");

const REGISTRY = "https://registry.npmjs.org/";
const DEPENDENCY_KEYS = ["dependencies", "devDependencies", "optionalDependencies", "overrides"];
const LOCK_DEPENDENCY_KEYS = [...DEPENDENCY_KEYS, "peerDependencies"];

/** Whether a dependency spec names something other than a registry version or tag */
function isForeignSpec(spec) {
    if (typeof spec !== "string") return false;
    const text = spec.trim().toLowerCase();
    if (text.startsWith("npm:")) return isForeignSpec(text.slice(text.lastIndexOf("@") + 1));
    return (
        /^(file|link|git|github|gitlab|bitbucket|gist|workspace|portal|patch|http|https|ssh):/.test(
            text,
        ) ||
        text.startsWith("git+") ||
        text.startsWith(".") ||
        text.startsWith("/") ||
        text.startsWith("~/") ||
        /^[\w.-]+\/[\w.-]+(#.*)?$/.test(text) || // user/repo
        /\.(tgz|tar|tar\.gz)$/.test(text)
    );
}

/** The first foreign spec in a dependency table (nested for overrides), as "path = spec" */
function findForeignSpec(table, where) {
    if (typeof table === "string") return isForeignSpec(table) ? `${where} = ${table}` : null;
    if (table === null || typeof table !== "object") return null;
    for (const [key, value] of Object.entries(table)) {
        const found = findForeignSpec(value, `${where}.${key}`);
        if (found) return found;
    }
    return null;
}

function checkPackageJson(text, name) {
    let pkg;
    try {
        pkg = JSON.parse(text);
    } catch {
        return `${name} can't be read`;
    }
    if (pkg === null || typeof pkg !== "object") return `${name} can't be read`;
    for (const key of DEPENDENCY_KEYS) {
        const found = findForeignSpec(pkg[key], key);
        if (found) return `${name}: ${found} (not a registry version)`;
    }
    return null;
}

function checkLockEntry(entry, where) {
    if (entry === null || typeof entry !== "object") return null;
    if (entry.link) return `${where} is a link`;
    if (entry.resolved !== undefined) {
        if (typeof entry.resolved !== "string" || !entry.resolved.startsWith(REGISTRY)) {
            return `${where} resolves to ${JSON.stringify(entry.resolved)}, not the npm registry`;
        }
    }
    // Lock file version 1 keeps the version of a non-registry package here
    if (isForeignSpec(entry.version)) return `${where} has version ${entry.version}`;
    for (const key of LOCK_DEPENDENCY_KEYS) {
        // In a v1 lock, "dependencies" holds package entries, not specs
        if (
            key === "dependencies" &&
            entry[key] &&
            typeof Object.values(entry[key])[0] === "object"
        ) {
            continue;
        }
        const found = findForeignSpec(entry[key], key);
        if (found) return `${where}: ${found}`;
    }
    return null;
}

function checkLock(text, name) {
    let lock;
    try {
        lock = JSON.parse(text);
    } catch {
        return `${name} can't be read`;
    }
    if (lock === null || typeof lock !== "object") return `${name} can't be read`;
    for (const [key, entry] of Object.entries(lock.packages ?? {})) {
        const problem = checkLockEntry(entry, `packages[${JSON.stringify(key)}]`);
        if (problem) return `${name}: ${problem}`;
    }
    // Lock file version 1: a tree of dependencies
    const walk = (tree, trail) => {
        for (const [key, entry] of Object.entries(tree ?? {})) {
            const where = `${trail}${key}`;
            const problem = checkLockEntry(entry, `dependencies[${JSON.stringify(where)}]`);
            if (problem) return problem;
            const nested = walk(entry?.dependencies, `${where} > `);
            if (nested) return nested;
        }
        return null;
    };
    const old = walk(lock.dependencies, "");
    return old ? `${name}: ${old}` : null;
}

/**
 * Check a cart's package files for anything an `npm install` would fetch or
 * link from somewhere other than the npm registry: a cart's own files, a git
 * repository or another host. Unpack refuses such a cart.
 *
 * @param {{ name: string, data: Buffer, isDir?: boolean }[]} entries
 * @returns {string | null}  What is wrong, naming the entry, or null
 */
function packageProblem(entries) {
    for (const entry of entries) {
        if (entry.isDir) continue;
        const base = foldName(entry.name.split("/").pop());
        const text = entry.data.toString("utf-8");
        let problem = null;
        if (base === "package.json") problem = checkPackageJson(text, entry.name);
        else if (base === "package-lock.json" || base === "npm-shrinkwrap.json") {
            problem = checkLock(text, entry.name);
        }
        if (problem) return problem;
    }
    return null;
}

module.exports = { packageProblem };
