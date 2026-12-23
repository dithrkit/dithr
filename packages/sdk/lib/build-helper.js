"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { readCartJson } = require("./cart-files.js");

/**
 * Whether `child` is `parent` or lies inside it.
 *
 * @param {string} parent
 * @param {string} child
 */
function isInsideDir(parent, child) {
    const relative = path.relative(parent, child);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * The real path of `target`, or of its nearest existing parent when it does
 * not exist yet, with the missing tail put back.
 *
 * @param {string} target  An absolute path
 */
function realPathOrParent(target) {
    const tail = [];
    let current = target;
    for (;;) {
        try {
            return path.join(fs.realpathSync(current), ...tail);
        } catch {
            const parent = path.dirname(current);
            if (parent === current) return target;
            tail.unshift(path.basename(current));
            current = parent;
        }
    }
}

/**
 * Detect whether a cart project needs a build step (src/<name>.ts → dist/).
 * Returns { srcEntry, outFile } if a build is needed, or null otherwise.
 * Throws if cart.json's `code` would send the build's output anywhere but
 * the project's dist/ folder.
 */
function detectBuild(cartDir) {
    const root = path.resolve(cartDir);
    const cartPath = path.resolve(root, "cart.json");
    if (!fs.existsSync(cartPath)) return null;

    const cart = readCartJson(root);
    const codeEntry = cart.code ?? "dist/main.js";
    if (typeof codeEntry !== "string") {
        throw new Error("cart.json: code must be a string.");
    }

    if (!codeEntry.startsWith("dist/")) return null;

    const distDir = path.resolve(root, "dist");
    const outFile = path.resolve(root, codeEntry);
    if (!isInsideDir(distDir, outFile) || outFile === distDir) {
        throw new Error(`cart.json: code ${JSON.stringify(codeEntry)} is not inside dist/.`);
    }
    if (!isInsideDir(realPathOrParent(root), realPathOrParent(outFile))) {
        throw new Error(`cart.json: code ${JSON.stringify(codeEntry)} leads out of the project.`);
    }

    const base = path.basename(codeEntry, ".js");
    const srcDir = path.resolve(root, "src");
    const srcEntry = path.resolve(srcDir, `${base}.ts`);
    if (!isInsideDir(srcDir, srcEntry)) {
        throw new Error(`cart.json: code ${JSON.stringify(codeEntry)} names no file in src/.`);
    }
    if (!fs.existsSync(srcEntry)) return null;

    return { srcEntry, outFile };
}

/**
 * Find the esbuild binary the SDK depends on.
 * Returns the path to esbuild/bin/esbuild or null.
 */
function findEsbuild() {
    try {
        return require.resolve("esbuild/bin/esbuild");
    } catch {
        return null;
    }
}

function esbuildCommand(esbuildBin, esbuildArgs, platform = process.platform) {
    return platform === "win32"
        ? { command: process.execPath, args: [esbuildBin, ...esbuildArgs] }
        : { command: esbuildBin, args: esbuildArgs };
}

/**
 * The one esbuild call every command makes for a cart: `dithrkit build`,
 * `dev`, `run` and `export` bundle the code the same way. An export
 * without its source also minifies it.
 *
 * @param {{ srcEntry: string, outFile: string }} info  From detectBuild
 * @param {{ minify?: boolean, metafile?: string }} [options]  `metafile` is
 *   where esbuild lists the files it read, for checkInputs
 * @returns {string[]}
 */
function esbuildArgs(info, { minify = false, metafile } = {}) {
    const args = [
        info.srcEntry,
        "--bundle",
        "--format=esm",
        "--target=es2020",
        `--outfile=${info.outFile}`,
    ];
    if (minify) args.push("--minify");
    if (metafile) args.push(`--metafile=${metafile}`);
    return args;
}

/**
 * A temporary folder for esbuild's metafile, outside the project.
 *
 * @returns {{ file: string, dispose: () => void }}
 */
function makeMetafile() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-meta-"));
    return {
        file: path.join(dir, "meta.json"),
        dispose() {
            fs.rmSync(dir, { recursive: true, force: true });
        },
    };
}

/**
 * A temporary folder outside the project, for a build that must not touch the
 * project's dist/.
 *
 * @returns {{ dir: string, dispose: () => void }}
 */
function makeBuildDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-build-"));
    return {
        dir,
        dispose() {
            fs.rmSync(dir, { recursive: true, force: true });
        },
    };
}

/**
 * Whether `real` is a file of a package installed in `<root or a folder above
 * it>/node_modules`, with no dot folder or file on the way in (.cache, .bin),
 * except pnpm's and bun's own `.pnpm/<pkg>/node_modules/` layout.
 *
 * @param {string} root  The project's real path
 * @param {string} real  The input's real path
 */
