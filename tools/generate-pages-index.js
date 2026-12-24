#!/usr/bin/env node
/**
 * @file  generate-pages-index.js
 * @brief Makes the GitHub Pages site's cartridge selector: one player page
 *        that lists every cart file in <siteDir>/carts/, by the title in its
 *        cart.json, and plays the one chosen. It plays no other cart.
 *
 * Usage:  node tools/generate-pages-index.js <siteDir>
 *
 * <siteDir> holds the cart-free player (dithr.js, dithr.wasm) and carts/*.dithr. A
 * picture beside a cart, with its name and .png, is its cover in the list.
 * Writes index.html, dithr-web.js, NOTICES.txt, and the logo and the icons beside them.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readCartFile } = require("../packages/sdk/lib/cart-reader.js");
const { iconPng, iconSvg, logoSvg } = require("../packages/sdk/lib/logo.js");
const { webConfigScript } = require("../packages/sdk/lib/web-config.js");
const { escapeHtml, renderShell } = require("../packages/sdk/lib/web-shell.js");

const TEMPLATES = path.resolve(__dirname, "..", "packages", "sdk", "templates");

/**
 * The carts in <siteDir>/carts, each with the title and description from
 * its cart.json, and the cover beside it if there is one, sorted by title.
 *
 * @param {string} siteDir
 * @returns {{ url: string, title: string, description?: string, cover?: string }[]}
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
        const cart = { url: `carts/${encodeURIComponent(name)}`, title };
        if (typeof manifest.description === "string" && manifest.description) {
            cart.description = manifest.description;
        }
        const cover = `${path.parse(name).name}.png`;
        if (fs.existsSync(path.join(cartsDir, cover))) {
            cart.cover = `carts/${encodeURIComponent(cover)}`;
        }
        return cart;
    });
    return carts.sort((a, b) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url));
}

/** The player page as dithr's own site has it: with its icons, and the logo over the heading. */
function withLogo(html, heading) {
    // The second is for an iPhone's home screen, which takes no SVG
    const icons =
        '<link rel="icon" type="image/svg+xml" href="icon.svg" />\n        ' +
        '<link rel="apple-touch-icon" href="icon-180.png" />';
    const logo =
        '<img src="logo.svg" alt="dithr" width="270" height="90" ' +
        'style="display: block; margin-bottom: 1rem" />';
    const page = html
        .replace("</title>", () => `</title>\n        ${icons}`)
        .replace(/<h1>[^<]*<\/h1>/, () => `<h1>${logo}${escapeHtml(heading)}</h1>`);
    if (!page.includes(icons) || !page.includes(logo)) {
        throw new Error("The player page has no title or no heading to put the logo in.");
    }
    return page;
}

/**
 * Write the selector page, its helper and its pictures into <siteDir>.
 *
 * @param {string} siteDir
 * @param {{ title?: string, heading?: string }} [options]  The tab's title, and the text
 *     under the logo
 * @returns {number} How many carts it lists
 */
function generateSelector(siteDir, { title = "dithr", heading = title } = {}) {
    for (const file of ["dithr.js", "dithr.wasm"]) {
        if (!fs.existsSync(path.join(siteDir, file))) {
            throw new Error(`${siteDir} has no ${file}: copy the cart-free player there first.`);
        }
    }
    const carts = listCarts(siteDir);
    if (carts.length === 0) throw new Error(`${siteDir}/carts has no cart files.`);

    const scripts = [
        webConfigScript({ toolbar: "auto", carts }),
        '<script src="dithr-web.js"></script>',
        '<script async src="dithr.js"></script>',
    ].join("\n");
    const html = renderShell(path.join(TEMPLATES, "shell.html"), title, scripts);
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
    const siteDir = process.argv[2];
    if (!siteDir) {
        console.error("Usage: generate-pages-index.js <siteDir>");
        process.exit(1);
    }
    try {
        const count = generateSelector(siteDir, {
            title: "dithr — Example carts",
            heading: "Example carts",
        });
        console.log(`Generated the selector with ${count} carts`);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { generateSelector, listCarts };
