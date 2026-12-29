#!/usr/bin/env node
/**
 * @file  generate-pages-index.js
 * @brief Makes the pages of the GitHub Pages site: one that lists every cart file in
 *        <siteDir>/carts/, by the title in its cart.json, and one for each cart that
 *        plays it, at an address of its own to share: <siteDir>/<cart file's name>/.
 *
 * Usage:  node tools/generate-pages-index.js <siteDir> [siteUrl] [backUrl]
 *
 * <siteDir> holds the cart-free player (dithr.js, dithr.wasm) and carts/*.dithr. A
 * picture beside a cart, with its name and .png, is its cover in the list and in a
 * preview of a link to its page, which needs [siteUrl], where the site will be. One with
 * its name and .icon.png is its icon on a phone's home screen. The button on a cart's page
 * that leads back goes to [backUrl], or to the list without one.
 * Writes index.html, dithr-web.js, dithr-sw.js, NOTICES.txt, the logo and the icons beside them, and
 * a folder for each cart.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readCartFile } = require("../packages/sdk/lib/cart-reader.js");
const { decodePng, encodePng } = require("../packages/sdk/lib/png.js");
const { iconPng, iconSvg, logoSvg } = require("../packages/sdk/lib/logo.js");
const { bootConfig, playerVersion, webConfigScript } = require("../packages/sdk/lib/web-config.js");
const {
    appFiles,
    appTags,
    decodeIcon,
    previewTags,
    withHeadTags,
} = require("../packages/sdk/lib/web-app.js");
const { WEB_WORKER_NAME, escapeHtml, renderShell } = require("../packages/sdk/lib/web-shell.js");

const TEMPLATES = path.resolve(__dirname, "..", "packages", "sdk", "templates");
const SHELL = path.join(TEMPLATES, "shell.html");
/** How wide a link's picture is at least, in pixels */
const PREVIEW_WIDTH = 1200;

/**
 * The carts in <siteDir>/carts, each with the title and description from
 * its cart.json, the page it gets, and the cover beside it if there is one,
 * sorted by title. `json` is the cart.json.
 *
 * @param {string} siteDir
 * @returns {{
 *     cart: { url: string, page: string, title: string, description?: string, cover?: string },
 *     json: object,
 * }[]}
 */
function readCarts(siteDir) {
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
        return { cart, json: manifest };
    });
    return carts.sort(
        ({ cart: a }, { cart: b }) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url),
    );
}

