"use strict";

/**
 * Console panel messages for `dithrkit dev`: build results from esbuild and
 * type errors from the TypeScript compiler, sent to the dev runtime as one
 * JSON object per line on its standard input. src/dev_msg.h in the engine
 * describes the format.
 */

const fs = require("node:fs");
const path = require("node:path");
const { TRUST_OPTION, startedFromProject } = require("./project-trust.js");

/**
 * @typedef {object} DevMessage
 * @property {"info" | "warning" | "error"} level
 * @property {string} text
 * @property {string} [file]
 * @property {number} [line]
 * @property {number} [col]
 */

/**
 * The lines that replace a source's messages in the console panel: one that
 * clears the source's earlier messages, then one per message.
 *
 * @param {"build" | "types"} source
 * @param {DevMessage[]} messages
 * @param {string} [summary] Shown on the clearing line, as an info message
 * @returns {string}
 */
function messageBatch(source, messages, summary) {
    const clear = { source, clear: true };
    if (summary) clear.text = summary;
    const lines = [JSON.stringify(clear)];
    for (const msg of messages) {
        const out = { source, level: msg.level, text: msg.text };
        if (msg.file) out.file = msg.file;
        if (msg.line) out.line = msg.line;
        if (msg.col) out.col = msg.col;
        lines.push(JSON.stringify(out));
    }
    return lines.join("\n") + "\n";
}

/**
 * The channel to the dev runtime. Each source's latest batch is kept, so a
 * runtime attached later starts with the current build and type-check results.
 *
 * @returns {{ send: (source: string, batch: string) => void,
 *             attach: (stream: import("node:stream").Writable) => void }}
 */
function createDevChannel() {
    /** @type {Map<string, string>} */
    const latest = new Map();
    /** @type {import("node:stream").Writable | null} */
    let out = null;

    function write(text) {
        if (out && !out.destroyed && out.writable) out.write(text);
    }

    return {
        send(source, batch) {
            latest.set(source, batch);
            write(batch);
        },
        attach(stream) {
            out = stream;
            // The runtime closing first raises EPIPE: nothing to do then
            stream.on("error", () => {});
            for (const batch of latest.values()) write(batch);
        },
    };
}

/**
 * Collect esbuild's messages from its log, one line at a time.
 *
 *     ✘ [ERROR] Expected ";" but found "x"
 *
 *         src/main.ts:1:4:
 *
 * @returns {{ line: (text: string) => void, take: () => DevMessage[] }}
 */
function esbuildLogParser() {
    /** @type {DevMessage[]} */
    let messages = [];
    let awaitingLocation = false;

    return {
        line(text) {
            const head = /\[(ERROR|WARNING)\]\s+(.*)$/.exec(text);
            if (head) {
                messages.push({
                    level: head[1] === "ERROR" ? "error" : "warning",
                    text: head[2],
                });
                awaitingLocation = true;
                return;
            }
            const where = /^\s+(\S.*?):(\d+):(\d+):\s*$/.exec(text);
            if (where && awaitingLocation) {
                const msg = messages[messages.length - 1];
                msg.file = where[1];
                msg.line = Number(where[2]);
                msg.col = Number(where[3]) + 1; // esbuild counts columns from 0
                awaitingLocation = false;
            }
        },
        take() {
            const out = messages;
            messages = [];
            awaitingLocation = false;
            return out;
        },
    };
}

/**
 * Parse one line of `tsc --pretty false` output.
 *
 *     src/main.ts(3,5): error TS2322: Type 'string' is not assignable to type 'number'.
 *     error TS18003: No inputs were found in config file 'tsconfig.json'.
 *
 * @param {string} text
 * @returns {DevMessage | null} null for anything else
 */
function parseTscLine(text) {
    let m = /^(.+)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$/.exec(text);
    if (m) {
        return {
            level: m[4] === "error" ? "error" : "warning",
            text: `${m[6]} (${m[5]})`,
            file: m[1],
            line: Number(m[2]),
            col: Number(m[3]),
        };
    }
    m = /^(error|warning) (TS\d+): (.*)$/.exec(text);
    if (m) {
        return { level: m[1] === "error" ? "error" : "warning", text: `${m[3]} (${m[2]})` };
    }
    return null;
}

/**
 * Watch `tsc --watch --pretty false` output for the end of each check.
 *
 * @param {import("node:stream").Readable} stream tsc's stdout
 * @param {(messages: DevMessage[]) => void} onCheck Called after each check
 * @returns {void}
 */
function onTscCheck(stream, onCheck) {
    let pending = "";
    /** @type {DevMessage[]} */
    let messages = [];

    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
        pending += chunk;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        for (const text of lines) {
            if (/Starting (incremental )?compilation/.test(text)) {
                messages = [];
                continue;
            }
            if (/Found \d+ errors?\b.*Watching for file changes/.test(text)) {
                onCheck(messages);
                messages = [];
                continue;
            }
            const msg = parseTscLine(text);
            if (msg) {
                messages.push(msg);
            } else if (/^\s{2}\S/.test(text) && messages.length > 0) {
                // A message's further lines are indented
                messages[messages.length - 1].text += "\n" + text.trim();
            }
        }
    });
}

/**
 * The project's own TypeScript compiler. It is code of the project's, so it runs
 * only when the project is trusted.
 *
 * @param {string} cartDir
 * @param {boolean} [trusted]
 * @returns {{ tsc: string } | { off: string }} the compiler's script, or why
 *   type checking is off
 */
function findTsc(cartDir, trusted = startedFromProject(cartDir)) {
    if (!fs.existsSync(path.join(cartDir, "tsconfig.json"))) {
        return { off: "Type checking is off: the project has no tsconfig.json" };
    }
    if (!trusted) {
        return {
            off:
                "Type checking is off: it runs the project's own TypeScript, and dithrkit was not " +
                "started from the project's own node_modules. If you trust the project, add " +
                TRUST_OPTION,
        };
    }
    let tsc;
    try {
        // By its package.json: from version 7 on, its "exports" don't let bin/tsc be asked for
        const manifest = require.resolve("typescript/package.json", { paths: [cartDir] });
        tsc = path.join(path.dirname(manifest), "bin", "tsc");
        fs.accessSync(tsc);
    } catch {
        return {
            off: "Type checking is off: install TypeScript in the project (npm install -D typescript)",
        };
    }
    // Only a compiler that really lives in the project's node_modules runs: not
    // one a link leads out to, and not one found in a folder above the project
    try {
        const modules = fs.realpathSync(path.join(cartDir, "node_modules"));
        const relative = path.relative(modules, fs.realpathSync(tsc));
        if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("outside");
    } catch {
        return {
            off: "Type checking is off: TypeScript is not inside the project's own node_modules",
        };
    }
    return { tsc };
}

/**
 * Arguments for running the compiler in watch mode, type checking only.
 *
 * @param {string} tsc The compiler's script, from findTsc
 * @returns {string[]} for `node`
 */
function tscWatchArgs(tsc) {
    return [tsc, "--noEmit", "--watch", "--preserveWatchOutput", "--pretty", "false"];
}

/**
 * How a message reads in the terminal.
 *
 * @param {DevMessage} msg
 * @returns {string}
 */
function formatMessage(msg) {
    const where = msg.file ? `${msg.file}${msg.line ? `:${msg.line}:${msg.col || 1}` : ""} ` : "";
    return `${where}${msg.level}: ${msg.text}`;
}

module.exports = {
    createDevChannel,
    esbuildLogParser,
    findTsc,
    formatMessage,
    messageBatch,
    onTscCheck,
    parseTscLine,
    tscWatchArgs,
};
