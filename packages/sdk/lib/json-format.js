"use strict";

/**
 * Serialize JSON the way Prettier formats it, so generated files pass
 * `prettier --check` without being rewritten on first save.
 *
 * Objects are always expanded, one key per line. Arrays that contain no
 * objects stay on one line when that line fits within printWidth; other
 * arrays expand.
 *
 * @param {unknown} value
 * @param {{ indent?: number, printWidth?: number }} [options]
 * @returns {string}  Formatted JSON with a trailing newline
 */
function formatJson(value, { indent = 2, printWidth = 100 } = {}) {
    // One-line form of an array with no objects in it, or null
    function inlineArray(item) {
        const parts = [];
        for (const entry of item) {
            if (Array.isArray(entry)) {
                const inner = inlineArray(entry);
                if (inner === null) return null;
                parts.push(inner);
            } else if (entry !== null && typeof entry === "object") {
                return null;
            } else {
                parts.push(JSON.stringify(entry));
            }
        }
        return `[${parts.join(", ")}]`;
    }

    // prefix: text before the value on its line; suffix: text after it
    function format(item, depth, prefix, suffix) {
        const pad = " ".repeat(indent * depth);
        const innerPad = " ".repeat(indent * (depth + 1));

        if (Array.isArray(item)) {
            if (item.length === 0) return "[]";
            const inline = inlineArray(item);
            if (
                inline !== null &&
                pad.length + prefix.length + inline.length + suffix.length <= printWidth
            ) {
                return inline;
            }
            const lines = item.map(
                (entry, i) =>
                    innerPad +
                    format(entry, depth + 1, "", i < item.length - 1 ? "," : "") +
                    (i < item.length - 1 ? "," : ""),
            );
            return `[\n${lines.join("\n")}\n${pad}]`;
        }

        if (item !== null && typeof item === "object") {
            const entries = Object.entries(item).filter(([, entry]) => entry !== undefined);
            if (entries.length === 0) return "{}";
            const lines = entries.map(([key, entry], i) => {
                const keyText = `${JSON.stringify(key)}: `;
                const comma = i < entries.length - 1 ? "," : "";
                return innerPad + keyText + format(entry, depth + 1, keyText, comma) + comma;
            });
            return `{\n${lines.join("\n")}\n${pad}}`;
        }

        return JSON.stringify(item);
    }

    return format(value, 0, "", "") + "\n";
}

module.exports = { formatJson };
