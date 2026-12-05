"use strict";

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

/** Inline script that hands the resolved config to the DithrWeb helper. */
function webConfigScript(config) {
    const json = JSON.stringify(config).replace(/</g, "\\u003c");
    return `<script>window.__dithrWebConfig=${json};</script>`;
}

module.exports = {
    resolveWebConfig,
    webConfigScript,
};
