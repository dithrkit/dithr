/**
 * @file  selector.spec.js
 * @brief The site of several carts: a page listing them, and one for each that plays it,
 *        keeps its saves apart and its clipboard its own. Also a page that lists carts
 *        without pages, and plays the one chosen itself.
 *
 * Needs the cart-free player (dithr.js, dithr.wasm) in DTR_WASM_PLAYER_DIR;
 * skipped without it.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, expect } = require("@playwright/test");
const { noBoot } = require("./no-boot.js");

test.beforeEach(({ context }) => context.addInitScript(noBoot));

const ROOT = path.resolve(__dirname, "../..");
const { writeZip } = require(path.join(ROOT, "packages/sdk/lib/cart-writer.js"));
const { encodePng } = require(path.join(ROOT, "packages/sdk/lib/png.js"));
const { generateSite } = require(path.join(ROOT, "tools/generate-pages-index.js"));

const PORT = 8092;
const BASE_URL = `http://localhost:${PORT}`;
const PLAYER_DIR = process.env.DTR_WASM_PLAYER_DIR;

let server;
let siteDir;

function cartFile(json, code) {
    return writeZip([
        { name: "cart.json", data: Buffer.from(JSON.stringify(json)) },
        { name: "main.js", data: Buffer.from(code) },
    ]);
}

// Two carts with one title: each counts its runs in its own save
function countingCart(label) {
    return cartFile(
        { title: "Same", code: "main.js", cartFormat: 1 },
        `export function _init() {
            const runs = Number(cart.load("runs") || "0") + 1;
            cart.save("runs", String(runs));
            sys.log("cart ${label} runs: " + runs);
        }
        export function _draw() { gfx.cls(1); }`,
    );
}

test.skip(!PLAYER_DIR, "DTR_WASM_PLAYER_DIR names no cart-free player");

test.beforeAll(async () => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-selector-"));
    for (const file of ["dithr.js", "dithr.wasm"]) {
        fs.copyFileSync(path.join(PLAYER_DIR, file), path.join(siteDir, file));
    }
    fs.mkdirSync(path.join(siteDir, "carts"));
    fs.writeFileSync(path.join(siteDir, "carts", "same-a.dithr"), countingCart("A"));
    fs.writeFileSync(path.join(siteDir, "carts", "same-b.dithr"), countingCart("B"));
    fs.writeFileSync(
        path.join(siteDir, "carts", "clipboard.dithr"),
        cartFile(
            { title: "Clipboard", code: "main.js", cartFormat: 1 },
            `export function _init() {
                sys.log("clipboard before: [" + sys.clipboardGet() + "]");
                sys.clipboardSet("set by the cart");
                sys.log("clipboard after: [" + sys.clipboardGet() + "]");
            }
            export function _update() { if (mouse.btnp(0)) sys.clipboardSet("pressed: \u{1F7E9}"); }
            export function _draw() { gfx.cls(2); }`,
        ),
    );
    fs.writeFileSync(
        path.join(siteDir, "carts", "languages.dithr"),
        cartFile(
            { title: "Languages", code: "main.js", cartFormat: 1 },
            `export function _init() { sys.log("languages: " + sys.locales().join(" ")); }
            export function _draw() { gfx.cls(4); }`,
        ),
    );
    fs.writeFileSync(
        path.join(siteDir, "carts", "look.dithr"),
        cartFile(
            { title: "Look", code: "main.js", cartFormat: 1 },
            `let had = false;
            let turned = 0;
            export function _init() { mouse.setLocked(true); }
            export function _update() {
                if (mouse.locked() !== had) {
                    had = !had;
                    sys.log(had ? "locked" : "free");
                }
                if (had) turned += mouse.dx();
                else if (Math.abs(mouse.dx()) > 20) sys.log("jumped " + mouse.dx());
                if (mouse.btnp(mouse.LEFT)) mouse.setLocked(true);
                if (key.btnp(key.U)) mouse.setLocked(false);
                if (key.btnp(key.T)) sys.log("turned " + turned + " at " + mouse.x());
            }
            export function _draw() { gfx.cls(5); }`,
        ),
    );
    fs.writeFileSync(
        path.join(siteDir, "carts", "expand.dithr"),
        cartFile(
            { title: "Expand", code: "main.js", cartFormat: 1, display: { scaleMode: "expand" } },
            `export function _init() {
                sys.log("size " + sys.width() + "x" + sys.height());
                evt.on("sys:resize", () => sys.log("resized " + sys.width() + "x" + sys.height()));
            }
            export function _update() { if (mouse.btnp(0)) sys.log("pressed"); }
            export function _draw() { gfx.cls(3); }`,
        ),
    );
    fs.writeFileSync(
        path.join(siteDir, "carts", "expand.png"),
        encodePng(320, 180, Buffer.alloc(320 * 180 * 4, 0xff)),
    );
    generateSite(siteDir, { title: "Test carts" });
    // A page of one's own: it has the player, and its carts have no pages
    const list = fs.readFileSync(path.join(siteDir, "index.html"), "utf-8");
    fs.writeFileSync(
        path.join(siteDir, "own.html"),
        list
            .replace(/"page":"[^"]*",/g, "")
            .replace("</body>", '<script async src="dithr.js"></script></body>'),
    );

    server = spawn("node", [path.join(ROOT, "tools/serve-wasm.js"), String(PORT)], {
        stdio: "pipe",
        env: { ...process.env, DTR_WASM_SERVE_DIR: siteDir },
    });
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Server start timeout")), 10000);
        server.stdout.on("data", (data) => {
            if (data.toString().includes(String(PORT))) {
                clearTimeout(timeout);
                resolve();
            }
        });
    });
});

test.afterAll(async () => {
    if (server) server.kill("SIGTERM");
    if (siteDir) fs.rmSync(siteDir, { recursive: true, force: true });
});

function watchLogs(page) {
    const logs = [];
    page.on("console", (message) => logs.push(message.text()));
    return logs;
}

/** Choose a cart on the list, and start it on its page */
async function choose(page, title, index = 0) {
    await page.locator(".dithr-cart", { hasText: title }).nth(index).click();
    await start(page);
}

