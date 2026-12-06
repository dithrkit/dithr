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

test("Windows on ARM uses the x64 runtime", () => {
    assert.equal(platformPackage("win32", "arm64"), "@dithrkit/win32-x64");
    assert.equal(platformPackage("win32", "x64"), "@dithrkit/win32-x64");
    assert.equal(platformPackage("darwin", "x64"), undefined);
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

test("installHint names the package for this platform, or lists them all", () => {
    assert.match(installHint("linux", "arm64"), /npm install @dithrkit\/linux-arm64/);
    const all = installHint("freebsd", "x64");
    for (const pkg of new Set(Object.values(PLATFORMS))) {
        assert.ok(all.includes(`npm install ${pkg}`), pkg);
    }
    assert.match(all, /linux-arm64/);
});
