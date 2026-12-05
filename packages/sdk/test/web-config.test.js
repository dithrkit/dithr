"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const { packDirectory } = require("../lib/packager.js");
const { webHelperPath } = require("../lib/web-shell.js");
const { resolveWebConfig, webCartOverrides, webConfigScript } = require("../lib/web-config.js");

// Runs the real DithrWeb helper against a minimal DOM and returns the fitted sizes.
function fit({ config, viewport, windowScale = 3, fullscreen = false }) {
    const styles = { canvas: {}, toolbar: {} };
    const element = (name, extra) => ({
        style: {
            setProperty: (key, value) => {
                styles[name][key] = value;
            },
        },
        ...extra,
    });
    const canvas = element("canvas", {
        width: 300,
        height: 150,
        hasAttribute: () => true,
    });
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
        __dithrWindowScale: windowScale,
        __dithrWebConfig: config,
        requestAnimationFrame() {},
        setTimeout() {},
        addEventListener() {},
        dispatchEvent() {},
    };
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(webHelperPath, "utf-8"), sandbox);

    sandbox.DithrWeb.fitCanvas();
    return {
        size: [styles.canvas.width, styles.canvas.height],
        toolbar: styles.toolbar.display === "none" ? "hidden" : styles.toolbar.width,
    };
}

test("fit scaling shrinks in integer steps and never exceeds the cart scale", () => {
    const config = { scale: "fit", toolbar: true };

    assert.deepEqual(fit({ config, viewport: [1000, 500] }).size, ["640px", "360px"]);
    assert.deepEqual(fit({ config, viewport: [1500, 900] }).size, ["960px", "540px"]);
    assert.deepEqual(fit({ config: undefined, viewport: [1500, 900] }).size, ["960px", "540px"]);
});

test("fixed scaling always uses the cart scale", () => {
    const config = { scale: "fixed", toolbar: true };

    assert.deepEqual(fit({ config, viewport: [500, 900] }).size, ["960px", "540px"]);
    assert.deepEqual(fit({ config, viewport: [1500, 900] }).size, ["960px", "540px"]);
});

test("fill scaling grows past the cart scale in integer steps", () => {
    const config = { scale: "fill", toolbar: true };

    assert.deepEqual(fit({ config, viewport: [1500, 900] }).size, ["1280px", "720px"]);
    assert.deepEqual(fit({ config, viewport: [1000, 500] }).size, ["640px", "360px"]);
});

test("letterbox scaling uses the largest aspect-correct size without integer steps", () => {
    const config = { scale: "letterbox", toolbar: true };

    assert.deepEqual(fit({ config, viewport: [1000, 500] }), {
        size: ["810px", "456px"],
        toolbar: "810px",
    });
    assert.deepEqual(fit({ config, viewport: [1500, 900] }).size, ["1500px", "843px"]);
    assert.deepEqual(fit({ config, viewport: [200, 900] }).size, ["200px", "112px"]);
});

test("hiding the toolbar gives the canvas the full viewport height", () => {
    const config = { scale: "letterbox", toolbar: false };

    assert.deepEqual(fit({ config, viewport: [1000, 500] }), {
        size: ["888px", "500px"],
        toolbar: "hidden",
    });
});

test("fullscreen scales past integer steps in every mode", () => {
    for (const scale of ["fit", "fixed", "fill", "letterbox"]) {
        const { size } = fit({
            config: { scale, toolbar: true },
            viewport: [1000, 500],
            fullscreen: true,
        });
        assert.notEqual(size[0], "640px", scale);
    }
});

test("web config defaults to fit scaling with the toolbar shown", () => {
    assert.deepEqual(resolveWebConfig({}), { scale: "fit", toolbar: true });
    assert.deepEqual(resolveWebConfig({ web: { shell: "web/shell.html" } }), {
        scale: "fit",
        toolbar: true,
    });
});

test("web config accepts every scale mode and a hidden toolbar", () => {
    for (const scale of ["fit", "fixed", "fill", "letterbox"]) {
        assert.deepEqual(resolveWebConfig({ web: { scale, toolbar: false } }), {
            scale,
            toolbar: false,
        });
    }
});

test("web config rejects unknown scale modes and non-boolean toolbar values", () => {
    assert.throws(() => resolveWebConfig({ web: { scale: "stretch" } }), /web\.scale.*"stretch"/);
    assert.throws(() => resolveWebConfig({ web: { scale: 2 } }), /web\.scale/);
    assert.throws(() => resolveWebConfig({ web: { toolbar: "no" } }), /web\.toolbar/);
});

test("web config script cannot break out of its script element", () => {
    const script = webConfigScript({ scale: "</script><b>", toolbar: true });

    assert.equal(script.match(/<\/script>/g).length, 1);
    assert.match(script, /window\.__dithrWebConfig=/);
});

test("letterbox scaling makes the packaged cart letterbox without touching the source cart", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-config-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

    const cart = { title: "Demo", display: { width: 320, height: 180, scaleMode: "integer" } };
    const source = `${JSON.stringify(cart)}\n`;
    fs.writeFileSync(path.join(dir, "cart.json"), source);
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "src", "main.js"), "game");

    assert.deepEqual(webCartOverrides(cart, { scale: "fit", toolbar: true }), {});

    const packed = packDirectory(dir, "/cart", webCartOverrides(cart, { scale: "letterbox" }));
    const [cartFile, mainFile] = packed.files;
    const packedCart = JSON.parse(packed.dataBuffer.subarray(cartFile.start, cartFile.end));

    assert.equal(cartFile.filename, "/cart/cart.json");
    assert.deepEqual(packedCart.display, { width: 320, height: 180, scaleMode: "letterbox" });
    assert.equal(packedCart.title, "Demo");
    assert.equal(packed.dataBuffer.subarray(mainFile.start, mainFile.end).toString(), "game");
    assert.equal(fs.readFileSync(path.join(dir, "cart.json"), "utf-8"), source);
});

test("letterbox scaling creates a display section when the cart has none", () => {
    const overrides = webCartOverrides({ title: "Demo" }, { scale: "letterbox" });

    assert.deepEqual(JSON.parse(overrides["cart.json"]).display, { scaleMode: "letterbox" });
});
