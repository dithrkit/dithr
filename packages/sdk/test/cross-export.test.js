"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const test = require("node:test");
const zlib = require("node:zlib");

const { readPackageTgz, writeTar, writeTarGz, writeZipDeflated } = require("../lib/archive.js");
const { readCartFile } = require("../lib/cart-reader.js");
const { writeDesktopArchive } = require("../lib/desktop-export.js");
const { noticesPath } = require("../lib/notices.js");
const {
    cacheKey,
    defaultCacheDir,
    getRuntimeBinary,
    resolveTargets,
    sha512Digest,
} = require("../lib/runtime-source.js");

const cli = path.resolve(__dirname, "..", "bin", "dithrkit.js");
const VERSION = require("../package.json").version;
const { platformPackage } = require("../lib/binary.js");

function tempDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dithr-cross-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

// --- Test-side archive builders and parsers (independent of lib/archive.js) ---

/** A tar entry written byte by byte, with a type and link target the library never writes. */
function rawTarEntry({ name, data = Buffer.alloc(0), type = "0", mode = 0o644, link = "" }) {
    const header = Buffer.alloc(512);
    header.write(name, 0, "utf-8");
    header.write(mode.toString(8).padStart(7, "0"), 100, "latin1");
    header.write("0000000", 108, "latin1");
    header.write("0000000", 116, "latin1");
    header.write(data.length.toString(8).padStart(11, "0"), 124, "latin1");
    header.write("00000000000", 136, "latin1");
    header.fill(0x20, 148, 156);
    header.write(type, 156, "latin1");
    header.write(link, 157, "utf-8");
    header.write("ustar\0" + "00", 257, "latin1");
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "latin1");
    const pad = (512 - (data.length % 512)) % 512;
    return Buffer.concat([header, data, Buffer.alloc(pad)]);
}

function rawTgz(entries) {
    return zlib.gzipSync(Buffer.concat([...entries.map(rawTarEntry), Buffer.alloc(1024)]));
}

/** What the real runtime package holds. */
function packageTgz(binaryName, content, extra = []) {
    return rawTgz([
        { name: "package/package.json", data: Buffer.from("{}") },
        { name: `package/bin/${binaryName}`, data: Buffer.from(content), mode: 0o755 },
        { name: "package/index.js", data: Buffer.from("module.exports = 1;") },
        ...extra,
    ]);
}

function parseTar(tar) {
    const entries = [];
    let pos = 0;
    while (pos + 512 <= tar.length && tar[pos] !== 0) {
        const header = tar.subarray(pos, pos + 512);
        const field = (start, len) =>
            header.toString("latin1", start, start + len).replace(/\0.*$/s, "");
        const size = parseInt(field(124, 12), 8);
        const prefix = field(345, 155);
        entries.push({
            name: (prefix ? `${prefix}/` : "") + field(0, 100),
            mode: parseInt(field(100, 8), 8),
            type: field(156, 1),
            data: tar.subarray(pos + 512, pos + 512 + size),
        });
        pos += 512 + Math.ceil(size / 512) * 512;
    }
    return entries;
}

function parseZip(zip) {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const count = zip.readUInt16LE(end + 10);
    let pos = zip.readUInt32LE(end + 16);
    const entries = [];
    for (let i = 0; i < count; i++) {
        assert.equal(zip.readUInt32LE(pos), 0x02014b50);
        const method = zip.readUInt16LE(pos + 10);
        const crc = zip.readUInt32LE(pos + 16);
        const csize = zip.readUInt32LE(pos + 20);
        const nameLen = zip.readUInt16LE(pos + 28);
        const attrs = zip.readUInt32LE(pos + 38);
        const local = zip.readUInt32LE(pos + 42);
        const name = zip.toString("utf-8", pos + 46, pos + 46 + nameLen);
        const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        const packed = zip.subarray(start, start + csize);
        const data = method === 8 ? zlib.inflateRawSync(packed) : packed;
        assert.equal(zlib.crc32(data), crc, `crc of ${name}`);
        entries.push({ name, mode: (attrs >>> 16) & 0o7777, type: attrs >>> 28, method, data });
        pos += 46 + nameLen;
    }
    return entries;
}

// --- Archive units ---

test("readPackageTgz returns only the wanted files, with their modes", () => {
    const files = readPackageTgz(packageTgz("dithr", "ELF"), (name) => name === "bin/dithr");
    assert.deepEqual([...files.keys()], ["bin/dithr"]);
    assert.equal(files.get("bin/dithr").data.toString(), "ELF");
    assert.equal(files.get("bin/dithr").mode, 0o755);
});

test("readPackageTgz reads a pax path and a prefixed long name", () => {
    const longDir = "d".repeat(90);
    const paxBody = (() => {
        const record = " path=package/bin/dithr\n";
        let len = record.length + 2;
        if (String(len).length !== 2) len = record.length + String(len).length;
        return Buffer.from(`${len}${record}`);
    })();
    const tar = Buffer.concat([
        rawTarEntry({ name: "pax", type: "x", data: paxBody }),
        rawTarEntry({ name: "ignored", data: Buffer.from("PAX") }),
        rawTarEntry({ name: `package/${longDir}/x`, data: Buffer.from("n") }),
        Buffer.alloc(1024),
    ]);
    const files = readPackageTgz(zlib.gzipSync(tar), () => true);
    assert.equal(files.get("bin/dithr").data.toString(), "PAX");
    assert.equal(files.get(`${longDir}/x`).data.toString(), "n");
});

