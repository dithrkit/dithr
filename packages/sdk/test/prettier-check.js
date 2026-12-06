"use strict";

const fs = require("node:fs");
const path = require("node:path");
const prettier = require("prettier");

/**
 * List files in a scaffolded project that Prettier would reformat, using the
 * project's own .prettierrc and .editorconfig.
 *
 * @param {string} projectDir
 * @returns {Promise<string[]>}  Relative paths of unformatted files
 */
async function unformattedFiles(projectDir) {
    const unformatted = [];
    async function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "node_modules") await walk(fullPath);
                continue;
            }
            const info = await prettier.getFileInfo(fullPath);
            if (info.ignored || !info.inferredParser) continue;
            const config = await prettier.resolveConfig(fullPath, { editorconfig: true });
            const source = fs.readFileSync(fullPath, "utf-8");
            if (!(await prettier.check(source, { ...config, filepath: fullPath }))) {
                unformatted.push(path.relative(projectDir, fullPath));
            }
        }
    }
    await walk(projectDir);
    return unformatted;
}

module.exports = { unformattedFiles };
