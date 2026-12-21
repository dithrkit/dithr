"use strict";

/**
 * What the editor asks of `dithrkit dev`: work only Node does, such as an
 * export. A request is a line on the dev runtime's standard output,
 * `dithr-request: ` and then JSON; the answer is a line of JSON on its
 * standard input, `{"reply": ...}`. src/dev_msg.h in the engine describes
 * both.
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { ExportError, exportNeeds, exportProject } = require("./export-project.js");

/** What a request line starts with: DTR_DEV_REQUEST_PREFIX in the engine. */
const REQUEST_PREFIX = "dithr-request: ";

/** What can be exported from the editor: the targets of `dithrkit export`. */
const EXPORT_TARGETS = ["cart", "png", "web", "desktop"];

/**
 * What `dithrkit dev` can be asked for, as its first line to the editor says:
 * an export, before it what each export needs installed, and after it its
 * folder shown in the system's file manager.
 */
const ABILITIES = ["export", "can-export", "show"];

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

/** The folders the editor's exports are written to, from the project's: all that is shown. */
const SHOWN_FOLDERS = ["build", "build/web", "build/desktop"];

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
    if (platform === "win32") return { command: "explorer.exe", args: ["."], cwd: dir };
    return { command: "xdg-open", args: [dir] };
}

/**
 * Show the folder of an export in the system's file manager. Only one of
 * SHOWN_FOLDERS, which is there and is the project's own folder: a link is
 * not followed, as it could lead out of the project, or to a program that the
 * system would run where it shows a folder (an .app on macOS).
 *
 * @param {string} cartDir
 * @param {unknown} dir  The folder, from the project's: `build/web`
 * @param {typeof spawn} [start]  Starts the program (tests)
 * @returns {Promise<object>}  `{ ok: true }` once the program has started, or
 *   `{ ok: false, error }`
 */
function showFolder(cartDir, dir, start = spawn) {
    const no = (error) => Promise.resolve({ ok: false, error });

    if (typeof dir !== "string" || dir === "") return no("No folder to show");
    if (!SHOWN_FOLDERS.includes(dir)) return no(`${dir} is not the folder of an export`);
    let full;
    try {
        full = fs.realpathSync(path.resolve(cartDir));
        for (const part of dir.split("/")) {
            full = path.join(full, part);
            const stat = fs.lstatSync(full);
            if (stat.isSymbolicLink()) {
                return no(`${dir} is reached by a link, which is not followed`);
            }
            if (!stat.isDirectory()) return no(`${dir} is not a folder`);
        }
    } catch {
        return no(`${dir} is not there`);
    }
    const { command, args, cwd } = folderOpener(full);
    return new Promise((resolve) => {
        let child;
        try {
            // Its own program, which outlives dithrkit dev: nothing of it is waited for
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
 * Do what the editor asked and give the answer, with the request's id.
 *
 * @param {string} cartDir  The project's folder
 * @param {unknown} request  `{ id, do: "export", target }`; `{ id, do: "can-export" }`
 *   for what each export needs installed, `{ needs: { web?, desktop? } }`; or
 *   `{ id, do: "show", dir }` for the folder of an export in the file manager
 * @param {(line: string) => void} [log]  Gets what the work says as it goes
 * @param {{ start?: typeof spawn }} [with_]  `start` starts a program (tests)
 * @returns {object | Promise<object>}  The reply: `{ id, ok, ... }`. Showing a
 *   folder answers later, when its program has started or has not.
 */
function answerRequest(cartDir, request, log = () => {}, with_ = {}) {
    const asked = typeof request === "object" && request !== null ? request : {};
    const id = asked.id;
    if (asked.do === "export") return { id, ...runExport(cartDir, asked.target, log) };
    if (asked.do === "can-export") return { id, ok: true, needs: exportNeeds() };
    if (asked.do === "show") {
        return showFolder(cartDir, asked.dir, with_.start).then((reply) => ({ id, ...reply }));
    }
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
 * }} [say]  `log` gets what the work says, `error` why it failed, and
 *   `passOn` everything else the runtime prints; `start` starts a program (tests)
 * @returns {void}
 */
function serveRequests(child, cartDir, say = {}) {
    const log = say.log ?? ((line) => console.log(`[export] ${line}`));
    const error = say.error ?? ((line) => console.error(`[export] ${line}`));
    const passOn = say.passOn ?? ((text) => process.stdout.write(text));

    onRequests(
        child.stdout,
        (request) => {
            // Work that throws is an answer too: nothing here may stop dithrkit dev
            new Promise((resolve) => resolve(answerRequest(cartDir, request, log, say)))
                .catch((failure) => ({
                    id: request?.id,
                    ok: false,
                    error: `dithrkit dev failed: ${failure?.message ?? failure}`,
                }))
                .then((reply) => {
                    if (!reply.ok) error(reply.error);
                    // The runtime closing first leaves nobody to answer
                    if (!child.stdin.destroyed && child.stdin.writable) {
                        child.stdin.write(replyLine(reply));
                    }
                });
        },
        passOn,
    );
}

module.exports = {
    ABILITIES,
    EXPORT_TARGETS,
    folderOpener,
    SHOWN_FOLDERS,
    REQUEST_PREFIX,
    answerRequest,
    helloLine,
    onRequests,
    replyLine,
    serveRequests,
};
