"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { formatJson } = require("./json-format.js");
const { isLinkFreeInside, prepareOutDir, writeFileSafe } = require("./safe-path.js");

const defaultShellPath = path.join(__dirname, "..", "templates", "shell.html");
const webHelperPath = path.join(__dirname, "..", "templates", "dithr-web.js");
/** The page's service worker, and what it is called beside the page */
const webWorkerPath = path.join(__dirname, "..", "templates", "dithr-sw.js");
const WEB_WORKER_NAME = "dithr-sw.js";

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderShell(shellPath, title, scripts) {
    if (!fs.existsSync(shellPath)) {
        throw new Error(`Web shell not found: ${shellPath}`);
    }

    let html = fs.readFileSync(shellPath, "utf-8");
    const canvasMatch = /<canvas\b[^>]*\bid=(["'])canvas\1/i.exec(html);
    if (!canvasMatch) {
        throw new Error(`Web shell must contain <canvas id="canvas">: ${shellPath}`);
    }
    const scriptsIndex = html.indexOf("{{{ DITHR_SCRIPTS }}}");
    if (scriptsIndex < 0) {
        throw new Error(`Web shell is missing the {{{ DITHR_SCRIPTS }}} placeholder: ${shellPath}`);
    }
    if (scriptsIndex < canvasMatch.index) {
        throw new Error(
            `The {{{ DITHR_SCRIPTS }}} placeholder must follow the canvas: ${shellPath}`,
        );
    }

    // Replacer functions, so `$&`, `$$` etc. in the title or scripts stay literal
    const safeTitle = escapeHtml(title || "dithr");
    html = html.replaceAll("{{{ DITHR_TITLE }}}", () => safeTitle);
    html = html.replaceAll("{{{ DITHR_SCRIPTS }}}", () => scripts);
    return html;
}

function resolveShellPath(cartPath, cart, overridePath) {
    if (overridePath) {
        return path.resolve(overridePath);
    }

    const configured = cart.web && typeof cart.web.shell === "string" ? cart.web.shell : null;
    if (configured) {
        // From cart.json, which a stranger may have written: stay in the project
        const projectDir = path.resolve(path.dirname(cartPath));
        // A `\` is between two names, as for the engine and the editor, on every system
        const shell = path.resolve(projectDir, configured.replace(/\\/g, "/"));
        if (!isLinkFreeInside(projectDir, shell) || shell === projectDir) {
            throw new Error(
                `web.shell in cart.json must be a file inside the project, not reached through a link: ${configured}`,
            );
        }
        return shell;
    }

    return defaultShellPath;
}

function initializeShell(cartPath, cart, force) {
    const cartDir = path.dirname(cartPath);
    const relativeShellPath = path.join("web", "shell.html");
    const shellPath = path.join(cartDir, relativeShellPath);
    const configuredShell = cart.web && typeof cart.web.shell === "string" ? cart.web.shell : null;
    const normalizedShell = configuredShell ? configuredShell.replace(/\\/g, "/") : null;

    if (normalizedShell && normalizedShell !== "web/shell.html" && !force) {
        throw new Error(
            `cart.json already configures web.shell as "${configuredShell}". Use --force to replace it.`,
        );
    }
    if (fs.existsSync(shellPath) && !force) {
        if (normalizedShell === "web/shell.html") {
            return cart;
        }
        throw new Error(`${relativeShellPath} already exists. Use --force to overwrite it.`);
    }

    prepareOutDir(cartDir, path.dirname(shellPath));
    writeFileSafe(shellPath, fs.readFileSync(defaultShellPath));
    cart.web = cart.web && typeof cart.web === "object" ? cart.web : {};
    cart.web.shell = relativeShellPath.split(path.sep).join("/");
    writeFileSafe(cartPath, formatJson(cart));
    return cart;
}

module.exports = {
    WEB_WORKER_NAME,
    defaultShellPath,
    escapeHtml,
    initializeShell,
    renderShell,
    resolveShellPath,
    webHelperPath,
    webWorkerPath,
};
