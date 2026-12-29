"use strict";

const crypto = require("node:crypto");

const TOOLBAR_VALUES = ["auto", true, false];

/**
 * Read and validate the optional `web` section of cart.json.
 *
 * `web.toolbar` controls the shell's fullscreen button and attribution footer:
 * "auto" (default) shows it on a top-level page and hides it inside an iframe,
 * `true` always shows it, and `false` always hides it.
 *
 * @param {object} cart  Parsed cart.json
 * @returns {{ toolbar: "auto" | boolean }}
 */
function resolveWebConfig(cart) {
    const web = cart.web && typeof cart.web === "object" ? cart.web : {};
    const toolbar = web.toolbar === undefined ? "auto" : web.toolbar;

    if (!TOOLBAR_VALUES.includes(toolbar)) {
        throw new Error(
            `cart.json web.toolbar must be "auto", true, or false; got ${JSON.stringify(toolbar)}`,
        );
    }
    return { toolbar };
}

/**
 * What a page's list of carts says of a cart's boot screen: nothing for one that has it, as
 * the engine reads `display.bootScreen`; `false` for one that goes without; and `"silent"`
 * for a cart without sound, whose boot screen has no chime.
 *
 * @param {object} cart  Parsed cart.json
 * @returns {{ bootScreen?: false | "silent" }}
 */
function bootConfig(cart) {
    // The engine takes any value for true or false; without one the cart has it
    if (!(cart.display?.bootScreen ?? true)) return { bootScreen: false };
    // `channels` is the old name, of which 0 was off
    const { enabled, channels } = cart.audio ?? {};
    if (enabled === undefined ? channels === 0 : enabled === false) return { bootScreen: "silent" };
    return {};
}

/**
 * What stands for a version of the player in the addresses of its files, `?v=<this>`. A browser
 * that keeps files for a while then never puts files of two versions together.
 *
 * @param {Buffer[]} files  All the files that carry it
 */
function playerVersion(files) {
    const hash = crypto.createHash("sha256");
    for (const file of files) hash.update(file);
    return hash.digest("hex").slice(0, 10);
}

/** Inline script that hands the resolved config to the DithrWeb helper. */
function webConfigScript(config) {
    const json = JSON.stringify(config).replace(/</g, "\\u003c");
    return `<script>window.__dithrWebConfig=${json};</script>`;
}

module.exports = {
    bootConfig,
    playerVersion,
    resolveWebConfig,
    webConfigScript,
};