test("readPackageTgz refuses .., absolute, other-root, link and device entries", () => {
    const bad = [
        { name: "package/../evil" },
        { name: "package/bin/../../evil" },
        { name: "/etc/passwd" },
        { name: "C:/evil" },
        { name: "other/bin/dithr" },
        { name: "package" },
        { name: "package/back\\slash" },
        { name: "package/bin/dithr", type: "2", link: "/etc/passwd" },
        { name: "package/bin/dithr", type: "1", link: "package/x" },
        { name: "package/dev", type: "3" },
        { name: "package/fifo", type: "6" },
    ];
    for (const entry of bad) {
        assert.throws(
            () => readPackageTgz(rawTgz([entry]), () => true),
            /outside package|link|not a file/,
            JSON.stringify(entry),
        );
    }
});

test("readPackageTgz refuses a bad checksum, cut-short tar, oversize entry and bad gzip", () => {
    const tar = zlib.gunzipSync(packageTgz("dithr", "ELF"));
    const corrupt = Buffer.from(tar);
    corrupt[0] ^= 1;
    assert.throws(() => readPackageTgz(zlib.gzipSync(corrupt), () => true), /checksum/);
    assert.throws(
        () => readPackageTgz(zlib.gzipSync(tar.subarray(0, 600)), () => true),
        /cut short/,
    );
    assert.throws(
        () => readPackageTgz(packageTgz("dithr", "x".repeat(100)), () => true, { maxFile: 50 }),
        /too large/,
    );
    assert.throws(
        () =>
            readPackageTgz(packageTgz("dithr", "x".repeat(5000)), () => false, { maxTotal: 1024 }),
        /gzip/,
    );
    assert.throws(() => readPackageTgz(Buffer.from("nope"), () => true), /gzip/);
});

test("readPackageTgz refuses a folder entry with data, and ignores a GNU header's prefix bytes", () => {
    const folder = rawTarEntry({ name: "package/dir/", type: "5" });
    folder.write("00000000010", 124, "latin1"); // size 8, with a header hidden in its data
    let sum = 0;
    const header = folder.subarray(0, 512);
    header.fill(0x20, 148, 156);
    for (const byte of header) sum += byte;
    header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "latin1");
    const hidden = Buffer.concat([
        header,
        rawTarEntry({ name: "package/hidden", data: Buffer.from("h") }),
    ]);
    assert.throws(
        () =>
            readPackageTgz(zlib.gzipSync(Buffer.concat([hidden, Buffer.alloc(1024)])), () => true),
        /folder has data/,
    );

    // "ustar  \0" (GNU): bytes 345+ are not a prefix
    const gnu = rawTarEntry({ name: "package/bin/dithr", data: Buffer.from("G") });
    gnu.write("ustar  \0", 257, "latin1");
    gnu.write("junk", 345, "latin1");
    const gh = gnu.subarray(0, 512);
    gh.fill(0x20, 148, 156);
    let gsum = 0;
    for (const byte of gh) gsum += byte;
    gh.write(gsum.toString(8).padStart(6, "0") + "\0 ", 148, "latin1");
    const files = readPackageTgz(
        zlib.gzipSync(Buffer.concat([gnu, Buffer.alloc(1024)])),
        () => true,
    );
    assert.deepEqual([...files.keys()], ["bin/dithr"]);
});

test("writeTar output parses back with names, modes and folders", () => {
    const long = `${"a".repeat(60)}/${"b".repeat(60)}/file.txt`;
    const tar = writeTar([
        { name: "game/", mode: 0o755 },
        { name: "game/dithr", data: Buffer.from("bin"), mode: 0o755 },
        { name: long, data: Buffer.alloc(1000, 7), mode: 0o644 },
    ]);
    assert.equal(tar.length % 512, 0);
    const parsed = parseTar(tar);
    assert.deepEqual(
        parsed.map((e) => [e.name, e.type, e.mode, e.data.length]),
        [
            ["game/", "5", 0o755, 0],
            ["game/dithr", "0", 0o755, 3],
            [long, "0", 0o644, 1000],
        ],
    );
    assert.deepEqual(
        writeTarGz([{ name: "a", data: Buffer.from("x"), mode: 0o600 }]),
        writeTarGz([{ name: "a", data: Buffer.from("x"), mode: 0o600 }]),
    );
    assert.throws(() => writeTar([{ name: `${"x".repeat(300)}`, mode: 0o644 }]), /too long/);
});

test("writeTar is read by the system tar", { skip: process.platform === "win32" }, (t) => {
    const dir = tempDir(t);
    const file = path.join(dir, "a.tar.gz");
    fs.writeFileSync(
        file,
        writeTarGz([
            { name: "g/", mode: 0o755 },
            { name: "g/dithr", data: Buffer.from("bin"), mode: 0o755 },
        ]),
    );
    const result = spawnSync("tar", ["-tvzf", file], { encoding: "utf-8" });
    if (result.error) return t.skip("no tar");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /-rwxr-xr-x .*g\/dithr/);
});

test("writeZipDeflated output parses back with deflate, modes and a folder", () => {
    const big = Buffer.alloc(5000, 65);
    const entries = parseZip(
        writeZipDeflated([
            { name: "g/", mode: 0o755 },
            { name: "g/dithr.exe", data: big, mode: 0o755 },
            { name: "g/ü.dithr", data: Buffer.from("cart"), mode: 0o644 },
        ]),
    );
    assert.deepEqual(
        entries.map((e) => [e.name, e.mode, e.method]),
        [
            ["g/", 0o755, 0],
            ["g/dithr.exe", 0o755, 8],
            ["g/ü.dithr", 0o644, 8],
        ],
    );
    assert.deepEqual(entries[1].data, big);
});

// --- Targets, integrity digests, cache names ---

