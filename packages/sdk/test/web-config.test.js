"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const { webHelperPath } = require("../lib/web-shell.js");
const { bootConfig, resolveWebConfig, webConfigScript } = require("../lib/web-config.js");

// Runs the real DithrWeb helper against a minimal DOM and returns the fitted canvas size.
function fit({
    mode = "integer",
    window = [960, 540],
    viewport,
    embedded = false,
    fullscreen = false,
    config,
    pixelRatio = 1,
    touchScreen = false,
    canvasStyle = {},
}) {
    const styles = { canvas: { ...canvasStyle }, toolbar: {}, root: {} };
    const element = (name, extra) => ({
        style: {
            setProperty: (key, value) => {
                styles[name][key] = value;
            },
            removeProperty: (key) => {
                delete styles[name][key];
            },
        },
        ...extra,
    });
    const canvas = element("canvas", {
        width: 300,
        height: 150,
        hasAttribute: (name) => name === "data-dithr-fit",
    });
    const toolbar = element("toolbar");
    Object.defineProperty(toolbar, "offsetHeight", {
        get: () => (styles.toolbar.display === "none" ? 0 : 44),
    });
    const sheets = [];
    const document = {
        readyState: "complete",
        fullscreenElement: fullscreen ? {} : null,
        documentElement: { ...element("root"), classList: {} },
        head: { appendChild: (sheet) => sheets.push(sheet) },
        createElement: () => ({}),
        getElementById: (id) =>
            ({ canvas, "dithr-toolbar": toolbar })[id] || sheets.find((sheet) => sheet.id === id),
        querySelectorAll: () => [],
        addEventListener() {},
    };
    const sandbox = {
        document,
        innerWidth: viewport[0],
        innerHeight: viewport[1],
        devicePixelRatio: pixelRatio,
        matchMedia: (query) => ({ matches: query === "(pointer: coarse)" && touchScreen }),
        __dithrFramebufferWidth: 320,
        __dithrFramebufferHeight: 180,
        __dithrWindowWidth: window[0],
        __dithrWindowHeight: window[1],
        __dithrScaleMode: mode,
        __dithrWebConfig: config,
        requestAnimationFrame() {},
        setTimeout() {},
        addEventListener() {},
        dispatchEvent() {},
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.top = embedded ? {} : sandbox;
    vm.runInNewContext(fs.readFileSync(webHelperPath, "utf-8"), sandbox);

    sandbox.DithrWeb.fitCanvas();
    sandbox.DithrWeb.fitCanvas();
    assert.equal(sheets.length, 1, "one size rule, however often the canvas is fitted");
    assert.match(sheets[0].textContent, /width: var\(--dithr-canvas-width\) !important/);
    const width = parseFloat(styles.root["--dithr-canvas-width"]);
    const height = parseFloat(styles.root["--dithr-canvas-height"]);
    return {
        size: `${Math.floor(width + 1e-6)}x${Math.floor(height + 1e-6)}`,
        exact: [width, height],
        device: [width * pixelRatio, height * pixelRatio],
        inline: Object.keys(styles.canvas),
        toolbar: styles.toolbar.display === "none" ? "hidden" : styles.toolbar.width,
    };
}

// The fitted size and toolbar width alone, to compare whole
const brief = ({ size, toolbar }) => ({ size, toolbar });

test("integer mode scales in whole steps up to the window size on a top-level page", () => {
    assert.equal(fit({ viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ viewport: [1000, 500] }).size, "640x360");
    assert.equal(fit({ window: [1000, 800], viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ window: [1280, 720], viewport: [1500, 900] }).size, "1280x720");
});

test("integer mode steps in whole device pixels on a high-density screen", () => {
    // 2.6x fits: whole CSS pixels give 2x, whole device pixels 5 of them, or 2.5x
    const dense = fit({ viewport: [1000, 512], pixelRatio: 2 });
    assert.equal(dense.size, "800x450");
    assert.deepEqual(dense.device, [1600, 900]);
    // At 1.5, 3x fits: 4 device pixels would be smaller than 3 whole CSS pixels
    assert.equal(fit({ viewport: [1000, 640], pixelRatio: 1.5 }).size, "960x540");
    // Whole CSS pixels would only reach 1x on this phone; device pixels reach 5x
    const phone = fit({ viewport: [844, 390], pixelRatio: 3 });
    assert.deepEqual(phone.device, [1600, 900]);
});

test("integer mode fills the space on a touch screen", () => {
    assert.equal(fit({ viewport: [844, 390], pixelRatio: 3, touchScreen: true }).size, "615x346");
    assert.equal(fit({ viewport: [390, 844], pixelRatio: 3, touchScreen: true }).size, "390x219");
    // Still capped at the window size on a top-level page
    assert.equal(fit({ viewport: [1500, 900], touchScreen: true }).size, "960x540");
    assert.equal(
        fit({ viewport: [844, 390], touchScreen: true, fullscreen: true }).size,
        "693x390",
    );
});

test("the canvas is sized by a style rule that SDL's inline sizes cannot override", () => {
    const fitted = fit({
        viewport: [1500, 900],
        canvasStyle: { width: "1px", height: "1px", "max-width": "100vw" },
    });
    assert.equal(fitted.size, "960x540");
    assert.deepEqual(fitted.inline, []);
});

test("integer mode falls back to non-integer downscaling below 1x", () => {
    assert.equal(fit({ viewport: [200, 300] }).size, "200x112");
});

test("letterbox mode scales smoothly up to the window size", () => {
    assert.deepEqual(brief(fit({ mode: "letterbox", viewport: [1000, 500] })), {
        size: "810x456",
        toolbar: "810px",
    });
    assert.equal(fit({ mode: "letterbox", viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ mode: "letterbox", viewport: [200, 900] }).size, "200x112");
});

test("stretch and overscan fill the capped box regardless of aspect ratio", () => {
    for (const mode of ["stretch", "overscan"]) {
        assert.equal(fit({ mode, viewport: [1500, 900] }).size, "960x540", mode);
        assert.equal(fit({ mode, viewport: [1000, 500] }).size, "960x456", mode);
        assert.equal(fit({ mode, window: [1000, 800], viewport: [1500, 900] }).size, "1000x800");
    }
});

test("expand mode fills the box for the runtime to grow the game into", () => {
    // A top-level page: capped at the window size, turned for an upright page
    assert.equal(fit({ mode: "expand", viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ mode: "expand", viewport: [900, 500] }).size, "900x456");
    assert.equal(fit({ mode: "expand", viewport: [390, 844] }).size, "390x800");
    assert.equal(fit({ mode: "expand", viewport: [700, 1500] }).size, "540x960");
    // Fullscreen: the whole screen, whichever way up
    assert.deepEqual(brief(fit({ mode: "expand", viewport: [844, 390], fullscreen: true })), {
        size: "844x390",
        toolbar: "hidden",
    });
    assert.equal(fit({ mode: "expand", viewport: [390, 844], fullscreen: true }).size, "390x844");
});

test("an iframe ignores the window size, fills the frame, and hides the toolbar", () => {
    assert.deepEqual(brief(fit({ mode: "letterbox", viewport: [836, 470], embedded: true })), {
        size: "835x470",
        toolbar: "hidden",
    });
    assert.equal(fit({ viewport: [1500, 900], embedded: true }).size, "1280x720");
    assert.equal(fit({ mode: "stretch", viewport: [800, 600], embedded: true }).size, "800x600");
});

test("fullscreen uses the scale mode without the window size cap", () => {
    assert.equal(fit({ viewport: [1500, 900], fullscreen: true }).size, "1280x720");
    assert.equal(
        fit({ mode: "letterbox", viewport: [1500, 900], fullscreen: true }).size,
        "1500x843",
    );
});

test("fullscreen hides the toolbar and gives the game its height", () => {
    assert.deepEqual(brief(fit({ viewport: [844, 390], fullscreen: true, touchScreen: true })), {
        size: "693x390",
        toolbar: "hidden",
    });
    assert.equal(fit({ viewport: [1500, 900], fullscreen: true }).size, "1280x720");
    assert.equal(
        fit({ viewport: [1500, 900], fullscreen: true, config: { toolbar: true } }).toolbar,
        "hidden",
    );
});

test("web.toolbar overrides the automatic toolbar visibility", () => {
    assert.deepEqual(
        brief(
            fit({
                mode: "letterbox",
                viewport: [1000, 500],
                window: [1280, 720],
                config: { toolbar: false },
            }),
        ),
        { size: "888x500", toolbar: "hidden" },
    );
    assert.equal(
        fit({ viewport: [1500, 900], embedded: true, config: { toolbar: true } }).toolbar,
        "1280px",
    );
    assert.equal(fit({ viewport: [1500, 900], config: { toolbar: "auto" } }).toolbar, "960px");
});

test("a page's list says which carts go without a boot screen, or its chime", () => {
    assert.deepEqual(bootConfig({}), {});
    assert.deepEqual(bootConfig({ display: { bootScreen: true }, audio: { enabled: true } }), {});
    assert.deepEqual(bootConfig({ display: { bootScreen: null }, audio: null }), {});
    // As the player reads it
    assert.deepEqual(bootConfig({ display: { bootScreen: 0 } }), { bootScreen: false });
    assert.deepEqual(bootConfig({ audio: { channels: 0 } }), { bootScreen: "silent" });
    assert.deepEqual(bootConfig({ audio: { channels: 8 } }), {});
    assert.deepEqual(bootConfig({ display: { bootScreen: false }, audio: { enabled: false } }), {
        bootScreen: false,
    });
    assert.deepEqual(bootConfig({ audio: { enabled: false } }), { bootScreen: "silent" });
});

test("web config defaults the toolbar to auto", () => {
    assert.deepEqual(resolveWebConfig({}), { toolbar: "auto" });
    assert.deepEqual(resolveWebConfig({ web: { shell: "web/shell.html" } }), { toolbar: "auto" });
    for (const toolbar of ["auto", true, false]) {
        assert.deepEqual(resolveWebConfig({ web: { toolbar } }), { toolbar });
    }
});

test("web config rejects invalid toolbar values", () => {
    for (const toolbar of ["no", "always", 1, null]) {
        assert.throws(() => resolveWebConfig({ web: { toolbar } }), /web\.toolbar/);
    }
});

test("web config script cannot break out of its script element", () => {
    const script = webConfigScript({ toolbar: "</script><b>" });

    assert.equal(script.match(/<\/script>/g).length, 1);
    assert.match(script, /window\.__dithrWebConfig=/);
});

test("the toolbar keeps to one row beside a narrow game, where the page has the room", () => {
    const low = { touchScreen: true, viewport: [844, 120] };
    assert.deepEqual(brief(fit(low)), { size: "135x76", toolbar: "430px" });
    assert.equal(fit({ ...low, viewport: [390, 120] }).toolbar, "390px");
    // A wide game's is as wide as the game
    assert.equal(fit({ viewport: [1500, 900] }).toolbar, "960px");
});
