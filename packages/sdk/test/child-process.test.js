"use strict";

const assert = require("node:assert/strict");
const os = require("node:os");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { childExitCode, esbuildWatchArgs, onEsbuildBuild } = require("../lib/child-process.js");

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
