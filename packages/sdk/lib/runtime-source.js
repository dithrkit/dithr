"use strict";

// Where `export --desktop --target` gets the player for another operating
// system: the installed runtime package, or that package's tarball from the
// npm registry, verified against the registry's own integrity hash and kept
// in a cache folder.

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { readPackageTgz } = require("./archive.js");
const { PLATFORMS, platformPackage } = require("./binary.js");
const { startedFromProject } = require("./project-trust.js");
const { prepareCacheDir, writeFileSafe } = require("./safe-path.js");

const DEFAULT_REGISTRY = "https://registry.npmjs.org";
/** The most of a runtime tarball this will download. */
const MAX_DOWNLOAD = 128 * 1024 * 1024;
const MAX_METADATA = 4 * 1024 * 1024;
/** Longest wait for response headers, and then for each next piece of the body. */
const STALL_TIMEOUT_MS = 30000;
const MAX_REDIRECTS = 5;

/**
 * Every target key this accepts, from the runtime packages: `win32-x64`,
 * `linux-x64`, `linux-arm64` and `darwin` (a universal binary, also named
 * `darwin-arm64` and `darwin-x64`).
 *
 * @returns {Map<string, { key: string, pkg: string, binaryName: string, zip: boolean }>}
 */
function targetTable() {
    const table = new Map();
    for (const pkg of new Set(Object.values(PLATFORMS))) {
        const suffix = pkg.slice("@dithrkit/".length);
        const key = suffix === "darwin-arm64" ? "darwin" : suffix;
        const windows = suffix.startsWith("win32");
        table.set(key, {
            key,
            pkg,
            binaryName: windows ? "dithr.exe" : "dithr",
            zip: windows,
        });
    }
    const canonical = new Map(table);
    for (const [alias, pkg] of Object.entries(PLATFORMS)) {
        const entry = [...canonical.values()].find((target) => target.pkg === pkg);
        if (!table.has(alias)) table.set(alias, entry);
    }
    return table;
}

/**
 * Turn `--target` values (each may be a comma list) into distinct targets.
 *
 * @param {string[]} values
 * @returns {{ key: string, pkg: string, binaryName: string, zip: boolean }[]}
 * @throws {Error} naming the unknown key and the accepted ones
 */
function resolveTargets(values) {
    const table = targetTable();
    const result = new Map();
    for (const value of values) {
        for (const raw of value.split(",")) {
            const name = raw.trim();
            const target = table.get(name);
            if (!target) {
                const known = [...table.keys()].join(", ");
                throw new Error(`Unknown --target "${name}". Targets: ${known}.`);
            }
            result.set(target.key, target);
        }
    }
    if (result.size === 0) throw new Error("--target needs a target name.");
    return [...result.values()];
}

/**
 * The user's cache folder for downloaded runtimes.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string} [platform]
 * @returns {string}
 */
function defaultCacheDir(env = process.env, platform = process.platform) {
    if (env.DITHRKIT_CACHE_DIR) {
        if (!path.isAbsolute(env.DITHRKIT_CACHE_DIR)) {
            throw new Error("DITHRKIT_CACHE_DIR must be an absolute path.");
        }
        return env.DITHRKIT_CACHE_DIR;
    }
    const home = os.homedir();
    if (platform === "darwin") return path.join(home, "Library", "Caches", "dithrkit");
    if (platform === "win32") {
        return path.join(
            env.LOCALAPPDATA || path.join(home, "AppData", "Local"),
            "dithrkit",
            "Cache",
        );
    }
    return path.join(env.XDG_CACHE_HOME || path.join(home, ".cache"), "dithrkit");
}

/**
 * The sha512 digest in an SRI string such as "sha512-<base64>", or null.
 * Other algorithms in the string are ignored: only sha512 is accepted.
 * @param {unknown} integrity
 * @returns {Buffer | null}
 */
function sha512Digest(integrity) {
    if (typeof integrity !== "string") return null;
    for (const item of integrity.trim().split(/\s+/)) {
        const match = /^sha512-([A-Za-z0-9+/]+={0,2})(\?.*)?$/.exec(item);
        if (!match) continue;
        const digest = Buffer.from(match[1], "base64");
        if (digest.length === 64) return digest;
    }
    return null;
}

