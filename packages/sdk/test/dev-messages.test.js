"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { onEsbuildBuild } = require("../lib/child-process.js");
const {
    createDevChannel,
    findTsc,
    formatMessage,
    messageBatch,
    onTscCheck,
    parseTscLine,
    tscWatchArgs,
} = require("../lib/dev-messages.js");

/** Parse a batch back into its messages. */
function lines(batch) {
    assert.ok(batch.endsWith("\n"));
    return batch
        .slice(0, -1)
        .split("\n")
        .map((line) => JSON.parse(line));
}

test("messageBatch clears the source, then lists its messages", () => {
    const batch = messageBatch("types", [
        { level: "error", text: "Bad type", file: "src/main.ts", line: 3, col: 5 },
        { level: "warning", text: "No place" },
    ]);
    assert.deepEqual(lines(batch), [
        { source: "types", clear: true },
        { source: "types", level: "error", text: "Bad type", file: "src/main.ts", line: 3, col: 5 },
        { source: "types", level: "warning", text: "No place" },
    ]);
    // One message per line, whatever the text holds
    assert.equal(messageBatch("build", [{ level: "error", text: "a\nb" }]).split("\n").length, 3);
    assert.deepEqual(lines(messageBatch("types", [], "No type errors")), [
        { source: "types", clear: true, text: "No type errors" },
    ]);
});

test("the channel keeps each source's latest batch for a runtime that attaches later", () => {
    const channel = createDevChannel();
    channel.send("build", "build 1\n");
    channel.send("types", "types 1\n");
    channel.send("build", "build 2\n");

    const out = new PassThrough();
    let written = "";
    out.on("data", (chunk) => (written += chunk));
    channel.attach(out);
    assert.equal(written, "build 2\ntypes 1\n");

    channel.send("types", "types 2\n");
    assert.equal(written, "build 2\ntypes 1\ntypes 2\n");

    // Once the runtime is gone, sending does nothing
    out.destroy();
    channel.send("types", "types 3\n");
    assert.equal(written, "build 2\ntypes 1\ntypes 2\n");
});

test("onEsbuildBuild collects each build's errors and warnings", () => {
    const stream = new PassThrough();
    const builds = [];
    onEsbuildBuild(stream, (ok, messages) => builds.push({ ok, messages }));

    // As esbuild logs to a pipe (captured from esbuild 0.25)
    stream.write('✘ [ERROR] Expected "(" but found "\\"./missing\\""\n\n');
    stream.write("    src/main.ts:3:7:\n");
    stream.write(
        '      3 │ import "./missing"\n        │        ~~~~~~~~~~~\n        ╵        (\n\n',
    );
    stream.write(
        '▲ [WARNING] Comparison with -0 using the "==" operator [equals-negative-zero]\n\n',
    );
    stream.write("    src/b.ts:2:13:\n      2 │ let q = 1 == -0;\n\n");
    stream.write("1 warning and 1 error\n[watch] build finished, watching for changes...\n");
    stream.write('[watch] build started (change: "src/main.ts")\n');
    stream.write("[watch] build finished\n");

    assert.deepEqual(builds, [
        {
            ok: false,
            messages: [
                {
                    level: "error",
                    text: 'Expected "(" but found "\\"./missing\\""',
                    file: "src/main.ts",
                    line: 3,
                    col: 8,
                },
                {
                    level: "warning",
                    text: 'Comparison with -0 using the "==" operator [equals-negative-zero]',
                    file: "src/b.ts",
                    line: 2,
                    col: 14,
                },
            ],
        },
        { ok: true, messages: [] },
    ]);
});

test("parseTscLine reads errors with and without a place", () => {
    assert.deepEqual(parseTscLine("src/main.ts(4,15): error TS1005: ',' expected."), {
        level: "error",
        text: "',' expected. (TS1005)",
        file: "src/main.ts",
        line: 4,
        col: 15,
    });
    assert.deepEqual(parseTscLine("C:\\game\\src\\a b.ts(1,2): warning TS6133: 'x' is declared."), {
        level: "warning",
        text: "'x' is declared. (TS6133)",
        file: "C:\\game\\src\\a b.ts",
        line: 1,
        col: 2,
    });
    assert.deepEqual(parseTscLine("error TS18003: No inputs were found in config file."), {
        level: "error",
        text: "No inputs were found in config file. (TS18003)",
    });
    assert.equal(parseTscLine("2:49:16 PM - Starting compilation in watch mode..."), null);
    assert.equal(parseTscLine(""), null);
});

