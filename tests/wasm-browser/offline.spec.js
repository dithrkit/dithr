/**
 * @file  offline.spec.js
 * @brief A game's page without a connection: it starts from what the service worker kept
 *        the last time, and with a connection it is always the newest.
 *
 * Needs the cart-free player (dithr.js, dithr.wasm) in DTR_WASM_PLAYER_DIR;
 * skipped without it.
 */

const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const ROOT = path.resolve(__dirname, "../..");
const { writeZip } = require(path.join(ROOT, "packages/sdk/lib/cart-writer.js"));
const { createStaticHandler } = require(path.join(ROOT, "packages/sdk/lib/static-server.js"));
const { generateSite } = require(path.join(ROOT, "tools/generate-pages-index.js"));

// The page keeps nothing on localhost itself. The browser finds any name under it here
// too, and trusts it as it would a site with https.
const HOST = "games.localhost";
const PORT = 8093;
const BASE_URL = `http://${HOST}:${PORT}`;
const PLAYER_DIR = process.env.DTR_WASM_PLAYER_DIR;

let server;
let siteDir;
/** Whether the server answers. A page that is offline by Playwright still reaches it from a worker */
let up = true;

function writeCart(name, says) {
    const cart = { title: name, code: "main.js", cartFormat: 1 };
    const code = `export function _init() { sys.log("says ${says}"); }
        export function _draw() { gfx.cls(1); }`;
    fs.writeFileSync(
        path.join(siteDir, "carts", `${name}.dithr`),
        writeZip([
            { name: "cart.json", data: Buffer.from(JSON.stringify(cart)) },
            { name: "main.js", data: Buffer.from(code) },
        ]),
    );
}

test.skip(!PLAYER_DIR, "DTR_WASM_PLAYER_DIR names no cart-free player");

test.beforeAll(async () => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-offline-"));
    for (const file of ["dithr.js", "dithr.wasm"]) {
        fs.copyFileSync(path.join(PLAYER_DIR, file), path.join(siteDir, file));
    }
    fs.mkdirSync(path.join(siteDir, "carts"));
    writeCart("game", "one");
    writeCart("other", "other");
    generateSite(siteDir);
    const serve = createStaticHandler({ root: siteDir, host: HOST });
    server = http.createServer((req, res) => (up ? serve(req, res) : req.socket.destroy()));
    await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
});

test.beforeEach(() => {
    up = true;
    writeCart("game", "one");
});

test.afterAll(async () => {
    if (server) {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    }
    if (siteDir) fs.rmSync(siteDir, { recursive: true, force: true });
});

/** Open a page, start its game, and give back what the game said */
async function play(page, url) {
    const said = [];
    const listen = (message) => {
        const match = message.text().match(/says (\w+)/);
        if (match) said.push(match[1]);
    };
    page.on("console", listen);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__dithrWaitingForStart === true, null, {
        timeout: 30000,
    });
    await page.locator("#splash").click();
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await expect.poll(() => said.length).toBeGreaterThan(0);
    page.off("console", listen);
    return said[0];
}

const kept = (page) =>
    page.evaluate(async () => {
        const files = [];
        for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            for (const { url } of await cache.keys()) files.push(new URL(url).pathname);
        }
        return files.sort();
    });

test("a game that was played once starts without a connection", async ({ page }) => {
    expect(await play(page, `${BASE_URL}/game/`)).toBe("one");
    // All that the page needs, and nothing of the other game
    await expect
        .poll(() => kept(page))
        .toEqual([
            "/carts/game.dithr",
            "/dithr-web.js",
            "/dithr.js",
            "/dithr.wasm",
            "/game/",
            "/game/icon-192.png",
            "/game/manifest.json",
        ]);

    up = false;
    expect(await play(page, `${BASE_URL}/game/?from=chat`)).toBe("one");
    // One that wasn't is as unreachable as before
    await expect(page.goto(`${BASE_URL}/other/`)).rejects.toThrow();
});

test("with a connection a new version comes at once, and is what stays", async ({ page }) => {
    expect(await play(page, `${BASE_URL}/game/`)).toBe("one");
    await expect.poll(() => kept(page)).toContain("/carts/game.dithr");

    writeCart("game", "two");
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
    up = false;
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
});

test("nothing is kept on this machine, in a frame, or beside another worker", async ({ page }) => {
    const workers = () =>
        page.evaluate(async () =>
            (await navigator.serviceWorker.getRegistrations()).map((r) => r.active?.scriptURL),
        );
    await play(page, `http://localhost:${PORT}/game/`);
    await page.waitForTimeout(500);
    expect(await workers()).toEqual([]);

    // A page of the same site around the game
    fs.writeFileSync(path.join(siteDir, "frame.html"), '<iframe src="game/"></iframe>');
    await page.goto(`${BASE_URL}/frame.html`, { waitUntil: "load" });
    const frame = page.frames().find((f) => f.url().endsWith("/game/"));
    await frame.waitForFunction(() => window.__dithrWaitingForStart === true);
    await frame.evaluate(() => document.body.click());
    await frame.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    expect(await workers()).toEqual([]);

    fs.writeFileSync(path.join(siteDir, "mine.js"), "// a worker of the site's own\n");
    await page.evaluate(async () => {
        await navigator.serviceWorker.register("mine.js");
        await navigator.serviceWorker.ready;
    });
    await play(page, `${BASE_URL}/game/`);
    await page.waitForTimeout(500);
    expect(await workers()).toEqual([`${BASE_URL}/mine.js`]);
});