/** The carts in <siteDir>/carts, as the list has them. */
function listCarts(siteDir) {
    return readCarts(siteDir).map(({ cart }) => cart);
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
 * Write a cart's own page, <siteDir>/<name>/index.html, with what makes it installable and
 * the picture for previews of its link. The page plays the same cart file as every other, from the same address: a player's
 * saves are kept by it.
 *
 * @param {string} siteDir
 * @param {ReturnType<typeof readCarts>[number]} item
 * @param {string | null} siteUrl
 * @param {string} back  Where its button back leads, from the page's own address
 * @param {string} version  The player's
 */
function writeCartPage(siteDir, { cart, json }, siteUrl, back, version) {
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

    const iconPath = path.join(siteDir, "carts", `${path.basename(dir)}.icon.png`);
    const icon = fs.existsSync(iconPath)
        ? decodeIcon(fs.readFileSync(iconPath), path.basename(iconPath))
        : null;
    for (const { name, data } of appFiles(json, icon)) fs.writeFileSync(path.join(dir, name), data);

    const { title, description } = cart;
    const scripts = [
        webConfigScript({
            toolbar: "auto",
            carts: [{ url: `../${cart.url}`, title, ...bootConfig(json) }],
            back,
            // One for the site, as the games share the player's files
            offline: `../${WEB_WORKER_NAME}`,
            version,
        }),
        `<script src="../dithr-web.js?v=${version}"></script>`,
        `<script async src="../dithr.js?v=${version}"></script>`,
    ].join("\n");
    const html = withHeadTags(renderShell(SHELL, title, scripts), [
        ...appTags({ title }),
        ...previewTags({ title, description, url, image }),
    ]);
    fs.writeFileSync(path.join(dir, "index.html"), html);
}

/**
 * Write the page that lists the carts, a page for each of them, and what they share into
 * <siteDir>.
 *
 * @param {string} siteDir
 * @param {{
 *     title?: string, heading?: string, description?: string, siteUrl?: string, back?: string,
 * }} [options]
 *     The tab's title, the text under the logo, what a preview of the list's link says,
 *     where the site will be (without it, previews have no picture), and where a cart's page
 *     leads back to: the list, if it is not given
 * @returns {number} How many carts it lists
 */
function generateSite(
    siteDir,
    { title = "dithr", heading = title, description, siteUrl = null, back = "../" } = {},
) {
    for (const file of ["dithr.js", "dithr.wasm"]) {
        if (!fs.existsSync(path.join(siteDir, file))) {
            throw new Error(`${siteDir} has no ${file}: copy the cart-free player there first.`);
        }
    }
    // Addresses are found from the site's folder, which ends in a slash
    const base = siteUrl === null ? null : siteUrl.replace(/\/*$/, "/");
    const items = readCarts(siteDir);
    if (items.length === 0) throw new Error(`${siteDir}/carts has no cart files.`);
    const player = [path.join(siteDir, "dithr.js"), path.join(siteDir, "dithr.wasm")];
    const helper = path.join(TEMPLATES, "dithr-web.js");
    const version = playerVersion([...player, helper].map((file) => fs.readFileSync(file)));
    for (const item of items) writeCartPage(siteDir, item, base, back, version);
    const carts = items.map(({ cart }) => cart);

    // The list plays nothing itself, so it has no player
    const scripts = [
        webConfigScript({ toolbar: "auto", carts, version }),
        `<script src="dithr-web.js?v=${version}"></script>`,
    ].join("\n");
    // No manifest: the list as an app would hold every game's page, and a browser that has
    // it installed would then not offer to install the games
    const html = withHeadTags(renderShell(SHELL, title, scripts), [
        '<link rel="icon" type="image/svg+xml" href="icon.svg" />',
        // For an iPhone's home screen, which takes no SVG
        '<link rel="apple-touch-icon" href="icon-180.png" />',
        ...previewTags({ title, description, url: base ?? undefined }),
        // Every cart's page needs it, so it can come while a visitor chooses
        `<link rel="prefetch" href="dithr.wasm?v=${version}" />`,
    ]);
    fs.writeFileSync(path.join(siteDir, "index.html"), withLogo(html, heading));
    fs.writeFileSync(path.join(siteDir, "logo.svg"), logoSvg({ dark: true }));
    fs.writeFileSync(path.join(siteDir, "icon.svg"), iconSvg());
    fs.writeFileSync(path.join(siteDir, "icon-180.png"), iconPng(180, 8));
    for (const file of ["dithr-web.js", WEB_WORKER_NAME]) {
        fs.copyFileSync(path.join(TEMPLATES, file), path.join(siteDir, file));
    }
    // The site holds the player: the notices of what is in it go with it
    fs.copyFileSync(path.join(TEMPLATES, "NOTICES.txt"), path.join(siteDir, "NOTICES.txt"));
    return carts.length;
}

if (require.main === module) {
    const [siteDir, siteUrl, back] = process.argv.slice(2);
    if (!siteDir) {
        console.error("Usage: generate-pages-index.js <siteDir> [siteUrl] [backUrl]");
        process.exit(1);
    }
    try {
        const count = generateSite(siteDir, {
            title: "dithr — Example carts",
            heading: "Example carts",
            description:
                "Games and demos made with dithr, a pixel-art game engine, to play in the browser.",
            siteUrl,
            back,
        });
        console.log(`Generated the list and a page each for ${count} carts`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { generateSite, listCarts };
