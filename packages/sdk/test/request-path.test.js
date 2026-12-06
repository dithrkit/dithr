"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { decodeRequestPath, isInside } = require("../lib/request-path.js");

test("decodeRequestPath decodes percent-escapes", () => {
    assert.equal(decodeRequestPath("/my%20game/index.html?x=1"), "/my game/index.html");
});

test("decodeRequestPath returns null for malformed escapes instead of throwing", () => {
    assert.equal(decodeRequestPath("/%"), null);
    assert.equal(decodeRequestPath("/%E0%A4%A"), null);
});

test("decodeRequestPath returns null for paths containing a NUL byte", () => {
    assert.equal(decodeRequestPath("/%00"), null);
    assert.equal(decodeRequestPath("/index.html%00.png"), null);
});

test("isInside rejects sibling directories that share the root prefix", () => {
    const root = path.resolve("build", "wasm");

    assert.ok(isInside(root, root));
    assert.ok(isInside(root, path.join(root, "dithr.html")));
    assert.ok(!isInside(root, path.resolve("build", "wasm-dev", "CMakeCache.txt")));
    assert.ok(!isInside(root, path.join(root, decodeRequestPath("/..%2fwasm-dev%2fx"))));
});
