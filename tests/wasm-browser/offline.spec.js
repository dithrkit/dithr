/**
 * @file  offline.spec.js
 * @brief A game's page without a connection: it starts from what the service worker kept
 *        the last time, and with a connection it is always the newest.
 *
 * Needs the cart-free player (dithr.js, dithr.wasm) in DTR_WASM_PLAYER_DIR;
 * skipped without it.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { noBoot } = require("./no-boot.js");

test.beforeEach(({ context }) => context.addInitScript(noBoot));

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
/** The requests it doesn't answer while it is up */
let refused = null;
/** While set, a cart's file is answered only once this is done */
let cartsHeld = null;
/** What it says of its files in place of "never keep this" */
let headers = null;
/** The files it has sent, and not those it only said are the same */
let sent = [];
/** Whether it says which version a file is, and doesn't send one that the browser has */
let tagged = false;

/**
 * Upload a version of the site: its name is in the player's two files, where it changes
 * nothing, and is what the game says
 */
function release(version) {
    const js = fs.readFileSync(path.join(PLAYER_DIR, "dithr.js"), "utf-8");
    const says = `console.log("script is ${version}");`;
    fs.writeFileSync(path.join(siteDir, "dithr.js"), `${says}\n${js}\n// ${version}\n`);
    // A custom section, which a browser skips
    const section = Buffer.from([0, version.length + 1, version.length, ...Buffer.from(version)]);
    const wasm = fs.readFileSync(path.join(PLAYER_DIR, "dithr.wasm"));
    fs.writeFileSync(path.join(siteDir, "dithr.wasm"), Buffer.concat([wasm, section]));

    const code = `export function _init() { sys.log("says ${version}"); }
        export function _draw() { gfx.cls(1); }`;
    for (const name of ["game", "other"]) {
        const cart = { title: name, code: "main.js", cartFormat: 1 };
        fs.writeFileSync(
            path.join(siteDir, "carts", `${name}.dithr`),
            writeZip([
                { name: "cart.json", data: Buffer.from(JSON.stringify(cart)) },
                { name: "main.js", data: Buffer.from(code) },
            ]),
        );
    }
    generateSite(siteDir);
}

test.skip(!PLAYER_DIR, "DTR_WASM_PLAYER_DIR names no cart-free player");

test.beforeAll(async () => {
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-offline-"));
    fs.mkdirSync(path.join(siteDir, "carts"));
    release("one");
    const serve = createStaticHandler({ root: siteDir, host: HOST });
    server = http.createServer(async (req, res) => {
        if (cartsHeld && req.url.endsWith(".dithr")) await cartsHeld;
        if (!up || refused?.test(req.url)) {
            req.socket.destroy();
            return;
        }
        if (headers) {
            const set = res.setHeader.bind(res);
            const replaced = /^(cache-control|pragma|expires)$/i;
            res.setHeader = (name, value) => (replaced.test(name) ? res : set(name, value));
            for (const [name, value] of Object.entries(headers)) set(name, value);
        }
        const name = req.url.replace(/\?.*/, "");
        if (tagged && name.startsWith("/dithr.")) {
            const file = fs.readFileSync(path.join(siteDir, name));
            const tag = `"${crypto.createHash("md5").update(file).digest("hex")}"`;
            res.setHeader("ETag", tag);
            if (req.headers["if-none-match"] === tag) {
                res.writeHead(304).end();
                return;
            }
        }
        res.on("finish", () => {
            if (res.statusCode === 200) sent.push(name);
        });
        serve(req, res);
    });
    await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
});

test.beforeEach(() => {
    up = true;
    refused = null;
    cartsHeld = null;
    headers = null;
    tagged = false;
    release("one");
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
    await page.waitForFunction(() => window.__dithrReady === true, null, { timeout: 30000 });
    await expect.poll(() => said.length).toBeGreaterThan(0);
    page.off("console", listen);
    return said[0];
}

/** The files kept, and which versions the player's are of: more than one is a broken game */
const kept = (page) =>
    page.evaluate(async () => {
        const files = [];
        const versions = new Set();
        for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            for (const request of await cache.keys()) {
                const { pathname } = new URL(request.url);
                files.push(pathname);
                if (!/\/dithr\.(js|wasm)$/.test(pathname)) continue;
                const text = await (await cache.match(request)).text();
                versions.add(/(one|two)\s*$/.exec(text)[1]);
            }
        }
        return { files: files.sort(), versions: [...versions] };
    });

/** What is kept once a game that was just played has all of it there */
async function settled(page, version) {
    await expect
        .poll(
            async () => {
                const { files, versions } = await kept(page);
                return [files.filter((file) => file === "/dithr-kept").length, versions];
            },
            { timeout: 30000 },
        )
        .toEqual([1, [version]]);
}

const GAME_FILES = [
    "/carts/game.dithr",
    "/dithr-kept",
    "/dithr-web.js",
    "/dithr.js",
    "/dithr.wasm",
    "/game/",
    "/game/icon-192.png",
    "/game/manifest.json",
];

test("a game that was played once starts without a connection", async ({ page }) => {
    // By an address that is the same page's as the one a home screen opens
    expect(await play(page, `${BASE_URL}/game/index.html`)).toBe("one");
    await settled(page, "one");
    // All that the page needs, and nothing of the other game
    expect((await kept(page)).files).toEqual(GAME_FILES);

    up = false;
    expect(await play(page, `${BASE_URL}/game/?from=chat`)).toBe("one");
    expect((await kept(page)).files).toEqual(GAME_FILES);
    // One that wasn't is as unreachable as before
    await expect(page.goto(`${BASE_URL}/other/`)).rejects.toThrow();
});