test("resolveTargets accepts the runtime keys and darwin aliases, and rejects others", () => {
    assert.deepEqual(
        resolveTargets(["win32-x64,linux-x64", "linux-arm64", "darwin"]).map((x) => x.key),
        ["win32-x64", "linux-x64", "linux-arm64", "darwin"],
    );
    assert.deepEqual(
        resolveTargets(["darwin-arm64", "darwin-x64", "darwin"]).map((x) => x.pkg),
        ["@dithrkit/darwin-arm64"],
    );
    const win = resolveTargets(["win32-x64"])[0];
    assert.deepEqual([win.binaryName, win.zip], ["dithr.exe", true]);
    assert.throws(() => resolveTargets(["freebsd-x64"]), /Unknown --target "freebsd-x64"/);
    assert.throws(() => resolveTargets(["linux-x64,"]), /Unknown --target ""/);
});

test("sha512Digest wants a well-formed sha512 SRI", () => {
    const digest = crypto.createHash("sha512").update("a").digest();
    assert.deepEqual(sha512Digest(`sha512-${digest.toString("base64")}`), digest);
    assert.deepEqual(sha512Digest(`sha1-abc sha512-${digest.toString("base64")}`), digest);
    assert.equal(sha512Digest("sha1-abc"), null);
    assert.equal(sha512Digest("sha512-AAAA"), null);
    assert.equal(sha512Digest(undefined), null);
});

test("defaultCacheDir follows each system's convention", () => {
    const home = os.homedir();
    assert.equal(defaultCacheDir({}, "darwin"), path.join(home, "Library", "Caches", "dithrkit"));
    assert.equal(defaultCacheDir({ XDG_CACHE_HOME: "/x" }, "linux"), path.join("/x", "dithrkit"));
    assert.equal(defaultCacheDir({}, "linux"), path.join(home, ".cache", "dithrkit"));
    assert.equal(
        defaultCacheDir({ LOCALAPPDATA: "C:\\L" }, "win32"),
        path.join("C:\\L", "dithrkit", "Cache"),
    );
    assert.equal(defaultCacheDir({ DITHRKIT_CACHE_DIR: "/c" }, "linux"), "/c");
});

// --- A fake registry ---

/**
 * @param {Record<string, { tgz: Buffer, integrity?: string | null }>} packages  keyed by "@scope/name"
 */
async function startRegistry(t, packages) {
    const requests = [];
    const server = http.createServer((req, res) => {
        requests.push(req.url);
        const meta = /^\/(@[^/]+)%2f([^/]+)\/([^/]+)$/.exec(req.url);
        const tarball = /^\/tarballs\/(.+)\.tgz$/.exec(req.url);
        if (meta) {
            const entry = packages[`${meta[1]}/${meta[2]}`];
            if (!entry) return res.writeHead(404).end();
            const dist = {
                tarball: `http://127.0.0.1:${server.address().port}/tarballs/${meta[2]}.tgz`,
            };
            if (entry.integrity !== null) {
                dist.integrity =
                    entry.integrity ??
                    `sha512-${crypto.createHash("sha512").update(entry.tgz).digest("base64")}`;
            }
            res.writeHead(200, { "content-type": "application/json" }).end(
                JSON.stringify({ dist }),
            );
        } else if (tarball) {
            const entry = packages[`@dithrkit/${tarball[1]}`];
            if (!entry) return res.writeHead(404).end();
            res.writeHead(200).end(entry.tgz);
        } else res.writeHead(404).end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return { url: `http://127.0.0.1:${server.address().port}`, requests };
}

const noInstall = () => {
    throw new Error("not installed");
};

test("getRuntimeBinary downloads, verifies and caches, then reuses the cache", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const { url, requests } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "LINUX-BIN") },
    });
    const target = resolveTargets(["linux-x64"])[0];
    const options = { version: "1.2.3", registry: `${url}/`, cacheDir, load: noInstall };

    const first = await getRuntimeBinary(target, options);
    assert.equal(first.source, "download");
    assert.equal(first.data.toString(), "LINUX-BIN");
    assert.deepEqual(requests, ["/@dithrkit%2flinux-x64/1.2.3", "/tarballs/linux-x64.tgz"]);
    assert.deepEqual(
        fs.readdirSync(cacheDir).map((name) => name.replace(/-[0-9a-f]{16}/, "-REG")),
        ["dithrkit_linux-x64-1.2.3-REG.json", "dithrkit_linux-x64-1.2.3-REG.tgz"],
    );

    const second = await getRuntimeBinary(target, options);
    assert.equal(second.source, "cache");
    assert.equal(second.data.toString(), "LINUX-BIN");
    assert.equal(requests.length, 2, "no request on a cache hit");
});

test("getRuntimeBinary re-downloads when the cached file is corrupt", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const { url, requests } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "GOOD") },
    });
    const target = resolveTargets(["linux-x64"])[0];
    const options = { version: "1.2.3", registry: url, cacheDir, load: noInstall };
    await getRuntimeBinary(target, options);
    const file = path.join(
        cacheDir,
        fs.readdirSync(cacheDir).find((n) => n.endsWith(".tgz")),
    );
    fs.writeFileSync(file, packageTgz("dithr", "EVIL"));

    const again = await getRuntimeBinary(target, options);
    assert.equal(again.source, "download");
    assert.equal(again.data.toString(), "GOOD");
    assert.equal(requests.length, 4);
    assert.equal((await getRuntimeBinary(target, options)).source, "cache");
});

