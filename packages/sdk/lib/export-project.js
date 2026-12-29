"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { findBinary, platformPackage } = require("./binary.js");
const { buildSync, detectBuild, makeBuildDir } = require("./build-helper.js");
const { checkScreen, missingFiles, readCartJson } = require("./cart-files.js");
const { warnStrangeKeys } = require("./cart-keys.js");
const { MIB, mibText } = require("./cart-size.js");
const { MAX_PACKED_BYTES, cartFileList, cartFileName, writeCartFile } = require("./cart-writer.js");
const { drawCartridge, readLabel } = require("./cartridge.js");
const { writeDesktopArchive, writeDesktopExport } = require("./desktop-export.js");
const { NOTICES_NAME, noticesPath } = require("./notices.js");
const { copyFileSafe, prepareOutDir, writeFileSafe } = require("./safe-path.js");
const {
    appFiles,
    appTags,
    hasManifest,
    previewTags,
    readIcon,
    withHeadTags,
} = require("./web-app.js");
const {
    WEB_WORKER_NAME,
    renderShell,
    resolveShellPath,
    webHelperPath,
    webWorkerPath,
} = require("./web-shell.js");
const { bootConfig, playerVersion, resolveWebConfig, webConfigScript } = require("./web-config.js");

/**
 * Why an export stopped: `message` says what, `hint` (when set) what to do.
 * `reason` is "build" when the project's code did not build, and
 * "other-carts" when the desktop export's folder holds other cart files,
 * which `otherCarts` then names.
 */
class ExportError extends Error {
    /**
     * @param {string} message
     * @param {string} [hint]
     * @param {"build" | "other-carts"} [reason]
     */
    constructor(message, hint, reason) {
        super(message);
        this.name = "ExportError";
        this.hint = hint;
        this.reason = reason;
    }
}

/**
 * Wrap what a step threw as an ExportError with the same message, and for an
 * unbuilt entry point the hint to build.
 *
 * @param {unknown} error
 * @param {boolean} [entryHint]
 * @returns {ExportError}
 */
function asExportError(error, entryHint = false) {
    if (error instanceof ExportError) return error;
    const message = error instanceof Error ? error.message : String(error);
    const hint =
        entryHint && /entry point|Runtime path/.test(message)
            ? 'If the entry point is a build output, run "dithrkit build" first.'
            : undefined;
    const others = error instanceof Error ? error.otherCarts : undefined;
    const wrapped = new ExportError(message, hint, others ? "other-carts" : undefined);
    if (others) wrapped.otherCarts = others;
    return wrapped;
}

/**
 * The web player's two files, from @dithrkit/wasm.
 *
 * @param {(pkg: string) => { jsPath: string, wasmPath: string }} [load]  Loads the package (tests)
 * @returns {{ jsPath: string, wasmPath: string, missing?: undefined } | { missing: "package" | "files" }}
 */
function findWebPlayer(load = require) {
    let wasmPkg;
    try {
        wasmPkg = load("@dithrkit/wasm");
    } catch {
        return { missing: "package" };
    }
    if (!fs.existsSync(wasmPkg.jsPath) || !fs.existsSync(wasmPkg.wasmPath)) {
        return { missing: "files" };
    }
    return { jsPath: wasmPkg.jsPath, wasmPath: wasmPkg.wasmPath };
}

/**
 * What has to be installed before each export can be made, as a command to
 * run: nothing for one that can be. The cart file and the cartridge picture
 * need nothing but the SDK.
 *
 * @param {{
 *   web?: (pkg: string) => { jsPath: string, wasmPath: string },
 *   desktop?: (pkg: string) => string,
 * }} [load]  Load the packages (tests)
 * @returns {{ web?: string, desktop?: string }}
 */
function exportNeeds(load = {}) {
    const needs = {};
    const web = findWebPlayer(load.web);
    if (web.missing === "package") needs.web = "npm install @dithrkit/wasm";
    else if (web.missing) needs.web = "npm install --force @dithrkit/wasm";

    const pkg = platformPackage();
    const found = findBinary(load.desktop);
    if (found.lines) {
        if (!pkg) needs.desktop = "a system dithr has a player for";
        else if (/is not installed/.test(found.lines[0])) needs.desktop = `npm install ${pkg}`;
        else needs.desktop = `npm install --force ${pkg}`;
    }
    return needs;
}

