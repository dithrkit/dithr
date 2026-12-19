#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const version = process.argv[2]?.replace(/^v/, "");
if (!version) {
    console.error("Usage: npm-published-e2e.js <version>");
    process.exit(1);
}

const packages = ["win32-x64", "linux-x64", "linux-arm64", "darwin-arm64", "wasm", "sdk", "create"];
const isWindows = process.platform === "win32";
const npm = isWindows ? "npm.cmd" : "npm";
const npx = isWindows ? "npx.cmd" : "npx";
const workDir = process.env.E2E_WORK_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "dithr-npm-"));

function run(command, args, cwd = workDir) {
    console.log(`\n$ ${command} ${args.join(" ")}`);
    const result = spawnSync(command, args, {
        cwd,
        env: process.env,
        stdio: "inherit",
        shell: isWindows && (command === npm || command === npx),
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        throw new Error(`${command} exited with status ${result.status}`);
    }
}

async function runWithRetry(command, args, cwd = workDir, label = "npm operation") {
    const deadline = Date.now() + 5 * 60 * 1000;
    while (true) {
        try {
            run(command, args, cwd);
            return;
        } catch (error) {
            if (Date.now() >= deadline) throw error;
            console.log(`${label} failed; retrying in 15 seconds`);
            await new Promise((resolve) => setTimeout(resolve, 15000));
        }
    }
}

function packageVersion(name) {
    const result = spawnSync(npm, ["view", `@dithrkit/${name}@${version}`, "version", "--json"], {
        cwd: workDir,
        encoding: "utf-8",
        shell: isWindows,
    });
    if (result.error) {
        console.error(`Failed to query ${name}:`, result.error);
        return null;
    }
    if (result.status !== 0) {
        console.error(`Failed to query ${name}: ${result.stderr.trim()}`);
        return null;
    }
    return result.stdout.trim().replaceAll('"', "");
}

async function waitForPackages() {
    const deadline = Date.now() + 5 * 60 * 1000;
    let stablePasses = 0;
    while (true) {
        const missing = packages.filter((name) => packageVersion(name) !== version);
        if (missing.length === 0) {
            stablePasses += 1;
            if (stablePasses >= 3) return;
            console.log(`npm packages visible (${stablePasses}/3 consecutive checks)`);
        } else {
            stablePasses = 0;
            console.log(`Waiting for npm propagation: ${missing.join(", ")}`);
        }
        if (Date.now() >= deadline) {
            throw new Error(`npm packages not visible for ${version}: ${missing.join(", ")}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 15000));
    }
}

function assertFile(file) {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size === 0) {
        throw new Error(`Expected non-empty file: ${file}`);
    }
}

// Exports carry what the game needs to run, and never the project's source,
// package files, tooling config, dot files or installed packages
function assertExportsExcludeToolingFiles(projectDir) {
    const { readCartFile } = require(
        path.join(projectDir, "node_modules", "@dithrkit", "sdk", "lib", "cart-reader.js"),
    );
    for (const dir of ["build/web", "build/desktop"]) {
        const cartFiles = fs
            .readdirSync(path.join(projectDir, dir))
            .filter((f) => f.endsWith(".dithr"));
        if (cartFiles.length !== 1) {
            throw new Error(`${dir} has ${cartFiles.length} cart files`);
        }
        const names = readCartFile(fs.readFileSync(path.join(projectDir, dir, cartFiles[0]))).map(
            (entry) => entry.name,
        );
        for (const name of ["cart.json", "dist/main.js"]) {
            if (!names.includes(name)) throw new Error(`${dir} cart file lacks ${name}`);
        }
        for (const name of names) {
            if (
                name.startsWith(".") ||
                name.startsWith("node_modules/") ||
                name.startsWith("src/") ||
                ["eslint.config.js", "package.json", "tsconfig.json"].includes(name)
            ) {
                throw new Error(`${dir} cart file includes ${name}`);
            }
        }
    }
}

function currentPlatformPackage() {
    if (process.platform === "darwin" && process.arch === "arm64") return "darwin-arm64";
    if (process.platform === "win32" && process.arch === "x64") return "win32-x64";
    if (process.platform === "linux" && process.arch === "x64") return "linux-x64";
    if (process.platform === "linux" && process.arch === "arm64") return "linux-arm64";
    throw new Error(`Unsupported verification platform: ${process.platform}-${process.arch}`);
}

function packageInstalled(projectDir, packageName) {
    const packagePath = path.join(
        projectDir,
        "node_modules",
        "@dithrkit",
        packageName,
        "package.json",
    );
    return (
        fs.existsSync(packagePath) &&
        JSON.parse(fs.readFileSync(packagePath, "utf-8")).version === version
    );
}

function requiredRuntimePackagesInstalled(projectDir) {
    return (
        packageInstalled(projectDir, currentPlatformPackage()) &&
        packageInstalled(projectDir, "wasm")
    );
}

async function installProjectDependencies(projectDir) {
    const deadline = Date.now() + 5 * 60 * 1000;
    while (true) {
        await runWithRetry(npm, ["install"], projectDir, "Project dependency install");
        if (requiredRuntimePackagesInstalled(projectDir)) return;
        if (Date.now() >= deadline) {
            throw new Error(
                `Platform package @dithrkit/${currentPlatformPackage()} was not installed`,
            );
        }
        console.log(
            `Runtime package @dithrkit/${currentPlatformPackage()}@${version} was omitted; retrying install`,
        );
        await runWithRetry(
            npm,
            [
                "install",
                "--no-save",
                `@dithrkit/${currentPlatformPackage()}@${version}`,
                `@dithrkit/wasm@${version}`,
            ],
            projectDir,
            "Runtime package install",
        );
        await new Promise((resolve) => setTimeout(resolve, 15000));
    }
}

/**
 * New projects expand to fill the screen. The browser smoke tests run on this
 * project's web export and check integer-mode sizing, so switch to it here, as
 * npm-e2e.sh does; selector.spec.js covers expand mode in the browser.
 */
function useIntegerMode(projectDir) {
    const file = path.join(projectDir, "cart.json");
    const cart = JSON.parse(fs.readFileSync(file, "utf-8"));
    if (cart.display.scaleMode !== "expand") {
        throw new Error(`A new project has scaleMode ${cart.display.scaleMode}, not expand`);
    }
    cart.display.scaleMode = "integer";
    fs.writeFileSync(file, JSON.stringify(cart, null, 4) + "\n");
}

/**
 * The flagship example, made of the editor's files, exports to the web and
 * the desktop with the published SDK, and the desktop export runs.
 */
function exportFlagship(projectDir) {
    const example = path.join(__dirname, "..", "examples", "lamplighter");
    const flagship = path.join(workDir, "lamplighter");
    fs.rmSync(flagship, { recursive: true, force: true });
    fs.mkdirSync(path.join(flagship, "src"), { recursive: true });
    for (const file of [
        "cart.json",
        "palette.hex",
        "sprites.hex",
        "flags.hex",
        "map.json",
        "sfx.json",
        "music.json",
    ]) {
        fs.copyFileSync(path.join(example, file), path.join(flagship, file));
    }
    for (const file of fs.readdirSync(path.join(example, "src"))) {
        fs.copyFileSync(path.join(example, "src", file), path.join(flagship, "src", file));
    }

    const cli = path.join(projectDir, "node_modules", "@dithrkit", "sdk", "bin", "dithrkit.js");
    run(process.execPath, [cli, "export", "--web", "--out", "build/web"], flagship);
    run(process.execPath, [cli, "export", "--desktop", "--out", "build/desktop"], flagship);
    for (const dir of ["build/web", "build/desktop"]) {
        const carts = fs.readdirSync(path.join(flagship, dir)).filter((f) => f.endsWith(".dithr"));
        if (carts.length !== 1) throw new Error(`The flagship's ${dir} has ${carts.length} carts`);
    }
    assertFile(path.join(flagship, "build/web/index.html"));
    const binary = path.join(flagship, "build/desktop", isWindows ? "dithr.exe" : "dithr");
    run(binary, ["--headless", "--frames", "120"], flagship);
}

async function main() {
    fs.mkdirSync(workDir, { recursive: true });
    await waitForPackages();
    run(npm, ["init", "--yes"]);
    await runWithRetry(
        npm,
        ["install", "--no-save", `@dithrkit/create@${version}`],
        workDir,
        "Create package install",
    );
    const createEntry = path.join(workDir, "node_modules", "@dithrkit", "create", "index.js");
    assertFile(createEntry);

    const project = "consumer";
    const projectDir = path.join(workDir, project);
    fs.rmSync(projectDir, { recursive: true, force: true });

    run(process.execPath, [createEntry, project]);

    await installProjectDependencies(projectDir);
    run(npm, ["audit", "--audit-level=high"], projectDir);
    run(npm, ["run", "lint"], projectDir);
    run(npm, ["run", "format:check"], projectDir);
    run(npm, ["run", "build"], projectDir);
    run(npm, ["run", "typecheck"], projectDir);
    useIntegerMode(projectDir);

    run(npx, ["dithrkit", "--version"], projectDir);
    run(npx, ["dithrkit", "export", "--web", "--out", "build/web"], projectDir);
    run(npx, ["dithrkit", "export", "--desktop", "--out", "build/desktop"], projectDir);

    for (const file of [
        "build/web/index.html",
        "build/web/dithr.js",
        "build/web/dithr.wasm",
        "build/web/dithr-web.js",
    ]) {
        assertFile(path.join(projectDir, file));
    }
    // The desktop export: the player beside one cart file
    const desktopCarts = fs
        .readdirSync(path.join(projectDir, "build/desktop"))
        .filter((name) => name.endsWith(".dithr"));
    if (desktopCarts.length !== 1) {
        throw new Error(`Desktop export has ${desktopCarts.length} cart files`);
    }
    assertFile(path.join(projectDir, "build/desktop", desktopCarts[0]));
    if (fs.existsSync(path.join(projectDir, "build/web/dithr.data"))) {
        throw new Error("The web export still writes dithr.data");
    }
    assertExportsExcludeToolingFiles(projectDir);

    const binary = isWindows
        ? path.join(projectDir, "build/desktop/dithr.exe")
        : path.join(projectDir, "build/desktop/dithr");
    assertFile(binary);
    // With no cart named, the player runs the cart file beside it
    run(binary, ["--headless", "--frames", "2"], projectDir);

    // The dev runtime ships beside the player but never in an export
    const devBinary = require(
        path.join(projectDir, "node_modules", "@dithrkit", currentPlatformPackage(), "dev.js"),
    );
    assertFile(devBinary);
    run(devBinary, ["--headless", "--frames", "2", "cart.json"], projectDir);
    if (fs.readdirSync(path.join(projectDir, "build/desktop")).some((f) => f.includes("dev"))) {
        throw new Error("Desktop export includes the dev runtime");
    }

    exportFlagship(projectDir);

    console.log(`Published @dithrkit packages ${version} passed consumer E2E in ${workDir}`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
