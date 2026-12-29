/**
 * @file  boot.spec.js
 * @brief The boot screen of a game's page: it plays while the game loads, the game waits for
 *        it, a press skips it, and dots show that a long load goes on.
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
const { generateSite } = require(path.join(ROOT, "tools/generate-pages-index.js"));

const PORT = 8094;
const BASE_URL = `http://localhost:${PORT}`;
const PLAYER_DIR = process.env.DTR_WASM_PLAYER_DIR;

const COUNTING = `let ran = false;
    export function _init() { sys.log("cart starts"); }
    export function _update() {
        if (!ran) sys.log("first update");
        ran = true;
        if (key.btnp(key.SPACE)) sys.log("space");
        if (mouse.btnp(0)) sys.log("click");
    }
    export function _draw() { gfx.cls(3); }`;

const CARTS = {
    plain: [{}, COUNTING],
    without: [{ display: { bootScreen: false } }, COUNTING],
    quiet: [{ audio: { enabled: false } }, COUNTING],
    broken: [{}, `export function _init() { throw new Error("broken on purpose"); }`],
};

let server;
let siteDir;

test.skip(!PLAYER_DIR, "DTR_WASM_PLAYER_DIR names no cart-free player");

test.beforeAll(async () => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-boot-"));
    for (const file of ["dithr.js", "dithr.wasm"]) {
        fs.copyFileSync(path.join(PLAYER_DIR, file), path.join(siteDir, file));
    }
    fs.mkdirSync(path.join(siteDir, "carts"));
    for (const [name, [json, code]] of Object.entries(CARTS)) {
        const cart = { title: name, code: "main.js", cartFormat: 1, ...json };
        fs.writeFileSync(
            path.join(siteDir, "carts", `${name}.dithr`),
            writeZip([
                { name: "cart.json", data: Buffer.from(JSON.stringify(cart)) },
                { name: "main.js", data: Buffer.from(code) },
            ]),
        );
    }
    generateSite(siteDir, { title: "Boot screens" });
    // A page that plays the cart chosen on it, and one whose shell is from before
    const list = fs.readFileSync(path.join(siteDir, "index.html"), "utf-8");
    fs.writeFileSync(
        path.join(siteDir, "own.html"),
        list
            .replace(/"page":"[^"]*",/g, "")
            .replace("</body>", '<script async src="dithr.js"></script></body>'),
    );
    const page = fs.readFileSync(path.join(siteDir, "plain", "index.html"), "utf-8");
    fs.writeFileSync(
        path.join(siteDir, "plain", "old.html"),
        page.replace(/^ *data-dithr-boot\n/m, ""),
    );

    server = spawn("node", [path.join(ROOT, "tools/serve-wasm.js"), String(PORT)], {
        stdio: "pipe",
        env: { ...process.env, DTR_WASM_SERVE_DIR: siteDir },
    });
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Server start timeout")), 10000);
        server.stdout.on("data", (data) => {
            if (!data.toString().includes(String(PORT))) return;
            clearTimeout(timeout);
            resolve();
        });
    });
});

test.afterAll(async () => {
    if (server) server.kill("SIGTERM");
    if (siteDir) fs.rmSync(siteDir, { recursive: true, force: true });
});

/** Log what the cart and the page do, in order, from before the page's own code */
async function watch(page) {
    const logs = [];
    page.on("console", (message) => logs.push(message.text()));
    await page.addInitScript(() => {
        window.addEventListener("dithr:ready", () => console.log("ready"));
        const Real = window.AudioContext;
        window.contexts = [];
        window.AudioContext = class extends Real {
            constructor(...args) {
                super(...args);
                window.contexts.push(this);
            }
        };
        new MutationObserver((changes) => {
            for (const { addedNodes, removedNodes } of changes) {
                if ([...addedNodes].some(({ id }) => id === "dithr-boot")) {
                    window.bootOn = performance.now();
                    console.log("boot on");
                }
                if ([...removedNodes].some(({ id }) => id === "dithr-boot"))
                    console.log("boot off");
            }
        }).observe(document, { childList: true, subtree: true });
    });
    return logs;
}