/** Wait for a cart's page to start it, which needs no click */
async function start(page) {
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
}

test("the list links each cart to its own page, which plays it", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const logs = watchLogs(page);
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });

    const cards = page.locator(".dithr-cart-title");
    await expect(cards).toHaveText(["Clipboard", "Expand", "Languages", "Look", "Same", "Same"]);
    // Only the cart with a picture beside it has a cover, whose shape stays the picture's
    const cover = page.locator(".dithr-cart img");
    await expect(cover).toHaveCount(1);
    await expect(page.locator(".dithr-cart", { hasText: "Expand" }).locator("img")).toBeVisible();
    await expect.poll(() => cover.evaluate((img) => img.naturalWidth)).toBe(320);
    const box = await cover.boundingBox();
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1);

    await choose(page, "Same", 0);
    expect(page.url()).toBe(`${BASE_URL}/same-a/`);
    await expect(page.locator("#splash")).toBeHidden();
    await expect.poll(() => logs.some((line) => /cart A runs: \d+/.test(line))).toBe(true);

    // The button beside the game goes to the list, and so does the browser's own
    const back = page.locator("[data-dithr-back]");
    await expect(back).toBeVisible();
    await back.click();
    await expect(page.locator("#dithr-selector")).toBeVisible();
    expect(page.url()).toBe(`${BASE_URL}/`);
    expect(errors).toEqual([]);
});

test("a cart's address opens it without the list", async ({ page }) => {
    const logs = watchLogs(page);
    await page.goto(`${BASE_URL}/same-b/`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveTitle("Same");
    await expect(page.locator("#dithr-selector")).toBeHidden();
    await start(page);
    await expect.poll(() => logs.some((line) => /cart B runs: \d+/.test(line))).toBe(true);
});

test("a page whose carts have no pages starts the one chosen itself", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const logs = watchLogs(page);
    await page.goto(`${BASE_URL}/own.html`, { waitUntil: "domcontentloaded" });

    const cards = page.locator(".dithr-cart-title");
    await expect(cards).toHaveText(["Clipboard", "Expand", "Languages", "Look", "Same", "Same"]);
    await expect(page.locator("#dithr-selector")).toBeVisible();
    // Nothing runs until a cart is chosen
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);

    // Choosing is the click that lets the page play sound: no second click
    await page.locator(".dithr-cart", { hasText: "Same" }).first().click();
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await expect(page.locator("#dithr-selector")).toBeHidden();
    await expect(page.locator("#splash")).toBeHidden();
    await expect.poll(() => logs.some((line) => /cart A runs: \d+/.test(line))).toBe(true);

    // The button beside the game goes back to the selector, reloading the page
    const back = page.locator("[data-dithr-back]");
    await expect(back).toBeVisible();
    await Promise.all([page.waitForEvent("load"), back.click()]);
    await expect(page.locator("#dithr-selector")).toBeVisible();
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);
    expect(errors).toEqual([]);
});

