"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** The editor bundle the SDK ships (editor/), written when the SDK is packed. */
const BUNDLE_DIR = path.resolve(__dirname, "..", "editor");

/** The editor's sources, present in a checkout of the dithr repository. */
const SOURCE_DIR = path.resolve(__dirname, "..", "..", "editor");

/**
 * The folder of the editor bundle that `dithr-dev --editor` runs. In a
 * checkout of the repository it is bundled from the sources first, so
 * changes to the editor show up.
 *
 * @param {string} [bundleDir]
 * @param {string} [sourceDir]
 * @returns {string | undefined} undefined when there is no bundle
 */
function editorBundle(bundleDir = BUNDLE_DIR, sourceDir = SOURCE_DIR) {
    if (fs.existsSync(path.join(sourceDir, "src", "main.ts"))) {
        // scripts/ is not published: only a checkout gets here
        require("../scripts/bundle-editor.js").bundleEditor(bundleDir, sourceDir);
    }
    return fs.existsSync(path.join(bundleDir, "main.js")) ? bundleDir : undefined;
}

/**
 * Arguments for `dithr-dev`: the editor on the project.
 *
 * @param {string} cartJson - The project's cart.json.
 * @param {string} editorDir - The editor bundle's folder.
 * @returns {string[]}
 */
function devRuntimeArgs(cartJson, editorDir) {
    return ["--editor", editorDir, cartJson];
}

module.exports = { editorBundle, devRuntimeArgs };
