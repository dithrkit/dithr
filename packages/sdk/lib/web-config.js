"use strict";

const WEB_SCALE_MODES = ["fit", "fixed", "fill", "letterbox"];

/**
 * Read and validate the optional `web` section of cart.json.
 *
 * @param {object} cart  Parsed cart.json
 * @returns {{ scale: string, toolbar: boolean }}
 */
function resolveWebConfig(cart) {
    const web = cart.web && typeof cart.web === "object" ? cart.web : {};
    const scale = web.scale === undefined ? "fit" : web.scale;
    const toolbar = web.toolbar === undefined ? true : web.toolbar;

    if (!WEB_SCALE_MODES.includes(scale)) {
        throw new Error(
            `cart.json web.scale must be one of ${WEB_SCALE_MODES.map((mode) => `"${mode}"`).join(", ")}; got ${JSON.stringify(scale)}`,
        );
    }
    if (typeof toolbar !== "boolean") {
        throw new Error(
            `cart.json web.toolbar must be true or false; got ${JSON.stringify(toolbar)}`,
        );
    }
    return { scale, toolbar };
}

/** Inline script that hands the resolved config to the DithrWeb helper. */
function webConfigScript(config) {
    const json = JSON.stringify(config).replace(/</g, "\\u003c");
    return `<script>window.__dithrWebConfig=${json};</script>`;
}

/**
 * Files in the packaged web cart that differ from the source cart.
 *
 * The runtime presents the framebuffer inside the canvas buffer, so the
 * non-integer "letterbox" scale needs the engine to letterbox as well;
 * otherwise it would integer-scale inside the fitted canvas and leave gaps.
 *
 * @returns {Object<string, Buffer>}  Map of cart-relative path to contents
 */
function webCartOverrides(cart, config) {
    if (config.scale !== "letterbox") return {};

    const packaged = { ...cart, display: { ...cart.display, scaleMode: "letterbox" } };
    return { "cart.json": Buffer.from(`${JSON.stringify(packaged, null, 2)}\n`) };
}

module.exports = {
    WEB_SCALE_MODES,
    resolveWebConfig,
    webCartOverrides,
    webConfigScript,
};
