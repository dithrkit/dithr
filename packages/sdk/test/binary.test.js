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

test("installHint lists every runtime package", () => {
    const hint = installHint();
    for (const pkg of new Set(Object.values(PLATFORMS))) {
        assert.ok(hint.includes(`npm install ${pkg}`), pkg);
    }
    assert.match(hint, /linux-arm64/);
});

test("a runtime package without its binary suggests a forced reinstall", (t) => {
    const os = require("node:os");
    const { spawnSync } = require("node:child_process");
    const pkg = platformPackage();
    if (!pkg) {
        t.skip("no runtime package for this platform");
        return;
    }

    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-binary-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const pkgDir = path.join(root, "modules", ...pkg.split("/"));
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.writeFileSync(
        path.join(pkgDir, "index.js"),
        `module.exports = ${JSON.stringify(path.join(pkgDir, "bin", "missing"))};\n`,
    );
    fs.writeFileSync(path.join(root, "cart.json"), '{"title":"x","code":"main.js"}\n');
    fs.writeFileSync(path.join(root, "main.js"), "");

    const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
    for (const command of ["run", "export"]) {
        const args = command === "export" ? ["export", "--desktop"] : ["run"];
        const result = spawnSync(process.execPath, [cli, ...args], {
            cwd: root,
            encoding: "utf-8",
            env: { ...process.env, NODE_PATH: path.join(root, "modules") },
        });
        assert.equal(result.status, 1, `${command}: ${result.stdout}`);
        assert.match(result.stderr, new RegExp(`npm install --force ${pkg}`), command);
    }
});
