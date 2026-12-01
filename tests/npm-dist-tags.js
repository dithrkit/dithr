#!/usr/bin/env node

"use strict";

const { spawnSync } = require("node:child_process");

const version = process.argv[2]?.replace(/^v/, "");
if (!version) {
    console.error("Usage: npm-dist-tags.js <version>");
    process.exit(1);
}

const packages = ["win32-x64", "linux-x64", "linux-arm64", "darwin-arm64", "wasm", "sdk", "create"];
const prerelease = version.includes("-");
const expectedTag = prerelease ? "next" : "latest";
const deadline = Date.now() + (Number(process.env.NPM_TAG_TIMEOUT_MS) || 5 * 60 * 1000);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function distTags(name) {
    const result = spawnSync(npm, ["view", `@dithrkit/${name}`, "dist-tags", "--json"], {
        encoding: "utf-8",
        shell: process.platform === "win32",
    });
    if (result.status !== 0) return null;
    return JSON.parse(result.stdout);
}

async function verify() {
    while (true) {
        const failures = [];
        for (const name of packages) {
            const tags = distTags(name);
            if (!tags || tags[expectedTag] !== version) {
                failures.push(`@dithrkit/${name} ${expectedTag}`);
            }
            if (!prerelease && tags?.next) {
                failures.push(`@dithrkit/${name} stale next=${tags.next}`);
            }
        }
        if (failures.length === 0) {
            console.log(`npm dist tags verified for ${version}`);
            return;
        }
        if (Date.now() >= deadline) {
            throw new Error(`npm dist tags not synchronized: ${failures.join(", ")}`);
        }
        console.log(`Waiting for npm dist tags: ${failures.join(", ")}`);
        await new Promise((resolve) => setTimeout(resolve, 15000));
    }
}

verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
