"use strict";

/**
 * What the editor asks of `dithrkit dev`: work only Node does, such as an
 * export. A request is a line on the dev runtime's standard output,
 * `dithr-request: ` and then JSON; the answer is a line of JSON on its
 * standard input, `{"reply": ...}`. src/dev_msg.h in the engine describes
 * both.
 */

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { measureCart } = require("./cart-size.js");
const { ExportError, exportNeeds, exportProject } = require("./export-project.js");
const { createStaticHandler } = require("./static-server.js");

/** What a request line starts with: DTR_DEV_REQUEST_PREFIX in the engine. */
const REQUEST_PREFIX = "dithr-request: ";

/** What can be exported from the editor: the targets of `dithrkit export`. */
const EXPORT_TARGETS = ["cart", "png", "web", "desktop"];

/**
 * What `dithrkit dev` can be asked for, as its first line to the editor says:
 * an export, before it what each export needs installed, and after it its
 * folder shown in the system's file manager and the web page tried in the
 * browser; and how large the cart file is, for the LIMITS page.
 */
const ABILITIES = ["export", "can-export", "show", "try", "size"];

/**
 * The line that answers a request, or says hello.
 *
 * @param {object} reply
 * @returns {string}
 */
function replyLine(reply) {
    return JSON.stringify({ reply }) + "\n";
}

/** The line `dithrkit dev` starts with: what it can be asked for. */
function helloLine() {
    return replyLine({ hello: ABILITIES });
}

/**
 * Split the dev runtime's standard output into the editor's requests and
 * everything else, which is passed on line by line as it was.
 *
 * @param {import("node:stream").Readable} stream  The runtime's stdout
 * @param {(request: unknown) => void} onRequest  Gets each request, parsed;
 *   a request line that is no JSON is passed on as text
 * @param {(text: string) => void} passOn  Gets every other line, with its newline
 * @returns {void}
 */
function onRequests(stream, onRequest, passOn) {
    let pending = "";

    function line(text, end) {
        if (text.startsWith(REQUEST_PREFIX)) {
            let request;
            try {
                request = JSON.parse(text.slice(REQUEST_PREFIX.length));
            } catch {
                passOn(text + end);
                return;
            }
            onRequest(request);
            return;
        }
        passOn(text + end);
    }

    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
        pending += chunk;
        const lines = pending.split("\n");
        pending = lines.pop();
        for (const text of lines) line(text, "\n");
    });
    // What the runtime wrote last, with no newline after it
    stream.on("end", () => {
        if (pending !== "") line(pending, "");
        pending = "";
    });
}

/**
 * How large the files of an export are together, in bytes.
 *
 * @param {string} dir
 * @param {string[]} files
 * @returns {number}
 */
function totalBytes(dir, files) {
    let bytes = 0;
    for (const name of files) {
        try {
            bytes += fs.statSync(path.join(dir, name)).size;
        } catch {
            // Gone already: it counts for nothing
        }
    }
    return bytes;
}

/**
 * Export the project for the editor, as `dithrkit export` does but without
 * writing the project's dist/: the game that plays beside the editor runs
 * from it.
 *
 * @param {string} cartDir
 * @param {unknown} target  One of EXPORT_TARGETS
 * @param {(line: string) => void} log
 * @returns {object}  `{ ok: true, dir, files, bytes }`, `dir` as the project
 *   names it (`build/web`), or `{ ok: false, error, hint?, reason? }`
 */
function runExport(cartDir, target, log) {
    if (!EXPORT_TARGETS.includes(target)) {
        return { ok: false, error: `No such export: ${JSON.stringify(target) ?? "none"}` };
    }
    try {
        const [written] = exportProject(cartDir, {
            targets: [target],
            keepDist: true,
            log,
            warn: log,
        });
        const inside = path.relative(path.resolve(cartDir), written.dir);
        const outside = inside.startsWith("..") || path.isAbsolute(inside);
        return {
            ok: true,
            dir: outside ? written.dir : inside.split(path.sep).join("/"),
            files: written.files,
            bytes: totalBytes(written.dir, written.files),
        };
    } catch (error) {
        // The editor shows paths from the project's folder, as its file list does
        const root = path.resolve(cartDir) + path.sep;
        const local = (text) => text.split(root).join("").split(path.sep).join("/");
        const reply = {
            ok: false,
            error: local(error instanceof Error ? error.message : String(error)),
        };
        if (error instanceof ExportError) {
            if (error.hint) reply.hint = error.hint;
            if (error.reason) reply.reason = error.reason;
            if (error.reason === "other-carts") {
                // The command's words name --out, which the editor has none of
                const names = error.otherCarts.join(", ");
                reply.error = `build/desktop already holds ${names}: delete it first`;
                reply.hint = "The player runs the only cart file in its folder";
            }
        }
        return reply;
    }
}

