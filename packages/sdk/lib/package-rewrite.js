"use strict";

/**
 * What `dithrkit unpack` keeps of a cart's package.json. A cart file may come
 * from a stranger, and `npm install` can fetch and run whatever package.json
 * and a lock file name. So nothing is trusted: the result is built from the
 * few fields below, and every other field is left out.
 */

// The SDK's own project template: scripts are kept only when identical
const TEMPLATE_SCRIPTS = {
    start: "dithrkit dev",
    build: "dithrkit build",
    serve: "dithrkit serve",
    lint: "eslint src/",
    "lint:fix": "eslint src/ --fix",
    format: "prettier --write .",
    "format:check": "prettier --check .",
    typecheck: "tsc --noEmit",
};
// npm 11 blocks dependency install scripts unless approved; esbuild needs its own
const TEMPLATE_ALLOW_SCRIPTS = { esbuild: true };

const NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const VERSION = "v?\\d+(?:\\.(?:\\d+|[xX*])){0,2}(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?";
const COMPARATOR = `(?:[\\^~]|[<>]=?|=)?\\s?${VERSION}`;
const RANGE = `${COMPARATOR}(?:\\s+${COMPARATOR}|\\s+-\\s+${VERSION})*`;
const SEMVER = new RegExp(`^(?:[*xX]|${RANGE}(?:\\s*\\|\\|\\s*${RANGE})*)$`);
const DIST_TAG = /^[A-Za-z][A-Za-z0-9._-]{0,63}$/;
// Words npm reads as the start of a non-registry spec
const NOT_A_TAG = /^(?:file|link|git|github|gitlab|bitbucket|gist|workspace|npm|http|https|ssh)$/i;

/** A registry version range or dist-tag, and nothing else */
function isRegistrySpec(spec) {
    if (typeof spec !== "string" || spec.length > 100) return false;
    if (SEMVER.test(spec)) return true;
    return DIST_TAG.test(spec) && !NOT_A_TAG.test(spec);
}

/**
 * @param {string} text  The cart's package.json
 * @returns {{ data: string | null, dropped: string[] }}  The rewritten file
 *   (null when the cart's could not be read at all) and what it leaves out
 */
function rewritePackageJson(text) {
    const dropped = [];
    let pkg;
    try {
        pkg = JSON.parse(text);
    } catch {
        pkg = null;
    }
    if (pkg === null || typeof pkg !== "object" || Array.isArray(pkg)) {
        return { data: null, dropped: ["the whole file (it can't be read)"] };
    }

    const out = {};
    const keep = (key, ok) => {
        if (!(key in pkg)) return;
        if (ok(pkg[key])) out[key] = pkg[key];
        else dropped.push(key);
    };
    keep("name", (v) => typeof v === "string" && NAME.test(v) && v.length <= 214);
    keep("version", (v) => typeof v === "string" && SEMVER.test(v) && /^v?\d/.test(v));
    keep("description", (v) => typeof v === "string" && v.length <= 500);
    keep("private", (v) => typeof v === "boolean");
    keep("type", (v) => v === "module" || v === "commonjs");
    keep("license", (v) => typeof v === "string" && v.length <= 100);
    keep("author", (v) => typeof v === "string" && v.length <= 200);

    if (pkg.scripts && typeof pkg.scripts === "object" && !Array.isArray(pkg.scripts)) {
        const scripts = {};
        for (const [key, value] of Object.entries(pkg.scripts)) {
            if (Object.hasOwn(TEMPLATE_SCRIPTS, key) && TEMPLATE_SCRIPTS[key] === value) {
                scripts[key] = value;
            } else {
                dropped.push(`scripts.${key}`);
            }
        }
        if (Object.keys(scripts).length > 0) out.scripts = scripts;
    } else if ("scripts" in pkg) {
        dropped.push("scripts");
    }

    for (const table of ["dependencies", "devDependencies"]) {
        const deps = pkg[table];
        if (deps === undefined) continue;
        if (deps === null || typeof deps !== "object" || Array.isArray(deps)) {
            dropped.push(table);
            continue;
        }
        const kept = {};
        for (const [dep, spec] of Object.entries(deps)) {
            if (NAME.test(dep) && isRegistrySpec(spec)) kept[dep] = spec;
            else dropped.push(`${table}.${dep}`);
        }
        if (Object.keys(kept).length > 0) out[table] = kept;
    }

    // Only the approval the SDK's own template carries
    if ("allowScripts" in pkg) {
        const allow = pkg.allowScripts;
        if (
            allow &&
            typeof allow === "object" &&
            JSON.stringify(allow) === JSON.stringify(TEMPLATE_ALLOW_SCRIPTS)
        ) {
            out.allowScripts = { ...TEMPLATE_ALLOW_SCRIPTS };
        } else {
            dropped.push("allowScripts");
        }
    }

    const handled = new Set([...Object.keys(out), ...dropped.map((d) => d.split(".")[0])]);
    for (const key of Object.keys(pkg)) {
        if (!handled.has(key) && key !== "scripts") dropped.push(key);
    }
    return { data: JSON.stringify(out), dropped };
}

module.exports = {
    TEMPLATE_ALLOW_SCRIPTS,
    TEMPLATE_SCRIPTS,
    isRegistrySpec,
    rewritePackageJson,
};
