"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const os = require("node:os");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const {
    childExitCode,
    esbuildWatchArgs,
    onEsbuildBuild,
    stopTree,
} = require("../lib/child-process.js");

test("childExitCode passes exit codes through", () => {
    assert.equal(childExitCode(0, null), 0);
    assert.equal(childExitCode(3, null), 3);
});

test("childExitCode reports a signal as a failure", () => {
    assert.equal(childExitCode(null, "SIGSEGV"), 128 + os.constants.signals.SIGSEGV);
    assert.equal(childExitCode(null, "SIGABRT"), 128 + os.constants.signals.SIGABRT);
    assert.equal(childExitCode(null, "SIGNOTREAL"), 1);
    assert.equal(childExitCode(null, null), 1);
});

test("esbuildWatchArgs bundles the entry and watches until stdin closes", () => {
    const args = esbuildWatchArgs({ srcEntry: "src/main.ts", outFile: "dist/main.js" });
    assert.equal(args[0], "src/main.ts");
    assert.ok(args.includes("--bundle"));
    assert.ok(args.includes("--outfile=dist/main.js"));
    // --watch=forever ignores stdin, so stopping it would need a kill
    assert.ok(args.includes("--watch"));
    assert.ok(!args.includes("--watch=forever"));
});

test("onEsbuildBuild reports each build and whether it failed", () => {
    const stream = new PassThrough();
    const results = [];
    onEsbuildBuild(stream, (ok) => results.push(ok));

    stream.write("[watch] build finished, watching for changes...\n");
    stream.write('✘ [ERROR] Expected ";" but found "x"\n\n    src/main.ts:1:4:\n');
    stream.write("1 error\n[watch] build finished\n");
    // A line split across chunks is still recognised
    stream.write("[watch] build fin");
    stream.write("ished\r\n");

    assert.deepEqual(results, [true, false, true]);
});

/** Whether a process is there, waiting up to 10 seconds for it to go */
async function isGone(pid) {
    for (let i = 0; i < 100; i++) {
        try {
            process.kill(pid, 0);
        } catch {
            return true;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
}

test("stopTree stops a child and what the child started", async (t) => {
    const waits = "console.log(process.pid); setInterval(() => {}, 1000);";
    // As TypeScript 7's tsc on Windows: a script that waits for the real program
    const wrapper =
        'require("node:child_process").execFileSync(process.execPath, ' +
        `["-e", ${JSON.stringify(waits)}], { stdio: "inherit" });`;
    const child = spawn(process.execPath, ["-e", wrapper], { stdio: ["ignore", "pipe", "ignore"] });
    t.after(() => child.kill());
    const [line] = await once(child.stdout, "data");
    const inner = Number(String(line));
    assert.notEqual(inner, child.pid);

    const ended = once(child, "exit");
    stopTree(child);
    await ended;
    assert.ok(await isGone(inner));
    // One that has ended already is left alone
    stopTree(child);
});
