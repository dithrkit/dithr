"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { NOTICES_NAME, noticesPath } = require("../lib/notices.js");

const root = path.join(__dirname, "..", "..", "..");
// Line ends may be changed by git on Windows
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const notices = read(noticesPath);

test("the notices have dithr's license as it is", () => {
    assert.equal(NOTICES_NAME, "NOTICES.txt");
    assert.ok(
        notices.includes(read(path.join(root, "LICENSE")).trim()),
        "templates/NOTICES.txt does not hold the text of LICENSE",
    );
});

test("the notices name the versions of what the engine is built with", () => {
    const cmake = read(path.join(root, "CMakeLists.txt"));
    const tagOf = (repository) => {
        const at = cmake.indexOf(`GIT_REPOSITORY ${repository}`);
        assert.ok(at >= 0, `CMakeLists.txt fetches ${repository}`);
        return /GIT_TAG\s+(?:release-|v)(\S+)/.exec(cmake.slice(at))[1];
    };
    // A new version may come with new terms or names: read its license, then name it here
    for (const [name, repository] of [
        ["SDL", "https://github.com/libsdl-org/SDL.git"],
        ["QuickJS-NG", "https://github.com/quickjs-ng/quickjs.git"],
    ]) {
        const heading = `${name} ${tagOf(repository)}`;
        assert.ok(
            notices.includes(`\n${heading}\n`),
            `templates/NOTICES.txt has no "${heading}": check the license of the version ` +
                "CMakeLists.txt fetches, and update the file",
        );
    }
});

test("the notices have each part's copyright line and its terms", () => {
    for (const line of [
        "Fabrice Bellard",
        "Sam Lantinga",
        "Adrien Descamps",
        "Emscripten authors",
        "Rich Felker",
    ]) {
        assert.ok(notices.includes(line), line);
    }
    // MIT four times and BSD once ask for the notice with every copy
    assert.equal(notices.match(/shall be\s+included in\s+all\s+copies/g).length, 4);
    assert.match(notices, /Redistributions in binary form must reproduce/);
});

test("each package with the player in it ships the notices", () => {
    for (const name of ["win32-x64", "linux-x64", "linux-arm64", "darwin-arm64", "wasm"]) {
        const pkg = JSON.parse(read(path.join(root, "packages", name, "package.json")));
        assert.ok(pkg.files.includes("NOTICES.txt"), name);
    }
});