/**
 * Export a project as the cart file, cartridge picture, web app or desktop
 * app, or several of them. Prints and exits nothing, and reads nothing
 * relative to the current folder.
 *
 * @param {string} cartDir  The project's folder (holds cart.json)
 * @param {{
 *   targets: Iterable<"cart" | "png" | "web" | "desktop">,
 *   source?: boolean,
 *   outDir?: string | null,
 *   webShell?: string | null,
 *   desktopTargets?: object[],
 *   runtimes?: object[],
 *   keepDist?: boolean,
 *   log?: (line: string) => void,
 *   warn?: (line: string) => void,
 * }} options
 *   `outDir`: absolute or relative to `cartDir`; the default is build,
 *   build/web or build/desktop under it. `desktopTargets`: from
 *   resolveTargets, for other systems' players; `runtimes` are theirs,
 *   already fetched, one each in the same order. `keepDist`: build the code
 *   in a temporary folder and put that in the cart, so the project's dist/ is
 *   not written (it changes nothing for a project with no build). `log`
 *   gets what the command prints on stdout, `warn` its warnings on stderr.
 * @returns {{ target: string, dir: string, files: string[] }[]}
 *   One per thing written, in order: `dir` absolute, `files` the names
 *   written in it (desktop archives: one entry per archive)
 * @throws {ExportError}  `message` says what stopped the export; `hint`,
 *   when set, what to do about it
 */
function exportProject(cartDir, options) {
    const root = path.resolve(cartDir);
    const targets = new Set(options.targets);
    const source = options.source === true;
    const desktopTargets = options.desktopTargets ?? [];
    const runtimes = options.runtimes ?? [];
    const log = options.log ?? (() => {});
    const warn = options.warn ?? (() => {});
    const given = options.outDir || null;
    const outFor = (fallback) => (given ? path.resolve(root, given) : path.join(root, ...fallback));
    // What the command printed: the folder as it was named
    const shownFor = (out) => given || out;

    let cart;
    try {
        cart = readCartJson(root);
        checkScreen(cart);
    } catch (error) {
        throw asExportError(error);
    }
    warnStrangeKeys(cart, warn);

    // A folder for the build of an export that leaves dist/ alone, made when it is needed
    let build = null;
    try {
        // Export the code as it is in src/ now, not whatever an earlier build left in dist/
        let code;
        let info = null;
        try {
            info = options.keepDist ? detectBuild(root) : null;
        } catch {
            info = null; // buildSync says why
        }
        let built;
        if (info) {
            build = makeBuildDir();
            const outFile = path.join(build.dir, "main.js");
            built = buildSync(root, { minify: !source, outFile });
            if (built) code = fs.readFileSync(outFile);
        } else {
            built = buildSync(root, { minify: !source });
        }
        if (!built) {
            throw new ExportError("The build failed, so nothing was exported.", undefined, "build");
        }

        // Say what goes into the cart, so a stray file shows up before it is shared
        try {
            const shipped = cartFileList(root, { source });
            log(`Files in the cart (${shipped.length}):`);
            for (const file of shipped) log(`  ${file}`);
            for (const file of missingFiles(cart, shipped)) {
                warn(`Warning: cart.json names ${file}, which is not in the cart.`);
            }
        } catch (error) {
            throw asExportError(error, true);
        }

        const written = [];
        const context = { root, cart, source, code, log, warn };
        if (targets.has("cart")) {
            const out = outFor(["build"]);
            written.push(exportCart(context, out, shownFor(out), { png: false }));
        }
        if (targets.has("png")) {
            const out = outFor(["build"]);
            written.push(exportCart(context, out, shownFor(out), { png: true }));
        }
        if (targets.has("web")) {
            const out = outFor(["build", "web"]);
            written.push(exportWeb(context, out, shownFor(out), options.webShell));
        }
        if (targets.has("desktop") && desktopTargets.length === 0) {
            const out = outFor(["build", "desktop"]);
            written.push(exportDesktop(context, out, shownFor(out)));
        }
        if (desktopTargets.length > 0) {
            const out = outFor(["build", "desktop"]);
            written.push(
                exportDesktopTargets(context, out, shownFor(out), desktopTargets, runtimes),
            );
        }
        return written;
    } finally {
        build?.dispose();
    }
}

function exportCart({ root, cart, source, code, log }, out, shownOut, { png }) {
    let data;
    try {
        const picture = png ? drawCartridge(cart, readLabel(root, cart)) : undefined;
        data = writeCartFile(root, { source, picture, code });
    } catch (error) {
        throw asExportError(error, true);
    }
    const name = cartFileName(cart.title, { source, png });
    const file = path.join(out, name);
    try {
        prepareOutDir(root, out);
        writeFileSafe(file, data);
    } catch (error) {
        throw asExportError(error);
    }
    // Inside the project, from its folder; outside it, the folder as it was named
    const inside = path.relative(root, file);
    const shown = inside.startsWith("..") ? path.join(shownOut, name) : inside;
    log(
        `${png ? "Cartridge picture" : "Cart file"} created: ${shown}, ` +
            `${mibText(data.length)} of ${MAX_PACKED_BYTES / MIB} MiB`,
    );
    return { target: png ? "png" : "cart", dir: out, files: [name] };
}

