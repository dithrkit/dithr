// ─── Searching text: the SEARCH pane's own code (search_text.ts), bundled by CMake as SearchText ───

var __failures = 0;
var __tests = 0;

function assertEq(a, b, msg) {
    __tests++;
    var left = JSON.stringify(a);
    var right = JSON.stringify(b);
    if (left !== right) {
        __failures++;
        throw new Error("ASSERT_EQ: " + left + " !== " + right + (msg ? " — " + msg : ""));
    }
}

var S = SearchText;

function query(text, opts) {
    opts = opts || {};
    return { text: text, matchCase: !!opts.matchCase, word: !!opts.word, regex: !!opts.regex };
}

function hits(text, line, opts) {
    return S.lineHits(S.compile(query(text, opts)), line).map(function (hit) {
        return hit.x + ":" + hit.len;
    });
}

// ─── compile ─────────────────────────────────────────────────────────────────

(function test_nothing_to_find() {
    assertEq(S.compile(query("")), null, "no text, no pattern");
})();

(function test_case() {
    assertEq(hits("lamp", "Lamp lamp LAMP"), ["0:4", "5:4", "10:4"], "any case by default");
    assertEq(hits("lamp", "Lamp lamp LAMP", { matchCase: true }), ["5:4"], "the same case");
})();

(function test_plain_text_is_not_a_pattern() {
    assertEq(hits("a.b", "a.b axb"), ["0:3"], "a dot is a dot");
    assertEq(hits("(x)", "f(x) (x"), ["1:3"], "brackets are brackets");
    assertEq(hits("a\\b", "a\\b"), ["0:3"], "a backslash is a backslash");
    assertEq(hits("$1", "cost $1 [$1]"), ["5:2", "9:2"]);
})();

(function test_whole_word() {
    assertEq(hits("lamp", "lamp lamps a_lamp (lamp)", { word: true }), ["0:4", "19:4"]);
    assertEq(hits("lamp", "lamps", { word: true }), []);
    // Text that starts or ends with a sign is a word too
    assertEq(hits("$state", "let $state = a$state;", { word: true }), ["4:6"]);
    assertEq(hits("foo(", "foo( xfoo(", { word: true }), ["0:4"]);
})();

(function test_regex() {
    assertEq(hits("l.mp", "lamp lump limp", { regex: true }), ["0:4", "5:4", "10:4"]);
    assertEq(hits("\\d+", "a1 b22 c333", { regex: true }), ["1:1", "4:2", "8:3"]);
    assertEq(hits("lamps?", "lamp lamps", { regex: true, word: true }), ["0:4", "5:5"]);
    assertEq(S.compile(query("(", { regex: true })), "Not a regular expression");
    assertEq(typeof S.compile(query("(")), "object", "the same text is fine as plain text");
})();

(function test_regex_that_matches_nothing() {
    // A match of no length is no match, and the search still ends
    assertEq(hits("x*", "aaxa", { regex: true }), ["2:1"]);
    assertEq(hits("^", "abc", { regex: true }), []);
})();

(function test_most_hits_in_a_line() {
    var line = new Array(200).join("ab ");
    assertEq(S.lineHits(S.compile(query("ab")), line).length, S.HITS_PER_LINE);
    assertEq(S.lineHits(S.compile(query("ab")), line, 3).length, 3);
})();

(function test_a_pattern_is_used_again() {
    var re = S.compile(query("a"));
    assertEq(S.lineHits(re, "xxxa").length, 1);
    // Where the last search stopped is not where the next starts
    assertEq(S.lineHits(re, "a").length, 1);
})();

// ─── searchLines ─────────────────────────────────────────────────────────────

(function test_lines_with_matches() {
    var res = S.searchLines(["one lamp", "two", "lamp lamp"], S.compile(query("lamp")), 100);
    assertEq(res.count, 3);
    assertEq(res.cut, false);
    assertEq(
        res.found.map(function (row) {
            return row.line + "=" + row.hits.length;
        }),
        ["0=1", "2=2"],
    );
})();

(function test_search_stops_at_the_most() {
    var res = S.searchLines(["a a a", "a a a", "a"], S.compile(query("a")), 4);
    assertEq(res.count, 4);
    assertEq(res.cut, true);
    assertEq(res.found.length, 2);
    assertEq(res.found[1].hits.length, 1, "the last line gives only what was left");
    // Just enough is not cut short
    assertEq(S.searchLines(["a a"], S.compile(query("a")), 2).cut, false);
    assertEq(S.searchLines(["a a", "b"], S.compile(query("a")), 2).cut, false);
    // ... one more in the last line is, and so is one in a line after
    var over = S.searchLines(["a a a"], S.compile(query("a")), 2);
    assertEq([over.count, over.cut, over.found[0].hits.length], [2, true, 2]);
    assertEq(S.searchLines(["a a", "a"], S.compile(query("a")), 2).cut, true);
    // A line with more matches than are kept of one line says so too
    var many = S.searchLines([new Array(200).join("ab ")], S.compile(query("ab")), 1000);
    assertEq([many.count, many.cut], [S.HITS_PER_LINE, true]);
})();

