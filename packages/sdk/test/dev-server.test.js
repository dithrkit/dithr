"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const test = require("node:test");

const { isIgnoredWatchPath } = require("../lib/dev-server.js");

test("isIgnoredWatchPath ignores editor temp files and dot folders", () => {
    for (const file of [null, "", "main.js~", "a.swp", "src/a.tmp", "x.BAK", "a.crswap"]) {
        assert.ok(isIgnoredWatchPath(file), String(file));
    }
    assert.ok(isIgnoredWatchPath(".git/index"));
    assert.ok(isIgnoredWatchPath("src/.main.ts.swx"));
    assert.ok(isIgnoredWatchPath("node_modules/esbuild/package.json"));
    assert.ok(isIgnoredWatchPath("node_modules\\esbuild\\package.json"));
});

test("isIgnoredWatchPath ignores the watcher's own output folders", () => {
    const ignored = [path.join("build", "web")];
    assert.ok(isIgnoredWatchPath("build/web", ignored));
    assert.ok(isIgnoredWatchPath("build/web/index.html", ignored));
    assert.ok(isIgnoredWatchPath("build\\web\\dithr.data", ignored));
    assert.ok(!isIgnoredWatchPath("build/webby.js", ignored));
    assert.ok(!isIgnoredWatchPath("build/other.js", ignored));
    // An output folder outside the watched one never matches
    assert.ok(!isIgnoredWatchPath("main.js", [path.join("..", "out")]));
});

test("isIgnoredWatchPath keeps cart files", () => {
    for (const file of ["main.js", "src/main.ts", "assets/sheet.png", "cart.json"]) {
        assert.ok(!isIgnoredWatchPath(file, ["build/web"]), file);
    }
});

test("exitOnListenError exits with a hint when the port is taken", async (t) => {
    const busy = http.createServer();
    await new Promise((resolve) => busy.listen(0, "127.0.0.1", resolve));
    t.after(() => busy.close());
    const { port } = busy.address();

    const script = `
        const http = require("node:http");
        const { exitOnListenError } = require(${JSON.stringify(require.resolve("../lib/dev-server.js"))});
        const server = http.createServer();
        exitOnListenError(server, ${port}, "pass --port <n>");
        server.listen(${port}, "127.0.0.1");
    `;
    const result = await new Promise((resolve) => {
        const child = spawn(process.execPath, ["-e", script]);
        let stderr = "";
        child.stderr.on("data", (d) => (stderr += d));
        child.on("close", (status) => resolve({ status, stderr }));
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Port ${port} is already in use.*pass --port <n>`));
});

test("dithrkit --help exits 0 and a missing command exits 1", () => {
    const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
    for (const args of [["--help"], ["run", "--help"], ["dev", "--help"], ["export", "--help"]]) {
        const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf-8" });
        assert.equal(result.status, 0, `${args.join(" ")}: ${result.stderr}`);
    }
    const result = spawnSync(process.execPath, [cli], { encoding: "utf-8" });
    assert.equal(result.status, 1);
});
