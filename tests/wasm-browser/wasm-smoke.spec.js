/**
 * @file  wasm-smoke.spec.js
 * @brief Playwright smoke test — loads the WASM build in a headless browser
 *        and verifies the canvas renders at least one frame.
 *
 * Expects the WASM build output in build/wasm/, unless DTR_WASM_SERVE_DIR is set.
 */

const { test, expect } = require("@playwright/test");

const PORT = 8091;
const BASE_URL = `http://localhost:${PORT}`;

let server;

test.beforeAll(async () => {
    const { spawn } = require("node:child_process");
    const path = require("node:path");

    const serveDir = process.env.DTR_WASM_SERVE_DIR;
    server = spawn("node", [path.resolve(__dirname, "../../tools/serve-wasm.js"), String(PORT)], {
        stdio: "pipe",
        cwd: path.resolve(__dirname, "../.."),
        env: { ...process.env, ...(serveDir ? { DTR_WASM_SERVE_DIR: serveDir } : {}) },
    });

    // Wait for the server to start listening
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Server start timeout")), 10000);
        server.stdout.on("data", (data) => {
            if (data.toString().includes("listening") || data.toString().includes(String(PORT))) {
                clearTimeout(timeout);
                resolve();
            }
        });
        // Also resolve after a short delay in case there's no stdout output
        setTimeout(() => {
            clearTimeout(timeout);
            resolve();
        }, 2000);
    });
});

test.afterAll(async () => {
    if (server) {
        server.kill("SIGTERM");
    }
});

/**
 * Wait for the game to run. A player page waits for a click or key press
 * before it starts, so sound can play; a build with its cart preloaded
 * starts on its own.
 */
async function startGame(target) {
    await target.waitForFunction(
        () => window.__dithrReady === true || window.__dithrWaitingForStart === true,
        null,
        { timeout: 30000 },
    );
    if (await target.evaluate(() => window.__dithrReady !== true)) {
        await target.locator("#splash").click();
    }
    await target.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
}