// ─── context ─────────────────────────────────────────────────────────────────

(function test_context_leaves_out_the_indent() {
    var res = S.context("    let lamp = 1;  ", [{ x: 8, len: 4 }], 40);
    assertEq(res.text, "let lamp = 1;");
    assertEq(res.marks, [{ x: 4, len: 4 }]);
})();

(function test_context_tabs() {
    var res = S.context("\tif (a)\tlamp();", [{ x: 8, len: 4 }], 40);
    assertEq(res.text, "if (a) lamp();");
    assertEq(res.text.slice(res.marks[0].x, res.marks[0].x + 4), "lamp");
})();

(function test_context_cuts_a_long_line_round_its_match() {
    var line = new Array(30).join("0123456789") + "lamp" + new Array(30).join("0123456789");
    var res = S.context(line, [{ x: 290, len: 4 }], 60);
    assertEq(res.text.length, 60);
    assertEq(res.text[0], "…");
    assertEq(res.text[59], "…");
    assertEq(res.marks.length, 1);
    assertEq(res.text.slice(res.marks[0].x, res.marks[0].x + res.marks[0].len), "lamp");
})();

(function test_context_at_the_ends_of_a_long_line() {
    var line = "lamp" + new Array(30).join("0123456789");
    var res = S.context(line, [{ x: 0, len: 4 }], 20);
    assertEq(res.text.slice(0, 4), "lamp");
    assertEq(res.text[19], "…");
    assertEq(res.marks, [{ x: 0, len: 4 }]);
    line = new Array(30).join("0123456789") + "lamp";
    res = S.context(line, [{ x: 290, len: 4 }], 20);
    assertEq(res.text[0], "…");
    assertEq(res.text.slice(16), "lamp");
    assertEq(res.marks, [{ x: 16, len: 4 }]);
})();

(function test_context_drops_marks_that_are_cut() {
    var line = "lamp " + new Array(30).join("0123456789") + " lamp";
    var res = S.context(
        line,
        [
            { x: 0, len: 4 },
            { x: 296, len: 4 },
        ],
        20,
    );
    assertEq(res.marks, [{ x: 0, len: 4 }], "the match out of sight has no mark");
})();

// ─── wrapRows ────────────────────────────────────────────────────────────────

function rowsOf(text, chars, most) {
    return S.wrapRows(text, chars, most).map(function (row) {
        return text.slice(row.from, row.to);
    });
}

(function test_wrap() {
    assertEq(rowsOf("short", 10, 3), ["short"]);
    assertEq(rowsOf("", 10, 3), [""]);
    assertEq(rowsOf("light every lamp in the cavern", 12, 3), [
        "light every ",
        "lamp in the ",
        "cavern",
    ]);
    // A word longer than a row is cut
    assertEq(rowsOf("abcdefghijklmnop", 10, 3), ["abcdefghij", "klmnop"]);
    // A space early in the row is not where it ends
    assertEq(rowsOf("ab cdefghijklmnop", 10, 3), ["ab cdefghi", "jklmnop"]);
    // No more rows than asked for
    assertEq(rowsOf("one two three four five six", 8, 2), ["one two ", "three "]);
})();

// ─── stepHit ─────────────────────────────────────────────────────────────────

(function test_step() {
    var found = [
        {
            line: 2,
            hits: [
                { x: 1, len: 2 },
                { x: 8, len: 2 },
            ],
        },
        { line: 5, hits: [{ x: 0, len: 2 }] },
    ];
    function at(line, x, dir) {
        var res = S.stepHit(found, line, x, dir);
        return res ? res.line + ":" + res.hit.x : "none";
    }
    assertEq(at(0, 0, 1), "2:1");
    assertEq(at(2, 1, 1), "2:1", "a match at the place itself is the next");
    assertEq(at(2, 3, 1), "2:8");
    assertEq(at(2, 9, 1), "5:0");
    assertEq(at(5, 2, 1), "none");
    assertEq(at(9, 0, -1), "5:0");
    assertEq(at(5, 0, -1), "2:8", "a match at the place itself is not the one before");
    assertEq(at(2, 8, -1), "2:1");
    assertEq(at(2, 1, -1), "none");
})();

// ─── Replacing ───────────────────────────────────────────────────────────────

