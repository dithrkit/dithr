"use strict";

const { encodePng } = require("./png.js");

// dithr's logo: its name, dissolving into pixels at the foot. It is one colour, and
// is only ever made larger by whole numbers, so that its pixels stay what they are.
// After a change here, run tools/build-logo.js for the pictures in docs/.

/** The logo: a pixel for each "#" */
const LOGO = [
    "........####..####....####....####....................",
    "........####..####....####....####....................",
    "........####..........####....####....................",
    "........####..........####....####....................",
    "..##########..####..########..##########....####..####",
    "..##########..####..########..##########....####..####",
    "############..####..########..############..##########",
    "############..####..########..############..##########",
    "####....####..####....####....####....####..######....",
    "##.#....##.#...###.....###.....###.....###..##.###....",
    "####....####..####....####....####....####..####......",
    ".#.#.....#.#...#.#.....#.#.....#.#.....#.#...#.#......",
    "####....####..####....####....####....####..####......",
    ".#.#.....#.#...#.#.....#.#.....#.#.....#.#...#.#......",
    "#.#.#.#.#.#...#.#.....#.#.#...#.#.....#.#...#.#.......",
    ".#.#.#.#.#.#...#.#.....#.#.#...#.#.....#.#...#.#......",
    "..#.#.#.#.#...#.#.......#.#...#.#.....#.#...#.#.......",
    ".....#...#.......#.......#.......#.......#...#........",
];

/** The tab icon: the logo's d, drawn to fit 16x16 pixels */
const ICON = [
    "................",
    ".........###....",
    ".........###....",
    ".........###....",
    ".........###....",
    "....########....",
    "...#########....",
    "...#.#...###....",
    "...###...###....",
    "...#.#...#.#....",
    "...##.....##....",
    "...#.#...#.#....",
    "....#.#.#.#.....",
    ".....#...#......",
    "................",
    "................",
];

/** The logo on a light page, and on a dark one */
const ON_LIGHT = "#1d1f2e";
const ON_DARK = "#f4efe3";
/** What the icon's d is on: the black of a cartridge */
const ICON_BACK = "#14151d";

/** Pixels as an SVG path: a bar for each run of them in a row */
function pathOf(rows) {
    return rows
        .flatMap((row, y) =>
            [...row.matchAll(/#+/g)].map(
                ({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`,
            ),
        )
        .join("");
}

function svg(rows, scale, colour, back = "") {
    const w = rows[0].length;
    const h = rows.length;
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" ` +
        `viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${back}` +
        `<path fill="${colour}" d="${pathOf(rows)}"/></svg>\n`
    );
}

/** The logo as an SVG file, each of its pixels 5 wide, for a page as dark or light as said */
function logoSvg({ dark = false } = {}) {
    return svg(LOGO, 5, dark ? ON_DARK : ON_LIGHT);
}

/** The tab icon as an SVG file */
function iconSvg() {
    const back = `<path fill="${ICON_BACK}" d="M1 0h14v1h1v14h-1v1h-14v-1h-1v-14h1z"/>`;
    return svg(ICON, 2, ON_DARK, back);
}

/**
 * The icon's d in the middle of a filled square, as a PNG file, for the places that take
 * no SVG and cut the corners themselves: an avatar, or a phone's home screen.
 *
 * @param {number} size  Of the square, in pixels
 * @param {number} scale  How large each pixel of the d is
 * @returns {Buffer}
 */
function iconPng(size, scale) {
    const inked = ICON.filter((row) => row.includes("#"));
    const left = Math.min(...inked.map((row) => row.indexOf("#")));
    const right = Math.max(...inked.map((row) => row.lastIndexOf("#")));
    const d = inked.map((row) => row.slice(left, right + 1));
    const x0 = (size - d[0].length * scale) / 2;
    const y0 = (size - d.length * scale) / 2;
    if (!Number.isInteger(x0) || !Number.isInteger(y0) || x0 < 0 || y0 < 0) {
        throw new Error(`The icon can't be in the middle of ${size} pixels at ${scale} each.`);
    }

    const ink = Buffer.from(`${ON_DARK.slice(1)}ff`, "hex");
    const pixels = Buffer.alloc(size * size * 4, Buffer.from(`${ICON_BACK.slice(1)}ff`, "hex"));
    for (let y = 0; y < d.length * scale; y++) {
        for (let x = 0; x < d[0].length * scale; x++) {
            if (d[Math.floor(y / scale)][Math.floor(x / scale)] === "#") {
                ink.copy(pixels, ((y0 + y) * size + x0 + x) * 4);
            }
        }
    }
    return encodePng(size, size, pixels);
}

module.exports = { ICON, LOGO, iconPng, iconSvg, logoSvg };