/**
 * Open a cart's page as a player does who hasn't touched it. The browser takes whatever a
 * test looks at for a tap, so nothing is looked at until the game runs, and SDL, which asks
 * the browser for taps, hears of none: only the page's own code turns the sound on.
 */
async function openUntouched(page) {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: false } });
        window.addEventListener("dithr:ready", () => console.log("game started"));
    });
    const started = page.waitForEvent("console", (message) => message.text() === "game started");
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    await started;
}

const soundOf = (page) => page.evaluate(() => Module.SDL3.audioContext.state);

test("a game starts without sound, says so, and has it from the first tap", async ({ page }) => {
    const logs = watchLogs(page);
    await openUntouched(page);
    const sign = page.locator("#dithr-sound-off");
    await expect(sign).toBeVisible();
    expect(await soundOf(page)).toBe("suspended");
    // In the game's top right corner, also when that moves
    const corner = () =>
        page.evaluate(() => {
            const game = document.getElementById("canvas").getBoundingClientRect();
            const box = document.getElementById("dithr-sound-off").getBoundingClientRect();
            return [game.right - box.right, box.top - game.top].map(Math.round);
        });
    await expect.poll(corner).toEqual([8, 8]);
    await page.setViewportSize({ width: 500, height: 700 });
    await expect.poll(corner).toEqual([8, 8]);

    // The tap is the game's as well
    expect(logs).not.toContain("pressed");
    const { x, y, width, height } = await page.locator("#canvas").boundingBox();
    await page.touchscreen.tap(x + width / 2, y + height / 2);
    await expect(sign).toBeHidden();
    expect(await soundOf(page)).toBe("running");
    await expect.poll(() => logs.some((line) => line.includes("pressed"))).toBe(true);

    // A phone stops the sound for a call. The next tap has it back
    await page.evaluate(() => Module.SDL3.audioContext.suspend());
    await expect(sign).toBeVisible();
    await page.touchscreen.tap(x + width / 2, y + height / 2);
    await expect(sign).toBeHidden();
});

test("the sign that the sound is off turns it on, and a key does", async ({ page, context }) => {
    const logs = watchLogs(page);
    const sign = page.locator("#dithr-sound-off");
    await openUntouched(page);
    await sign.click();
    await expect(sign).toBeHidden();
    expect(await soundOf(page)).toBe("running");
    expect(logs.some((line) => line.includes("pressed"))).toBe(false);

    const other = await context.newPage();
    await openUntouched(other);
    await expect(other.locator("#dithr-sound-off")).toBeVisible();
    await other.keyboard.press("a");
    await expect(other.locator("#dithr-sound-off")).toBeHidden();
    expect(await soundOf(other)).toBe("running");
});

test("the sign holds on a page with styles and a layout of its own, and in fullscreen", async ({
    page,
}) => {
    // Shows hidden buttons, moves the body, and sizes the canvas itself
    await page.addInitScript(() => {
        window.addEventListener("DOMContentLoaded", () => {
            document.getElementById("canvas").removeAttribute("data-dithr-fit");
            const style = document.createElement("style");
            style.textContent =
                "button { display: inline-flex; }" +
                "body { position: relative; margin: 60px 0 900px 40px; }";
            document.head.appendChild(style);
        });
    });
    await openUntouched(page);
    const sign = page.locator("#dithr-sound-off");
    const corner = () =>
        page.evaluate(() => {
            const game = document.getElementById("canvas").getBoundingClientRect();
            const box = document.getElementById("dithr-sound-off").getBoundingClientRect();
            const right = Math.min(game.right, document.documentElement.clientWidth);
            return [right - box.right, box.top - Math.max(game.top, 0)].map(Math.round);
        });
    await expect(sign).toBeVisible();
    await expect.poll(corner).toEqual([8, 8]);
    await page.setViewportSize({ width: 700, height: 500 });
    await expect.poll(corner).toEqual([8, 8]);
    await page.evaluate(() => window.scrollTo(0, 30));
    await expect.poll(corner).toEqual([8, 8]);
    await sign.click();
    await expect(sign).toBeHidden();

    // Stopped while the game has the whole screen, where only what is in it shows
    await page.evaluate(() => window.DithrWeb.enterFullscreen());
    await page.waitForFunction(() => document.fullscreenElement !== null);
    await page.evaluate(() => Module.SDL3.audioContext.suspend());
    await expect(sign).toBeVisible();
    const onTop = () => {
        const box = document.getElementById("dithr-sound-off").getBoundingClientRect();
        return document.elementFromPoint(box.x + 22, box.y + 22)?.closest("button")?.id;
    };
    await expect.poll(() => page.evaluate(onTop)).toBe("dithr-sound-off");
});

