#!/usr/bin/env node
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { execSync } = require("node:child_process");
const { decodeRequestPath, isInside } = require("../request-path.js");
const { exitOnListenError } = require("../dev-server.js");

/** Print usage; exit 0 for an explicit --help, 1 for a usage error. */
function usage(exitCode = 1) {
    console.log("Usage: dithrkit serve [port] [options]");
    console.log("");
    console.log("Serve a web export on this machine, to try it in a browser.");
    console.log("Serves from the build/web/ directory (created by dithrkit export --web).");
    console.log("");
    console.log("Options:");
    console.log("  --port, -p <n> Port (default: 8080); or give it first, as [port]");
    console.log("  --dir <path>   Directory to serve (default: build/web)");
    console.log("  --host <addr>  Address to bind (default: 127.0.0.1; use 0.0.0.0 for LAN)");
    console.log("  --help, -h     Show help");
    process.exit(exitCode);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) usage(0);

let port = 8080;
let host = "127.0.0.1";
let serveDir = path.resolve("build", "web");

/** Report a usage error and exit. */
function fail(message) {
    console.error(message);
    console.error('Run "dithrkit serve --help" for usage.');
    process.exit(1);
}

function parsePort(text) {
    if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 65535) {
        fail(`Not a port number (1-65535): ${text}`);
    }
    return Number(text);
}

for (let i = 0; i < args.length; i++) {
    // Options take a value, as "--host addr" or "--host=addr"
    const eq = args[i].startsWith("--") ? args[i].indexOf("=") : -1;
    const name = eq === -1 ? args[i] : args[i].slice(0, eq);
    if (name === "--dir" || name === "--host" || name === "--port" || name === "-p") {
        let value;
        if (eq !== -1) {
            value = args[i].slice(eq + 1);
        } else {
            value = args[++i];
            // Never take the next option for the value
            if (value !== undefined && value.startsWith("-")) value = undefined;
        }
        if (value === undefined || value === "") fail(`${name} needs a value.`);
        if (name === "--dir") serveDir = path.resolve(value);
        else if (name === "--host") host = value;
        else port = parsePort(value);
    } else if (args[i].startsWith("-")) {
        fail(`Unknown option: ${args[i]}`);
    } else {
        port = parsePort(args[i]);
    }
}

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

const server = http.createServer((req, res) => {
    let relPath = decodeRequestPath(req.url);
    if (relPath === null) {
        res.writeHead(400);
        res.end("Bad Request");
        return;
    }

    if (relPath === "/") relPath = "/index.html";

    // Prevent path traversal
    const filePath = path.resolve(serveDir, relPath.slice(1));
    if (!isInside(serveDir, filePath)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
    }

    fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404);
            res.end("Not Found");
            return;
        }

        const mime = getMime(filePath);
        const accept = req.headers["accept-encoding"] || "";
        const encoding = pickEncoding(accept);

        res.setHeader("Content-Type", mime);
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        const stream = fs.createReadStream(filePath);
        const comp = compressStream(encoding);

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
});

exitOnListenError(server, port, "pass another port, e.g. dithrkit serve 8081");

function startServer() {
    server.listen(port, host, () => {
        const url = `http://localhost:${port}`;
        console.log(`Serving ${serveDir}`);
        console.log(`  → ${url}`);
        console.log("Press Ctrl+C to stop.\n");

        try {
            const cmd =
                process.platform === "win32"
                    ? `start ${url}`
                    : process.platform === "darwin"
                      ? `open ${url}`
                      : `xdg-open ${url}`;
            execSync(cmd, { stdio: "ignore" });
        } catch {
            // ignore
        }
    });
}

if (!fs.existsSync(serveDir)) {
    console.error(`Serve directory not found: ${serveDir}`);
    console.error('Run "dithrkit export --web" first to create a web build.');
    process.exit(1);
}

startServer();
