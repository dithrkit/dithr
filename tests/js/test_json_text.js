// ─── JSON for people to read ─────────────────────────────────────────────────
//
// The editor's own source (packages/editor/src/json_text.ts, bundled as
// `JsonText`) runs before this file.

var __failures = 0;
var __tests = 0;

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error(
            "ASSERT_EQ: " + JSON.stringify(a) + " !== " + JSON.stringify(b) + " — " + msg,
        );
    }
}

var text = JsonText.jsonText;
var list = (count, of) => Array.from({ length: count }, (_, at) => of(at));

// ─── What fits is on one line ────────────────────────────────────────────────

assertEq(
    text([
        { i: 0, ch: [8, 9, -1, -1], f: 1, nm: "a" },
        { i: 1, ch: [], f: 0, more: {} },
    ]),
    '[\n    { "i": 0, "ch": [8, 9, -1, -1], "f": 1, "nm": "a" },\n' +
        '    { "i": 1, "ch": [], "f": 0, "more": {} }\n]\n',
    "a line for each pattern",
);
assertEq(text([]), "[]\n", "an empty list");
assertEq(text({}), "{}\n", "an empty object");
assertEq(text({ a: 1, b: undefined }), '{\n    "a": 1\n}\n', "what JSON cannot say is left out");

// ─── What does not fit has lines ─────────────────────────────────────────────

var sound = { i: 3, n: list(32, (at) => [at, 0, 6, 0]), s: 16, nm: 'a "b"' };
var rows = text([sound]).split("\n");
assertEq(rows[1], "    {", "a sound is opened");
assertEq(rows[2], '        "i": 3,', "its fields have lines");
assertEq(
    rows[4],
    "            [0, 0, 6, 0], [1, 0, 6, 0], [2, 0, 6, 0], [3, 0, 6, 0],",
    "four notes",
);
assertEq(
    rows[11],
    "            [28, 0, 6, 0], [29, 0, 6, 0], [30, 0, 6, 0], [31, 0, 6, 0]",
    "the last",
);
assertEq(rows[12], "        ],", "its notes end");
assertEq(rows[14], '        "nm": "a \\"b\\""', "text is as JSON has it");
assertEq(rows[17], "", "a newline at the end");

// ─── Nothing is lost, and no line is too long ────────────────────────────────

var waves = list(8, (w) => ({ w: 8 + w, v: list(64, (at) => (at % 2 ? -127 : 127)), nm: "w" + w }));
var long = { names: list(40, (at) => "a name " + at), deep: { er: { list: waves } }, none: null };
for (const value of [[sound, ...waves], long, [list(300, (at) => at)], 5, "x"]) {
    const out = text(value);
    assertEq(JSON.stringify(JSON.parse(out)), JSON.stringify(value), "the same value");
    assertEq(
        out.split("\n").every((row) => row.length <= 100),
        true,
        "within 100 columns",
    );
}

if (__failures > 0) throw new Error(__failures + " of " + __tests + " failed");