test("a page of one's own can have its game wait for a click", async ({ page }) => {
    await page.goto(`${BASE_URL}/own.html`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
        document.getElementById("dithr-selector").hidden = true;
        void window.DithrWeb.openCart(window.DithrWeb.carts()[0], { waitForStart: true });
    });
    await page.waitForFunction(() => window.__dithrWaitingForStart === true);
    await expect(page.locator("#splash-status")).toHaveText("click or tap to start");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);
    await page.locator("#splash").click();
    await start(page);
    // That click counts for the sound too
    await expect.poll(() => soundOf(page)).toBe("running");
});

test("saves from two carts with the same title stay apart", async ({ page }) => {
    const logs = watchLogs(page);
    const syncSaves = () =>
        page.evaluate(
            () =>
                new Promise((resolve, reject) =>
                    Module.FS.syncfs(false, (error) => (error ? reject(error) : resolve())),
                ),
        );
    const runsOf = (label) =>
        logs
            .map((line) => line.match(new RegExp(`cart ${label} runs: (\\d+)`)))
            .filter(Boolean)
            .map((match) => Number(match[1]))
            .pop();

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await choose(page, "Same", 0);
    await expect.poll(() => runsOf("A")).toBeGreaterThan(0);
    const firstA = runsOf("A");
    await syncSaves();

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await choose(page, "Same", 1);
    await expect.poll(() => runsOf("B")).toBeGreaterThan(0);
    const firstB = runsOf("B");
    await syncSaves();

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await choose(page, "Same", 0);
    await expect.poll(() => runsOf("A")).toBe(firstA + 1);
    // B's runs didn't count towards A's, nor A's towards B's
    expect(firstB).toBeLessThanOrEqual(firstA);

    const folders = await page.evaluate(() => Module.FS.readdir("/libsdl/dithr"));
    const same = folders.filter((name) => /^Same-[0-9a-f]{16}$/.test(name));
    expect(same.length).toBe(2);
});

test("a browser finds nothing that keeps a cart's page from being installed", async ({ page }) => {
    const devtools = await page.context().newCDPSession(page);
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    const { errors, data } = await devtools.send("Page.getAppManifest");
    expect(errors).toEqual([]);
    expect(JSON.parse(data).name).toBe("Expand");
    const { installabilityErrors } = await devtools.send("Page.getInstallabilityErrors");
    // A test's window keeps nothing, which is the one thing it may hold against it
    expect(installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito")).toEqual([]);
});

test("the page's button installs the game, and is there only when that can be", async ({
    page,
}) => {
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    const inToolbar = page.locator("#dithr-toolbar [data-dithr-install]");
    await page.evaluate(() => {
        // What Chrome sends once it would install the page
        window.offer = () => {
            const event = new Event("beforeinstallprompt", { cancelable: true });
            event.prompt = () => (window.prompts = (window.prompts || 0) + 1);
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
    });
    expect(await page.evaluate(() => window.offer())).toBe(true);
    await start(page);
    await expect(inToolbar).toBeVisible();
    await inToolbar.click();
    expect(await page.evaluate(() => window.prompts)).toBe(1);
    // Each offer is good for one question
    await expect(inToolbar).toBeHidden();
    await page.evaluate(() => window.offer());
    await expect(inToolbar).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(inToolbar).toBeHidden();

    // A page with no such button leaves the offer to the browser
    await page.evaluate(() => {
        for (const button of document.querySelectorAll("[data-dithr-install]")) button.remove();
    });
    expect(await page.evaluate(() => window.offer())).toBe(false);
});

test("a game that a computer installs while it runs fills its new window", async ({ page }) => {
    // The page's window becomes an app's, and a tab again, as Chrome does it: without a reload
    await page.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        const own = Object.assign(new EventTarget(), { matches: false });
        window.matchMedia = (query) => (query === "(display-mode: standalone)" ? own : real(query));
        window.moveToApp = (matches) => {
            own.matches = matches;
            own.dispatchEvent(Object.assign(new Event("change"), { matches }));
        };
    });
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    await start(page);
    const toolbar = page.locator("#dithr-toolbar");
    await expect(toolbar).toBeVisible();
    await page.evaluate(() => window.moveToApp(true));
    await expect(toolbar).toBeHidden();
    expect(await page.evaluate(() => window.DithrWeb.isInstalled())).toBe(true);
    const width = () => page.evaluate(() => document.getElementById("canvas").clientWidth);
    await expect.poll(width).toBe(page.viewportSize().width);
    await page.evaluate(() => window.moveToApp(false));
    await expect(toolbar).toBeVisible();
});

