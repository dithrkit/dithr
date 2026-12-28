"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const {
    defaultShellPath,
    initializeShell,
    renderShell,
    resolveShellPath,
    webHelperPath,
} = require("../lib/web-shell.js");

test("default web shell renders title and runtime script hooks", () => {
    const html = renderShell(
        defaultShellPath,
        'My <Game> "Demo" O\'Neil',
        '<script src="dithr.js"></script>',
    );

    assert.match(html, /<title>My &lt;Game&gt; &quot;Demo&quot; O&#39;Neil<\/title>/);
    assert.match(html, /id="canvas"/);
    assert.match(html, /data-dithr-fit/);
    assert.match(html, /data-dithr-fullscreen/);
    assert.match(html, /<a href="https:\/\/dithrkit\.com\/"[^>]*>Made with Dithr<\/a>/);
    assert.match(html, /<script src="dithr\.js"><\/script>/);
    assert.doesNotMatch(html, /DITHR_SCRIPTS/);
});

test("DithrWeb helper is valid JavaScript and exposes fullscreen controls", () => {
    const helper = fs.readFileSync(webHelperPath, "utf-8");
    assert.doesNotThrow(() => new Function(helper));
    assert.match(helper, /toggleFullscreen/);
    assert.match(helper, /data-dithr-fullscreen/);
    assert.match(helper, /Math\.floor/);
    assert.match(helper, /__dithrFramebufferWidth/);
    assert.match(helper, /webkitRequestFullscreen/);
    assert.match(helper, /dithr-immersive/);
    assert.match(helper, /visualViewport/);
});

test("custom web shell resolution and validation use the cart directory", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-shell-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const cartPath = path.join(root, "cart.json");
    const shellPath = path.join(root, "web", "custom.html");
    fs.mkdirSync(path.dirname(shellPath), { recursive: true });
    fs.writeFileSync(
        shellPath,
        '<canvas id="canvas"></canvas>{{{ DITHR_TITLE }}}{{{ DITHR_SCRIPTS }}}',
    );

    const cart = { web: { shell: "web/custom.html" } };
    assert.equal(resolveShellPath(cartPath, cart), shellPath);
    // A path written on Windows names the same file on every system, as it does for the engine
    assert.equal(resolveShellPath(cartPath, { web: { shell: "web\\custom.html" } }), shellPath);
    assert.match(renderShell(shellPath, "Custom", "<script></script>"), /Custom/);
});

test("custom web shell requires canvas and script placeholders", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-shell-invalid-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const missingCanvas = path.join(root, "missing-canvas.html");
    const wrongElement = path.join(root, "wrong-element.html");
    const missingScripts = path.join(root, "missing-scripts.html");
    const earlyScripts = path.join(root, "early-scripts.html");
    fs.writeFileSync(missingCanvas, "{{{ DITHR_SCRIPTS }}}");
    fs.writeFileSync(wrongElement, '<main id="canvas"></main>{{{ DITHR_SCRIPTS }}}');
    fs.writeFileSync(missingScripts, '<canvas id="canvas"></canvas>');
    fs.writeFileSync(earlyScripts, '{{{ DITHR_SCRIPTS }}}<canvas id="canvas"></canvas>');

    assert.throws(() => renderShell(missingCanvas, "x", ""), /id="canvas"/);
    assert.throws(() => renderShell(wrongElement, "x", ""), /canvas id="canvas"/);
    assert.throws(() => renderShell(missingScripts, "x", ""), /DITHR_SCRIPTS/);
    assert.throws(() => renderShell(earlyScripts, "x", ""), /must follow the canvas/);
});

test("web shell initialization is opt-in and does not overwrite", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-shell-init-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const cartPath = path.join(root, "cart.json");
    fs.writeFileSync(cartPath, '{"title":"Demo"}\n');

    const cart = initializeShell(cartPath, { title: "Demo" }, false);
    assert.equal(cart.web.shell, "web/shell.html");
    assert.equal(JSON.parse(fs.readFileSync(cartPath, "utf-8")).web.shell, "web/shell.html");
    assert.ok(fs.existsSync(path.join(root, "web", "shell.html")));

    initializeShell(cartPath, cart, false);
    fs.writeFileSync(path.join(root, "web", "shell.html"), "custom");
    initializeShell(cartPath, cart, false);
    assert.equal(fs.readFileSync(path.join(root, "web", "shell.html"), "utf-8"), "custom");
    initializeShell(cartPath, cart, true);
    assert.notEqual(fs.readFileSync(path.join(root, "web", "shell.html"), "utf-8"), "custom");
});

test("export --init-shell creates configuration without requiring WASM export", (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-shell-cli-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, "cart.json"), '{"title":"CLI Demo"}\n');

    const result = spawnSync(
        process.execPath,
        [path.resolve(__dirname, "..", "bin", "dithrkit.js"), "export", "--web", "--init-shell"],
        { cwd: root, encoding: "utf-8" },
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /configured as web\.shell/);
    assert.ok(fs.existsSync(path.join(root, "web", "shell.html")));
    assert.equal(
        JSON.parse(fs.readFileSync(path.join(root, "cart.json"), "utf-8")).web.shell,
        "web/shell.html",
    );
});

test("web shell keeps `$` sequences in the title and scripts literal", () => {
    const html = renderShell(defaultShellPath, "Cash $& $$ $'", "<script>a = '$1';</script>");
    assert.ok(html.includes("<title>Cash $&amp; $$ $&#39;</title>"));
    assert.ok(html.includes("<script>a = '$1';</script>"));
});

test("web shell initialization writes Prettier-formatted cart.json", (t) => {
    const { formatJson } = require("../lib/json-format.js");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-web-shell-format-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const cartPath = path.join(root, "cart.json");
    const cart = { title: "Demo", input: { jump: ["Space", "Z"] } };
    fs.writeFileSync(cartPath, formatJson(cart));

    const updated = initializeShell(cartPath, cart, false);
    assert.equal(fs.readFileSync(cartPath, "utf-8"), formatJson(updated));
    assert.match(fs.readFileSync(cartPath, "utf-8"), /"jump": \["Space", "Z"\]/);
});

test("the editor's copy of the page is the page", async () => {
    const { SHELL, TEXT, read, shellText } = require("../scripts/build-shell-text.js");

    assert.equal(
        read(TEXT),
        await shellText(read(SHELL)),
        "shell_text.ts is not up to date: run node packages/sdk/scripts/build-shell-text.js",
    );
});
