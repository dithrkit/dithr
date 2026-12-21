#!/usr/bin/env node
"use strict";

// Writes shell_text.ts of packages/editor/src from templates/shell.html, the
// page a web export is made with: CUSTOMIZE on the settings' CART page gives a
// project its own copy of it. Run it after a change to the page:
//
//     node packages/sdk/scripts/build-shell-text.js
//
// test/web-shell.test.js fails while the file is not what this writes.

const fs = require("node:fs");
const path = require("node:path");
const prettier = require("prettier");

const SHELL = path.resolve(__dirname, "..", "templates", "shell.html");
const TEXT = path.resolve(__dirname, "..", "..", "editor", "src", "shell_text.ts");

const HEAD = `// ─── The built-in web page ───────────────────────────────────────────────────
//
// Written by packages/sdk/scripts/build-shell-text.js from the SDK's
// templates/shell.html. Do not edit it: change the page, and run the script.
`;

/** The text of shell_text.ts for the text of a shell.html. */
async function shellText(html) {
    const text = `${HEAD}
/** The page a web export is made with when the cart names none. */
export const SHELL_HTML = ${JSON.stringify(html)};
`;
    const config = await prettier.resolveConfig(TEXT, { editorconfig: true });

    return prettier.format(text, { ...config, filepath: TEXT });
}

/** A file's text with the line ends git may have changed on Windows put back. */
function read(file) {
    return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

module.exports = { SHELL, TEXT, read, shellText };

if (require.main === module) {
    shellText(read(SHELL)).then((text) => {
        fs.writeFileSync(TEXT, text);
        console.log(`Wrote ${path.relative(process.cwd(), TEXT)}`);
    });
}
