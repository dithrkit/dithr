"use strict";

const path = require("node:path");

/**
 * Decode the path component of an HTTP request target.
 * @param {string} reqUrl  Raw request target (`req.url`)
 * @returns {string | null} Decoded pathname, or null when it is malformed or
 *   contains a NUL byte (Node's fs functions throw synchronously on those)
 */
function decodeRequestPath(reqUrl) {
    let decoded;
    try {
        decoded = decodeURIComponent(new URL(reqUrl, "http://localhost").pathname);
    } catch {
        return null;
    }
    return decoded.includes("\0") ? null : decoded;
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
