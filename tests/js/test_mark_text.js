// ─── Places in a text that is edited (mark_text.ts), bundled by CMake as MarkText ───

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

var M = MarkText;

// ─── wordAt ──────────────────────────────────────────────────────────────────

/** The text that is marked at a column. */
function word(line, col) {
    var at = M.wordAt(line, col);
    return line.slice(at.col, at.col + at.len);
}

assertEq(word("    gfx.print(lamps, 40);", 14), "lamps");
assertEq(word("    gfx.print(lamps, 40);", 16), "lamps", "from inside it");
assertEq(word("let $one_2 = 3;", 4), "$one_2");
assertEq(word("let a = 12;", 8), "12");
assertEq(word("play('a \\' b', 2)", 5), "'a \\' b'", "with an escaped quote");
assertEq(word("play('open", 5), "'", "a quote that is not closed");
assertEq(word("a => b", 2), "=");
assertEq(M.wordAt("let a", 5), { col: 5, len: 1 }, "after the end");
assertEq(M.wordAt("let a", 99), { col: 5, len: 1 });
assertEq(M.wordAt("", 0), { col: 0, len: 1 });

// ─── mover ───────────────────────────────────────────────────────────────────

/** Where the word `lamps` of line 2 is after an edit, as "line:col", or null. */
var before = ["one", "two", "  print(lamps);", "four"];
function after(now, line, col, len) {
    var at = M.mover(
        before,
        now,
    )({
        line: line === undefined ? 2 : line,
        col: col === undefined ? 8 : col,
        len: len === undefined ? 5 : len,
    });
    return at === null ? null : at.line + ":" + at.col;
}

assertEq(after(before.slice()), "2:8", "no edit");
assertEq(after(["one", "two", "new", "  print(lamps);", "four"]), "3:8", "a line above");
assertEq(after(["two", "  print(lamps);", "four"]), "1:8", "a line above taken out");
assertEq(after(["one", "two", "  print(lamps);", "four", "five"]), "2:8", "a line below");
assertEq(after(["one", "two", "    print(lamps);", "four"]), "2:10", "before it in its line");
assertEq(after(["one", "two", "  print(lamps, 2);", "four"]), "2:8", "after it");
assertEq(after(["one", "two", "  print(lampsx);", "four"]), "2:8", "at its end");
assertEq(after(["one", "two", "  print(lamXps);", "four"]), "2:8", "inside it");
assertEq(after(["one", "two", "  print(ps);", "four"]), "2:8", "its start taken out");
assertEq(after(["one", "two", "  print(la);", "four"]), "2:8", "its end taken out");
assertEq(after(["one", "two", "  print(", "lamps);", "four"]), "3:0", "a break before it");
assertEq(after(["one", "two  print(lamps);", "four"]), "1:11", "its line joined to the one above");
assertEq(after(["one", "two", "  print();", "four"]), null, "all of it taken out");
assertEq(after(["one", "two", "  print(x);", "four"]), null, "written over");
assertEq(after(["one", "two", "four"]), null, "its line taken out");
assertEq(after([""]), null, "everything taken out");
assertEq(after(["one", "two", "  print(lamps);"], 3, 0, 4), null, "the last line taken out");
// One after the end of a line stays there as the line grows
assertEq(after(["one", "two", "  print(lamps);", "four five"], 3, 4, 1), "3:9");
