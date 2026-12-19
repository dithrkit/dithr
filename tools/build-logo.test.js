"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const { ICON, LOGO, iconPng, iconSvg } = require("../packages/sdk/lib/logo.js");
const { decodePng } = require("../packages/sdk/lib/png.js");
const { PICTURES } = require("./build-logo.js");

test("the logo's pictures are what packages/sdk/lib/logo.js gives", () => {
    for (const [file, source] of PICTURES) {
        const stale = `${file} is out of date: run node tools/build-logo.js`;
        if (Buffer.isBuffer(source)) {
            // By their pixels: versions of Node can pack the same ones differently
            const [saved, made] = [fs.readFileSync(file), source].map(decodePng);
            assert.deepEqual([saved.width, saved.height], [made.width, made.height], stale);
            assert.ok(saved.pixels.equals(made.pixels), stale);
        } else {
            const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
            assert.ok(text === source, stale);
        }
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

test("the icon as a PNG has its d whole and in the middle", () => {
    const { width, height, pixels } = decodePng(iconPng(180, 8));
    assert.deepEqual([width, height], [180, 180]);
    const xs = [];
    const ys = [];
    for (let i = 0; i < width * height; i++) {
        const colour = pixels.toString("hex", i * 4, i * 4 + 4);
        if (colour === "14151dff") continue;
        assert.equal(colour, "f4efe3ff");
        xs.push(i % width);
        ys.push(Math.floor(i / width));
    }
    assert.equal(xs.length, ICON.join("").replaceAll(".", "").length * 8 * 8);
    const ends = (list) => list.reduce(([a, b], n) => [Math.min(a, n), Math.max(b, n)], [180, 0]);
    for (const [first, last] of [ends(xs), ends(ys)]) assert.equal(first, 179 - last);

    assert.throws(() => iconPng(180, 9), /middle of 180 pixels/);
    assert.throws(() => iconPng(64, 8), /middle of 64 pixels/);
});
