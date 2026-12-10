#!/usr/bin/env node
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const { createStaticHandler } = require("../static-server.js");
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

const server = http.createServer(createStaticHandler({ root: serveDir, host }));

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
