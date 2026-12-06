#!/usr/bin/env node
"use strict";

// Print the CHANGELOG.md section for a release tag, for use as GitHub
// release notes. Pre-release tags use their base version's section, so
// v1.2.3-rc.1 reads "## 1.2.3".
//
// Usage: node tools/changelog-notes.js <tag> [changelog-path]

const fs = require("node:fs");
const path = require("node:path");

function baseVersion(tag) {
    const match = /^v?(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(tag);
    if (!match) {
        throw new Error(`"${tag}" is not a release tag like v1.2.3 or v1.2.3-rc.1`);
    }
    return match[1];
}

function extractNotes(changelog, tag) {
    const version = baseVersion(tag);
    const lines = changelog.split(/\r?\n/);
    const heading = `## ${version}`;
    const start = lines.findIndex((line) => line.trim() === heading);
    if (start === -1) {
        throw new Error(`CHANGELOG.md has no "${heading}" section`);
    }
    let end = lines.findIndex((line, i) => i > start && /^## /.test(line));
    if (end === -1) {
        end = lines.length;
    }
    const notes = lines
        .slice(start + 1, end)
        .join("\n")
        .trim();
    if (notes === "") {
        throw new Error(`CHANGELOG.md section "${heading}" is empty`);
    }
    return notes + "\n";
}

module.exports = { baseVersion, extractNotes };

if (require.main === module) {
    const tag = process.argv[2];
    const file = process.argv[3] || path.join(__dirname, "..", "CHANGELOG.md");
    if (!tag) {
        console.error("Usage: node tools/changelog-notes.js <tag> [changelog-path]");
        process.exit(2);
    }
    try {
        process.stdout.write(extractNotes(fs.readFileSync(file, "utf8"), tag));
    } catch (err) {
        console.error(`error: ${err.message}`);
        process.exit(1);
    }
}
