"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const prettier = require("prettier");

const { formatJson } = require("../lib/json-format.js");

test("formatJson keeps short primitive arrays on one line", () => {
    assert.equal(
        formatJson({ include: ["src/**/*.ts", "types/**/*.d.ts"], maps: [] }),
        '{\n  "include": ["src/**/*.ts", "types/**/*.d.ts"],\n  "maps": []\n}\n',
    );
});

test("formatJson expands arrays that would pass printWidth", () => {
    const long = Array.from({ length: 12 }, (_, i) => `assets/sfx/sound-${i}.wav`);
    const out = formatJson({ sfx: long });
    assert.match(out, /"sfx": \[\n {4}"assets\/sfx\/sound-0.wav",\n/);
    assert.ok(out.split("\n").every((line) => line.length <= 100));
});

test("formatJson expands objects and arrays of objects", () => {
    assert.equal(
        formatJson({ overrides: [{ files: "*.json", options: { tabWidth: 2 } }] }, { indent: 4 }),
        [
            "{",
            '    "overrides": [',
            "        {",
            '            "files": "*.json",',
            '            "options": {',
            '                "tabWidth": 2',
            "            }",
            "        }",
            "    ]",
            "}",
            "",
        ].join("\n"),
    );
});

test("formatJson drops undefined values like JSON.stringify", () => {
    assert.equal(formatJson({ a: 1, b: undefined }), '{\n  "a": 1\n}\n');
});

test("formatJson matches Prettier for nested cart-like data", async () => {
    const value = {
        title: "game",
        display: { width: 320, height: 180 },
        input: { default_mappings: { left: ["KEY_LEFT", "KEY_A"], jump: ["KEY_Z"] } },
        empty: {},
        list: [1, true, null, "x"],
        nested: [["a"], ["b"]],
        objects: [{ a: 1 }, { b: [2] }],
        long: Array.from({ length: 12 }, (_, i) => `assets/music/track-${i}.ogg`),
    };
    // Prettier keeps objects expanded when the source has a newline after "{"
    const expanded = JSON.stringify(value, null, 2);
    const expected = await prettier.format(expanded, { parser: "json", printWidth: 100 });
    assert.equal(formatJson(value), expected);
});