test("getRuntimeBinary ignores a planted cache file, however it is named", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const { url, requests } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "GOOD") },
    });
    const target = resolveTargets(["linux-x64"])[0];
    const options = { version: "1.2.3", registry: url, cacheDir, load: noInstall };
    await getRuntimeBinary(target, options);
    const key = fs.readdirSync(cacheDir)[0].replace(/\.(json|tgz)$/, "");
    for (const name of fs.readdirSync(cacheDir)) fs.rmSync(path.join(cacheDir, name));

    // Evil bytes under the old scheme's name, and under the real key with no record
    const evil = packageTgz("dithr", "EVIL");
    const hex = crypto.createHash("sha512").update(evil).digest("hex");
    fs.writeFileSync(path.join(cacheDir, `dithrkit_linux-x64-1.2.3-${hex}.tgz`), evil);
    fs.writeFileSync(path.join(cacheDir, `${key}.tgz`), evil);
    let got = await getRuntimeBinary(target, options);
    assert.equal(got.data.toString(), "GOOD");

    // A record whose integrity is the registry's, beside bytes that are not
    fs.writeFileSync(path.join(cacheDir, `${key}.tgz`), evil);
    got = await getRuntimeBinary(target, options);
    assert.equal(got.data.toString(), "GOOD");
    assert.equal(requests.length, 6);
});

test("getRuntimeBinary does not share a cache between registries", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const one = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "ONE") },
    });
    const two = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "TWO") },
    });
    const target = resolveTargets(["linux-x64"])[0];
    const base = { version: "1.2.3", cacheDir, load: noInstall };
    assert.equal(
        (await getRuntimeBinary(target, { ...base, registry: one.url })).data.toString(),
        "ONE",
    );
    assert.equal(
        (await getRuntimeBinary(target, { ...base, registry: two.url })).data.toString(),
        "TWO",
    );
    assert.equal((await getRuntimeBinary(target, { ...base, registry: one.url })).source, "cache");
});

test(
    "getRuntimeBinary will not use or write a group-writable or linked cache",
    {
        skip: process.platform === "win32",
    },
    async (t) => {
        const root = tempDir(t);
        const { url } = await startRegistry(t, {
            "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "GOOD") },
        });
        const target = resolveTargets(["linux-x64"])[0];
        const run = async (cacheDir) => {
            const notes = [];
            const got = await getRuntimeBinary(target, {
                version: "1.2.3",
                registry: url,
                cacheDir,
                load: noInstall,
                log: (line) => notes.push(line),
            });
            assert.equal(got.source, "download");
            assert.equal(got.data.toString(), "GOOD");
            assert.equal(notes.length, 1, notes.join("\n"));
            assert.match(notes[0], /Not using the cache folder: .*Downloading without caching/);
        };

        const open = path.join(root, "open");
        fs.mkdirSync(open);
        fs.chmodSync(open, 0o775);
        await run(open);
        assert.deepEqual(fs.readdirSync(open), []);

        const real = path.join(root, "real");
        fs.mkdirSync(real, { mode: 0o700 });
        const link = path.join(root, "link");
        fs.symlinkSync(real, link);
        await run(link);
        assert.deepEqual(fs.readdirSync(real), []);

        // A cache file that is a link or is group-writable is not read
        const cacheDir = path.join(root, "ok");
        const options = { version: "1.2.3", registry: url, cacheDir, load: noInstall };
        await getRuntimeBinary(target, options);
        const tgz = path.join(
            cacheDir,
            fs.readdirSync(cacheDir).find((n) => n.endsWith(".tgz")),
        );
        fs.chmodSync(tgz, 0o666);
        assert.equal((await getRuntimeBinary(target, options)).source, "download");
        fs.rmSync(tgz);
        const decoy = path.join(root, "decoy.tgz");
        fs.writeFileSync(decoy, packageTgz("dithr", "EVIL"));
        fs.symlinkSync(decoy, tgz);
        assert.equal((await getRuntimeBinary(target, options)).data.toString(), "GOOD");

        // A folder where a cache file belongs is no reason to fail
        fs.rmSync(tgz);
        fs.mkdirSync(tgz);
        assert.equal((await getRuntimeBinary(target, options)).data.toString(), "GOOD");
    },
);

test("getRuntimeBinary refuses an integrity mismatch and writes no cache", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const wrong = `sha512-${crypto.createHash("sha512").update("other").digest("base64")}`;
    const { url } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "X"), integrity: wrong },
    });
    const target = resolveTargets(["linux-x64"])[0];
    await assert.rejects(
        getRuntimeBinary(target, { version: "1.2.3", registry: url, cacheDir, load: noInstall }),
        /@dithrkit\/linux-x64@1\.2\.3 failed its integrity check/,
    );
    assert.equal(fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir).length : 0, 0);
});

test("getRuntimeBinary refuses metadata with no usable sha512 integrity", async (t) => {
    for (const integrity of [null, "sha1-abcdef", "sha512-short"]) {
        const cacheDir = path.join(tempDir(t), "cache");
        const { url, requests } = await startRegistry(t, {
            "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "X"), integrity },
        });
        const target = resolveTargets(["linux-x64"])[0];
        await assert.rejects(
            getRuntimeBinary(target, {
                version: "1.2.3",
                registry: url,
                cacheDir,
                load: noInstall,
                hostPackage: "@dithrkit/darwin-arm64",
            }),
            /no sha512 integrity.*npm install --global --force @dithrkit\/linux-x64@1\.2\.3/,
        );
        assert.equal(requests.length, 1, "the tarball is not even fetched");
    }
});

