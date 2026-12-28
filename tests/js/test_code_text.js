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
// ... every letter of it, in a text of many pieces, and the end of each piece
{
    const text = "ab 'x' cd /* y */ ef `g${hi}j` kl // m\nno \"p\" qr";
    const { code: left, placeOf } = CodeText.codeOf(text);
    for (const word of ["ab", "cd", "ef", "hi", "kl", "no", "qr"]) {
        assertEq(placeOf(left.indexOf(word)), text.indexOf(word), `the start of ${word}`);
        assertEq(placeOf(left.indexOf(word) + 1), text.indexOf(word) + 1, `the end of ${word}`);
    }
    assertEq(placeOf(0), 0, "the start of the text");
    assertEq(placeOf(left.length), text.length, "the end of the text");
    // The space that stands for a text in quotes is the end of the piece before it
    assertEq(
        placeOf(left.indexOf("ab") + 3),
        text.indexOf("'x'"),
        "the place of what was taken out",
    );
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

// What is in quotes, with the quote after it or not
{
    const texts = (text) =>
        CodeText.codeOf(text)
            .quoted.map(([from, past]) => text.slice(from, past))
            .join("|");
    assertEq(texts("f('a', \"b\\\"c\") // 'no'\n/* `no` */ g(/'no'/)"), 'a\'|b\\"c"', "two");
    assertEq(texts("`a ${b + 'c'} d\\` ${{ e: `f` }.e}` + g"), "a |c'| d\\` |f|", "a template");
    assertEq(texts("a 'left open\nb 'to the end"), "left open|to the end", "with no other quote");
    assertEq(texts("`left open"), "left open", "a template with none");

    // ... with the characters that are written by their codes
    const read = (text) => CodeText.textsIn(text).replace(/\n/g, "|");
    assertEq(read("f('\\u00e9\\xe0\\u{1f600}\\n\\\\u00e9')"), "éà\u{1f600}\\n\\\\u00e9'", "codes");
    assertEq(
        read("'\\ud83d\\ude00\\u{ffffff}' // é"),
        "\u{1f600}\\u{ffffff}'",
        "two halves, and none",
    );
}

__tests;