/**
 * How large the cart file is, as an export would pack it.
 *
 * @param {string} cartDir
 * @returns {object}  `{ ok: true, cart, png, most }` in bytes (cart-size.js),
 *   or `{ ok: false, error }`
 */
function measureForEditor(cartDir) {
    try {
        return { ok: true, ...measureCart(cartDir) };
    } catch (error) {
        // The editor shows paths from the project's folder, as its file list does
        const root = path.resolve(cartDir) + path.sep;
        const text = error instanceof Error ? error.message : String(error);
        return { ok: false, error: text.split(root).join("").split(path.sep).join("/") };
    }
}

/** The folders the editor's exports are written to, from the project's: all that is shown. */
const SHOWN_FOLDERS = ["build", "build/web", "build/desktop"];

/**
 * Explorer, by its full path. Windows looks for a program named without one in
 * the folder it is started in first, where a project could have one of its own.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
function explorerPath(env = process.env) {
    const root = env.SystemRoot || "";
    return path.win32.join(path.win32.isAbsolute(root) ? root : "C:\\Windows", "explorer.exe");
}

/**
 * How a folder is shown in the system's file manager: the program, what it
 * is given, and the folder it starts in when that matters. Explorer reads a
 * comma in what it is given as the end of the path, so it is started in the
 * folder and given `.`.
 *
 * @param {string} dir  The folder's full path
 * @param {string} [platform]
 * @returns {{ command: string, args: string[], cwd?: string }}
 */
function folderOpener(dir, platform = process.platform) {
    if (platform === "darwin") return { command: "open", args: [dir] };
    if (platform === "win32") return { command: explorerPath(), args: ["."], cwd: dir };
    return { command: "xdg-open", args: [dir] };
}

/**
 * How a page is opened in the system's browser.
 *
 * @param {string} url
 * @param {string} [platform]
 * @returns {{ command: string, args: string[] }}
 */
function pageOpener(url, platform = process.platform) {
    if (platform === "darwin") return { command: "open", args: [url] };
    if (platform === "win32") return { command: explorerPath(), args: [url] };
    return { command: "xdg-open", args: [url] };
}

/**
 * Start a program of the system's that shows something, and say whether it
 * started. It is its own program, which outlives dithrkit dev: nothing of it
 * is waited for.
 *
 * @param {{ command: string, args: string[], cwd?: string }} program
 * @param {typeof spawn} [start]  Starts the program (tests)
 * @returns {Promise<object>}  `{ ok: true }`, or `{ ok: false, error }`
 */
function startProgram({ command, args, cwd }, start = spawn) {
    return new Promise((resolve) => {
        let child;
        try {
            child = start(command, args, { cwd, detached: true, stdio: "ignore" });
        } catch (error) {
            resolve({ ok: false, error: `${command} did not start: ${error.message}` });
            return;
        }
        child.once("error", (error) => {
            resolve({ ok: false, error: `${command} did not start: ${error.message}` });
        });
        child.once("spawn", () => {
            child.unref();
            resolve({ ok: true });
        });
    });
}

/**
 * The folder of an export, checked. Only one of SHOWN_FOLDERS, which is there
 * and is the project's own folder: a link is not followed, as it could lead
 * out of the project, or to a program that the system would run where it
 * shows a folder (an .app on macOS).
 *
 * @param {string} cartDir
 * @param {unknown} dir  The folder, from the project's: `build/web`
 * @returns {{ full: string } | { error: string }}  Its full path, or why not
 */
