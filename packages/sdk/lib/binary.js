"use strict";

const fs = require("node:fs");
const os = require("node:os");

/** Runtime package for each `${process.platform}-${process.arch}`. */
const PLATFORMS = {
    "win32-x64": "@dithrkit/win32-x64",
    // Windows 11 on ARM runs the x64 build under its x64 emulation
    "win32-arm64": "@dithrkit/win32-x64",
    "linux-x64": "@dithrkit/linux-x64",
    "linux-arm64": "@dithrkit/linux-arm64",
    "darwin-arm64": "@dithrkit/darwin-arm64",
    // The macOS runtime is a universal binary (arm64 + x86_64)
    "darwin-x64": "@dithrkit/darwin-arm64",
};

/** First Windows 11 build: Windows 10 on ARM cannot emulate x64. */
const WINDOWS_11_BUILD = 22000;

/**
 * Runtime package name for a platform, or undefined if there is none.
 * @param {string} [platform]
 * @param {string} [arch]
 * @param {string} [release]  os.release(), e.g. "10.0.22631" on Windows 11
 * @returns {string | undefined}
 */
function platformPackage(platform = process.platform, arch = process.arch, release = os.release()) {
    if (platform === "win32" && arch === "arm64") {
        const build = Number(String(release).split(".")[2]);
        if (!(build >= WINDOWS_11_BUILD)) return undefined;
    }
    return PLATFORMS[`${platform}-${arch}`];
}

/**
 * Install command for every runtime package, one per line.
 * @returns {string}
 */
function installHint() {
    const lines = Object.entries(PLATFORMS).map(
        ([key, name]) => `  ${key.padEnd(13)} npm install ${name}`,
    );
    return `Runtime packages:\n${lines.join("\n")}`;
}

/**
 * Resolve the path to a native dithr binary for the current platform: the
 * player runtime, or with `dev` the dev runtime that adds hot reload.
 * Prints what to do and exits if there is no usable binary.
 * @param {(pkg: string) => string} [load]  Loads a runtime package (tests)
 * @param {{ dev?: boolean }} [options]
 * @returns {string} Absolute path to the binary.
 */
function getBinaryPath(load = require, { dev = false } = {}) {
    const key = `${process.platform}-${process.arch}`;
    const pkg = platformPackage();

    if (!pkg) {
        console.error(`Unsupported platform: ${key}`);
        if (key === "win32-arm64") {
            console.error("Windows on ARM needs Windows 11 to run the x64 runtime.");
        }
        console.error(installHint());
        process.exit(1);
    }

    let binary;
    try {
        binary = load(dev ? `${pkg}/dev.js` : pkg);
    } catch {
        console.error(`Platform package ${pkg} is not installed.`);
        console.error(`Run: npm install ${pkg}`);
        process.exit(1);
    }

    if (!fs.existsSync(binary)) {
        console.error(`${dev ? "dithr-dev" : "dithr"} binary not found at: ${binary}`);
        console.error(`The ${pkg} install looks incomplete. Run: npm install --force ${pkg}`);
        process.exit(1);
    }
    return binary;
}

/**
 * Whether getBinaryPath would find a binary, without printing or exiting.
 * @param {(pkg: string) => string} [load]  Loads a runtime package (tests)
 * @returns {boolean}
 */
function hasBinary(load = require) {
    const pkg = platformPackage();
    if (!pkg) return false;
    try {
        return fs.existsSync(load(pkg));
    } catch {
        return false;
    }
}

module.exports = { getBinaryPath, hasBinary, installHint, platformPackage, PLATFORMS };
