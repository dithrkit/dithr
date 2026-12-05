"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const { webHelperPath } = require("../lib/web-shell.js");
const { resolveWebConfig, webConfigScript } = require("../lib/web-config.js");

// Runs the real DithrWeb helper against a minimal DOM and returns the fitted canvas size.
function fit({
    mode = "integer",
    window = [960, 540],
    viewport,
    embedded = false,
    fullscreen = false,
    config,
}) {
    const styles = { canvas: {}, toolbar: {} };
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
    const canvas = element("canvas", { width: 300, height: 150, hasAttribute: () => true });
    const toolbar = element("toolbar");
    Object.defineProperty(toolbar, "offsetHeight", {
        get: () => (styles.toolbar.display === "none" ? 0 : 44),
    });
    const document = {
        readyState: "complete",
        fullscreenElement: fullscreen ? {} : null,
        documentElement: { style: { setProperty() {} }, classList: {} },
        getElementById: (id) => ({ canvas, "dithr-toolbar": toolbar })[id] || null,
        querySelectorAll: () => [],
        addEventListener() {},
    };
    const sandbox = {
        document,
        innerWidth: viewport[0],
        innerHeight: viewport[1],
        devicePixelRatio: 1,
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
    return {
        size: `${parseInt(styles.canvas.width, 10)}x${parseInt(styles.canvas.height, 10)}`,
        toolbar: styles.toolbar.display === "none" ? "hidden" : styles.toolbar.width,
    };
}

test("integer mode scales in whole steps up to the window size on a top-level page", () => {
    assert.equal(fit({ viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ viewport: [1000, 500] }).size, "640x360");
    assert.equal(fit({ window: [1000, 800], viewport: [1500, 900] }).size, "960x540");
    assert.equal(fit({ window: [1280, 720], viewport: [1500, 900] }).size, "1280x720");
});

test("integer mode falls back to non-integer downscaling below 1x", () => {
    assert.equal(fit({ viewport: [200, 300] }).size, "200x112");
});

test("letterbox mode scales smoothly up to the window size", () => {
    assert.deepEqual(fit({ mode: "letterbox", viewport: [1000, 500] }), {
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

test("an iframe ignores the window size, fills the frame, and hides the toolbar", () => {
    assert.deepEqual(fit({ mode: "letterbox", viewport: [836, 470], embedded: true }), {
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

test("web.toolbar overrides the automatic toolbar visibility", () => {
    assert.deepEqual(
        fit({
            mode: "letterbox",
            viewport: [1000, 500],
            window: [1280, 720],
            config: { toolbar: false },
        }),
        { size: "888x500", toolbar: "hidden" },
    );
    assert.equal(
        fit({ viewport: [1500, 900], embedded: true, config: { toolbar: true } }).toolbar,
        "1280px",
    );
    assert.equal(fit({ viewport: [1500, 900], config: { toolbar: "auto" } }).toolbar, "960px");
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
