#!/usr/bin/env node
/**
 * @file  generate-pages-index.js
 * @brief Makes the pages of the GitHub Pages site: one that lists every cart file in
 *        <siteDir>/carts/, by the title in its cart.json, and one for each cart that
 *        plays it, at an address of its own to share: <siteDir>/<cart file's name>/.
 *
 * Usage:  node tools/generate-pages-index.js <siteDir> [siteUrl]
 *
 * <siteDir> holds the cart-free player (dithr.js, dithr.wasm) and carts/*.dithr. A
 * picture beside a cart, with its name and .png, is its cover in the list and in a
 * preview of a link to its page, which needs [siteUrl], where the site will be.
 * Writes index.html, dithr-web.js, NOTICES.txt, the logo and the icons beside them, and
 * a folder for each cart.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readCartFile } = require("../packages/sdk/lib/cart-reader.js");
const { decodePng, encodePng } = require("../packages/sdk/lib/png.js");
const { iconPng, iconSvg, logoSvg } = require("../packages/sdk/lib/logo.js");
const { webConfigScript } = require("../packages/sdk/lib/web-config.js");
const { escapeHtml, renderShell } = require("../packages/sdk/lib/web-shell.js");

const TEMPLATES = path.resolve(__dirname, "..", "packages", "sdk", "templates");
const SHELL = path.join(TEMPLATES, "shell.html");
/** How wide a link's picture is at least, in pixels */
const PREVIEW_WIDTH = 1200;

/**
 * The carts in <siteDir>/carts, each with the title and description from
 * its cart.json, the page it gets, and the cover beside it if there is one,
 * sorted by title.
 *
 * @param {string} siteDir
 * @returns {{ url: string, page: string, title: string, description?: string, cover?: string }[]}
 */
function listCarts(siteDir) {
    const cartsDir = path.join(siteDir, "carts");
    const names = fs.existsSync(cartsDir)
        ? fs.readdirSync(cartsDir).filter((name) => name.toLowerCase().endsWith(".dithr"))
        : [];
    const carts = names.map((name) => {
        let manifest;
        try {
            const entries = readCartFile(fs.readFileSync(path.join(cartsDir, name)));
            const entry = entries.find((e) => e.name === "cart.json" && !e.isDir);
            if (!entry) throw new Error("it has no cart.json");
            manifest = JSON.parse(entry.data.toString("utf-8"));
        } catch (error) {
            throw new Error(`carts/${name}: ${error.message}`);
        }
        const title = typeof manifest.title === "string" && manifest.title ? manifest.title : name;
        const stem = path.parse(name).name;
        const cart = {
            url: `carts/${encodeURIComponent(name)}`,
            page: `${encodeURIComponent(stem)}/`,
            title,
        };
        if (typeof manifest.description === "string" && manifest.description) {
            cart.description = manifest.description;
        }
        const cover = `${stem}.png`;
        if (fs.existsSync(path.join(cartsDir, cover))) {
            cart.cover = `carts/${encodeURIComponent(cover)}`;
        }
        return cart;
    });
    return carts.sort((a, b) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url));
}

/** Tags put into a page's head, after its title. */
function withHead(html, tags) {
    const page = html.replace("</title>", () => `</title>\n        ${tags.join("\n        ")}`);
    if (page === html) throw new Error("The player page has no title to put tags after.");
    return page;
}

/** The icons, for a page whose site is at `root`. The second is for an iPhone's home screen, which takes no SVG */
function iconTags(root) {
    return [
        `<link rel="icon" type="image/svg+xml" href="${root}icon.svg" />`,
        `<link rel="apple-touch-icon" href="${root}icon-180.png" />`,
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

/** The list's page as dithr's own site has it: with the logo over the heading. */
function withLogo(html, heading) {
    const logo =
        '<img src="logo.svg" alt="dithr" width="270" height="90" ' +
        'style="display: block; margin-bottom: 1rem" />';
    const page = html.replace(/<h1>[^<]*<\/h1>/, () => `<h1>${logo}${escapeHtml(heading)}</h1>`);
    if (!page.includes(logo)) throw new Error("The player page has no heading for the logo.");
    return page;
}

/**
 * A cover made larger by a whole number, so that its pixels stay sharp: previews of a link
 * are drawn at about 1200 pixels across, and some places take no picture as small as a cover.
 *
 * @param {Buffer} png
 * @returns {{ data: Buffer, width: number, height: number }}
 */
function enlargeCover(png) {
    const cover = decodePng(png);
    const scale = Math.max(1, Math.ceil(PREVIEW_WIDTH / cover.width));
    const width = cover.width * scale;
    const height = cover.height * scale;
    const pixels = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (Math.floor(y / scale) * cover.width + Math.floor(x / scale)) * 4;
            cover.pixels.copy(pixels, (y * width + x) * 4, from, from + 4);
        }
    }
    return { data: encodePng(width, height, pixels), width, height };
}

