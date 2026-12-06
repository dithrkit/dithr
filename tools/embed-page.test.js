"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const { EMBED_PATH, handleEmbed } = require("./embed-page.js");

function request(server, method, path) {
    return new Promise((resolve, reject) => {
        const req = http.request(
            { port: server.address().port, host: "127.0.0.1", method, path },
            (res) => {
                const chunks = [];
                res.on("data", (chunk) => chunks.push(chunk));
                res.on("end", () =>
                    resolve({
                        status: res.statusCode,
                        headers: res.headers,
                        body: Buffer.concat(chunks).toString(),
                    }),
                );
            },
        );
        req.on("error", reject);
        req.end();
    });
}

test("handleEmbed serves the iframe preview page only on its own path", async (t) => {
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, "http://localhost").pathname;
        if (!handleEmbed(req, res, pathname)) {
            res.writeHead(404);
            res.end("not handled");
        }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());

    const page = await request(server, "GET", `${EMBED_PATH}?size=836x470`);
    assert.equal(page.status, 200);
    assert.match(page.headers["content-type"], /^text\/html/);
    assert.equal(page.headers["cache-control"], "no-store");
    assert.match(page.body, /<iframe id="frame"/);
    assert.match(page.body, /836x470/);

    const head = await request(server, "HEAD", EMBED_PATH);
    assert.equal(head.status, 200);
    assert.equal(head.body, "");

    const other = await request(server, "GET", "/");
    assert.equal(other.status, 404);
    assert.equal(other.body, "not handled");
});

test("the preview page script is valid JavaScript", () => {
    const { EMBED_HTML } = require("./embed-page.js");
    const script = /<script>([\s\S]*)<\/script>/.exec(EMBED_HTML)[1];

    assert.doesNotThrow(() => new Function(script));
});