/** A page as an iPhone has it, as far as the player can tell */
async function iphonePage(browser, { standalone = false } = {}) {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        hasTouch: true,
        isMobile: true,
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
    });
    const page = await context.newPage();
    await page.addInitScript(noBoot);
    await page.addInitScript((value) => {
        Object.defineProperty(navigator, "standalone", { value });
    }, standalone);
    return { context, page };
}

test("on an iPhone the button says how", async ({ browser }) => {
    const { context, page } = await iphonePage(browser);
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    await start(page);
    const button = page.locator("#dithr-toolbar [data-dithr-install]");
    await button.tap();
    const hint = page.locator("#dithr-install-hint");
    await expect(hint).toContainText("Add to Home Screen");
    await hint.locator("button").tap();
    await expect(hint).toBeHidden();
    // Escape closes it too, wherever the focus is
    await button.tap();
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("a");
    await expect(hint).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(hint).toBeHidden();
    expect(await page.evaluate(() => window.DithrWeb.isInstalled())).toBe(false);
    await expect(button).toBeVisible();
    await context.close();
});

test("an installed game has the whole screen, but keeps its way back to a list", async ({
    browser,
}) => {
    const { context, page } = await iphonePage(browser, { standalone: true });
    const toolbar = page.locator("#dithr-toolbar");
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    // Nothing is over what says how loading goes, while it does
    const top = () => {
        const over = document.elementFromPoint(195, 422);
        return window.__dithrReady === true || over.closest("#splash") !== null;
    };
    expect(await page.evaluate(top)).toBe(true);
    await start(page);
    expect(await page.evaluate(() => window.DithrWeb.isInstalled())).toBe(true);
    await expect(toolbar).toBeHidden();
    await expect(page.locator("#dithr-exit-fullscreen")).toBeHidden();
    await expect
        .poll(() =>
            page.evaluate(() => {
                const { x, y, width, height } = document
                    .getElementById("canvas")
                    .getBoundingClientRect();
                return [x, y, width, height];
            }),
        )
        .toEqual([0, 0, 390, 844]);

    // The list put on a home screen opens its games in the same window, which has no back button
    await page.goto(BASE_URL, { waitUntil: "load" });
    await choose(page, "Expand");
    await expect(toolbar).toBeVisible();
    await expect(page.locator("[data-dithr-back]")).toBeVisible();
    // That window has no Share menu either, to install the game by
    await expect(page.locator("#dithr-toolbar [data-dithr-install]")).toBeHidden();
    await context.close();
});

test("a cart keeps its saves when it gets a page of its own", async ({ page }) => {
    const logs = watchLogs(page);
    const runs = () =>
        logs
            .map((line) => line.match(/cart A runs: (\d+)/))
            .flatMap((m) => (m ? [Number(m[1])] : []));
    await page.goto(`${BASE_URL}/own.html`, { waitUntil: "domcontentloaded" });
    await page.locator(".dithr-cart", { hasText: "Same" }).first().click();
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await expect.poll(() => runs().length).toBeGreaterThan(0);
    const before = runs().pop();
    await page.evaluate(() => new Promise((resolve) => Module.FS.syncfs(false, () => resolve())));
    await page.goto(`${BASE_URL}/same-a/`, { waitUntil: "domcontentloaded" });
    await start(page);
    await expect.poll(() => runs().pop()).toBe(before + 1);
});

test("sys.clipboardGet returns only what the cart itself set", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const logs = watchLogs(page);
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => navigator.clipboard.writeText("the visitor's secret"));

    await choose(page, "Clipboard");
    await expect.poll(() => logs.some((line) => line.includes("clipboard after:"))).toBe(true);
    expect(logs.find((line) => line.includes("clipboard before:"))).toContain("before: []");
    expect(logs.find((line) => line.includes("clipboard after:"))).toContain(
        "after: [set by the cart]",
    );
    expect(logs.join("\n")).not.toContain("secret");
});

test("sys.clipboardSet reaches the browser's clipboard, but only after a press", async ({
    page,
    context,
}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const logs = watchLogs(page);
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => navigator.clipboard.writeText("the visitor's own"));

    // The cart sets a text as it starts, when nobody pressed anything on its page. Until the key
    // below no script of the test may run there: Playwright runs each as if after a press.
    await page.goto(`${BASE_URL}/clipboard/`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => logs.some((line) => line.includes("clipboard after:"))).toBe(true);
    // Nor does that text wait for a key much later
    await page.waitForTimeout(2100);
    await page.keyboard.press("x");
    await page.waitForTimeout(200);
    expect(await clipboard()).toBe("the visitor's own");

    await page.locator("#canvas").click({ delay: 100 });
    await expect.poll(clipboard).toBe("pressed: \u{1F7E9}");

    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await page.locator("#canvas").tap();
    await expect.poll(clipboard).toBe("pressed: \u{1F7E9}");
});