test("WASM build loads and renders a frame", async ({ page }) => {
    const errors = [];
    const consoleLogs = [];
    const failedRequests = [];
    await page.addInitScript(() => {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        window.__dithrAudioContexts = [];
        window.AudioContext = class extends AudioContextClass {
            constructor(...args) {
                super(...args);
                window.__dithrAudioContexts.push(this);
            }
        };
    });
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (message) => consoleLogs.push(message.text()));
    page.on("requestfailed", (request) => failedRequests.push(request.url()));

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });

    // Wait for the canvas element to appear
    const canvas = page.locator("canvas#canvas");
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await startGame(page);
    expect(await page.evaluate(() => window.__dithrAudioReady)).toBe(true);
    await page.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    const fullscreenButton = page.locator("[data-dithr-fullscreen]");
    await expect(fullscreenButton).toBeVisible();
    const exitButton = page.locator("#dithr-exit-fullscreen");
    await expect(exitButton).toBeHidden();
    await expect(page.getByRole("link", { name: "Made with Dithr" })).toBeVisible();
    expect(
        await page.evaluate(
            () =>
                typeof window.DithrWeb?.toggleFullscreen === "function" &&
                !window.DithrWeb.isFullscreen(),
        ),
    ).toBe(true);
    const windowedBox = await canvas.boundingBox();
    const layout = await page.evaluate(() => ({
        width: window.__dithrFramebufferWidth,
        height: window.__dithrFramebufferHeight,
        windowWidth: window.__dithrWindowWidth,
        windowHeight: window.__dithrWindowHeight,
        mode: window.__dithrScaleMode,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
    }));
    const logicalSize = { width: layout.width, height: layout.height };
    const toolbarBox = await page.locator("#dithr-toolbar").boundingBox();
    expect(layout.mode).toBe("integer");
    expect(Math.abs(windowedBox.width - toolbarBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(windowedBox.y + windowedBox.height - toolbarBox.y)).toBeLessThanOrEqual(1);
    // This page has a touch screen, so integer mode fills the space, capped at
    // display.windowWidth/windowHeight on a top-level page
    const windowedScale = Math.min(
        Math.min(layout.viewportWidth, layout.windowWidth) / layout.width,
        Math.min(layout.viewportHeight - toolbarBox.height, layout.windowHeight) / layout.height,
    );
    expect(windowedBox.width).toBe(Math.floor(layout.width * windowedScale + 1e-6));
    expect(windowedBox.height).toBe(Math.floor(layout.height * windowedScale + 1e-6));
    expect(windowedBox.width).toBeLessThanOrEqual(layout.windowWidth);
    // Centered both ways in the page
    expect(windowedBox.x).toBeCloseTo((layout.viewportWidth - windowedBox.width) / 2, 0);
    expect(windowedBox.y).toBeCloseTo(
        (layout.viewportHeight - windowedBox.height - toolbarBox.height) / 2,
        0,
    );
    expect(
        await page
            .getByRole("link", { name: "Made with Dithr" })
            .evaluate((link) => [link.target, link.rel]),
    ).toEqual(["_blank", "noopener"]);
    await canvas.evaluate((element) => {
        element.style.setProperty("width", `${window.__dithrFramebufferWidth}px`, "important");
        element.style.setProperty("height", `${window.__dithrFramebufferHeight}px`, "important");
    });
    await expect.poll(async () => (await canvas.boundingBox()).width).toBe(windowedBox.width);
    const restoredToolbarBox = await page.locator("#dithr-toolbar").boundingBox();
    expect(
        Math.abs((await canvas.boundingBox()).y + windowedBox.height - restoredToolbarBox.y),
    ).toBeLessThanOrEqual(1);
    await fullscreenButton.click();
    await expect.poll(() => page.evaluate(() => window.DithrWeb.isFullscreen())).toBe(true);
    // Fullscreen hides the toolbar and shows the exit button in its place
    await expect(page.locator("#dithr-toolbar")).toBeHidden();
    await expect(exitButton).toBeVisible();
    await expect.poll(async () => (await canvas.boundingBox()).width).not.toBe(windowedBox.width);
    const fullscreenBox = await canvas.boundingBox();
    expect(fullscreenBox.width).toBeGreaterThanOrEqual(windowedBox.width);
    // Filling the space floors each side to whole CSS pixels
    expect(fullscreenBox.width / logicalSize.width).toBeCloseTo(
        fullscreenBox.height / logicalSize.height,
        2,
    );
    expect(await canvas.evaluate((element) => getComputedStyle(element).imageRendering)).toMatch(
        /pixelated|crisp-edges/,
    );
    const desktopViewport = page.viewportSize();
    // Fullscreen drops the window size cap and fills the screen, the toolbar's height included
    const expectedDesktopWidth = Math.floor(
        logicalSize.width *
            Math.min(
                desktopViewport.width / logicalSize.width,
                desktopViewport.height / logicalSize.height,
            ) +
            1e-6,
    );
    await expect.poll(async () => (await canvas.boundingBox()).width).toBe(expectedDesktopWidth);
    const filledBox = await canvas.boundingBox();
    expect(filledBox.x).toBeCloseTo((desktopViewport.width - filledBox.width) / 2, 0);
    expect(filledBox.y).toBeCloseTo((desktopViewport.height - filledBox.height) / 2, 0);
    await exitButton.click();
    await expect.poll(() => page.evaluate(() => window.DithrWeb.isFullscreen())).toBe(false);
    await expect(exitButton).toBeHidden();
    await expect(page.locator("#dithr-toolbar")).toBeVisible();
    await expect.poll(async () => (await canvas.boundingBox()).width).toBe(windowedBox.width);

    await page.evaluate(() => {
        Element.prototype.requestFullscreen = undefined;
        Element.prototype.webkitRequestFullscreen = undefined;
    });
    const touchButtonBox = await fullscreenButton.boundingBox();
    await page.touchscreen.tap(
        touchButtonBox.x + touchButtonBox.width / 2,
        touchButtonBox.y + touchButtonBox.height / 2,
    );
    await expect
        .poll(() =>
            page
                .locator("#dithr-container")
                .evaluate((element) => element.classList.contains("dithr-immersive")),
        )
        .toBe(true);
    await page.waitForTimeout(300);
    const immersiveButtonBox = await exitButton.boundingBox();
    await page.touchscreen.tap(
        immersiveButtonBox.x + immersiveButtonBox.width / 2,
        immersiveButtonBox.y + immersiveButtonBox.height / 2,
    );
    await expect
        .poll(() =>
            page
                .locator("#dithr-container")
                .evaluate((element) => element.classList.contains("dithr-immersive")),
        )
        .toBe(false);

    for (const viewport of [
        { width: 390, height: 844 },
        { width: 844, height: 390 },
    ]) {
        await page.setViewportSize(viewport);
        await fullscreenButton.click();
        await expect
            .poll(() =>
                page
                    .locator("#dithr-container")
                    .evaluate((element) => element.classList.contains("dithr-immersive")),
            )
            .toBe(true);
        await page.waitForTimeout(300);
        await expect(page.locator("#dithr-toolbar")).toBeHidden();
        const mobileCanvas = await canvas.boundingBox();
        // The game reaches the screen's edges on its limiting side, centred both ways
        const fill = Math.min(
            viewport.width / logicalSize.width,
            viewport.height / logicalSize.height,
        );
        expect(mobileCanvas.width).toBe(Math.floor(logicalSize.width * fill + 1e-6));
        expect(mobileCanvas.height).toBe(Math.floor(logicalSize.height * fill + 1e-6));
        expect(mobileCanvas.x).toBeCloseTo((viewport.width - mobileCanvas.width) / 2, 0);
        expect(mobileCanvas.y).toBeCloseTo((viewport.height - mobileCanvas.height) / 2, 0);
        const exitBox = await exitButton.boundingBox();
        expect(exitBox.x + exitBox.width).toBeLessThanOrEqual(viewport.width);
        expect(exitBox.y).toBeGreaterThanOrEqual(0);
        if (viewport.width < viewport.height) {
            // Left alone, the exit button fades and can't be pressed; a tap brings it back
            await expect(exitButton).toHaveAttribute("data-faded", "", { timeout: 5000 });
            expect(
                await exitButton.evaluate((element) => getComputedStyle(element).pointerEvents),
            ).toBe("none");
            await page.touchscreen.tap(viewport.width / 2, viewport.height / 2);
            await expect(exitButton).not.toHaveAttribute("data-faded", "");
        }
        await page.touchscreen.tap(exitBox.x + exitBox.width / 2, exitBox.y + exitBox.height / 2);
        await expect
            .poll(() =>
                page
                    .locator("#dithr-container")
                    .evaluate((element) => element.classList.contains("dithr-immersive")),
            )
            .toBe(false);
    }

    await expect
        .poll(
            async () => {
                // Screenshot the compositor: WebGL may discard the readable canvas buffer.
                const rendered = await canvas.screenshot();
                await page.evaluate(
                    (canvasElement) => {
                        const bounds = canvasElement.getBoundingClientRect();
                        const overlay = document.createElement("div");
                        overlay.id = "dithr-blank-reference";
                        overlay.style.cssText = `position:fixed;left:${bounds.left}px;top:${bounds.top}px;width:${bounds.width}px;height:${bounds.height}px;background:#111;z-index:2147483647`;
                        document.body.appendChild(overlay);
                    },
                    await canvas.elementHandle(),
                );
                const blank = await canvas.screenshot();
                await page.evaluate(() =>
                    document.getElementById("dithr-blank-reference")?.remove(),
                );
                return rendered.equals(blank) ? 0 : 1;
            },
            { timeout: 15000 },
        )
        .toBe(1);

    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await canvas.click();
    const canvasBox = await canvas.boundingBox();
    await page.touchscreen.tap(
        canvasBox.x + canvasBox.width / 2,
        canvasBox.y + canvasBox.height / 2,
    );
    // touch_demo logs each tap; the centre of the canvas is (160, 90)
    if (process.env.DTR_TEST_TOUCH === "1") {
        await expect
            .poll(
                () => {
                    const touchLog = consoleLogs.find((line) => /\btap: \d+,\d+/.test(line));
                    const match = touchLog?.match(/\btap: (\d+),(\d+)/);
                    return (
                        Boolean(match) &&
                        Math.abs(Number(match[1]) - 160) <= 2 &&
                        Math.abs(Number(match[2]) - 90) <= 2
                    );
                },
                { timeout: 5000 },
            )
            .toBe(true);
    }
    await page.setViewportSize({ width: 800, height: 600 });
    await page.waitForTimeout(500);
    await expect
        .poll(
            () =>
                page.evaluate(() =>
                    window.__dithrAudioContexts?.some((context) => context.state === "running"),
                ),
            { timeout: 10000 },
        )
        .toBe(true);

    const persistenceToken = `dithr-e2e-${Date.now()}`;
    await page.evaluate((token) => {
        Module.FS.writeFile("/libsdl/browser-smoke.txt", token);
        return new Promise((resolve, reject) => {
            Module.FS.syncfs(false, (error) => (error ? reject(error) : resolve()));
        });
    }, persistenceToken);

    await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
    await startGame(page);
    expect(
        await page.evaluate(() => {
            return new TextDecoder().decode(Module.FS.readFile("/libsdl/browser-smoke.txt"));
        }),
    ).toBe(persistenceToken);
    await page.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    expect(consoleLogs.some((line) => line.includes("No cart file"))).toBe(false);
    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);

    // Verify the canvas has non-zero dimensions (rendering initialised)
    const box = await page.locator("canvas#canvas").boundingBox();
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    expect(box.width).toBeLessThanOrEqual(800);
    expect(box.height).toBeLessThanOrEqual(600);
    expect(await page.evaluate(() => window.devicePixelRatio)).toBeGreaterThanOrEqual(2);
});

