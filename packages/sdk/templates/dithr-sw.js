"use strict";

// The service worker of a dithr game's page: it lets the game start without a connection
// once it has been played with one. With a connection it changes nothing: every file comes
// from the network, as without it, so nobody is left on an old version. The copy it keeps
// is only for when the network gives no answer.

// Every site of an origin shares its caches, so the name says whose this one is
const CACHE = `dithr:${self.registration.scope}`;

/** What a file is kept under: a page is the same one whatever follows the "?" in its address. */
function keyOf(address, isPage) {
    const url = new URL(address);
    url.hash = "";
    if (isPage) url.search = "";
    return url.href;
}

/** Whether a file is the page's own, and not something else on the same site. */
function isOurs(address) {
    return address.startsWith(self.registration.scope);
}

async function keep(key, response) {
    // A whole file only: not an error, a redirect or a part of one
    if (response.status !== 200 || response.type !== "basic" || response.redirected) return;
    try {
        const cache = await caches.open(CACHE);
        await cache.put(key, response);
    } catch {
        // No room for it: the game needs a connection, as it did
    }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET" || request.headers.has("range") || !isOurs(request.url)) return;
    const key = keyOf(request.url, request.mode === "navigate");
    const answer = fetch(request);
    event.waitUntil(
        answer.then(
            (response) => keep(key, response.clone()),
            () => undefined,
        ),
    );
    event.respondWith(
        answer.catch(async (error) => {
            const cache = await caches.open(CACHE);
            const kept = await cache.match(key);
            if (!kept) throw error;
            return kept;
        }),
    );
});

// The first time a page is open, its files came before this was here. It says which they
// were, and those not kept yet are fetched again, mostly from the browser's own cache.
self.addEventListener("message", (event) => {
    const files = event.data && event.data.dithrKeep;
    if (!Array.isArray(files)) return;
    const page = event.source && event.source.url ? keyOf(event.source.url, true) : null;
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE);
            const wanted = new Set(files.filter(isOurs).map((file) => keyOf(file, false)));
            if (page !== null && isOurs(page)) wanted.add(page);
            await Promise.all(
                [...wanted].map(async (key) => {
                    if (await cache.match(key)) return;
                    try {
                        await keep(key, await fetch(key));
                    } catch {
                        // The connection went: the next time the game is played will do
                    }
                }),
            );
        })(),
    );
});
