#!/usr/bin/env node
"use strict";

// Write the logo's pictures from packages/sdk/lib/logo.js: docs/logo-light.svg and
// docs/logo-dark.svg, which the README shows, and docs/avatar.png, the picture of
// the dithrkit account on GitHub, which is uploaded there by hand. Run it after
// changing that file.
//
// Usage: node tools/build-logo.js

const fs = require("node:fs");
const path = require("node:path");

const { iconPng, logoSvg } = require("../packages/sdk/lib/logo.js");

const DOCS = path.join(__dirname, "..", "docs");

/** Each picture's file and what it is to hold. A logo is named for the page it goes on. */
const PICTURES = [
    [path.join(DOCS, "logo-light.svg"), logoSvg()],
    [path.join(DOCS, "logo-dark.svg"), logoSvg({ dark: true })],
    [path.join(DOCS, "avatar.png"), iconPng(512, 24)],
];

module.exports = { PICTURES };

if (require.main === module) {
    for (const [file, source] of PICTURES) fs.writeFileSync(file, source);
}