function inInstalledPackages(root, real) {
    for (let dir = root; ; dir = path.dirname(dir)) {
        const modules = path.join(dir, "node_modules");
        if (isInsideDir(modules, real) && real !== modules) {
            const segments = path.relative(modules, real).split(path.sep);
            // pnpm and bun keep packages in node_modules/.pnpm/<pkg>/node_modules/<pkg>;
            // other dot folders (.cache, .vite, .prisma) hold generated files
            return segments.every(
                (segment, index) =>
                    !segment.startsWith(".") ||
                    (index === 0 &&
                        (segment === ".pnpm" || segment === ".bun") &&
                        segments.slice(1).includes("node_modules")),
            );
        }
        if (path.dirname(dir) === dir) return false;
    }
}

/**
 * Check that a build read only files of the project, of a package in the
 * node_modules of the project or of a folder above it, or of this SDK's control
 * kit (`@dithrkit/sdk/uikit`), wherever the SDK is: a project that links to an
 * SDK outside it, as `npm link` does, uses its kit too. Anything else, such as
 * `import "../../notes.json"`, would end up in the bundle and in every export.
 * When a build read such a file its output is deleted.
 *
 * @param {string} metafile  The file esbuild wrote
 * @param {string} cartDir   The project folder, and esbuild's working folder
 * @param {string} outFile   The bundle, deleted on failure
 * @returns {string[]}  The inputs outside the project (empty when fine)
 */
function checkInputs(metafile, cartDir, outFile) {
    let inputs;
    try {
        inputs = Object.keys(JSON.parse(fs.readFileSync(metafile, "utf-8")).inputs ?? {});
    } catch {
        // No metafile: esbuild did not get as far as writing one
        return [];
    }
    const root = fs.realpathSync(path.resolve(cartDir));
    const kit = realPathOrParent(path.join(__dirname, "..", "uikit"));
    const outside = [];
    for (const input of inputs) {
        // A virtual module such as "data:...", not a file (but "C:\..." is one)
        if (/^[a-z][a-z0-9+.-]+:/i.test(input)) continue;
        const real = realPathOrParent(path.resolve(root, input));
        if (isInsideDir(root, real)) continue;
        if (inInstalledPackages(root, real)) continue;
        if (isInsideDir(kit, real)) continue;
        outside.push(input);
    }
    if (outside.length > 0) fs.rmSync(outFile, { force: true });
    return outside;
}

/** Print the refusal for inputs from outside the project. */
function reportOutsideInputs(outside) {
    console.error("The build read files from outside the project folder:");
    for (const input of outside.slice(0, 5)) console.error(`  ${input}`);
    if (outside.length > 5) console.error(`  ... and ${outside.length - 5} more`);
    console.error("Keep everything the game imports inside the project, so exports hold only it.");
}

/**
 * Run a synchronous esbuild build.
 * Returns true on success, false on failure.
 *
 * @param {string} cartDir
 * @param {{ minify?: boolean, outFile?: string, quiet?: boolean }} [options]  `outFile`
 *   is an absolute path to write the bundle to instead of the project's dist/;
 *   `quiet` prints nothing, not even why the build failed
 */
function buildSync(cartDir, options = {}) {
    const say = options.quiet ? () => {} : (line) => console.error(line);
    let info;
    try {
        info = detectBuild(cartDir);
    } catch (error) {
        say(error.message);
        return false;
    }
    if (!info) return true; // no build needed
    if (options.outFile) info = { ...info, outFile: options.outFile };

    const esbuildBin = findEsbuild();
    if (!esbuildBin) {
        say("esbuild not found. Install @dithrkit/sdk or run npm install.");
        return false;
    }

    fs.mkdirSync(path.dirname(info.outFile), { recursive: true });

    const meta = makeMetafile();
    try {
        const { command, args } = esbuildCommand(
            esbuildBin,
            esbuildArgs(info, { minify: options.minify, metafile: meta.file }),
        );
        const result = spawnSync(command, args, {
            stdio: options.quiet ? "ignore" : "inherit",
            cwd: cartDir,
        });
        if (result.status !== 0) return false;
        const outside = checkInputs(meta.file, cartDir, info.outFile);
        if (outside.length > 0) {
            if (!options.quiet) reportOutsideInputs(outside);
            return false;
        }
        return true;
    } finally {
        meta.dispose();
    }
}

module.exports = {
    detectBuild,
    findEsbuild,
    esbuildArgs,
    esbuildCommand,
    buildSync,
    makeBuildDir,
    makeMetafile,
    checkInputs,
    reportOutsideInputs,
};