const has = (logs, text) => logs.some((line) => line.includes(text));
const order = (logs) =>
    ["boot on", "cart starts", "ready", "first update", "boot off"]
        .map((text) => [logs.findIndex((line) => line.includes(text)), text])
        .filter(([at]) => at >= 0)
        .sort(([a], [b]) => a - b)
        .map(([, text]) => text);

const boot = (page) => page.locator("#dithr-boot");

/** The colors of the four dots under the logo, or what is there without them */
const dots = (page) =>
    page.evaluate(() => {
        const screen = document.getElementById("dithr-boot");
        if (!screen) return [];
        const left = Math.trunc((screen.width - 54) / 2) + 27 - 13;
        const top = Math.trunc((screen.height - 18) / 2) + 18 + 6;
        const { data } = screen.getContext("2d").getImageData(left, top + 1, 27, 1);
        return [0, 1, 2, 3].map((i) =>
            [...data.slice(i * 32 + 4, i * 32 + 7)]
                .map((part) => part.toString(16).padStart(2, "0"))
                .join(""),
        );
    });

/** How much of the logo is there, in cream */
const logo = (page) =>
    page.evaluate(() => {
        const screen = document.getElementById("dithr-boot");
        if (!screen) return -1;
        const left = Math.trunc((screen.width - 54) / 2);
        const top = Math.trunc((screen.height - 18) / 2);
        const { data } = screen.getContext("2d").getImageData(left, top, 54, 18);
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i] === 0xf4 && data[i + 1] === 0xef && data[i + 2] === 0xe3) count++;
        }
        return count;
    });

/** Hold the cart file back until the function this returns is called */
async function holdBack(page, name) {
    let release;
    const held = new Promise((resolve) => {
        release = resolve;
    });
    await page.route(`**/carts/${name}.dithr`, async (route) => {
        await held;
        await route.continue();
    });
    return release;
}

test("a game waits for its boot screen, and runs as that gives way", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const logs = await watch(page);
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(boot(page)).toBeVisible();
    // It covers the window
    const box = await boot(page).boundingBox();
    const { width, height } = page.viewportSize();
    expect(box.x).toBeLessThanOrEqual(0);
    expect(box.y).toBeLessThanOrEqual(0);
    expect(box.x + box.width).toBeGreaterThanOrEqual(width);
    expect(box.y + box.height).toBeGreaterThanOrEqual(height);

    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(order(logs)).toEqual(["boot on", "cart starts", "ready", "first update", "boot off"]);
    expect(await page.evaluate(() => window.__dithrHold)).toBe(false);
    await page.keyboard.press("Space", { delay: 60 });
    await expect.poll(() => has(logs, "space")).toBe(true);
    expect(errors).toEqual([]);
});

test("a key or a tap skips it, and the game does not see that", async ({ page, context }) => {
    const logs = await watch(page);
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(boot(page)).toBeVisible();
    // Half a shortcut is no press
    await page.keyboard.press("Shift");
    // Held on until the game runs: its repeats are not for the game either
    await page.keyboard.down("Space");
    await expect.poll(() => has(logs, "first update"), { timeout: 30000 }).toBe(true);
    for (let i = 0; i < 5; i++) await page.keyboard.down("Space");
    await page.waitForTimeout(200);
    await page.keyboard.up("Space");
    expect(has(logs, "space")).toBe(false);
    await page.keyboard.press("Space", { delay: 60 });
    await expect.poll(() => has(logs, "space")).toBe(true);

    const other = await context.newPage();
    const taps = await watch(other);
    await other.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(boot(other)).toBeVisible();
    const { width, height } = other.viewportSize();
    await other.touchscreen.tap(width / 2, height / 2);
    await expect.poll(() => has(taps, "boot off"), { timeout: 30000 }).toBe(true);
    await other.waitForTimeout(200);
    expect(has(taps, "click")).toBe(false);
    // Its sound is on from that tap
    await expect.poll(() => other.evaluate(() => Module.SDL3.audioContext.state)).toBe("running");
});

