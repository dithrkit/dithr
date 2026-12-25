"use strict";

// What makes a game's web page an app that a phone or a computer can install: the
// manifest, the icons, and the tags in the page that lead to them. And the tags that
// a preview of a link to the page is made from.

const fs = require("node:fs");
const path = require("node:path");
const { iconFile } = require("./cart-files.js");
const { shares } = require("./cartridge.js");
const { iconPng } = require("./logo.js");
const { decodePng, encodePng } = require("./png.js");
const { escapeHtml } = require("./web-shell.js");

const MANIFEST_NAME = "manifest.json";
/** The icons' sizes: an iPhone's home screen, and the two Android asks for */
const APPLE_SIZE = 180;
const ICON_SIZES = [192, 512];
/** How large each pixel of dithr's own icon is at each size, which leaves room round it */
const LOGO_SCALES = { 180: 8, 192: 8, 512: 22 };

const MIN_ICON = 16;
const MAX_ICON = { width: 512, height: 512 };
const MAX_ICON_BYTES = 1024 * 1024;
/** The colour of the page round the game, as shell.html has it */
const PAGE_COLOUR = "#111111";

const iconName = (size) => `icon-${size}.png`;

/**
 * The icon that cart.json names as web.icon, or null when it names none.
 *
 * @param {string} cartDir  Directory containing cart.json
 * @param {{ web?: { icon?: unknown } }} cart  Its cart.json
 * @returns {{ width: number, height: number, pixels: Buffer } | null}
 * @throws {Error} One line naming the file and what is wrong with it
 */
function readIcon(cartDir, cart) {
    const icon = iconFile(cartDir, cart);
    if (icon === null) return null;
    const file = path.resolve(cartDir, icon);
    if (fs.statSync(file).size > MAX_ICON_BYTES) {
        throw new Error(`The icon ${icon} is over 1 MiB.`);
    }
    return decodeIcon(fs.readFileSync(file), icon);
}

/** An icon's pixels, from its file's bytes; `name` is for the errors. */
function decodeIcon(data, name) {
    let art;
    try {
        art = decodePng(data, MAX_ICON);
    } catch (error) {
        throw new Error(`Cannot use the icon ${name}: ${error.message}.`);
    }
    if (art.width !== art.height || art.width < MIN_ICON) {
        throw new Error(
            `Cannot use the icon ${name}: it is ${art.width}x${art.height} pixels, and has to be ` +
                `square, from ${MIN_ICON} to ${MAX_ICON.width} pixels a side.`,
        );
    }
    return art;
}

/**
 * An icon at a size, filling it: phones cut the corners themselves, and put a colour of
 * their own behind clear parts, so those show the page's. Each pixel gets the colours it
 * covers, in their shares, so art at a whole-number scale stays exactly as it was drawn.
 */
function drawIcon(art, size) {
    const back = Buffer.from(PAGE_COLOUR.slice(1), "hex");
    const places = shares(art.width, size);
    const pixels = Buffer.alloc(size * size * 4, 255);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const sum = [0, 0, 0];
            for (const [row, rowShare] of places[y]) {
                for (const [col, colShare] of places[x]) {
                    const at = (row * art.width + col) * 4;
                    const cover = art.pixels[at + 3] / 255;
                    for (let i = 0; i < 3; i++) {
                        const colour = art.pixels[at + i] * cover + back[i] * (1 - cover);
                        sum[i] += colour * rowShare * colShare;
                    }
                }
            }
            sum.forEach((value, i) => (pixels[(y * size + x) * 4 + i] = Math.round(value)));
        }
    }
    return encodePng(size, size, pixels);
}

/** Which way round a phone should hold the game: undefined for one that turns with it. */
function orientationOf(display) {
    const { width = 320, height = 180, scaleMode } = display ?? {};
    if (scaleMode === "expand" || width === height) return undefined;
    return width > height ? "landscape" : "portrait";
}

/**
 * The files that make a page installable, to go beside its index.html.
 *
 * @param {{ title?: unknown, description?: unknown, display?: object }} cart  Its cart.json
 * @param {{ width: number, height: number, pixels: Buffer } | null} [icon]  As readIcon
 *     gives it; dithr's own for a cart without
 * @returns {{ name: string, data: Buffer }[]}
 */