test("canvas buffer matches its fitted size at startup without a resize", async ({ browser }) => {
    const context = await browser.newContext({
        viewport: { width: 898, height: 404 },
        deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGame(page);

    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const canvas = document.getElementById("canvas");
                    const bounds = canvas.getBoundingClientRect();
                    return (
                        canvas.width === Math.round(bounds.width) &&
                        canvas.height === Math.round(bounds.height)
                    );
                }),
            { timeout: 5000 },
        )
        .toBe(true);
    await context.close();
});

test("without a touch screen, integer mode scales by whole device pixels", async ({ browser }) => {
    // A 2x screen with room for 2.6x: 5 device pixels a game pixel, rather than 2 CSS pixels
    const context = await browser.newContext({
        viewport: { width: 1000, height: 512 },
        deviceScaleFactor: 2,
        hasTouch: false,
    });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGame(page);
    await page.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    const layout = await page.evaluate(() => ({
        width: window.__dithrFramebufferWidth,
        height: window.__dithrFramebufferHeight,
        windowWidth: window.__dithrWindowWidth,
        windowHeight: window.__dithrWindowHeight,
        toolbarHeight: document.getElementById("dithr-toolbar").offsetHeight,
    }));
    const boxWidth = Math.min(1000, layout.windowWidth);
    const boxHeight = Math.min(512 - layout.toolbarHeight, layout.windowHeight);
    const steps = Math.floor(
        Math.min(boxWidth / layout.width, boxHeight / layout.height) * 2 + 1e-6,
    );
    // Each game pixel is a whole number of device pixels, even when that is not a whole
    // number of CSS pixels
    expect(steps % 2).not.toBe(0);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const canvas = document.getElementById("canvas");
                return [canvas.width, canvas.height];
            }),
        )
        .toEqual([layout.width * steps, layout.height * steps]);
    const bounds = await page.evaluate(() => {
        const rect = document.getElementById("canvas").getBoundingClientRect();
        return [rect.width, rect.height];
    });
    expect(bounds[0]).toBeCloseTo((layout.width * steps) / 2, 1);
    expect(bounds[1]).toBeCloseTo((layout.height * steps) / 2, 1);
    await context.close();
});

