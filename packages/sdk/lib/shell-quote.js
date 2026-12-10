"use strict";

/**
 * A folder name as it can be pasted after `cd` in a shell. A plain name is
 * returned as it is; anything else is quoted so the shell reads it as one
 * word and runs nothing in it. On Windows a name holding a character that
 * even double quotes don't make safe gives null: say it in words instead.
 *
 * @param {string} name
 * @param {string} [platform]  process.platform
 * @returns {string | null}
 */
function quoteForCd(name, platform = process.platform) {
    if (/^[A-Za-z0-9._/\\-]+$/.test(name) && !name.startsWith("-")) return name;
    if (platform === "win32") {
        return /["%^!&|<>\r\n]/.test(name) ? null : `"${name}"`;
    }
    return `'${name.replace(/'/g, "'\\''")}'`;
}

module.exports = { quoteForCd };
