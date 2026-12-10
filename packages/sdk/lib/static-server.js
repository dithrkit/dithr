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

function compressStream(encoding) {
    if (encoding === "br") return zlib.createBrotliCompress();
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
    const bound = boundHost.toLowerCase().replace(/^\[(.*)\]$/, "$1");
    if (name === bound || name === `[${bound}]`) return true;
    if (bound === "0.0.0.0" || bound === "::") {
        return net.isIP(name.replace(/^\[(.*)\]$/, "$1")) !== 0;
    }
    return false;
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
 * A request handler that serves the files under `root`.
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
    pickEncoding,
    resolveServedFile,
    sendFile,
    sendStatus,
};