/** @param {Buffer} data */
function sha512(data) {
    return crypto.createHash("sha512").update(data).digest();
}

/**
 * The cache key for a package version from one registry: its files are
 * `<key>.tgz` and `<key>.json` (the registry's integrity, written after the
 * tarball was verified against it).
 * @param {string} pkg
 * @param {string} version
 * @param {string} registry
 */
function cacheKey(pkg, version, registry) {
    const safe = (text) => text.replace(/[^A-Za-z0-9.+-]+/g, "_");
    const origin = crypto.createHash("sha256").update(registry.replace(/\/+$/, "")).digest("hex");
    return `${safe(pkg.replace(/^@/, ""))}-${safe(version)}-${origin.slice(0, 16)}`;
}

/**
 * Why a cache folder or file must not be used, or null. On POSIX it must be
 * a plain folder or file (no link) of this user that group and others cannot
 * write; Windows checks the link part only.
 * @param {string} target
 * @param {"folder" | "file"} kind
 * @returns {string | null}
 */
function untrustedReason(target, kind) {
    let stat;
    try {
        stat = fs.lstatSync(target);
    } catch (error) {
        return error.code === "ENOENT" ? "missing" : error.message;
    }
    if (stat.isSymbolicLink()) return `${target} is a symbolic link`;
    if (kind === "folder" ? !stat.isDirectory() : !stat.isFile()) {
        return `${target} is not a ${kind}`;
    }
    if (process.platform !== "win32") {
        if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
            return `${target} is owned by another user`;
        }
        if ((stat.mode & 0o022) !== 0) return `${target} can be written by other users`;
    }
    return null;
}

/**
 * Open the cache folder for use: create it if need be, then check it. Returns
 * the reason it cannot be trusted, or null when it can.
 * @param {string} cacheDir
 * @returns {string | null}
 */
function checkCacheDir(cacheDir) {
    try {
        prepareCacheDir(cacheDir);
    } catch (error) {
        return `${cacheDir} cannot be created (${error.message})`;
    }
    return untrustedReason(cacheDir, "folder");
}

/**
 * A verified tarball from the cache, or null. It must match the integrity
 * stored beside it when it was downloaded; a file that does not is removed.
 * @param {string} cacheDir
 * @param {string} key
 * @returns {Buffer | null}
 */
function readCache(cacheDir, key) {
    const tgzFile = path.join(cacheDir, `${key}.tgz`);
    const jsonFile = path.join(cacheDir, `${key}.json`);
    if (untrustedReason(jsonFile, "file") !== null || untrustedReason(tgzFile, "file") !== null) {
        return null;
    }
    try {
        const digest = sha512Digest(JSON.parse(fs.readFileSync(jsonFile, "utf-8")).integrity);
        const tgz = fs.readFileSync(tgzFile);
        if (digest && crypto.timingSafeEqual(sha512(tgz), digest)) return tgz;
    } catch {
        // Unreadable or damaged: download again
    }
    for (const file of [tgzFile, jsonFile]) {
        if (untrustedReason(file, "file") === null) fs.rmSync(file, { force: true });
    }
    return null;
}

/**
 * Refuse an address that anyone on the way could answer for: only https is
 * used, or http to this machine, as for a registry proxy that runs on it. The
 * integrity hash is no help there, since the same registry gives it.
 * @param {string} address
 * @throws {Error}
 */
function checkAddress(address) {
    let url;
    try {
        url = new URL(address);
    } catch {
        throw new Error(`not an address: ${address}`);
    }
    if (url.protocol === "https:") return;
    if (url.protocol !== "http:") throw new Error(`not an http(s) address: ${address}`);
    const host = url.hostname;
    if (host === "localhost" || host === "[::1]" || /^127(\.\d+){3}$/.test(host)) return;
    throw new Error(`${address} is plain http, which others can change on the way: use https`);
}

/**
 * Fetch a URL with a limit on its size. The request has a time limit to
 * its headers and another to each stall in the body. Redirects are followed
 * here, at most 5, never from https to http. Each address must pass checkAddress.
 * @param {string} url
 * @param {number} limit
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<Buffer>}
 */
