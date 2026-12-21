"use strict";

// The names a cart file may hold, tried on a real disk. foldName says which two
// names are one name, and nameProblem refuses the names a disk would change.
// This makes a file for every name of the shape "k?k" and fails when the disk
// reads two of them as one file while foldName calls them two names.
//
// It checks the disk the tests run on, and takes some seconds there, so it runs
// only with DITHR_FS_NAMES=all: CI sets that, on Windows, macOS and Linux. Run
// by hand on 2026-12-21 on APFS, and on HFS+ on a disk image, with the name's
// odd character in the middle, at the end and at the start.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { foldName } = require("../lib/cart-files.js");
const { nameProblem } = require("../lib/cart-writer.js");

const ON_DISK = process.env.DITHR_FS_NAMES === "all";

const shown = (name) =>
    [...name]
        .map((ch) =>
            ch === "k" ? "k" : `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
        )
        .join(" ");

test("names that some disk reads as one name fold to one name", () => {
    for (const [one, other] of [
        ["node_moduleſ", "NODE_MODULES"],
        ["K", "k"], // the Kelvin sign
        ["ß", "ẞ"], // one name on APFS
        ["Ⴀ", "ა"], // one name on HFS+
        ["Ⴀ", "ⴀ"], // one name on APFS
        ["ა", "Ა"],
        ["é", "e\u0301"],
        ["ﬁle", "FILE"],
    ]) {
        assert.equal(foldName(one), foldName(other), `${shown(one)} and ${shown(other)}`);
    }
    assert.notEqual(foldName("a"), foldName("b"));
    assert.notEqual(foldName("é"), foldName("e"));
});

const skip = ON_DISK ? false : "set DITHR_FS_NAMES=all to try the names on this disk";
test("two names this disk reads as one file fold to one name", { skip }, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-names-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

    const made = new Map(); // a file's number on the disk -> the name it was made with
    const clashes = [];
    let count = 0;
    const put = (name) => {
        if (nameProblem(name)) return;
        const file = path.join(dir, name);
        const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
        if (stat) {
            // Never made, yet there: the disk reads it as a name made before
            const first = made.get(stat.ino);
            if (first === undefined || foldName(first) !== foldName(name)) {
                clashes.push(`${first === undefined ? "?" : shown(first)} and ${shown(name)}`);
            }
            return;
        }
        try {
            fs.writeFileSync(file, "", { flag: "wx" });
        } catch {
            // A name the disk refuses is no name it can confuse with another
            return;
        }
        made.set(fs.statSync(file, { bigint: true }).ino, name);
        count++;
    };

    // "kk" first: a character the disk ignores would make "k?k" that file
    put("kk");
    for (let code = 0x20; code <= 0xffff; code++) {
        if (code >= 0xd800 && code <= 0xdfff) continue;
        put(`k${String.fromCharCode(code)}k`);
    }

    assert.ok(count > 10000, `only ${count} files could be made in ${dir}`);
    assert.deepEqual(clashes, []);
});