function appFiles(cart, icon = null) {
    const text = (value) => (typeof value === "string" && value ? value : undefined);
    const manifest = {
        name: text(cart.title) ?? "dithr",
        description: text(cart.description),
        // From the manifest's own address, so that each game in a folder of its own on one
        // site is an app of its own. Without an `id`, start_url is what tells them apart.
        start_url: "./",
        scope: "./",
        // An iPhone knows no "fullscreen", and takes it as "standalone"
        display: "fullscreen",
        orientation: orientationOf(cart.display),
        background_color: PAGE_COLOUR,
        theme_color: PAGE_COLOUR,
        icons: ICON_SIZES.flatMap((size) =>
            ["any", "maskable"].map((purpose) => ({
                src: iconName(size),
                sizes: `${size}x${size}`,
                type: "image/png",
                purpose,
            })),
        ),
    };
    return [
        { name: MANIFEST_NAME, data: Buffer.from(`${JSON.stringify(manifest, null, 4)}\n`) },
        ...[APPLE_SIZE, ...ICON_SIZES].map((size) => ({
            name: iconName(size),
            data: icon ? drawIcon(icon, size) : iconPng(size, LOGO_SCALES[size]),
        })),
    ];
}

/** The tags of a page that has the files of appFiles beside it. */
function appTags({ title }) {
    return [
        `<link rel="manifest" href="${MANIFEST_NAME}" />`,
        `<link rel="icon" type="image/png" href="${iconName(ICON_SIZES[0])}" />`,
        `<link rel="apple-touch-icon" href="${iconName(APPLE_SIZE)}" />`,
        `<meta name="theme-color" content="${PAGE_COLOUR}" />`,
        // For an iPhone before iOS 26. Its status bar is above the game, not over it
        '<meta name="apple-mobile-web-app-capable" content="yes" />',
        '<meta name="apple-mobile-web-app-status-bar-style" content="black" />',
        `<meta name="apple-mobile-web-app-title" content="${escapeHtml(title)}" />`,
    ];
}

/**
 * What a chat or a search shows of a link to a page: its title, a description and a picture.
 * They read the page and run none of its scripts, so these have to be in it.
 *
 * @param {{ title: string, description?: string, url?: string,
 *     image?: { url: string, width: number, height: number } }} page  Whole addresses
 * @returns {string[]}
 */
function previewTags({ title, description, url, image }) {
    const tags = [];
    const add = (kind, name, content) =>
        tags.push(`<meta ${kind}="${name}" content="${escapeHtml(content)}" />`);
    if (description) add("name", "description", description);
    add("property", "og:type", "website");
    add("property", "og:title", title);
    if (description) add("property", "og:description", description);
    if (url) add("property", "og:url", url);
    if (image) {
        add("property", "og:image", image.url);
        add("property", "og:image:width", image.width);
        add("property", "og:image:height", image.height);
    }
    add("name", "twitter:card", image ? "summary_large_image" : "summary");
    return tags;
}

/** Whether a page has a manifest of its own, and so its own way to be installed. */
function hasManifest(html) {
    return /<link\b[^>]*\brel=(["']?)manifest\b/i.test(html);
}

/**
 * Those of the tags that a page has none of, so that an author's own icon or preview stays
 * the only one. Its preview is taken as a whole: a title of ours beside its picture would
 * be half of each.
 */
function missingTags(html, tags) {
    const has = (attribute, value) =>
        new RegExp(`<(?:link|meta)\\b[^>]*\\b${attribute}=(["']?)${value}`, "i").test(html);
    const previewed = has("(?:property|name)", "(?:og|twitter):");
    return tags.filter((tag) => {
        const [, attribute, value] = /\b(rel|name|property)="([^"]+)"/.exec(tag);
        if (/^(?:og|twitter):/.test(value)) return !previewed;
        if (value === "icon") return !has("rel", "(?:shortcut )?icon\\b");
        return !has(attribute, `${value}(?![\\w:-])`);
    });
}

/**
 * Put those of the tags that a page doesn't have at the end of its head.
 *
 * @param {string} html
 * @param {string[]} tags
 * @returns {string | null}  Null for a page that doesn't say where its head ends
 */
function withHeadTags(html, tags) {
    const end = /[ \t]*<\/head\s*>/i.exec(html);
    if (!end) return null;
    const lines = missingTags(html, tags)
        .map((tag) => `        ${tag}\n`)
        .join("");
    return html.slice(0, end.index) + lines + html.slice(end.index);
}

module.exports = {
    appFiles,
    appTags,
    decodeIcon,
    hasManifest,
    previewTags,
    readIcon,
    withHeadTags,
};
