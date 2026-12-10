#!/usr/bin/env node
/**
 * @file  serve-wasm.js
 * @brief Zero-dependency static file server for the WASM build output.
 *        Supports gzip and Brotli compression via Accept-Encoding.
 *
 * Usage:  node tools/serve-wasm.js [port]
 *         Default port is 8080.
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const { handleEmbed } = require("./embed-page.js");
const { createStaticHandler } = require("../packages/sdk/lib/static-server.js");
const { exitOnListenError } = require("../packages/sdk/lib/dev-server.js");

const PORT = parseInt(process.argv[2], 10) || 8080;
// Loopback by default; set DTR_SERVE_HOST=0.0.0.0 to expose on the network
const HOST = process.env.DTR_SERVE_HOST || "127.0.0.1";
const SERVE_DIR = process.env.DTR_WASM_SERVE_DIR
    ? path.resolve(process.env.DTR_WASM_SERVE_DIR)
    : path.resolve(__dirname, "..", "build", "wasm");
const DEFAULT_FILE = fs.existsSync(path.join(SERVE_DIR, "index.html"))
    ? "/index.html"
    : "/dithr.html";

const server = http.createServer(
    createStaticHandler({
        root: SERVE_DIR,
        host: HOST,
        defaultFile: DEFAULT_FILE,
        before: (req, res, relPath) => handleEmbed(req, res, relPath),
    }),
);

exitOnListenError(server, PORT, "pass another port as the first argument");

function startServer() {
    server.listen(PORT, HOST, () => {
        const url = `http://localhost:${PORT}`;
        console.log(`Serving ${SERVE_DIR}`);
        console.log(`  → ${url}`);
        console.log("Press Ctrl+C to stop.\n");

        // Open browser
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

startServer();