async function download(url, limit, fetchImpl) {
    let current = url;
    for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
        checkAddress(current);
        const controller = new AbortController();
        let timer = setTimeout(() => controller.abort(new Error("timed out")), STALL_TIMEOUT_MS);
        try {
            const response = await fetchImpl(current, {
                signal: controller.signal,
                redirect: "manual",
            });
            if (
                response.status >= 300 &&
                response.status < 400 &&
                response.headers.get("location")
            ) {
                const next = new URL(response.headers.get("location"), current);
                await response.body?.cancel();
                if (new URL(current).protocol === "https:" && next.protocol !== "https:") {
                    throw new Error(`${current} redirects from https to ${next.protocol}`);
                }
                current = next.href;
                continue;
            }
            if (!response.ok) throw new Error(`${current} answered ${response.status}`);
            const length = Number(response.headers.get("content-length"));
            if (length > limit) throw new Error(`${current} is larger than ${limit} bytes`);
            const chunks = [];
            let total = 0;
            for await (const chunk of response.body) {
                clearTimeout(timer);
                timer = setTimeout(() => controller.abort(new Error("stalled")), STALL_TIMEOUT_MS);
                total += chunk.length;
                if (total > limit) throw new Error(`${current} is larger than ${limit} bytes`);
                chunks.push(chunk);
            }
            return Buffer.concat(chunks);
        } finally {
            clearTimeout(timer);
        }
    }
    throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times`);
}

/**
 * What to do when a package cannot be downloaded: install it in the project or,
 * when that isn't trusted and so isn't looked in, beside a dithrkit installed
 * globally. Another system's package needs --force, or npm refuses it as the
 * wrong platform.
 * @param {string} pkg
 * @param {string} version
 * @param {boolean} thisSystem
 * @param {boolean} trusted
 */
function installHint(pkg, version, thisSystem, trusted) {
    const id = `${pkg}@${version}`;
    if (!trusted) {
        const force = thisSystem ? "" : "--force ";
        return `Install it beside dithrkit, then export again: npm install --global ${force}${id}`;
    }
    const force = thisSystem ? "" : "--no-save --force ";
    return `Install it, then export again: npm install ${force}${id}`;
}

/**
 * The runtime package's tarball, verified, from the cache or the registry.
 *
 * @param {string} pkg
 * @param {string} version
 * @param {{
 *   registry: string,
 *   cacheDir: string,
 *   fetchImpl: typeof fetch,
 *   hint: string,
 *   log: (line: string) => void,
 * }} options
 * @returns {Promise<{ tgz: Buffer, source: "cache" | "download" }>}
 */
async function fetchTarball(pkg, version, { registry, cacheDir, fetchImpl, hint, log }) {
    // Before the cache, which may hold what such a registry once gave
    try {
        checkAddress(registry);
    } catch (error) {
        throw new Error(offlineMessage(pkg, version, registry, error, hint));
    }
    const key = cacheKey(pkg, version, registry);
    const problem = checkCacheDir(cacheDir);
    if (problem === null) {
        // Published versions never change: a cached copy that still matches
        // the integrity the registry gave needs no request at all
        const cached = readCache(cacheDir, key);
        if (cached) return { tgz: cached, source: "cache" };
    } else {
        log(`Not using the cache folder: ${problem}. Downloading without caching.`);
    }

    const base = registry.replace(/\/+$/, "");
    const metaUrl = `${base}/${pkg.replace("/", "%2f")}/${encodeURIComponent(version)}`;
    let meta;
    try {
        const body = await download(metaUrl, MAX_METADATA, fetchImpl);
        meta = JSON.parse(body.toString("utf-8"));
    } catch (error) {
        throw new Error(offlineMessage(pkg, version, registry, error, hint));
    }
    const digest = sha512Digest(meta?.dist?.integrity);
    if (!digest) {
        throw new Error(
            `The registry gave no sha512 integrity for ${pkg}@${version}, so it was not ` +
                `downloaded. ${hint}`,
        );
    }
    if (typeof meta.dist.tarball !== "string") {
        throw new Error(`The registry named no tarball for ${pkg}@${version}.`);
    }
    let tgz;
    try {
        tgz = await download(meta.dist.tarball, MAX_DOWNLOAD, fetchImpl);
    } catch (error) {
        throw new Error(offlineMessage(pkg, version, registry, error, hint));
    }
    if (!crypto.timingSafeEqual(sha512(tgz), digest)) {
        throw new Error(
            `${pkg}@${version} failed its integrity check (the download does not match the ` +
                "registry's sha512), so it was not used.",
        );
    }
    if (problem === null) {
        try {
            writeFileSafe(path.join(cacheDir, `${key}.tgz`), tgz, { mode: 0o600 });
            const record = { pkg, version, registry, integrity: meta.dist.integrity };
            writeFileSafe(path.join(cacheDir, `${key}.json`), `${JSON.stringify(record)}\n`, {
                mode: 0o600,
            });
        } catch {
            // A cache that cannot be written only costs the next download
        }
    }
    return { tgz, source: "download" };
}

/**
 * @param {string} pkg
 * @param {string} version
 * @param {string} registry
 * @param {Error} error
 * @param {string} hint
 */
function offlineMessage(pkg, version, registry, error, hint) {
    const reason = error?.cause?.message ?? error?.message ?? String(error);
    return `Could not download ${pkg}@${version} from ${registry} (${reason}). ${hint}`;
}

/**
 * Find the installed runtime package for a target: its player file and its
 * version (read from the package.json two folders above the player).
 * @param {string} pkg
 * @param {((id: string) => string)[]} loaders  Tried in order
 * @param {string} wantVersion
 * @returns {{ file: string, version: string | null } | null}
 */
function installedBinary(pkg, loaders, wantVersion) {
    for (const loader of loaders) {
        try {
            const file = loader(pkg);
            if (typeof file !== "string" || !fs.existsSync(file)) continue;
            let version = null;
            try {
                const manifest = path.join(path.dirname(path.dirname(file)), "package.json");
                version = JSON.parse(fs.readFileSync(manifest, "utf-8")).version ?? null;
            } catch {
                // No readable package.json: its version cannot be known
            }
            // One that is the wrong version is passed over for the right one
            if (version === wantVersion) return { file, version };
        } catch {
            // Not installed here
        }
    }
    return null;
}

/**
 * The player binary for a target, from the installed package when it is the
 * SDK's version, else from the registry (or the cache).
 *
 * @param {{ key: string, pkg: string, binaryName: string }} target
 * @param {{
 *   version: string,
 *   registry?: string,
 *   cacheDir?: string,
 *   fetchImpl?: typeof fetch,
 *   load?: (id: string) => string,
 *   hostPackage?: string | undefined,
 *   trusted?: boolean,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<{ data: Buffer, source: "installed" | "cache" | "download", version: string }>}
 */
async function getRuntimeBinary(target, options) {
    const {
        version,
        registry = process.env.npm_config_registry || DEFAULT_REGISTRY,
        cacheDir = defaultCacheDir(),
        fetchImpl = globalThis.fetch,
        load,
        hostPackage = platformPackage(),
        trusted = startedFromProject(process.cwd()),
        log = (line) => console.log(line),
    } = options;

    // From the SDK's own install, then from the project's. Loading a package runs
    // its code, and its player goes into the export, so the project's is used only
    // when the project is trusted. The tests set
    // DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES so that what is installed on the
    // machine running them cannot change what they check: not for users.
    const loaders = load
        ? [load]
        : process.env.DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES
          ? []
          : [require, ...(trusted ? [createRequire(path.join(process.cwd(), "noop.js"))] : [])];
    const installed = installedBinary(target.pkg, loaders, version);
    if (installed) {
        return { data: fs.readFileSync(installed.file), source: "installed", version };
    }

    const { tgz, source } = await fetchTarball(target.pkg, version, {
        registry,
        cacheDir,
        fetchImpl,
        hint: installHint(target.pkg, version, hostPackage === target.pkg, trusted),
        log,
    });
    const wanted = `bin/${target.binaryName}`;
    let files;
    try {
        files = readPackageTgz(tgz, (name) => name === wanted);
    } catch (error) {
        throw new Error(`${target.pkg}@${version} is not a usable runtime: ${error.message}.`);
    }
    const binary = files.get(wanted);
    if (!binary) throw new Error(`${target.pkg}@${version} holds no ${wanted}.`);
    return { data: binary.data, source, version };
}

module.exports = {
    DEFAULT_REGISTRY,
    cacheKey,
    defaultCacheDir,
    getRuntimeBinary,
    resolveTargets,
    sha512Digest,
    targetTable,
};