function exportFolder(cartDir, dir) {
    if (typeof dir !== "string" || dir === "") return { error: "No folder to show" };
    if (!SHOWN_FOLDERS.includes(dir)) return { error: `${dir} is not the folder of an export` };
    let full;
    try {
        full = fs.realpathSync(path.resolve(cartDir));
        for (const part of dir.split("/")) {
            full = path.join(full, part);
            const stat = fs.lstatSync(full);
            if (stat.isSymbolicLink()) {
                return { error: `${dir} is reached by a link, which is not followed` };
            }
            if (!stat.isDirectory()) return { error: `${dir} is not a folder` };
        }
    } catch {
        return { error: `${dir} is not there` };
    }
    return { full };
}

/**
 * Show the folder of an export in the system's file manager.
 *
 * @param {string} cartDir
 * @param {unknown} dir  The folder, from the project's: `build/web`
 * @param {typeof spawn} [start]  Starts the program (tests)
 * @returns {Promise<object>}  `{ ok: true }` once the program has started, or
 *   `{ ok: false, error }`
 */
function showFolder(cartDir, dir, start = spawn) {
    const folder = exportFolder(cartDir, dir);

    if ("error" in folder) return Promise.resolve({ ok: false, error: folder.error });
    return startProgram(folderOpener(folder.full), start);
}

/** Where the web page is tried: this machine only, as `dithrkit serve` has it. */
const TRY_HOST = "127.0.0.1";

/** The port the web page is tried on, when it is free: the one of `dithrkit serve`. */
const TRY_PORT = 8080;

/**
 * Serve a folder on this machine and give its address. One server does for
 * every call with the same `served`; it reads the files as they are asked
 * for, so a later export is what a reload gets. It does not keep
 * dithrkit dev running. A port that another server has is left for any free
 * one. The address is the number, not `localhost`: that name can be another
 * address of this machine (::1), where another program may have the same
 * port.
 *
 * @param {string} root  The folder's full path
 * @param {{ ready?: Promise<string> | null, server?: http.Server }} served
 *   Kept between calls: the server, once there is one
 * @param {number} port  The port to ask for first; 0 for any
 * @param {() => boolean} still  Asked before each file: whether the folder is
 *   still one to serve
 * @returns {Promise<string>}  `http://127.0.0.1:<port>`
 */
function serveFolder(root, served, port, still) {
    const before = (req, res) => {
        if (still()) return false;
        res.writeHead(404);
        res.end("Not Found");
        return true;
    };
    const listen = (at) =>
        new Promise((resolve, reject) => {
            const server = http.createServer(createStaticHandler({ root, host: TRY_HOST, before }));
            server.once("error", reject);
            server.listen(at, TRY_HOST, () => {
                server.removeListener("error", reject);
                // Nothing a later error could be told to: the page stops answering
                server.on("error", () => {});
                server.unref();
                resolve(server);
            });
        });

    served.ready ??= listen(port)
        .catch((error) => {
            if (error.code !== "EADDRINUSE" || port === 0) throw error;
            return listen(0);
        })
        .then(
            (server) => {
                served.server = server;
                return `http://${TRY_HOST}:${server.address().port}`;
            },
            (error) => {
                served.ready = null;
                throw error;
            },
        );
    return served.ready;
}

/**
 * Try the web export: serve `build/web` on this machine and open it in the
 * system's browser. The page is served until dithrkit dev ends.
 *
 * @param {string} cartDir
 * @param {(line: string) => void} log
 * @param {{ start?: typeof spawn, served?: object, port?: number }} [with_]
 *   `served` keeps the server between calls; `start` and `port` are for tests
 * @returns {Promise<object>}  `{ ok: true, url }` once the browser's program
 *   has started; `{ ok: false, error, url }` when the page is served and it
 *   did not; `{ ok: false, error }` when nothing is served
 */
function tryWeb(cartDir, log, with_ = {}) {
    const dir = "build/web";
    const folder = exportFolder(cartDir, dir);

    if ("error" in folder) return Promise.resolve({ ok: false, error: folder.error });
    if (!fs.existsSync(path.join(folder.full, "index.html"))) {
        return Promise.resolve({ ok: false, error: `${dir} has no page: export it first` });
    }
    const served = with_.served ?? {};
    const first = !served.ready;
    // A link put there later is not followed either
    const still = () => exportFolder(cartDir, dir).full === folder.full;
    return serveFolder(folder.full, served, with_.port ?? TRY_PORT, still).then(
        (url) => {
            if (first) log(`Serving ${dir} at ${url} until dithrkit dev ends`);
            return startProgram(pageOpener(url), with_.start).then((reply) => ({ ...reply, url }));
        },
        (error) => ({ ok: false, error: `The page could not be served: ${error.message}` }),
    );
}