test("on a phone, integer mode fills the screen with a full-density buffer", async ({
    browser,
}) => {
    // A phone held sideways, with 3 device pixels to a CSS pixel
    const context = await browser.newContext({
        viewport: { width: 844, height: 390 },
        deviceScaleFactor: 3,
        hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGame(page);
    await page.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    const layout = await page.evaluate(() => ({
        width: window.__dithrFramebufferWidth,
        height: window.__dithrFramebufferHeight,
        toolbarHeight: document.getElementById("dithr-toolbar").offsetHeight,
    }));
    const scale = Math.min(844 / layout.width, (390 - layout.toolbarHeight) / layout.height);
    // Whole CSS pixels would give only 1x here
    expect(scale).toBeLessThan(2);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const canvas = document.getElementById("canvas");
                const rect = canvas.getBoundingClientRect();
                return [
                    Math.round(rect.width),
                    Math.round(rect.height),
                    canvas.width === Math.round(rect.width * 3),
                    canvas.height === Math.round(rect.height * 3),
                ];
            }),
        )
        .toEqual([
            Math.floor(layout.width * scale + 1e-6),
            Math.floor(layout.height * scale + 1e-6),
            true,
            true,
        ]);
    await context.close();
});

test("an iframe embed fills the frame past the window size and hides the toolbar", async ({
    browser,
}) => {
    // Without a touch screen, where integer mode keeps whole steps
    const context = await browser.newContext({ deviceScaleFactor: 2, hasTouch: false });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1500, height: 900 });
    // about:blank hosting a localhost frame is cross-origin, like a portal embed
    await page.setContent(
        `<body style="margin:0"><iframe src="${BASE_URL}" style="border:0;width:1400px;height:800px"></iframe></body>`,
    );
    const frame = await (await page.waitForSelector("iframe")).contentFrame();
    await startGame(frame);
    await frame.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    const layout = await frame.evaluate(() => ({
        width: window.__dithrFramebufferWidth,
        height: window.__dithrFramebufferHeight,
        windowWidth: window.__dithrWindowWidth,
    }));
    const expectedScale = Math.floor(Math.min(1400 / layout.width, 800 / layout.height));
    await expect(frame.locator("#dithr-toolbar")).toBeHidden();
    await expect
        .poll(() =>
            frame.evaluate(() => {
                const bounds = document.getElementById("canvas").getBoundingClientRect();
                return [bounds.width, bounds.height];
            }),
        )
        .toEqual([layout.width * expectedScale, layout.height * expectedScale]);
    expect(layout.width * expectedScale).toBeGreaterThan(layout.windowWidth);
    await context.close();
});

