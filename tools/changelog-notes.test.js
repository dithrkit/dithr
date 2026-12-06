"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { baseVersion, extractNotes } = require("./changelog-notes.js");

const CHANGELOG = [
    "# Changelog",
    "",
    "## Unreleased",
    "",
    "- Pending change.",
    "",
    "## 1.2.0",
    "",
    "### Added",
    "",
    "- New thing.",
    "",
    "### Fixed",
    "",
    "- Old bug.",
    "",
    "## 1.1.0",
    "",
    "- Earlier release.",
    "",
].join("\n");

test("baseVersion strips the v prefix and pre-release suffix", () => {
    assert.equal(baseVersion("v1.2.0"), "1.2.0");
    assert.equal(baseVersion("v1.2.0-rc.3"), "1.2.0");
    assert.equal(baseVersion("1.2.0"), "1.2.0");
    assert.throws(() => baseVersion("latest"), /not a release tag/);
    assert.throws(() => baseVersion("v1.2"), /not a release tag/);
});

test("extractNotes returns only the matching section", () => {
    assert.equal(
        extractNotes(CHANGELOG, "v1.2.0"),
        "### Added\n\n- New thing.\n\n### Fixed\n\n- Old bug.\n",
    );
});

test("extractNotes uses the base version for pre-release tags", () => {
    assert.equal(extractNotes(CHANGELOG, "v1.2.0-rc.1"), extractNotes(CHANGELOG, "v1.2.0"));
});

test("extractNotes reads the last section to end of file", () => {
    assert.equal(extractNotes(CHANGELOG, "v1.1.0"), "- Earlier release.\n");
});

test("extractNotes fails when the section is missing or empty", () => {
    assert.throws(() => extractNotes(CHANGELOG, "v9.9.9"), /no "## 9.9.9" section/);
    assert.throws(() => extractNotes("## 2.0.0\n\n## 1.0.0\n- x\n", "v2.0.0"), /is empty/);
});

test("extractNotes does not match a version that only shares a prefix", () => {
    assert.throws(() => extractNotes("## 1.2.10\n\n- x\n", "v1.2.1"), /no "## 1.2.1" section/);
});

test("the repository CHANGELOG has a section for every released version", () => {
    const changelog = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
    const versions = [...changelog.matchAll(/^## (\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
    assert.ok(versions.length > 0);
    for (const version of versions) {
        assert.ok(extractNotes(changelog, `v${version}`).length > 0);
    }
});

test("CLI prints notes and exits non-zero for a missing version", () => {
    const script = path.join(__dirname, "changelog-notes.js");
    const changelog = path.join(__dirname, "..", "CHANGELOG.md");
    const out = execFileSync(process.execPath, [script, "v0.6.0-rc.2", changelog], {
        encoding: "utf8",
    });
    assert.match(out, /^### Added/);
    assert.throws(
        () => execFileSync(process.execPath, [script, "v99.0.0", changelog], { stdio: "pipe" }),
        /no "## 99.0.0" section/,
    );
});
