/**
 * @file  selector.spec.js
 * @brief The cartridge selector: a page listing several carts, which plays the
 *        one chosen, keeps their saves apart and their clipboard their own.
 *
 * Needs the cart-free player (dithr.js, dithr.wasm) in DTR_WASM_PLAYER_DIR;
 * skipped without it.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, expect } = require("@playwright/test");

const ROOT = path.resolve(__dirname, "../..");
const { writeZip } = require(path.join(ROOT, "packages/sdk/lib/cart-writer.js"));
const { encodePng } = require(path.join(ROOT, "packages/sdk/lib/png.js"));
const { generateSelector } = require(path.join(ROOT, "tools/generate-pages-index.js"));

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
            export function _draw() { gfx.cls(2); }`,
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
            export function _draw() { gfx.cls(3); }`,
        ),
    );
    fs.writeFileSync(
        path.join(siteDir, "carts", "expand.png"),
        encodePng(320, 180, Buffer.alloc(320 * 180 * 4, 0xff)),
    );
    generateSelector(siteDir, { title: "Test carts" });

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

async function choose(page, title, index = 0) {
    await page.locator(".dithr-cart", { hasText: title }).nth(index).click();
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
}

test("the selector lists the carts by title and starts the one chosen", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const logs = watchLogs(page);
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });

    const cards = page.locator(".dithr-cart-title");
    await expect(cards).toHaveText(["Clipboard", "Expand", "Same", "Same"]);
    await expect(page.locator("#dithr-selector")).toBeVisible();
    // Only the cart with a picture beside it has a cover, whose shape stays the picture's
    const cover = page.locator(".dithr-cart img");
    await expect(cover).toHaveCount(1);
    await expect(page.locator(".dithr-cart", { hasText: "Expand" }).locator("img")).toBeVisible();
    await expect.poll(() => cover.evaluate((img) => img.naturalWidth)).toBe(320);
    const box = await cover.boundingBox();
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    // Nothing runs until a cart is chosen
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);

    // Choosing is the click that lets the page play sound: no second click
    await choose(page, "Same", 0);
    await expect(page.locator("#dithr-selector")).toBeHidden();
    await expect(page.locator("#splash")).toBeHidden();
    await expect.poll(() => logs.some((line) => /cart A runs: \d+/.test(line))).toBe(true);
    expect(await page.evaluate(() => window.__dithrWaitingForStart === true)).toBe(false);

    // The button beside the game goes back to the selector, reloading the page
    const back = page.locator("[data-dithr-back]");
    await expect(back).toBeVisible();
    await Promise.all([page.waitForEvent("load"), back.click()]);
    await expect(page.locator("#dithr-selector")).toBeVisible();
    expect(await page.evaluate(() => window.__dithrReady === true)).toBe(false);
    expect(errors).toEqual([]);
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

    await page.reload({ waitUntil: "domcontentloaded" });
    await choose(page, "Same", 1);
    await expect.poll(() => runsOf("B")).toBeGreaterThan(0);
    const firstB = runsOf("B");
    await syncSaves();

    await page.reload({ waitUntil: "domcontentloaded" });
    await choose(page, "Same", 0);
    await expect.poll(() => runsOf("A")).toBe(firstA + 1);
    // B's runs didn't count towards A's, nor A's towards B's
    expect(firstB).toBeLessThanOrEqual(firstA);

    const folders = await page.evaluate(() => Module.FS.readdir("/libsdl/dithr"));
    const same = folders.filter((name) => /^Same-[0-9a-f]{16}$/.test(name));
    expect(same.length).toBe(2);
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

test("an expanding cart fills a phone's screen whichever way it is held", async ({ browser }) => {
    // A phone held sideways, 3 device pixels to a CSS pixel
    const context = await browser.newContext({
        viewport: { width: 844, height: 390 },
        deviceScaleFactor: 3,
        hasTouch: true,
    });
    const page = await context.newPage();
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