/**
 * Write a cart's own page, <siteDir>/<name>/index.html, and the picture for previews of its
 * link. The page plays the same cart file as every other, from the same address: a player's
 * saves are kept by it.
 *
 * @param {string} siteDir
 * @param {ReturnType<typeof listCarts>[number]} cart
 * @param {string | null} siteUrl
 */
function writeCartPage(siteDir, cart, siteUrl) {
    const dir = path.join(siteDir, decodeURIComponent(cart.page));
    fs.mkdirSync(dir, { recursive: true });

    const url = siteUrl ? new URL(cart.page, siteUrl).href : undefined;
    let image;
    if (cart.cover && url) {
        const { data, width, height } = enlargeCover(
            fs.readFileSync(path.join(siteDir, decodeURIComponent(cart.cover))),
        );
        fs.writeFileSync(path.join(dir, "preview.png"), data);
        image = { url: new URL("preview.png", url).href, width, height };
    }

    const { title, description } = cart;
    const scripts = [
        webConfigScript({
            toolbar: "auto",
            carts: [{ url: `../${cart.url}`, title }],
            back: "../",
        }),
        '<script src="../dithr-web.js"></script>',
        '<script async src="../dithr.js"></script>',
    ].join("\n");
    const html = withHead(renderShell(SHELL, title, scripts), [
        ...iconTags("../"),
        ...previewTags({ title, description, url, image }),
    ]);
    fs.writeFileSync(path.join(dir, "index.html"), html);
}

/**
 * Write the page that lists the carts, a page for each of them, and what they share into
 * <siteDir>.
 *
 * @param {string} siteDir
 * @param {{ title?: string, heading?: string, description?: string, siteUrl?: string }} [options]
 *     The tab's title, the text under the logo, what a preview of the list's link says, and
 *     where the site will be: without it, previews have no picture
 * @returns {number} How many carts it lists
 */
function generateSite(
    siteDir,
    { title = "dithr", heading = title, description, siteUrl = null } = {},
) {
    for (const file of ["dithr.js", "dithr.wasm"]) {
        if (!fs.existsSync(path.join(siteDir, file))) {
            throw new Error(`${siteDir} has no ${file}: copy the cart-free player there first.`);
        }
    }
    // Addresses are found from the site's folder, which ends in a slash
    const base = siteUrl === null ? null : siteUrl.replace(/\/*$/, "/");
    const carts = listCarts(siteDir);
    if (carts.length === 0) throw new Error(`${siteDir}/carts has no cart files.`);
    for (const cart of carts) writeCartPage(siteDir, cart, base);

    // The list plays nothing itself, so it has no player
    const scripts = [
        webConfigScript({ toolbar: "auto", carts }),
        '<script src="dithr-web.js"></script>',
    ].join("\n");
    const html = withHead(renderShell(SHELL, title, scripts), [
        ...iconTags(""),
        ...previewTags({ title, description, url: base ?? undefined }),
        // Every cart's page needs it, so it can come while a visitor chooses
        '<link rel="prefetch" href="dithr.wasm" />',
    ]);
    fs.writeFileSync(path.join(siteDir, "index.html"), withLogo(html, heading));
    fs.writeFileSync(path.join(siteDir, "logo.svg"), logoSvg({ dark: true }));
    fs.writeFileSync(path.join(siteDir, "icon.svg"), iconSvg());
    fs.writeFileSync(path.join(siteDir, "icon-180.png"), iconPng(180, 8));
    fs.copyFileSync(path.join(TEMPLATES, "dithr-web.js"), path.join(siteDir, "dithr-web.js"));
    // The site holds the player: the notices of what is in it go with it
    fs.copyFileSync(path.join(TEMPLATES, "NOTICES.txt"), path.join(siteDir, "NOTICES.txt"));
    return carts.length;
}

if (require.main === module) {
    const [siteDir, siteUrl] = process.argv.slice(2);
    if (!siteDir) {
        console.error("Usage: generate-pages-index.js <siteDir> [siteUrl]");
        process.exit(1);
    }
    try {
        const count = generateSite(siteDir, {
            title: "dithr — Example carts",
            heading: "Example carts",
            description:
                "Games and demos made with dithr, a fantasy console, to play in the browser.",
            siteUrl,
        });
        console.log(`Generated the list and a page each for ${count} carts`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { generateSite, listCarts };