test("with a connection a new version comes at once, and replaces the old one", async ({
    page,
}) => {
    expect(await play(page, `${BASE_URL}/game/`)).toBe("one");
    await settled(page, "one");
    release("two");
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
    await settled(page, "two");
    expect((await kept(page)).files).toEqual(GAME_FILES);
    up = false;
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
});

test("files of two versions are never mixed", async ({ page }) => {
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    release("two");

    // The list fetches the new player ahead, and nothing else of the game
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    // A new version that comes only in part doesn't start, but the old file isn't put in
    refused = /dithr\.wasm/;
    const failed = page.waitForEvent("requestfailed", (r) => r.url().includes("dithr.wasm"));
    await page.goto(`${BASE_URL}/game/`, { waitUntil: "domcontentloaded" });
    await failed;
    await settled(page, "one");

    up = false;
    expect(await play(page, `${BASE_URL}/game/`)).toBe("one");
    // The connection comes back while the kept game is open: it keeps nothing of that
    refused = null;
    up = true;
    await page.waitForTimeout(500);
    await settled(page, "one");
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
    await settled(page, "two");
});

test("a page left open while a new version came keeps one version, not both", async ({ page }) => {
    headers = { "Cache-Control": "max-age=1" };
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    // Its player is there but its cart is still loading, while the list in another tab
    // fetches the new player
    let letGo;
    cartsHeld = new Promise((resolve) => (letGo = resolve));
    const player = page.waitForEvent("console", (m) => /waiting for the page/.test(m.text()));
    await page.goto(`${BASE_URL}/game/`, { waitUntil: "domcontentloaded" });
    await player;
    release("two");
    await page.waitForTimeout(1500);
    const list = await page.context().newPage();
    await list.goto(BASE_URL, { waitUntil: "networkidle" });
    await list.close();
    cartsHeld = null;
    letGo();
    await settled(page, "two");
    up = false;
    expect(await play(page, `${BASE_URL}/game/`)).toBe("two");
});

test("a player that a browser may keep is never of two versions", async ({ page }) => {
    // As most hosts have it. The page then gets files from the browser's own copies, which
    // keeping the game must not replace: a script it still has would get the new player
    headers = { "Cache-Control": "max-age=600" };
    const got = [];
    page.on("console", (message) => {
        const match = message.text().match(/^(script|player) is (\w+)/);
        if (match) got.push(match[2]);
    });
    await page.addInitScript(() => {
        const real = WebAssembly.instantiateStreaming;
        WebAssembly.instantiateStreaming = async (source, imports) => {
            const result = await real(source, imports);
            const isTwo = WebAssembly.Module.customSections(result.module, "two").length > 0;
            console.log(`player is ${isTwo ? "two" : "one"}`);
            return result;
        };
    });
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    release("two");
    for (let visit = 0; visit < 3; visit++) {
        got.length = 0;
        await play(page, `${BASE_URL}/game/`);
        await settled(page, "two");
        expect(got).toHaveLength(2);
        expect(got[0], `visit ${visit}`).toBe(got[1]);
    }
});

test("what a browser has is not fetched again to be kept", async ({ page }) => {
    headers = { "Cache-Control": "max-age=600" };
    tagged = true;
    sent = [];
    const players = () => sent.filter((url) => url === "/dithr.wasm").length;
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    expect(players()).toBe(1);

    // But a new version is, though the page came from the browser's own copies
    release("two");
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "two");
    expect(players()).toBe(2);
});

test("neither a server's Vary nor files that can't be had keep a game from being kept", async ({
    page,
}) => {
    headers = { Vary: "User-Agent, Accept" };
    // As a custom shell may have them
    await page.addInitScript(() => {
        window.addEventListener("dithr:waiting", () => {
            for (const src of [URL.createObjectURL(new Blob(["x"])), "/none.png"]) {
                document.body.append(Object.assign(new Image(), { src }));
            }
        });
    });
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    up = false;
    expect(await play(page, `${BASE_URL}/game/`)).toBe("one");
});

test("other pages of the site are left to themselves", async ({ page }) => {
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    fs.mkdirSync(path.join(siteDir, "unrelated"), { recursive: true });
    fs.writeFileSync(path.join(siteDir, "unrelated", "index.html"), "<p>not a game</p>");
    await page.goto(`${BASE_URL}/unrelated/?id=1`);
    await page.evaluate(() => fetch("/carts/other.dithr?t=1"));
    await page.waitForTimeout(300);
    expect((await kept(page)).files).toEqual(GAME_FILES);
    up = false;
    await expect(page.goto(`${BASE_URL}/unrelated/?id=1`)).rejects.toThrow();
});

test("a worker that the site adds later takes the place of dithr's", async ({ page }) => {
    await play(page, `${BASE_URL}/game/`);
    await settled(page, "one");
    fs.writeFileSync(path.join(siteDir, "own.js"), "// a worker of the site's own\n");
    const states = () =>
        page.evaluate(async () => {
            const { active, waiting } = await navigator.serviceWorker.getRegistration();
            return [active, waiting].map((w) => w && new URL(w.scriptURL).pathname);
        });
    await page.evaluate(() => navigator.serviceWorker.register("/own.js"));
    // At once with no page of the old one open, or as the next one that waits for that
    await expect.poll(states).toContain("/own.js");
    await play(page, `${BASE_URL}/game/`);
    await page.waitForTimeout(500);
    expect(await states()).toContain("/own.js");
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