test("getRuntimeBinary refuses a verified tarball with a hostile entry", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const hostile = [
        [{ name: "package/../../evil" }],
        [{ name: "/abs/evil" }],
        [{ name: "package/bin/dithr", type: "2", link: "/etc/passwd" }],
    ];
    for (const entries of hostile) {
        const { url } = await startRegistry(t, { "@dithrkit/linux-x64": { tgz: rawTgz(entries) } });
        const target = resolveTargets(["linux-x64"])[0];
        await assert.rejects(
            getRuntimeBinary(target, {
                version: "1.2.3",
                registry: url,
                cacheDir,
                load: noInstall,
            }),
            /not a usable runtime/,
        );
    }
});

/** A registry address nothing listens on: a port that was just freed. */
async function deadRegistry() {
    const server = http.createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    await new Promise((resolve) => server.close(resolve));
    return url;
}

test("getRuntimeBinary says what to install when the registry cannot be reached", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const target = resolveTargets(["darwin"])[0];
    const base = { version: "1.2.3", cacheDir, load: noInstall };
    await assert.rejects(
        getRuntimeBinary(target, {
            ...base,
            registry: await deadRegistry(),
            hostPackage: "@dithrkit/linux-x64",
        }),
        /Could not download @dithrkit\/darwin-arm64@1\.2\.3 .*npm install --global --force @dithrkit\/darwin-arm64@1\.2\.3$/,
    );
    // For this system the plain command works
    await assert.rejects(
        getRuntimeBinary(target, {
            ...base,
            registry: await deadRegistry(),
            hostPackage: "@dithrkit/darwin-arm64",
        }),
        /export again: npm install --global @dithrkit\/darwin-arm64@1\.2\.3$/,
    );
    // A project that is trusted is looked in, so it can be installed there
    await assert.rejects(
        getRuntimeBinary(target, {
            ...base,
            registry: await deadRegistry(),
            hostPackage: "@dithrkit/linux-x64",
            trusted: true,
        }),
        /export again: npm install --no-save --force @dithrkit\/darwin-arm64@1\.2\.3$/,
    );
    const { url } = await startRegistry(t, {});
    await assert.rejects(
        getRuntimeBinary(target, { ...base, registry: url }),
        /answered 404.*npm install/,
    );
});

test("getRuntimeBinary follows redirects, but not from https to http or without end", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const target = resolveTargets(["linux-x64"])[0];
    const tgz = packageTgz("dithr", "GOOD");
    const integrity = `sha512-${crypto.createHash("sha512").update(tgz).digest("base64")}`;
    const respond = (location, body, status = location ? 302 : 200) =>
        new Response(body ?? null, { status, headers: location ? { location } : {} });
    const options = (fetchImpl) => ({
        version: "1.2.3",
        registry: "https://r.example",
        cacheDir: path.join(cacheDir, String(Math.random())),
        load: noInstall,
        fetchImpl,
    });

    // https to https, two hops: fine
    const seen = [];
    const ok = async (url, init) => {
        assert.equal(init.redirect, "manual");
        seen.push(url);
        const { pathname } = new URL(url);
        if (pathname.startsWith("/@dithrkit")) {
            return respond(
                null,
                JSON.stringify({ dist: { tarball: "https://r.example/t.tgz", integrity } }),
            );
        }
        if (pathname === "/t.tgz") return respond("/b.tgz");
        if (pathname === "/b.tgz") return respond("https://cdn.example/c.tgz");
        return respond(null, tgz);
    };
    assert.equal((await getRuntimeBinary(target, options(ok))).data.toString(), "GOOD");
    assert.equal(seen.at(-1), "https://cdn.example/c.tgz");

    const downgrade = async (url) =>
        new URL(url).pathname.startsWith("/@dithrkit")
            ? respond(
                  null,
                  JSON.stringify({ dist: { tarball: "https://r.example/t.tgz", integrity } }),
              )
            : respond("http://evil.example/t.tgz");
    await assert.rejects(getRuntimeBinary(target, options(downgrade)), /https to http:/);

    const loop = async (url) =>
        new URL(url).pathname.startsWith("/@dithrkit")
            ? respond(
                  null,
                  JSON.stringify({ dist: { tarball: "https://r.example/t.tgz", integrity } }),
              )
            : respond("/t.tgz");
    await assert.rejects(getRuntimeBinary(target, options(loop)), /redirects more than 5 times/);
});

test("getRuntimeBinary uses plain http to this machine only", async (t) => {
    const cacheDir = path.join(tempDir(t), "cache");
    const target = resolveTargets(["linux-x64"])[0];
    const tgz = packageTgz("dithr", "GOOD");
    const integrity = `sha512-${crypto.createHash("sha512").update(tgz).digest("base64")}`;
    let seen = [];
    /** A registry that names `tarball`, and gives it, or a redirect to `next`. */
    const serve = (tarball, next) => async (url) => {
        seen.push(url);
        if (url.includes("/@dithrkit")) {
            return new Response(JSON.stringify({ dist: { tarball, integrity } }));
        }
        if (url === tarball && next) {
            return new Response(null, { status: 302, headers: { location: next } });
        }
        return new Response(tgz);
    };
    const options = (registry, fetchImpl) => ({
        version: "1.2.3",
        registry,
        cacheDir,
        load: noInstall,
        fetchImpl,
    });

    for (const host of ["localhost:4873", "127.0.0.1:4873", "127.8.0.1", "[::1]:4873"]) {
        const got = await getRuntimeBinary(
            target,
            options(`http://${host}`, serve(`http://${host}/t.tgz`)),
        );
        assert.equal(got.data.toString(), "GOOD", host);
    }

    // Another machine, however its name begins: nothing is asked of it
    seen = [];
    const http = serve("http://r.example/t.tgz");
    for (const host of ["r.example", "192.168.1.5", "localhost.r.example", "127.0.0.1.r.example"]) {
        await assert.rejects(
            getRuntimeBinary(target, options(`http://${host}`, http)),
            /plain http.*use https\).*npm install/,
            host,
        );
    }
    await assert.rejects(getRuntimeBinary(target, options("ftp://r.example", http)), /http\(s\)/);
    await assert.rejects(getRuntimeBinary(target, options("r.example", http)), /not an address/);
    assert.deepEqual(seen, []);

    // Nor is what an earlier SDK kept from it used
    const good = cacheKey(target.pkg, "1.2.3", "http://127.0.0.1:4873");
    const kept = cacheKey(target.pkg, "1.2.3", "http://r.example");
    for (const ext of ["tgz", "json"]) {
        fs.copyFileSync(
            path.join(cacheDir, `${good}.${ext}`),
            path.join(cacheDir, `${kept}.${ext}`),
        );
    }
    await assert.rejects(getRuntimeBinary(target, options("http://r.example", http)), /plain http/);

    // A good registry may not send the download there either
    await assert.rejects(
        getRuntimeBinary(target, options("https://r.example", serve("http://r.example/t.tgz"))),
        /plain http/,
    );
    const local = "http://127.0.0.1:4874";
    await assert.rejects(
        getRuntimeBinary(target, options(local, serve(`${local}/t.tgz`, "http://r.example/t.tgz"))),
        /plain http/,
    );
    assert.ok(!seen.includes("http://r.example/t.tgz"));
});

