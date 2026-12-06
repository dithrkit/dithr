"use strict";

// Kept to syntax old Node versions can parse: this runs before anything else
// so it can tell users of an unsupported Node what to do.

/**
 * Parse "v20.11.0", "20.11.0" or ">=22.14.0" into [major, minor, patch].
 * @param {string} text
 * @returns {number[]}
 */
function parseVersion(text) {
    const match = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(text));
    if (!match) return [0, 0, 0];
    return [Number(match[1]), Number(match[2] || 0), Number(match[3] || 0)];
}

/**
 * Whether version `current` is at least `minimum`.
 * @param {string} current
 * @param {string} minimum
 * @returns {boolean}
 */
function isAtLeast(current, minimum) {
    const cur = parseVersion(current);
    const min = parseVersion(minimum);
    for (let i = 0; i < 3; i++) {
        if (cur[i] !== min[i]) return cur[i] > min[i];
    }
    return true;
}

/** Minimum Node version, from the SDK's engines field. */
function minimumNode() {
    return parseVersion(require("../package.json").engines.node).join(".");
}

/**
 * Exit with advice when Node is older than the SDK supports. npm skips the
 * runtime packages on an unsupported Node, so commands would otherwise fail
 * later with a misleading "not installed" message.
 * @param {{ current?: string, error?: (msg: string) => void, exit?: (code: number) => void }} [opts]
 * @returns {boolean} true when the version is supported
 */
function checkNodeVersion(opts) {
    const options = opts || {};
    const current = options.current || process.versions.node;
    const error = options.error || console.error;
    const exit = options.exit || process.exit;
    const minimum = minimumNode();

    if (isAtLeast(current, minimum)) return true;

    error(`dithrkit needs Node.js ${minimum} or newer; this is Node.js ${current}.`);
    error("On older versions npm skips installing the dithr runtime packages.");
    error("Update Node.js (https://nodejs.org/), then run npm install again.");
    exit(1);
    return false;
}

module.exports = { checkNodeVersion, isAtLeast, minimumNode, parseVersion };
