"use strict";

// The service worker of a dithr game's page: it lets the game start without a connection
// once it has been played with one.
//
// Each page's files are kept as one set, put in place only when all of them are there: the
// player's files fit only those of their own version. A page that the network answers loads
// as it would without this, every file of it. One that it doesn't answer comes from its
// set, with every file it starts from, even if the connection comes back meanwhile.

// Every site of an origin shares its caches, so the names say whose these are
const PREFIX = `dithr:${self.registration.scope}:`;
/** Put into a set last: one without it was never finished */
const DONE = new URL("dithr-kept", self.registration.scope).href;

/** The open pages that came from a set, by the client's id, and the name of the set */
const offline = new Map();

/** A page's address, the same one with "index.html", and whatever follows a "?" or a "#". */
function pageOf(address) {
    const url = new URL(address);
    return url.origin + url.pathname.replace(/\/index\.html$/, "/");
}

/** The names of a page's sets, the newest first. */
async function setsOf(page) {
    const start = `${PREFIX}${page}:`;
    const names = (await caches.keys()).filter((name) => name.startsWith(start));
    const age = (name) => Number(name.slice(start.length));
    return names.filter((name) => !Number.isNaN(age(name))).sort((a, b) => age(b) - age(a));
}

/** The page from its newest whole set, or null. Its other files will come from there too. */
async function pageFromSet(page, clientId) {
    if (!clientId) return null;
    for (const name of await setsOf(page)) {
        const cache = await caches.open(name);
        const kept = (await cache.match(DONE)) && (await cache.match(page));
        if (!kept) continue;
        offline.set(clientId, name);
        // Tells the page not to have its files kept again: this may have stopped by then,
        // and have forgotten
        const mark = "<script>window.__dithrKept = true;</script>";
        const headers = new Headers(kept.headers);
        for (const header of ["Content-Encoding", "Content-Length"]) headers.delete(header);
        return new Response(new Blob([await kept.blob(), mark]), { headers });
    }
    return null;
}

/** The player's files, whose addresses may have their version after a "?" */
const PLAYER = /\/dithr(-web)?\.(js|wasm)(\?|$)/;

/** A file of a page's set */
async function fromSet(cache, request) {
    // By the address alone: a server may name headers that make a page's request for a file
    // differ from the one it was kept by
    const kept = await cache.match(request, { ignoreVary: true });
    if (kept || !PLAYER.test(request.url)) return kept;
    // A page that came from the browser's own copies had its files kept by their old
    // addresses, with a newer page: a set has one version of the player, whatever its address
    return cache.match(request, { ignoreVary: true, ignoreSearch: true });
}

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") return;
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request).catch(async (error) => {
                const kept = await pageFromSet(pageOf(request.url), event.resultingClientId);
                if (!kept) throw error;
                return kept;
            }),
        );
        return;
    }
    const name = offline.get(event.clientId);
    if (name === undefined) return;
    event.respondWith(
        caches
            .open(name)
            .then((cache) => fromSet(cache, request))
            .then((kept) => kept || fetch(request)),
    );
});

/**
 * A file as the server has it now: the browser's own copies may be of two versions, if a new
 * one came while the page was open. Those copies are left as they are ("no-store"). A new
 * player put there would go with the old script of a page that this tab still has.
 */
async function newest(address) {
    // The server need not send again what the browser has, so it is told which that is
    const own = await fetch(address, { cache: "only-if-cached", mode: "same-origin" }).catch(
        () => null,
    );
    const headers = {};
    if (own && own.status === 200) {
        const tag = own.headers.get("ETag");
        const date = own.headers.get("Last-Modified");
        if (tag) headers["If-None-Match"] = tag;
        else if (date) headers["If-Modified-Since"] = date;
    }
    const response = await fetch(address, { cache: "no-store", headers });
    return response.status === 304 ? own : response;
}

/** Keep a page and the files it is made of, in place of what was kept of it before. */
async function keep(address, files) {
    const page = pageOf(address);
    const before = await setsOf(page);
    const name = `${PREFIX}${page}:${Date.now()}`;
    try {
        const cache = await caches.open(name);
        const wanted = new Map(files.map((file) => [file, file]));
        wanted.set(page, address);
        await Promise.all(
            [...wanted].map(async ([key, from]) => {
                const response = await newest(from);
                if (response.status !== 200) {
                    // What the page is missing too is no loss, but the game needs its own
                    const needed = key === page || /\/dithr\.(js|wasm)(\?|$)|\.dithr$/.test(key);
                    if (!needed && response.status >= 400 && response.status < 500) return;
                    throw new Error(`${from} answered ${response.status}`);
                }
                await cache.put(key, response);
            }),
        );
        await cache.put(DONE, new Response(""));
    } catch (error) {
        // The connection went, or there is no room: what was kept before stays as it was
        console.warn("The game wasn't kept for playing offline:", error);
        await caches.delete(name);
        return;
    }
    await Promise.all(before.map((old) => caches.delete(old)));
}

let keeping = Promise.resolve();

// From a page whose game has started, with the addresses of its files
self.addEventListener("message", (event) => {
    const { data, source } = event;
    if (!data || !Array.isArray(data.dithrKeep) || !source || offline.has(source.id)) return;
    // Only this site's, and no "blob:", which has the site's origin too
    const files = data.dithrKeep.filter((file) => file.startsWith(`${self.location.origin}/`));
    keeping = keeping.then(() => keep(source.url, files));
    event.waitUntil(keeping);
});