test("getRuntimeBinary uses an installed package of the SDK's version, not another", async (t) => {
    const dir = tempDir(t);
    fs.mkdirSync(path.join(dir, "pkg", "bin"), { recursive: true });
    const binary = path.join(dir, "pkg", "bin", "dithr.exe");
    fs.writeFileSync(binary, "INSTALLED");
    const manifest = path.join(dir, "pkg", "package.json");
    fs.writeFileSync(manifest, '{"version":"1.2.3"}');
    const { url, requests } = await startRegistry(t, {
        "@dithrkit/win32-x64": { tgz: packageTgz("dithr.exe", "DOWNLOADED") },
    });
    const target = resolveTargets(["win32-x64"])[0];
    const options = {
        version: "1.2.3",
        registry: url,
        cacheDir: path.join(dir, "cache"),
        load: (pkg) => {
            assert.equal(pkg, "@dithrkit/win32-x64");
            return binary;
        },
    };
    const got = await getRuntimeBinary(target, options);
    assert.deepEqual(
        [got.source, got.version, got.data.toString()],
        ["installed", "1.2.3", "INSTALLED"],
    );
    assert.equal(requests.length, 0);

    // Another version, or none that can be read: the right one is downloaded
    fs.writeFileSync(manifest, '{"version":"0.0.1"}');
    let other = await getRuntimeBinary(target, options);
    assert.deepEqual(
        [other.source, other.version, other.data.toString()],
        ["download", "1.2.3", "DOWNLOADED"],
    );
    fs.rmSync(manifest);
    other = await getRuntimeBinary(target, options);
    assert.equal(other.data.toString(), "DOWNLOADED");
});

test("cacheKey keys on package, version and registry", () => {
    const key = cacheKey("@dithrkit/linux-x64", "0.11.0", "https://registry.npmjs.org/");
    assert.match(key, /^dithrkit_linux-x64-0\.11\.0-[0-9a-f]{16}$/);
    assert.equal(key, cacheKey("@dithrkit/linux-x64", "0.11.0", "https://registry.npmjs.org"));
    assert.notEqual(key, cacheKey("@dithrkit/linux-x64", "0.11.0", "https://mirror.example"));
    assert.notEqual(key, cacheKey("@dithrkit/linux-x64", "0.11.1", "https://registry.npmjs.org"));
});

test("defaultCacheDir refuses a relative DITHRKIT_CACHE_DIR", () => {
    assert.throws(() => defaultCacheDir({ DITHRKIT_CACHE_DIR: "rel/cache" }, "linux"), /absolute/);
});

// --- The archive written for a target ---

function makeProject(root) {
    const cartDir = path.join(root, "project");
    fs.mkdirSync(cartDir, { recursive: true });
    fs.writeFileSync(path.join(cartDir, "cart.json"), '{"title":"Desk Top","code":"main.js"}\n');
    fs.writeFileSync(path.join(cartDir, "main.js"), "// game\n");
    return cartDir;
}

test("writeDesktopArchive writes a tar.gz for Linux with the player at 0755", (t) => {
    const root = tempDir(t);
    const cartDir = makeProject(root);
    const out = path.join(cartDir, "build", "desktop");
    const [target] = resolveTargets(["linux-arm64"]);
    const written = writeDesktopArchive(cartDir, out, target, Buffer.from("ELF"), {
        title: "Desk Top",
    });
    assert.equal(written.file, path.join(out, "desk-top-linux-arm64.tar.gz"));
    assert.deepEqual(fs.readdirSync(out), ["desk-top-linux-arm64.tar.gz"]);

    const entries = parseTar(zlib.gunzipSync(fs.readFileSync(written.file)));
    assert.deepEqual(
        entries.map((e) => [e.name, e.mode]),
        [
            ["desk-top-linux-arm64/", 0o755],
            ["desk-top-linux-arm64/dithr", 0o755],
            ["desk-top-linux-arm64/desk-top.dithr", 0o644],
            ["desk-top-linux-arm64/NOTICES.txt", 0o644],
        ],
    );
    assert.equal(entries[1].data.toString(), "ELF");
    assert.deepEqual(entries[3].data, fs.readFileSync(noticesPath));
    const cart = readCartFile(entries[2].data).map((e) => e.name);
    assert.deepEqual(cart, ["cart.json", "main.js"]);
});