test("a text the browser does not take in a frame goes out when the press ends", async ({
    page,
}) => {
    // A browser that takes a text only while it handles the end of a press. Nothing may be read from
    // the page with evaluate(), which counts as a press, so what it takes is logged.
    await page.addInitScript(() => {
        let handling = false;
        for (const type of ["pointerup", "touchend", "keyup"]) {
            const over = () => (handling = false);
            window.addEventListener(type, () => ((handling = true), setTimeout(over)), true);
        }
        navigator.clipboard.writeText = (text) => {
            console.log(`${handling ? "taken" : "refused"}: ${text}`);
            return handling ? Promise.resolve() : Promise.reject(new Error("no press"));
        };
    });
    const logs = watchLogs(page);
    const count = (start) => logs.filter((line) => line.startsWith(start)).length;
    await page.goto(`${BASE_URL}/clipboard/`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => logs.some((line) => line.includes("clipboard after:"))).toBe(true);
    // What the cart set at its start is dropped by now
    await page.waitForTimeout(2100);

    await page.mouse.move(200, 200);
    await page.mouse.down();
    await expect.poll(() => count("refused: pressed")).toBeGreaterThan(0);
    expect(count("taken")).toBe(0);
    await page.mouse.up();
    await expect.poll(() => count("taken: pressed")).toBe(1);
    // It went out once: the next release has nothing to send
    await page.keyboard.press("x");
    await page.waitForTimeout(200);
    expect(count("taken")).toBe(1);
});

// A script's calls also use the browser's own stack. If that ends before the limit on the script's,
// the player is gone; the first calls, not yet optimized, use the most of it.
const ENDLESS = {
    "a function": "return f() + 1;",
    "a generator": "return [...(function* () { yield f(); })()];",
    "a callback of an array": "return [1].map(() => f());",
    "a callback of a pattern": "return 'a'.replace(/a/g, () => f());",
    "a callback of JSON.parse": "return JSON.parse('[1]', () => f());",
    "a toJSON": "return JSON.stringify({ toJSON: () => f() });",
    "a valueOf": "return +{ valueOf: () => f() };",
    "an argument of the API": "gfx.cls({ valueOf: () => f() });",
    "Reflect.apply": "return Reflect.apply(f, null, []);",
    "an async function": "(async () => { f(); })();",
};
// Data that is nested without end, also from inside calls that go deep themselves
const NESTED = "let l = null; for (let i = 0; i < 1e5; i++) l = { next: l };";
ENDLESS["JSON.parse"] = "JSON.parse('['.repeat(1e5));";
ENDLESS["JSON.stringify"] = `${NESTED} JSON.stringify(l);`;
ENDLESS["a list that contains itself"] = "const a = []; a.push(a); a.flat(Infinity);";
ENDLESS["JSON.parse under a generator"] = `const text = "[".repeat(1e5);
    function g(n) { return n ? [...(function* () { yield g(n - 1); })()] : JSON.parse(text); }
    let most = "none";
    for (let n = 0; n < 400; n += 20) {
        try { g(n); } catch (error) { most = error; }
    }
    throw most;`;
// A call of the API drops an error from its argument, and an async function keeps its own
const QUIET = ["an argument of the API", "an async function"];
for (const [kind, body] of Object.entries(ENDLESS)) {
    test(`endless recursion through ${kind} does not stop the player`, async ({ page }) => {
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const logs = watchLogs(page);
        const code = `function f() { ${body} }
            let frame = 0;
            export function _draw() {
                frame++;
                if (frame === 1) {
                    try { f(); } catch (error) { sys.log("caught " + error.name); }
                }
                if (frame === 5) sys.log("still running");
            }`;
        const cart = cartFile({ title: "Languages", code: "main.js", cartFormat: 1 }, code);
        await page.route("**/carts/languages.dithr*", (route) => route.fulfill({ body: cart }));
        await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
        await choose(page, "Languages");
        await expect
            .poll(() => errors.length > 0 || logs.some((line) => line.includes("still running")))
            .toBe(true);
        expect(errors).toEqual([]);
        const caught = logs.some((line) => line.includes("caught RangeError"));
        expect(caught).toBe(!QUIET.includes(kind));
    });
}

