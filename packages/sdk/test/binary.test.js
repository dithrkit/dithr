"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { installHint, platformPackage, PLATFORMS } = require("../lib/binary.js");

const packagesDir = path.resolve(__dirname, "..", "..");

function manifest(pkg) {
    const dir = pkg.replace("@dithrkit/", "");
    return JSON.parse(fs.readFileSync(path.join(packagesDir, dir, "package.json"), "utf-8"));
}

test("Windows 11 on ARM uses the x64 runtime; Windows 10 on ARM has none", () => {
    assert.equal(platformPackage("win32", "arm64", "10.0.22631"), "@dithrkit/win32-x64");
    assert.equal(platformPackage("win32", "arm64", "10.0.22000"), "@dithrkit/win32-x64");
    assert.equal(platformPackage("win32", "arm64", "10.0.19045"), undefined);
    assert.equal(platformPackage("win32", "arm64", "unknown"), undefined);
    assert.equal(platformPackage("win32", "x64", "10.0.19045"), "@dithrkit/win32-x64");
});

test("Intel Macs use the universal macOS runtime", () => {
    assert.equal(platformPackage("darwin", "x64"), "@dithrkit/darwin-arm64");
    assert.equal(platformPackage("darwin", "arm64"), "@dithrkit/darwin-arm64");
});

test("each platform's runtime package installs on that platform", () => {
    const sdk = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf-8"));
    for (const [key, pkg] of Object.entries(PLATFORMS)) {
        const [os, cpu] = key.split("-");
        const info = manifest(pkg);
        assert.equal(info.name, pkg);
        assert.ok(info.os.includes(os), `${pkg} os must include ${os}`);
        assert.ok(info.cpu.includes(cpu), `${pkg} cpu must include ${cpu}`);
        assert.ok(pkg in sdk.optionalDependencies, `${pkg} must be an SDK optional dependency`);
    }
});

test("Linux runtime packages are limited to glibc", () => {
    for (const pkg of ["@dithrkit/linux-x64", "@dithrkit/linux-arm64"]) {
        assert.deepEqual(manifest(pkg).libc, ["glibc"], pkg);
    }
});

test("installHint lists every runtime package", () => {
    const hint = installHint();
    for (const pkg of new Set(Object.values(PLATFORMS))) {
        assert.ok(hint.includes(`npm install ${pkg}`), pkg);
    }
    assert.match(hint, /linux-arm64/);
});

test("a runtime package without its binary suggests a forced reinstall", (t) => {
    const { spawnSync } = require("node:child_process");
    const pkg = platformPackage();
    if (!pkg) {
        t.skip("no runtime package for this platform");
        return;
    }

    const script = `
        const { getBinaryPath } = require(${JSON.stringify(require.resolve("../lib/binary.js"))});
        getBinaryPath(() => "/nonexistent/dithr-binary");
    `;
    const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf-8" });
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /dithr binary not found at: \/nonexistent\/dithr-binary/);
    assert.match(result.stderr, new RegExp(`npm install --force ${pkg}`));
});

test("a missing runtime package says which one to install", (t) => {
    const { spawnSync } = require("node:child_process");
    const pkg = platformPackage();
    if (!pkg) {
        t.skip("no runtime package for this platform");
        return;
    }

    const script = `
        const { getBinaryPath } = require(${JSON.stringify(require.resolve("../lib/binary.js"))});
        getBinaryPath(() => { throw new Error("MODULE_NOT_FOUND"); });
    `;
    const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf-8" });
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, new RegExp(`Run: npm install ${pkg}`));
});

test("each runtime package carries the player and the dev runtime", () => {
    for (const pkg of new Set(Object.values(PLATFORMS))) {
        const dir = path.join(packagesDir, pkg.replace("@dithrkit/", ""));
        const exe = pkg === "@dithrkit/win32-x64" ? ".exe" : "";
        assert.equal(require(dir), path.join(dir, "bin", `dithr${exe}`), pkg);
        assert.equal(require(path.join(dir, "dev.js")), path.join(dir, "bin", `dithr-dev${exe}`));
        assert.ok(manifest(pkg).files.includes("dev.js"), `${pkg} must publish dev.js`);
    }
});

test("the dev runtime is looked up through the package's dev.js", (t) => {
    const { spawnSync } = require("node:child_process");
    const pkg = platformPackage();
    if (!pkg) {
        t.skip("no runtime package for this platform");
        return;
    }

    const script = `
        const { getBinaryPath } = require(${JSON.stringify(require.resolve("../lib/binary.js"))});
        getBinaryPath((name) => { console.log(name); return "/nonexistent/dev"; }, { dev: true });
    `;
    const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf-8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout.trim(), `${pkg}/dev.js`);
    assert.match(result.stderr, /dithr-dev binary not found at: \/nonexistent\/dev/);
});