function exportWeb({ root, cart, code, log, warn }, out, shownOut, shellOverride) {
    let webConfig;
    try {
        webConfig = resolveWebConfig(cart);
    } catch (error) {
        throw asExportError(error);
    }

    // Resolve WASM runtime
    const wasmPkg = findWebPlayer();
    if (wasmPkg.missing === "package") {
        throw new ExportError(
            "@dithrkit/wasm is not installed.",
            "Install it: npm install @dithrkit/wasm",
        );
    }
    if (wasmPkg.missing) {
        throw new ExportError(
            "WASM runtime files not found in @dithrkit/wasm.",
            "The package may not have been built yet.",
        );
    }

    // The player page plays only the cart file beside it
    let data;
    try {
        data = writeCartFile(root, { code });
    } catch (error) {
        throw asExportError(error);
    }
    const cartName = cartFileName(cart.title);
    const title = typeof cart.title === "string" ? cart.title : "";
    let version;
    try {
        const player = [wasmPkg.jsPath, wasmPkg.wasmPath, webHelperPath];
        version = playerVersion(player.map((file) => fs.readFileSync(file)));
    } catch (error) {
        throw asExportError(error);
    }
    const scripts = [
        webConfigScript({
            ...webConfig,
            carts: [{ url: cartName, title, ...bootConfig(cart) }],
            offline: WEB_WORKER_NAME,
            version,
        }),
        `<script src="dithr-web.js?v=${version}"></script>`,
        `<script async src="dithr.js?v=${version}"></script>`,
    ].join("\n");
    let html;
    let app;
    try {
        const shellPath = resolveShellPath(path.join(root, "cart.json"), cart, shellOverride);
        html = renderShell(shellPath, cart.title, scripts);
        // A page with a manifest of its own says itself what it is, and its files stay
        app = hasManifest(html) ? [] : appFiles(cart, readIcon(root, cart));
    } catch (error) {
        throw asExportError(error);
    }
    if (app.length > 0) {
        const description = typeof cart.description === "string" ? cart.description : "";
        const named = { title: title || "dithr", description };
        const tagged = withHeadTags(html, [...appTags(named), ...previewTags(named)]);
        if (tagged) html = tagged;
        else warn("Warning: the web shell has no </head>, so phones can't install the game.");
    }

    try {
        prepareOutDir(root, out);
        copyFileSafe(wasmPkg.jsPath, path.join(out, "dithr.js"));
        copyFileSafe(wasmPkg.wasmPath, path.join(out, "dithr.wasm"));
        copyFileSafe(webHelperPath, path.join(out, "dithr-web.js"));
        copyFileSafe(webWorkerPath, path.join(out, WEB_WORKER_NAME));
        copyFileSafe(noticesPath, path.join(out, NOTICES_NAME));
        writeFileSafe(path.join(out, cartName), data);
        for (const { name, data } of app) writeFileSafe(path.join(out, name), data);
        writeFileSafe(path.join(out, "index.html"), html);
        // What earlier exports wrote, which this player never reads. Removing a
        // link removes the link, never what it points to.
        for (const stale of ["dithr.data", "dithr.data.js"]) {
            fs.rmSync(path.join(out, stale), { force: true });
        }
    } catch (error) {
        throw asExportError(error);
    }

    const files = [
        "index.html",
        "dithr.js",
        "dithr.wasm",
        "dithr-web.js",
        WEB_WORKER_NAME,
        cartName,
        ...app.map(({ name }) => name),
        NOTICES_NAME,
    ];
    log(`Web export created in ${shownOut}/`);
    log("Files:");
    for (const file of files) log(`  ${file}`);
    return { target: "web", dir: out, files };
}

function exportDesktop({ root, cart, code, log }, out, shownOut) {
    const found = findBinary();
    if (found.lines) throw new ExportError(found.lines[0], found.lines.slice(1).join("\n"));
    let written;
    try {
        written = writeDesktopExport(root, out, found.binary, { title: cart.title, code });
    } catch (error) {
        throw asExportError(error);
    }

    const files = [written.binaryName, written.cartName, NOTICES_NAME];
    log(`Desktop export created in ${shownOut}/`);
    log("Files:");
    for (const file of files) log(`  ${file}`);
    return { target: "desktop", dir: out, files };
}

function exportDesktopTargets({ root, cart, code, log }, out, shownOut, desktopTargets, runtimes) {
    const files = [];
    try {
        desktopTargets.forEach((target, idx) => {
            const item = writeDesktopArchive(root, out, target, runtimes[idx].data, {
                title: cart.title,
                code,
            });
            files.push(path.basename(item.file));
        });
    } catch (error) {
        throw asExportError(error);
    }
    log(`Desktop export created in ${shownOut}/`);
    log("Files:");
    for (const file of files) log(`  ${file}`);
    return { target: "desktop", dir: out, files };
}

module.exports = { ExportError, exportNeeds, exportProject };