test("a cart.json nested without end does not stop the player", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const logs = watchLogs(page);
    const cart = writeZip([
        { name: "cart.json", data: Buffer.from(`{"title": "Deep", "x": ${"[".repeat(1e5)}`) },
        { name: "main.js", data: Buffer.from("export function _draw() {}") },
    ]);
    await page.route("**/carts/languages.dithr*", (route) => route.fulfill({ body: cart }));
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.locator(".dithr-cart", { hasText: "Languages" }).click();
    const refused = () => logs.some((line) => line.includes("Failed to parse cart.json"));
    await expect.poll(() => errors.length > 0 || refused()).toBe(true);
    expect(errors).toEqual([]);
});

test("sys.locales gives the browser's languages", async ({ page }) => {
    await page.addInitScript(() => {
        const languages = ["fr-CA", "ja", "zh-Hans-CN"];
        Object.defineProperty(navigator, "languages", { get: () => languages });
    });
    const logs = watchLogs(page);
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await choose(page, "Languages");
    // SDL keeps the part before the first dash and the one after the last
    await expect
        .poll(() => logs.find((line) => line.includes("languages:")))
        .toContain("languages: fr-CA ja zh-CN");
});

test("mouse.setLocked has the browser's lock after a press, and knows when it is gone", async ({
    playwright,
}) => {
    // Playwright's own headless browser never gives the lock, and the whole Chromium does
    const browser = await playwright.chromium.launch({ channel: "chromium" });
    const page = await browser.newPage();
    await page.addInitScript(noBoot);
    const logs = watchLogs(page);
    const count = (text) => logs.filter((line) => line.endsWith(text)).length;
    const holds = () => page.evaluate(() => document.pointerLockElement?.id ?? "");
    const cursor = () => page.evaluate(() => document.getElementById("canvas").style.cursor);
    await page.addInitScript(() => {
        const ask = Element.prototype.requestPointerLock;
        window.lockAsks = 0;
        Element.prototype.requestPointerLock = function (...args) {
            window.lockAsks++;
            if (window.lockRefused) document.dispatchEvent(new Event("pointerlockerror"));
            return window.lockSilent || window.lockRefused ? undefined : ask.apply(this, args);
        };
    });
    await page.goto(`${BASE_URL}/look/`, { waitUntil: "domcontentloaded" });
    await start(page);

    // The cart asks as it starts, and gets it at the first press
    const box = await page.locator("#canvas").boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.lockAsks)).toBe(0);
    await page.keyboard.press("w");
    await expect.poll(() => count("locked")).toBe(1);
    expect(await holds()).toBe("canvas");

    // The mouse's own movement, in the page's pixels however large the game is shown
    await page.keyboard.press("t");
    await expect.poll(() => logs.some((line) => line.includes("turned"))).toBe(true);
    const before = logs.find((line) => line.includes("turned")).match(/turned (\S+) at (\S+)/);
    logs.length = 0;
    await page.mouse.move(at.x + 60, at.y, { steps: 3 });
    await page.waitForTimeout(100);
    await page.keyboard.press("t");
    await expect.poll(() => logs.some((line) => line.includes("turned"))).toBe(true);
    const after = logs.find((line) => line.includes("turned")).match(/turned (\S+) at (\S+)/);
    expect(Number(after[1]) - Number(before[1])).toBeCloseTo(60, 1);
    expect(after[2]).toBe(before[2]);

    // The browser ends it, as at Esc. While locked, clientX stands still, which page.mouse doesn't
    // show: the first movement after must not be the way back from where SDL thinks the pointer is
    const moved = (x, movementX) =>
        page.evaluate(
            ([clientX, clientY, movementX]) => {
                const init = { clientX, clientY, movementX, pointerType: "mouse", button: -1 };
                const event = new PointerEvent("pointermove", { ...init, bubbles: true });
                document.getElementById("canvas").dispatchEvent(event);
            },
            [x, at.y, movementX],
        );
    for (let i = 0; i < 10; i++) await moved(at.x, 30);
    await page.evaluate(() => document.exitPointerLock());
    await expect.poll(() => count("free")).toBe(1);
    await moved(at.x + 1, 1);
    await page.waitForTimeout(100);
    expect(logs.filter((line) => line.includes("jumped"))).toEqual([]);
    await page.mouse.click(at.x, at.y, { button: "right" });
    await page.waitForTimeout(200);
    expect(await holds()).toBe("");
    expect(await cursor()).not.toBe("none");

    // Asked for again on a click; the game lets go of it itself
    logs.length = 0;
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => count("locked")).toBe(1);
    await page.keyboard.press("u");
    await expect.poll(() => count("free")).toBe(1);
    await expect.poll(holds).toBe("");

    // A browser that does not answer: the pointer is back after a while, and the next press asks again
    await page.evaluate(() => (window.lockSilent = true));
    await page.mouse.click(at.x, at.y);
    await expect.poll(cursor).toBe("none");
    await expect.poll(cursor).not.toBe("none");
    expect(count("locked")).toBe(1);
    await page.evaluate(() => (window.lockSilent = false));
    await page.keyboard.press("w");
    await expect.poll(() => count("locked")).toBe(2);
    expect(await holds()).toBe("canvas");
    await page.keyboard.press("u");
    await expect.poll(() => count("free")).toBe(2);

    // One that says no, as Chrome does right after Esc: the next press counts, however soon
    await page.evaluate(() => (window.lockRefused = true));
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(150);
    await page.evaluate(() => (window.lockRefused = false));
    await page.keyboard.press("w");
    await expect.poll(() => count("locked")).toBe(3);
    await browser.close();
});