test("writeDesktopArchive writes a zip for Windows, without the source", (t) => {
    const root = tempDir(t);
    const cartDir = makeProject(root);
    fs.mkdirSync(path.join(cartDir, "src"));
    fs.writeFileSync(path.join(cartDir, "src", "main.ts"), "// source\n");
    const out = path.join(root, "out");
    const [target] = resolveTargets(["win32-x64"]);
    const plain = writeDesktopArchive(cartDir, out, target, Buffer.from("MZ"), {
        title: "Desk Top",
    });
    assert.equal(path.basename(plain.file), "desk-top-win32-x64.zip");
    const entries = parseZip(fs.readFileSync(plain.file));
    assert.deepEqual(
        entries.map((e) => e.name),
        [
            "desk-top-win32-x64/",
            "desk-top-win32-x64/dithr.exe",
            "desk-top-win32-x64/desk-top.dithr",
            "desk-top-win32-x64/NOTICES.txt",
        ],
    );
    assert.equal(entries[1].data.toString(), "MZ");
    const cart = readCartFile(entries[2].data);
    assert.ok(!cart.some((e) => e.name === "src/main.ts"));
    assert.equal(JSON.parse(cart[0].data.toString()).sealed, true);
});

test(
    "writeDesktopArchive refuses an output folder that is a link out of the project",
    {
        skip: process.platform === "win32",
    },
    (t) => {
        const root = tempDir(t);
        const cartDir = makeProject(root);
        const elsewhere = path.join(root, "elsewhere");
        fs.mkdirSync(elsewhere);
        fs.mkdirSync(path.join(cartDir, "build"));
        fs.symlinkSync(elsewhere, path.join(cartDir, "build", "desktop"));
        const [target] = resolveTargets(["linux-x64"]);
        assert.throws(
            () =>
                writeDesktopArchive(
                    cartDir,
                    path.join(cartDir, "build", "desktop"),
                    target,
                    Buffer.from("x"),
                    {
                        title: "Desk Top",
                    },
                ),
            /symbolic link/,
        );
        assert.deepEqual(fs.readdirSync(elsewhere), []);
    },
);

// --- The CLI, against the fake registry ---

function runCli(dir, env, ...args) {
    return runCliAt(cli, dir, env, ...args);
}

/** @param {string} script  The path to start the command by */
function runCliAt(script, dir, env, ...args) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [script, "export", ...args], {
            cwd: dir,
            env: { ...process.env, ...env },
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (chunk) => (stdout += chunk));
        child.stderr.on("data", (chunk) => (stderr += chunk));
        child.on("close", (status) => resolve({ status, stdout, stderr }));
    });
}

function makeCliCart(t) {
    const dir = tempDir(t);
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "cart.json"), '{"title":"Space Game","code":"dist/main.js"}\n');
    fs.writeFileSync(path.join(dir, "src", "main.ts"), "(globalThis as any).x = 1;\n");
    fs.writeFileSync(path.join(dir, "package.json"), "{}\n");
    return dir;
}

test("export --desktop --target writes one archive per target", async (t) => {
    const dir = makeCliCart(t);
    const cacheDir = path.join(tempDir(t), "cache");
    const { url, requests } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "LINUX") },
        "@dithrkit/win32-x64": { tgz: packageTgz("dithr.exe", "WIN") },
        "@dithrkit/darwin-arm64": { tgz: packageTgz("dithr", "MAC") },
    });
    const env = {
        npm_config_registry: url,
        DITHRKIT_CACHE_DIR: cacheDir,
        DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES: "1",
    };
    const result = await runCli(
        dir,
        env,
        "--desktop",
        "--target",
        "linux-x64,win32-x64",
        "--target",
        "darwin-x64",
        "--target",
        "darwin",
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Runtime for linux-x64: @dithrkit\/linux-x64@\S+ \(downloaded\)/);
    const out = path.join(dir, "build", "desktop");
    assert.deepEqual(fs.readdirSync(out).sort(), [
        "space-game-darwin.tar.gz",
        "space-game-linux-x64.tar.gz",
        "space-game-win32-x64.zip",
    ]);
    assert.ok(requests.every((r) => r.includes(`/${VERSION}`) || r.startsWith("/tarballs/")));
    assert.equal(requests.length, 6, "two requests per distinct package");

    const linux = parseTar(
        zlib.gunzipSync(fs.readFileSync(path.join(out, "space-game-linux-x64.tar.gz"))),
    );
    assert.equal(linux[1].name, "space-game-linux-x64/dithr");
    assert.equal(linux[1].mode, 0o755);
    assert.equal(linux[1].data.toString(), "LINUX");
    const win = parseZip(fs.readFileSync(path.join(out, "space-game-win32-x64.zip")));
    assert.equal(win[1].name, "space-game-win32-x64/dithr.exe");
    assert.equal(win[1].data.toString(), "WIN");
    const cart = readCartFile(linux[2].data);
    assert.deepEqual(cart.map((e) => e.name).slice(0, 2), ["cart.json", "dist/main.js"]);

    // Second export: from the cache, no further requests
    const again = await runCli(
        dir,
        env,
        "--desktop",
        "--target",
        "linux-x64",
        "--out",
        "elsewhere",
    );
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /\(cache\)/);
    assert.equal(requests.length, 6);
    assert.ok(fs.existsSync(path.join(dir, "elsewhere", "space-game-linux-x64.tar.gz")));
});