test("the /__embed preview page hosts the game cross-origin and sizes the iframe", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto(`${BASE_URL}/__embed?size=1400x800`, { waitUntil: "domcontentloaded" });
    const frameElement = await page.waitForSelector("#frame");
    const frame = await frameElement.contentFrame();
    await startGame(frame);
    await frame.evaluate(() => document.getElementById("splash")?.classList.add("hidden"));

    expect(new URL(frame.url()).hostname).toBe("127.0.0.1");
    expect(await frameElement.boundingBox()).toMatchObject({ width: 1400, height: 800 });
    await expect(frame.locator("#dithr-toolbar")).toBeHidden();
    const canvasWidth = await frame.evaluate(
        () => document.getElementById("canvas").getBoundingClientRect().width,
    );
    expect(canvasWidth).toBeGreaterThan(await frame.evaluate(() => window.__dithrWindowWidth));

    // Switching to a smaller size resizes the frame without reloading the game
    await page.selectOption("#preset", "640x360");
    await expect.poll(async () => (await frameElement.boundingBox()).width).toBe(640);
    await expect
        .poll(() =>
            frame.evaluate(() => document.getElementById("canvas").getBoundingClientRect().width),
        )
        .toBeLessThanOrEqual(640);
    expect(page.url()).toContain("size=640x360");
});

test("a player page plays only the one cart it lists", async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    const listed = await page.evaluate(() => (window.__dithrWebConfig || {}).carts || []);
    // Engine builds with a cart preloaded list none
    test.skip(listed.length === 0, "this page has its cart preloaded");
    expect(listed.length).toBe(1);
    // The cart has loaded, but waits for a click or key before it starts
    await page.waitForFunction(() => window.__dithrWaitingForStart === true, null, {
        timeout: 30000,
    });
    await expect(page.locator("#start-prompt")).toBeVisible();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await expect(page.locator("#splash")).toBeHidden();
    expect(await page.evaluate(() => window.__dithrAudioReady)).toBe(true);
    await expect(page.locator("[data-dithr-back]")).toBeHidden();

    const refusals = await page.evaluate(async () => {
        const reasons = [];
        // A cart the page doesn't list, even at the listed address
        for (const cart of [{ url: "other.dithr" }, { ...window.__dithrWebConfig.carts[0] }]) {
            await window.DithrWeb.openCart(cart).catch((error) => reasons.push(error.message));
        }
        // The listed cart again: one page runs one cart
        await window.DithrWeb.openCart(window.DithrWeb.carts()[0]).catch((error) =>
            reasons.push(error.message),
        );
        // ...and so does the player itself
        reasons.push(String(Module.ccall("dtr_web_open", "number", ["string"], ["/x.dithr"])));
        return reasons;
    });
    expect(refusals).toEqual([
        "The page only plays the carts it lists.",
        "The page only plays the carts it lists.",
        "A cart is already open.",
        "0",
    ]);

    // The cart was written under a path made from its address, which keys its saves
    const files = await page.evaluate(() => Module.FS.readdir("/carts"));
    const url = new URL(listed[0].url, BASE_URL + "/").href;
    expect(files).toContain(encodeURIComponent(url));
});
