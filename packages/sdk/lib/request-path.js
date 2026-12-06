"use strict";

const path = require("node:path");

/**
 * Decode the path component of an HTTP request target.
 * @param {string} reqUrl  Raw request target (`req.url`)
 * @returns {string | null} Decoded pathname, or null when it is malformed
 */
function decodeRequestPath(reqUrl) {
    try {
        return decodeURIComponent(new URL(reqUrl, "http://localhost").pathname);
    } catch {
        return null;
    }
}

/**
 * Check that `target` is `root` itself or a path inside it. A plain prefix
 * check is not enough: `/srv/web-secret` starts with `/srv/web`.
 * @param {string} root    Absolute, normalised directory
 * @param {string} target  Absolute, normalised path
 * @returns {boolean}
 */
function isInside(root, target) {
    return target === root || target.startsWith(root + path.sep);
}

module.exports = { decodeRequestPath, isInside };