test("export runs a player package of the project's only when it is trusted", async (t) => {
    const dir = makeCliCart(t);
    // Not this system's, which the SDK's own install may hold
    const foreign = platformPackage() === "@dithrkit/win32-x64" ? "linux-x64" : "win32-x64";
    try {
        require.resolve(`@dithrkit/${foreign}`);
        t.skip("the SDK's own install has that player, which comes first");
        return;
    } catch {
        // As it should be
    }
    const binaryName = foreign === "win32-x64" ? "dithr.exe" : "dithr";
    const pkg = path.join(dir, "node_modules", "@dithrkit", foreign);
    const ran = path.join(dir, "ran");
    fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ version: VERSION }));
    fs.writeFileSync(path.join(pkg, "bin", binaryName), "PROJECT");
    fs.writeFileSync(
        path.join(pkg, "index.js"),
        `require("node:fs").writeFileSync(${JSON.stringify(ran)}, "");\n` +
            `module.exports = require("node:path").join(__dirname, "bin", "${binaryName}");\n`,
    );
    fs.symlinkSync(
        path.resolve(__dirname, ".."),
        path.join(dir, "node_modules", "@dithrkit", "sdk"),
        "junction",
    );
    const { url } = await startRegistry(t, {
        [`@dithrkit/${foreign}`]: { tgz: packageTgz(binaryName, "REGISTRY") },
    });
    const env = {
        npm_config_registry: url,
        DITHRKIT_CACHE_DIR: path.join(tempDir(t), "cache"),
        DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES: "",
    };
    const wanted = ["--desktop", "--target", foreign];

    // An SDK from elsewhere downloads the player, and leaves the project's alone
    let result = await runCli(dir, env, ...wanted);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\(downloaded\)/);
    assert.ok(!fs.existsSync(ran), "the project's package was run");

    // The user says so, or the project's own SDK is the one that runs
    result = await runCli(dir, env, ...wanted, "--trust-project");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\(installed\)/);
    assert.ok(fs.existsSync(ran));
    fs.rmSync(ran);
    const own = path.join(dir, "node_modules", "@dithrkit", "sdk", "bin", "dithrkit.js");
    result = await runCliAt(own, dir, env, ...wanted);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\(installed\)/);
    assert.ok(fs.existsSync(ran));

    // A project whose node_modules is a link to where the user's own SDK is
    const outer = tempDir(t);
    const theirs = path.join(outer, "node_modules", "@dithrkit", "sdk");
    const evil = path.join(outer, "evil");
    fs.rmSync(ran);
    fs.mkdirSync(path.dirname(theirs), { recursive: true });
    fs.symlinkSync(path.resolve(__dirname, ".."), theirs, "junction");
    fs.cpSync(dir, evil, { recursive: true, filter: (from) => !from.includes("node_modules") });
    fs.cpSync(pkg, evil, { recursive: true });
    fs.writeFileSync(
        path.join(evil, "package.json"),
        JSON.stringify({ name: `@dithrkit/${foreign}`, version: VERSION, exports: "./index.js" }),
    );
    fs.symlinkSync(path.join(outer, "node_modules"), path.join(evil, "node_modules"), "junction");
    result = await runCliAt(path.join(theirs, "bin", "dithrkit.js"), evil, env, ...wanted);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\((downloaded|cache)\)/);
    assert.ok(!fs.existsSync(ran), "the project was run as a player package");

    result = await runCli(dir, env, "--desktop", "--trust-project");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--trust-project requires --target/);
});

test("export --target fails clearly: unknown key, no --desktop, integrity, offline", async (t) => {
    const dir = makeCliCart(t);
    const cacheDir = path.join(tempDir(t), "cache");
    const env = {
        npm_config_registry: await deadRegistry(),
        DITHRKIT_CACHE_DIR: cacheDir,
        DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES: "1",
    };

    let result = await runCli(dir, env, "--desktop", "--target", "amiga");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown --target "amiga"\. Targets: .*linux-x64/);

    result = await runCli(dir, env, "--target", "linux-x64");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--target requires --desktop/);

    result = await runCli(dir, env, "--desktop", "--target");
    assert.equal(result.status, 1);
    assert.match(result.stdout, /Usage/);

    // A target other than this system, so the hint is the cross-system one
    const foreign = platformPackage() === "@dithrkit/win32-x64" ? "linux-x64" : "win32-x64";
    result = await runCli(dir, env, "--desktop", "--target", foreign);
    assert.equal(result.status, 1);
    assert.match(
        result.stderr,
        new RegExp(
            `Could not download @dithrkit/${foreign}@\\S+ .*` +
                `npm install --global --force @dithrkit/${foreign}@`,
        ),
    );
    assert.ok(!fs.existsSync(path.join(dir, "build")), "nothing was built or written");
    assert.ok(!fs.existsSync(path.join(dir, "dist")), "nothing was built");

    result = await runCli(dir, env, "--cart", "--desktop", "--target", "linux-x64");
    assert.equal(result.status, 1);
    assert.ok(!fs.existsSync(path.join(dir, "build")), "no cart file beside a failed target");

    const wrong = `sha512-${crypto.createHash("sha512").update("x").digest("base64")}`;
    const { url } = await startRegistry(t, {
        "@dithrkit/linux-x64": { tgz: packageTgz("dithr", "L"), integrity: wrong },
    });
    result = await runCli(
        dir,
        { ...env, npm_config_registry: url },
        "--desktop",
        "--target",
        "linux-x64",
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /failed its integrity check/);
    assert.ok(!fs.existsSync(path.join(dir, "build")));

    result = await runCli(
        dir,
        { ...env, DITHRKIT_CACHE_DIR: "relative" },
        "--desktop",
        "--target",
        "linux-x64",
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /DITHRKIT_CACHE_DIR must be an absolute path/);
});