/**
 * Do what the editor asked and give the answer, with the request's id.
 *
 * @param {string} cartDir  The project's folder
 * @param {unknown} request  `{ id, do: "export", target }`; `{ id, do: "can-export" }`
 *   for what each export needs installed, `{ needs: { web?, desktop? } }`; or
 *   `{ id, do: "show", dir }` for the folder of an export in the file manager;
 *   or `{ id, do: "try" }` for the web page in the browser, `{ url }`; or
 *   `{ id, do: "size" }` for the cart file's size, `{ cart, png, most }`
 * @param {(line: string) => void} [log]  Gets what the work says as it goes
 * @param {{ start?: typeof spawn, served?: object, port?: number }} [with_]
 *   `served` keeps the server of the web page between requests; `start` starts
 *   a program and `port` is asked for first (tests)
 * @returns {object | Promise<object>}  The reply: `{ id, ok, ... }`. Showing a
 *   folder and trying the page answer later, when the program has started or
 *   has not.
 */
function answerRequest(cartDir, request, log = () => {}, with_ = {}) {
    const asked = typeof request === "object" && request !== null ? request : {};
    const id = asked.id;
    if (asked.do === "export") return { id, ...runExport(cartDir, asked.target, log) };
    if (asked.do === "can-export") return { id, ok: true, needs: exportNeeds() };
    if (asked.do === "show") {
        return showFolder(cartDir, asked.dir, with_.start).then((reply) => ({ id, ...reply }));
    }
    if (asked.do === "try") return tryWeb(cartDir, log, with_).then((reply) => ({ id, ...reply }));
    if (asked.do === "size") return { id, ...measureForEditor(cartDir) };
    return {
        id,
        ok: false,
        error: `dithrkit dev cannot do that: ${JSON.stringify(asked.do) ?? "nothing"}`,
    };
}

/**
 * Answer the editor's requests for as long as the dev runtime runs: they are
 * taken out of what it prints, and each answer is written to its standard
 * input.
 *
 * @param {{ stdout: import("node:stream").Readable, stdin: import("node:stream").Writable }} child
 *   The dev runtime, with both as pipes
 * @param {string} cartDir  The project's folder
 * @param {{
 *   log?: (line: string) => void,
 *   error?: (line: string) => void,
 *   passOn?: (text: string) => void,
 *   start?: typeof spawn,
 *   port?: number,
 * }} [say]  `log` gets what the work says, `error` why it failed, and
 *   `passOn` everything else the runtime prints; `start` starts a program and
 *   `port` is the first asked for to serve the web page (tests)
 * @returns {{ server?: http.Server }}  Holds the server of the web page, once
 *   it is tried
 */
function serveRequests(child, cartDir, say = {}) {
    const log = say.log ?? ((line) => console.log(`[export] ${line}`));
    const error = say.error ?? ((line) => console.error(`[export] ${line}`));
    const passOn = say.passOn ?? ((text) => process.stdout.write(text));
    const served = {};

    onRequests(
        child.stdout,
        (request) => {
            // Work that throws is an answer too: nothing here may stop dithrkit dev
            new Promise((resolve) =>
                resolve(
                    answerRequest(cartDir, request, log, {
                        start: say.start,
                        port: say.port,
                        served,
                    }),
                ),
            )
                .catch((failure) => ({
                    id: request?.id,
                    ok: false,
                    error: `dithrkit dev failed: ${failure?.message ?? failure}`,
                }))
                .then((reply) => {
                    // A size not counted shows on the LIMITS page: the build says why already
                    if (!reply.ok && request?.do !== "size") error(reply.error);
                    // The runtime closing first leaves nobody to answer
                    if (!child.stdin.destroyed && child.stdin.writable) {
                        child.stdin.write(replyLine(reply));
                    }
                });
        },
        passOn,
    );
    return served;
}

module.exports = {
    ABILITIES,
    EXPORT_TARGETS,
    explorerPath,
    folderOpener,
    pageOpener,
    SHOWN_FOLDERS,
    REQUEST_PREFIX,
    answerRequest,
    helloLine,
    onRequests,
    replyLine,
    serveRequests,
    startProgram,
};