test("a finger or button held on past it is not the game's, but the next one is", async ({
    page,
}) => {
    const logs = await watch(page);
    const devtools = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) =>
        devtools.send("Input.dispatchTouchEvent", { type, touchPoints });
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(boot(page)).toBeVisible();
    await touch("touchStart", { x: 300, y: 200 });
    await expect.poll(() => has(logs, "first update"), { timeout: 30000 }).toBe(true);
    await page.waitForTimeout(500);
    await touch("touchMove", { x: 320, y: 210 });
    await page.waitForTimeout(100);
    await touch("touchEnd");
    await expect.poll(() => has(logs, "boot off")).toBe(true);
    await page.waitForTimeout(200);
    expect(has(logs, "click")).toBe(false);
    await touch("touchStart", { x: 300, y: 200 });
    await page.waitForTimeout(60);
    await touch("touchEnd");
    await expect.poll(() => has(logs, "click")).toBe(true);

    // The game runs as soon as the boot screen gives way, and has what is pressed then
    logs.length = 0;
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
        const screen = document.getElementById("dithr-boot");
        return screen !== null && screen.style.pointerEvents === "none";
    });
    await page.mouse.move(300, 200);
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.up();
    await expect.poll(() => has(logs, "click")).toBe(true);
});

test("a click that skips it in a frame gives the game the keyboard", async ({ page }) => {
    const logs = await watch(page);
    // Another site's page around the game, as portals have it
    await page.setContent(
        `<button>Portal</button><br />
        <iframe src="${BASE_URL}/plain/" width="600" height="400"></iframe>`,
        { waitUntil: "commit" },
    );
    await page.locator("button").focus();
    const frame = page.frameLocator("iframe");
    await expect(frame.locator("#dithr-boot")).toBeVisible();
    await frame.locator("#dithr-boot").click();
    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(has(logs, "click")).toBe(false);
    await page.keyboard.press("Space", { delay: 60 });
    await expect.poll(() => has(logs, "space")).toBe(true);
});

test("dots show that a long load goes on, and the game starts once it is there", async ({
    page,
}) => {
    const logs = await watch(page);
    const release = await holdBack(page, "plain");
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    const all = ["ff5d73", "ffb347", "5fd38d", "4aa8ff"];
    // All four are on for a quarter of a second in each round
    await expect.poll(() => dots(page), { intervals: [20], timeout: 30000 }).toEqual(all);
    // Not before four seconds: most games are there by then
    expect(await page.evaluate(() => performance.now() - window.bootOn)).toBeGreaterThan(4000);
    expect(await logo(page)).toBeGreaterThan(300);
    // They go away again, from the left
    await expect
        .poll(async () => (await dots(page)).map((color, i) => color === all[i]), {
            intervals: [20],
            timeout: 30000,
        })
        .toEqual([false, false, true, true]);
    expect(has(logs, "cart starts")).toBe(false);
    release();
    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(has(logs, "first update")).toBe(true);
});

