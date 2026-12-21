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
const { ExportError, exportNeeds, exportProject } = require("./export-project.js");

/** What a request line starts with: DTR_DEV_REQUEST_PREFIX in the engine. */
const REQUEST_PREFIX = "dithr-request: ";

/** What can be exported from the editor: the targets of `dithrkit export`. */
const EXPORT_TARGETS = ["cart", "png", "web", "desktop"];

/**
 * What `dithrkit dev` can be asked for, as its first line to the editor says:
 * an export, and before it what each export needs installed.
 */
const ABILITIES = ["export", "can-export"];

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
 * Do what the editor asked and give the answer, with the request's id.
 *
 * @param {string} cartDir  The project's folder
 * @param {unknown} request  `{ id, do: "export", target }`, or `{ id, do: "can-export" }`
 *   for what each export needs installed: `{ needs: { web?, desktop? } }`
 * @param {(line: string) => void} [log]  Gets what the work says as it goes
 * @returns {object}  The reply: `{ id, ok, ... }`
 */
function answerRequest(cartDir, request, log = () => {}) {
    const asked = typeof request === "object" && request !== null ? request : {};
    const id = asked.id;
    if (asked.do === "export") return { id, ...runExport(cartDir, asked.target, log) };
    if (asked.do === "can-export") return { id, ok: true, needs: exportNeeds() };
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
 * }} [say]  `log` gets what the work says, `error` why it failed, and
 *   `passOn` everything else the runtime prints
 * @returns {void}
 */
function serveRequests(child, cartDir, say = {}) {
    const log = say.log ?? ((line) => console.log(`[export] ${line}`));
    const error = say.error ?? ((line) => console.error(`[export] ${line}`));
    const passOn = say.passOn ?? ((text) => process.stdout.write(text));

    onRequests(
        child.stdout,
        (request) => {
            const reply = answerRequest(cartDir, request, log);
            if (!reply.ok) error(reply.error);
            // The runtime closing first leaves nobody to answer
            if (!child.stdin.destroyed && child.stdin.writable) child.stdin.write(replyLine(reply));
        },
        passOn,
    );
}

module.exports = {
    ABILITIES,
    EXPORT_TARGETS,
    REQUEST_PREFIX,
    answerRequest,
    helloLine,
    onRequests,
    replyLine,
    serveRequests,
};
