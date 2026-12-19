"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const { ICON, LOGO, iconSvg } = require("../packages/sdk/lib/logo.js");
const { PICTURES } = require("./build-logo.js");

test("the logo's pictures are what packages/sdk/lib/logo.js gives", () => {
    for (const [file, source] of PICTURES) {
        const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
        assert.ok(text === source, `${file} is out of date: run node tools/build-logo.js`);
    }
});

test("the logo and the icon are whole rows of pixels", () => {
    for (const [rows, w, h] of [
        [LOGO, 54, 18],
        [ICON, 16, 16],
    ]) {
        assert.equal(rows.length, h);
        for (const row of rows) assert.match(row, new RegExp(`^[.#]{${w}}$`));
    }
    // As many pixels in the path as in the rows
    const count = (text, pattern, value) =>
        [...text.matchAll(pattern)].reduce((sum, found) => sum + value(found), 0);
    const d = iconSvg().match(/fill="#f4efe3" d="([^"]*)"/)[1];
    assert.equal(
        count(d, /h(\d+)v1/g, (found) => Number(found[1])),
        count(ICON.join(""), /#/g, () => 1),
    );
});
