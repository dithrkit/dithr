"use strict";

// What the local servers (dithrkit serve, tools/serve-wasm.js and
// tools/watch-wasm.js) share: which requests they answer, which files they
// hand out, and how they send one.

const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const zlib = require("node:zlib");
const { decodeRequestPath, isInside } = require("./request-path.js");
const { findLink, lexicallyInside } = require("./safe-path.js");

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".wasm": "application/wasm",
    ".data": "application/octet-stream",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
};

function getMime(filePath) {
    return MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function pickEncoding(acceptEncoding) {
    if (acceptEncoding.includes("br")) return "br";
    if (acceptEncoding.includes("gzip")) return "gzip";
    return null;
}

/** Brotli's own default is its slowest, which takes seconds for the player, at every load */
const BROTLI_QUALITY = 4;

function compressStream(encoding) {
    if (encoding === "br") {
        const params = { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY };
        return zlib.createBrotliCompress({ params });
    }
    if (encoding === "gzip") return zlib.createGzip();
    return null;
}

/**
 * The host name of a Host header, lower case, IPv6 in brackets, no port.
 *
 * @param {string | undefined} header
 * @returns {string | null}
 */
function hostnameOf(header) {
    if (typeof header !== "string" || header === "") return null;
    const text = header.toLowerCase();
    if (text.startsWith("[")) {
        const end = text.indexOf("]");
        return end === -1 ? null : text.slice(0, end + 1);
    }
    const colon = text.lastIndexOf(":");
    return colon === -1 ? text : text.slice(0, colon);
}

/**
 * A host as a browser writes it in a URL and sends it in a Host header: lower
 * case, an address in its one short form, IPv6 in brackets. `::0` is `[::]`,
 * `0` is `0.0.0.0` and `::ffff:127.0.0.1` is `[::ffff:7f00:1]`.
 *
 * @param {string} host  A name or an address, IPv6 with or without brackets
 * @returns {string}
 */
function urlHost(host) {
    const bare = host.toLowerCase().replace(/^\[(.*)\]$/, "$1");
    const text = net.isIP(bare) === 6 ? `[${bare}]` : bare;
    try {
        return new URL(`http://${text}`).hostname || text;
    } catch {
        // Not a host of a URL (an address with a zone, say): as it was given
        return text;
    }
}

/**
 * Whether a request's Host header names this machine. A page on another
 * origin can make a browser send requests here under a name of its own (DNS
 * rebinding); the Host header then gives it away. Allowed: localhost,
 * 127.0.0.1, [::1], the address the server is bound to, and, when it is
 * bound to every interface, any address given as a number (a name pointing
 * at this machine is what rebinding needs).
 *
 * @param {string | undefined} header  The request's Host header
 * @param {string} boundHost  The address the server listens on
 * @returns {boolean}
 */
function isAllowedHost(header, boundHost) {
    const name = hostnameOf(header);
    if (name === null) return false;
    if (name === "localhost" || name === "127.0.0.1" || name === "[::1]") return true;
    const bound = urlHost(boundHost);
    // An address may be written in more than one way; a name is taken as it is
    const isNumber = net.isIP(name.replace(/^\[(.*)\]$/, "$1")) !== 0;
    if (name === bound || (isNumber && urlHost(name) === bound)) return true;
    if (bound === "0.0.0.0" || bound === "[::]") return isNumber;
    return false;
}

/**
 * The address to give a browser for a server on this machine. It is a number
 * where it can be, not `localhost`: that name can lead to another address
 * (`::1` for `127.0.0.1`), where another program may hold the same port. A
 * server on every interface is reached at this machine's own address. Another
 * name is kept, as the server answers to the name it was given.
 *
 * @param {string} host  The address or name the server was asked to listen on
 * @param {string} address  The address it listens on (`server.address().address`)
 * @param {number} port
 * @returns {string}
 */
function pageUrl(host, address, port) {
    let name = urlHost(host);
    const isName = net.isIP(name.replace(/^\[(.*)\]$/, "$1")) === 0;
    if (isName && (address === "127.0.0.1" || address === "::1")) name = urlHost(address);
    if (name === "0.0.0.0") name = "127.0.0.1";
    else if (name === "[::]") name = "[::1]";
    return `http://${name}:${port}`;
}

/**
 * Find the file a request names, under `root`, refusing any that is reached
 * through a symbolic link or really lives elsewhere.
 *
 * @param {string} root  Absolute served folder
 * @param {string} relPath  Decoded request path
 * @returns {{ file: string, stat: import("node:fs").Stats } | { status: number }}
 */
function resolveServedFile(root, relPath) {
    const file = path.resolve(root, relPath.replace(/^\/+/, ""));
    if (!isInside(root, file) || file === root) return { status: 403 };
    if (findLink(root, file) !== null) return { status: 403 };
    let stat;
    try {
        stat = fs.lstatSync(file);
        if (!stat.isFile()) return { status: 404 };
        if (!lexicallyInside(fs.realpathSync(root), fs.realpathSync(file))) return { status: 403 };
    } catch {
        return { status: 404 };
    }
    return { file, stat };
}

/** Answer with a plain status */
function sendStatus(res, status) {
    const names = {
        400: "Bad Request",
        403: "Forbidden",
        404: "Not Found",
        500: "Internal Server Error",
    };
    res.writeHead(status);
    res.end(names[status] || "Error");
}

/**
 * Send a file, compressed when the client accepts it. A read error answers
 * 500 while nothing is sent yet, and drops the connection after.
 *
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {string} file
 * @param {import("node:fs").Stats} stat
 * @param {{ compress?: boolean }} [options]
 */
function sendFile(req, res, file, stat, { compress = true } = {}) {
    const encoding = compress ? pickEncoding(req.headers["accept-encoding"] || "") : null;
    const stream = fs.createReadStream(file);
    const comp = compressStream(encoding);

    const fail = () => {
        stream.destroy();
        if (comp) comp.destroy();
        if (res.headersSent) {
            res.destroy();
        } else {
            sendStatus(res, 500);
        }
    };
    stream.on("error", fail);
    if (comp) comp.on("error", fail);
    res.on("close", () => {
        stream.destroy();
        if (comp) comp.destroy();
    });

    // Headers wait for the file to open, so an unreadable one can still be a 500
    stream.once("open", () => {
        res.setHeader("Content-Type", getMime(file));
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        if (comp) {
            res.setHeader("Content-Encoding", encoding);
            res.writeHead(200);
            stream.pipe(comp).pipe(res);
        } else {
            res.setHeader("Content-Length", stat.size);
            res.writeHead(200);
            stream.pipe(res);
        }
    });
}

/**
 * A request handler that serves the files under `root`, and for a folder the
 * index.html in it.
 *
 * @param {object} options
 * @param {string} options.root  Absolute folder to serve
 * @param {string} options.host  The address the server listens on
 * @param {string} [options.defaultFile]  Served for "/"
 * @param {(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, relPath: string) => boolean} [options.before]
 *   Gets each request first; returns true when it answered
 * @returns {(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void}
 */
function createStaticHandler({ root, host, defaultFile = "/index.html", before }) {
    return (req, res) => {
        if (!isAllowedHost(req.headers.host, host)) {
            sendStatus(res, 403);
            return;
        }
        let relPath = decodeRequestPath(req.url);
        if (relPath === null) {
            sendStatus(res, 400);
            return;
        }
        if (before && before(req, res, relPath)) return;
        if (relPath === "/") relPath = defaultFile;
        else if (relPath.endsWith("/")) relPath += "index.html";

        const found = resolveServedFile(root, relPath);
        if ("status" in found) {
            sendStatus(res, found.status);
            return;
        }
        sendFile(req, res, found.file, found.stat);
    };
}

module.exports = {
    createStaticHandler,
    getMime,
    isAllowedHost,
    pageUrl,
    pickEncoding,
    resolveServedFile,
    sendFile,
    sendStatus,
};