test("skipped while the game still loads, it shows the logo and the dots", async ({ page }) => {
    const logs = await watch(page);
    const release = await holdBack(page, "plain");
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(boot(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => logo(page), { intervals: [20] }).toBeGreaterThan(300);
    await expect
        .poll(() => dots(page), { intervals: [20], timeout: 30000 })
        .toEqual(["ff5d73", "ffb347", "5fd38d", "4aa8ff"]);
    release();
    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(has(logs, "first update")).toBe(true);
});

for (const [what, file, answer, says] of [
    ["that isn't there", "dithr.js", { status: 404 }, "dithr.js can't be loaded"],
    ["whose code isn't there", "dithr.wasm", { status: 404 }, "The player can't start"],
    // As some hosts answer for a file they don't have
    ["given no cart", "carts/plain.dithr", { body: "<html></html>" }, "can't be played here"],
]) {
    test(`a player ${what} ends it, and the page says so`, async ({ page }) => {
        await page.addInitScript(() => {
            window.failures = [];
            window.addEventListener("dithr:error", ({ detail }) =>
                window.failures.push(detail.message),
            );
        });
        await page.route(`**/${file}*`, (route) => route.fulfill(answer));
        await page.goto(`${BASE_URL}/plain/`);
        await expect(page.locator("#splash-status")).toContainText(says, { timeout: 15000 });
        await expect(boot(page)).toHaveCount(0);
        const failures = await page.evaluate(() => window.failures);
        expect(failures).toHaveLength(1);
        expect(failures[0]).toContain(says);
    });
}

test("a page that says where the player is still gets its version", async ({ page }) => {
    await page.route(`${BASE_URL}/plain/`, async (route) => {
        const response = await route.fetch();
        const own = "locateFile: (name, folder) => folder + name,";
        const html = (await response.text()).replace(/var Module = \{/, `$& ${own}`);
        expect(html).toContain(own);
        await route.fulfill({ response, body: html });
    });
    const player = page.waitForRequest(/dithr\.wasm/);
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    expect((await player).url()).toMatch(/\/dithr\.wasm\?v=[0-9a-f]{10}$/);
});

test("an error does not wait for it", async ({ page }) => {
    const logs = await watch(page);
    await page.goto(`${BASE_URL}/broken/`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(order(logs)).toEqual(["boot on", "ready", "boot off"]);
    // Its first screen is the error's
    expect(await page.evaluate(() => window.__dithrHold)).toBe(false);
    await expect(page.locator("#splash")).toBeHidden();

    // Nor does a cart that can't be had, of which the page says so
    await page.route("**/carts/plain.dithr", (route) => route.fulfill({ status: 404 }));
    await page.goto(`${BASE_URL}/plain/`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#splash-status")).toContainText("Cannot load");
    await expect(boot(page)).toHaveCount(0);
    await expect(page.locator("#splash-status")).toBeVisible();
});

test("a cart goes without it, or without its chime, and so does an older page", async ({
    page,
}) => {
    const logs = await watch(page);
    await page.goto(`${BASE_URL}/without/`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => has(logs, "first update"), { timeout: 30000 }).toBe(true);
    await page.goto(`${BASE_URL}/plain/old.html`, { waitUntil: "domcontentloaded" });
    await expect
        .poll(() => logs.filter((line) => line.includes("first update")).length, { timeout: 30000 })
        .toBe(2);
    expect(has(logs, "boot on")).toBe(false);

    await page.goto(`${BASE_URL}/quiet/`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => has(logs, "boot off"), { timeout: 30000 }).toBe(true);
    expect(await page.evaluate(() => window.contexts.length)).toBe(0);
});

test("its chime plays where the page may, and a skip ends it", async ({ page }) => {
    const logs = await watch(page);
    await page.addInitScript(() => {
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
            if (this.buffer?.length === 64 * 2752) console.log("chime");
            return start.apply(this, args);
        };
    });
    // The click that chooses a cart is one that lets the page play
    await page.goto(`${BASE_URL}/own.html`, { waitUntil: "load" });
    expect(has(logs, "boot on")).toBe(false);
    await page.locator(".dithr-cart", { hasText: "plain" }).click();
    await expect.poll(() => has(logs, "chime")).toBe(true);
    expect(await page.evaluate(() => window.contexts[0].state)).toBe("running");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => window.contexts[0].state)).toBe("closed");
    await expect.poll(() => has(logs, "first update"), { timeout: 30000 }).toBe(true);
});