test("onTscCheck reports each check of tsc --watch", () => {
    const stream = new PassThrough();
    const checks = [];
    onTscCheck(stream, (messages) => checks.push(messages));

    // As tsc 5 writes it with --pretty false --preserveWatchOutput
    stream.write("\n2:49:16 PM - Starting compilation in watch mode...\n\n");
    stream.write(
        "src/main.ts(3,1): error TS2322: Type 'string' is not assignable to type 'Point'.\n",
    );
    stream.write("  Property 'x' is missing in type 'string'.\n");
    stream.write("src/main.ts(4,15): error TS1005: ',' exp");
    stream.write("ected.\r\n\n2:49:16 PM - Found 2 errors. Watching for file changes.\n\n");
    stream.write("2:49:22 PM - File change detected. Starting incremental compilation...\n\n");
    stream.write("2:49:22 PM - Found 0 errors. Watching for file changes.\n");

    assert.equal(checks.length, 2);
    assert.deepEqual(checks[0], [
        {
            level: "error",
            text: "Type 'string' is not assignable to type 'Point'. (TS2322)\nProperty 'x' is missing in type 'string'.",
            file: "src/main.ts",
            line: 3,
            col: 1,
        },
        { level: "error", text: "',' expected. (TS1005)", file: "src/main.ts", line: 4, col: 15 },
    ]);
    assert.deepEqual(checks[1], []);
});

test("findTsc finds the project's compiler, or says why type checking is off", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-tsc-"));
    try {
        assert.match(findTsc(dir).off, /no tsconfig\.json/);

        fs.writeFileSync(path.join(dir, "tsconfig.json"), "{}");
        assert.match(findTsc(dir, true).off, /install TypeScript/);
        // Nor is anything to be installed in a project that is not trusted
        assert.match(findTsc(dir, false).off, /add --trust-project$/);

        const bin = path.join(dir, "node_modules", "typescript", "bin");
        fs.mkdirSync(bin, { recursive: true });
        fs.writeFileSync(path.join(bin, "tsc"), "");
        fs.writeFileSync(
            path.join(dir, "node_modules", "typescript", "package.json"),
            '{"name":"typescript"}',
        );
        assert.equal(
            fs.realpathSync(findTsc(dir, true).tsc),
            fs.realpathSync(path.join(bin, "tsc")),
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("findTsc finds TypeScript 7, whose package doesn't let its bin/tsc be asked for", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-tsc7-"));
    try {
        const pkg = path.join(dir, "node_modules", "typescript");
        fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
        fs.writeFileSync(path.join(dir, "tsconfig.json"), "{}");
        fs.writeFileSync(
            path.join(pkg, "package.json"),
            JSON.stringify({
                name: "typescript",
                type: "module",
                bin: { tsc: "bin/tsc" },
                exports: { ".": "./lib/version.cjs", "./package.json": "./package.json" },
            }),
        );
        // A package without its compiler is none
        assert.match(findTsc(dir, true).off, /install TypeScript/);
        fs.writeFileSync(path.join(pkg, "bin", "tsc"), "");
        assert.equal(
            fs.realpathSync(findTsc(dir, true).tsc),
            fs.realpathSync(path.join(pkg, "bin", "tsc")),
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("tscWatchArgs checks types only, in watch mode, in a format onTscCheck reads", () => {
    const args = tscWatchArgs("/x/tsc");
    assert.equal(args[0], "/x/tsc");
    for (const flag of ["--noEmit", "--watch", "--preserveWatchOutput"]) {
        assert.ok(args.includes(flag), flag);
    }
    assert.equal(args[args.indexOf("--pretty") + 1], "false");
});

test("formatMessage reads like a compiler's message", () => {
    assert.equal(
        formatMessage({ level: "error", text: "Bad", file: "src/a.ts", line: 2, col: 3 }),
        "src/a.ts:2:3 error: Bad",
    );
    assert.equal(formatMessage({ level: "warning", text: "Odd" }), "warning: Odd");
});

// The real compiler, where the repository has one, so a change in its output is caught
const repoTsc = path.resolve(
    __dirname,
    "..",
    "..",
    "editor",
    "node_modules",
    "typescript",
    "bin",
    "tsc",
);

test("parseTscLine reads the real compiler's errors", { skip: !fs.existsSync(repoTsc) }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-tsc-"));
    try {
        fs.mkdirSync(path.join(dir, "src"));
        fs.writeFileSync(
            path.join(dir, "tsconfig.json"),
            '{"compilerOptions":{"strict":true,"noEmit":true},"include":["src"]}',
        );
        fs.writeFileSync(path.join(dir, "src", "main.ts"), "const n: number = 'one';\n");
        const run = spawnSync(process.execPath, [repoTsc, "--noEmit", "--pretty", "false"], {
            cwd: dir,
            encoding: "utf8",
        });
        const messages = run.stdout
            .split(/\r?\n/)
            .map(parseTscLine)
            .filter((msg) => msg !== null);
        assert.equal(messages.length, 1);
        assert.equal(messages[0].file, "src/main.ts");
        assert.equal(messages[0].line, 1);
        assert.equal(messages[0].col, 7);
        assert.match(messages[0].text, /TS2322/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
