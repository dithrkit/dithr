"use strict";

/** Runtime package for each `${process.platform}-${process.arch}`. */
const PLATFORMS = {
    "win32-x64": "@dithrkit/win32-x64",
    // Windows on ARM runs the x64 build under the OS's x64 emulation
    "win32-arm64": "@dithrkit/win32-x64",
    "linux-x64": "@dithrkit/linux-x64",
    "linux-arm64": "@dithrkit/linux-arm64",
    "darwin-arm64": "@dithrkit/darwin-arm64",
};

/**
 * Runtime package name for a platform, or undefined if there is none.
 * @param {string} [platform]
 * @param {string} [arch]
 * @returns {string | undefined}
 */
function platformPackage(platform = process.platform, arch = process.arch) {
    return PLATFORMS[`${platform}-${arch}`];
}

/**
 * What to tell the user when the runtime binary is missing.
 * @param {string} [platform]
 * @param {string} [arch]
 * @returns {string}
 */
function installHint(platform = process.platform, arch = process.arch) {
    const pkg = platformPackage(platform, arch);
    if (pkg) {
        return `Install the runtime package for this platform:\n  npm install ${pkg}`;
    }
    const lines = Object.entries(PLATFORMS).map(
        ([key, name]) => `  ${key.padEnd(13)} npm install ${name}`,
    );
    return `Install the runtime package for your platform:\n${lines.join("\n")}`;
}

/**
 * Resolve the path to the native dithr binary for the current platform.
 * @returns {string} Absolute path to the binary.
 */
function getBinaryPath() {
    const key = `${process.platform}-${process.arch}`;
    const pkg = platformPackage();

    if (!pkg) {
        const supported = Object.keys(PLATFORMS).join(", ");
        console.error(`Unsupported platform: ${key}`);
        console.error(`dithr supports: ${supported}`);
        process.exit(1);
    }

    try {
        return require(pkg);
    } catch {
        console.error(`Platform package ${pkg} is not installed.`);
        console.error(`Run: npm install ${pkg}`);
        process.exit(1);
    }
}

module.exports = { getBinaryPath, installHint, platformPackage, PLATFORMS };