test("a finger does not lock the mouse", async ({ page }) => {
    const logs = watchLogs(page);
    await page.goto(`${BASE_URL}/look/`, { waitUntil: "domcontentloaded" });
    await start(page);
    await page.locator("#canvas").tap();
    await page.locator("#canvas").tap();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
    expect(logs.some((line) => line.endsWith("locked"))).toBe(false);
});

test("an expanding cart fills a phone's screen whichever way it is held", async ({ browser }) => {
    // A phone held sideways, 3 device pixels to a CSS pixel
    const context = await browser.newContext({
        viewport: { width: 844, height: 390 },
        deviceScaleFactor: 3,
        hasTouch: true,
    });
    const page = await context.newPage();
    await page.addInitScript(noBoot);
    // Like an iPhone, which has no element fullscreen: the page's immersive mode
    await page.addInitScript(() => {
        Element.prototype.requestFullscreen = undefined;
        Element.prototype.webkitRequestFullscreen = undefined;
    });
    const logs = watchLogs(page);
    const sizes = () =>
        logs
            .map((line) => line.match(/(?:size|resized) (\d+x\d+)/))
            .filter(Boolean)
            .map((match) => match[1]);
    const canvasBox = () =>
        page.evaluate(() => {
            const canvas = document.getElementById("canvas");
            const rect = canvas.getBoundingClientRect();
            return [Math.round(rect.width), Math.round(rect.height), canvas.width, canvas.height];
        });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await choose(page, "Expand");
    await page.evaluate(() => window.DithrWeb.enterFullscreen());
    await expect.poll(() => page.evaluate(() => window.DithrWeb.isFullscreen())).toBe(true);

    // The canvas is the whole screen at full density, and the game grew to its shape:
    // 2532x1170 device pixels at 6 a game pixel
    await expect.poll(canvasBox).toEqual([844, 390, 2532, 1170]);
    await expect.poll(() => sizes().pop()).toBe("422x195");

    // Upright, the game turns with it at the same pixel size
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(canvasBox).toEqual([390, 844, 1170, 2532]);
    await expect.poll(() => sizes().pop()).toBe("195x422");
    await context.close();
});

test("the page knows the size an expanding cart's screen has now", async ({ page }) => {
    const logs = watchLogs(page);
    const known = () =>
        page.evaluate(() => `${window.__dithrFramebufferWidth}x${window.__dithrFramebufferHeight}`);
    const size = () =>
        logs
            .map((line) => line.match(/(?:size|resized) (\d+x\d+)/))
            .filter(Boolean)
            .pop()[1];

    await page.setViewportSize({ width: 1000, height: 640 });
    await page.goto(`${BASE_URL}/expand/`, { waitUntil: "load" });
    await start(page);
    await expect.poll(size).toBe("320x180");
    await expect.poll(known).toBe("320x180");

    // Upright, the screen is another shape, and the page is told
    await page.setViewportSize({ width: 400, height: 800 });
    await expect.poll(size).not.toBe("320x180");
    await expect.poll(async () => (await known()) === size()).toBe(true);
    // So the scale the page works out is the one the game is drawn at
    const wrongBy = async () => {
        const [scale, width] = await page.evaluate(() => [
            window.DithrWeb.fitCanvas(),
            document.getElementById("canvas").clientWidth,
        ]);
        return Math.abs(scale - width / Number(size().split("x")[0]));
    };
    await expect.poll(wrongBy).toBeLessThan(1e-5);
});