function change(text, opts) {
    opts = opts || {};
    return { text: text, regex: !!opts.regex, keepCase: !!opts.keepCase };
}

function replaced(find, line, text, opts, only) {
    return S.replaceLine(S.compile(query(find, opts)), line, change(text, opts), only);
}

(function test_replace_every_match_in_a_line() {
    assertEq(replaced("lamp", "lamp Lamp lamps", "x"), { text: "x x xs", count: 3 });
    assertEq(replaced("lamp", "no match", "x"), { text: "no match", count: 0 });
    assertEq(replaced("a", "aaa", ""), { text: "", count: 3 }, "replaced with nothing");
    // What comes in is not looked through again
    assertEq(replaced("a", "a a", "aa"), { text: "aa aa", count: 2 });
})();

(function test_replace_one_match() {
    assertEq(replaced("lamp", "lamp lamp lamp", "x", {}, 5), { text: "lamp x lamp", count: 1 });
    assertEq(replaced("lamp", "lamp lamp", "x", {}, 3), { text: "lamp lamp", count: 0 });
})();

(function test_plain_replacement_is_not_a_pattern() {
    assertEq(replaced("lamp", "lamp", "$1 $& $$").text, "$1 $& $$");
    assertEq(replaced("(l)amp", "lamp", "$1", { regex: false }).count, 0);
})();

(function test_groups() {
    var opts = { regex: true };
    assertEq(replaced("(\\w+)=(\\w+)", "a=b c=d", "$2=$1", opts).text, "b=a d=c");
    assertEq(replaced("l(a)mp", "lamp", "[$&] $$1 $1$1", opts).text, "[lamp] $1 aa");
    // A group there is none of stays as it was typed, and $10 is group 1 then a 0
    assertEq(replaced("l(a)mp", "lamp", "$2 $10 $0", opts).text, "$2 a0 $0");
    // A group that matched nothing gives nothing
    assertEq(replaced("l(x)?amp", "lamp", "<$1>", opts).text, "<>");
})();

(function test_keep_case() {
    var opts = { keepCase: true };
    assertEq(
        replaced("lamp", "lamp Lamp LAMP lAmp", "lantern", opts).text,
        "lantern Lantern LANTERN lantern",
    );
    assertEq(
        replaced("lamp", "Lamp", "LANTERN", opts).text,
        "LANTERN",
        "a capital first, the rest as typed",
    );
    assertEq(replaced("lamp", "lamp", "Lantern", opts).text, "lantern");
    // Nothing to go by
    assertEq(replaced("\\d+", "12", "Number", { keepCase: true, regex: true }).text, "Number");
    // Without it the text is as typed
    assertEq(replaced("lamp", "LAMP", "lantern").text, "lantern");
})();

(function test_replace_leaves_long_lines() {
    // Past what is searched of a line there may be more of a word, or more line
    var long = new Array(S.LINE_MOST - 4).join("x") + " lamps";
    assertEq(long.slice(S.LINE_MOST - 4, S.LINE_MOST), "lamp");
    assertEq(S.lineHits(S.compile(query("lamp", { word: true })), long).length, 1);
    assertEq(S.lineHits(S.compile(query("lamp$", { regex: true })), long).length, 1);
    var res = replaced("lamp", long, "lantern", { word: true });
    assertEq([res.count, res.text === long], [0, true]);
    res = replaced("lamp$", long, "lantern", { regex: true });
    assertEq([res.count, res.text === long], [0, true]);
    // A line of just the length searched is replaced in
    var most = new Array(S.LINE_MOST - 4).join("x") + " lamp";
    assertEq([most.length, replaced("lamp", most, "l").count], [S.LINE_MOST, 1]);
})();

(function test_preview() {
    var re = S.compile(query("lamp"));
    var res = S.preview(re, "a lamp, a Lamp", change("lantern", { keepCase: true }));
    assertEq(res.text, "a lamplantern, a LampLantern");
    assertEq(
        res.marks.map(function (mark) {
            return mark.kind + ":" + res.text.slice(mark.x, mark.x + mark.len);
        }),
        ["old:lamp", "new:lantern", "old:Lamp", "new:Lantern"],
    );
    // Replaced with nothing: only what goes is marked
    res = S.preview(re, "lamp", change(""));
    assertEq([res.text, res.marks.length, res.marks[0].kind], ["lamp", 1, "old"]);
    // The marks go through the cut of a long line with their kind
    var long = S.preview(re, new Array(30).join("0123456789") + " lamp", change("x"));
    var shown = S.context(long.text, long.marks, 20);
    assertEq(
        shown.marks.map(function (mark) {
            return mark.kind + ":" + shown.text.slice(mark.x, mark.x + mark.len);
        }),
        ["old:lamp", "new:x"],
    );
})();
