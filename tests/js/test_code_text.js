// ─── What is code in a file of code ──────────────────────────────────────────
//
// The editor's own source (packages/editor/src/code_text.ts, bundled as
// `CodeText`) runs before this file.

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

var code = (text) => CodeText.codeOf(text).code.replace(/\s+/g, " ").trim();
var open = (text) => CodeText.codeOf(text).open;

assertEq(code("one // two\nthree"), "one three", "a comment ends with its line");
assertEq(code("one /* two\n' */ three"), "one three", "a long one with its mark");
assertEq(code("f('a\\'b', \"c//d\", e)"), "f( , , e)", "quotes");
assertEq(code("it's\nlamp"), "it lamp", "a quote left open ends with its line");
assertEq(code("a = `x ${b + `y ${c}` + { d: 1 }.d} z` + e"), "a = b + c + { d: 1 }.d + e", "${}");
assertEq(code("a = /`'\"/g; b"), "a = g; b", "a regular expression");
assertEq(code("return /[/']\\//.test(b)"), "return .test(b)", "with a slash in a set");
assertEq(code("a / b / c // d"), "a / b / c", "divisions");
assertEq(code("(a) / b; 'c'"), "(a) / b;", "after a bracket too");
assertEq(
    code("a! / b, i++ / c, d-- / 2"),
    "a! / b, i++ / c, d-- / 2",
    "and after a value's own marks",
);
assertEq(code("!/a/.b"), "! .b", "but not after one before a value");
assertEq(code(""), "", "nothing");

// Where the code is in the text
for (const text of ["c 'b'", "a 'b' c", "a /* b */ c", "a `b${c}d` e", "a // b\nc", "a /* b */c"]) {
    const { code: left, placeOf } = CodeText.codeOf(text);
    assertEq(placeOf(left.indexOf("c")), text.indexOf("c"), text);
}

assertEq(open("gfx."), false, "in code");
assertEq(open("// the map."), true, "in a comment");
assertEq(open("/* the\nmap."), true, "in a long one");
assertEq(open("/* the */ map."), false, "after it");
assertEq(open("'map."), true, "in quotes");
assertEq(open("'map'\n."), false, "after them");
assertEq(open("`map."), true, "in a template");
assertEq(open("`a\n${map."), false, "in the code of one");
assertEq(open("`a ${b} map."), true, "after the code in it");
assertEq(open("/map."), true, "in a regular expression");

// A long text does not use up the engine's memory, as one pattern for it all did
var long = "x".repeat(2000000);
assertEq(code('a = "' + long + '" + b'), "a = + b", "a long text in quotes");
assertEq(code("a = `" + long + "` + b"), "a = + b", "a long template");
assertEq(code("a = '" + "\\n".repeat(200000) + "' + b"), "a = + b", "many marks in one");

__tests;
