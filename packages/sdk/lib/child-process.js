"use strict";

const { spawnSync } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
const { esbuildArgs } = require("./build-helper.js");
const { esbuildLogParser } = require("./dev-messages.js");

/**
 * Exit code to pass on when a child process ends.
 *
 * A process killed by a signal (a crash, or an ASan abort) reports
 * `code === null`; treating that as 0 would tell scripts and CI the run
 * succeeded. Follow the shell convention of 128 + signal number instead.
 *
 * @param {number | null} code    Exit code from the "close"/"exit" event
 * @param {string | null} signal  Signal name from the same event
 * @returns {number}
 */
function childExitCode(code, signal) {
    if (signal) {
        const signo = os.constants.signals[signal];
        return typeof signo === "number" ? 128 + signo : 1;
    }
    return typeof code === "number" ? code : 1;
}

/**
 * Stop a child process, and what it started too.
 *
 * TypeScript 7's `tsc` is a script that starts a native compiler. With a newer Node
 * the compiler takes the script's place, but on Windows, and before Node 22.15, it
 * runs beside it: ending the script alone would leave it watching the project.
 *
 * @param {import("node:child_process").ChildProcess} child
 * @returns {void}
 */
function stopTree(child) {
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
        const pid = String(child.pid);
        // By their full paths: Windows looks for a bare name in the current folder first
        const [command, args] =
            process.platform === "win32"
                ? [
                      path.join(
                          process.env.SystemRoot || "C:\\Windows",
                          "System32",
                          "taskkill.exe",
                      ),
                      ["/PID", pid, "/T", "/F"],
                  ]
                : ["/usr/bin/pkill", ["-P", pid]];
        spawnSync(command, args, { stdio: "ignore", windowsHide: true });
    }
    child.kill();
}

/**
 * Arguments for an esbuild watch build of a cart.
 *
 * @param {{ srcEntry: string, outFile: string }} buildInfo  From detectBuild()
 * @param {{ metafile?: string }} [options]  See esbuildArgs
 * @returns {string[]}
 */
function esbuildWatchArgs(buildInfo, options) {
    return [
        ...esbuildArgs(buildInfo, options),
        // Runs until stdin closes: spawn with stdin "pipe" and end it to stop.
        // That works whether esbuild runs natively or via its Node wrapper
        // (killing the wrapper can leave the native watcher running).
        "--watch",
    ];
}

/**
 * Watch esbuild's log output (it logs to stderr) for the end of a build.
 *
 * @param {import("node:stream").Readable} stream  esbuild's stderr
 * @param {(ok: boolean, messages: import("./dev-messages.js").DevMessage[]) => void} onBuild
 *   Called after each build; `ok` is false when the build reported errors,
 *   and `messages` holds its errors and warnings
 * @returns {void}
 */
function onEsbuildBuild(stream, onBuild) {
    const log = esbuildLogParser();
    let pending = "";
    let failed = false;

    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
        pending += chunk;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        for (const line of lines) {
            log.line(line);
            if (/\[ERROR\]|build failed/i.test(line)) failed = true;
            if (/build finished/i.test(line)) {
                onBuild(!failed, log.take());
                failed = false;
            }
        }
    });
}

module.exports = { childExitCode, esbuildWatchArgs, onEsbuildBuild, stopTree };
