#!/usr/bin/env node
"use strict";

// Write the logo's pictures that the README shows, docs/logo-light.svg and
// docs/logo-dark.svg, from packages/sdk/lib/logo.js. Run it after changing that.
//
// Usage: node tools/build-logo.js

const fs = require("node:fs");
const path = require("node:path");

const { logoSvg } = require("../packages/sdk/lib/logo.js");

const DOCS = path.join(__dirname, "..", "docs");

/** Each picture's file and what it is to hold: named for the page it goes on */
const PICTURES = [
    [path.join(DOCS, "logo-light.svg"), logoSvg()],
    [path.join(DOCS, "logo-dark.svg"), logoSvg({ dark: true })],
];

module.exports = { PICTURES };

if (require.main === module) {
    for (const [file, source] of PICTURES) fs.writeFileSync(file, source);
}
