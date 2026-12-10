// ─── Find & Replace — pure function tests ───────────────────────────────────
//
// findNext runs the editor's own source (find_match.ts); replace logic is inlined from find.ts
// and covered through the real editor in test_editor_ui.

var __failures = 0;
var __tests = 0;

function assert(cond, msg) {
    __tests++;
    if (!cond) {
        __failures++;
        throw new Error("ASSERT: " + (msg || "assertion failed"));
    }
}

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error(
            "ASSERT_EQ: " +
                JSON.stringify(a) +
                " !== " +
                JSON.stringify(b) +
                (msg ? " — " + msg : ""),
        );
    }
}

// ─── Minimal state mock ──────────────────────────────────────────────────────

var st = {};

function resetState(lines, cx, cy, findText, replaceText) {
    st.buf = lines.slice();
    st.cx = cx || 0;
    st.cy = cy || 0;
    st.findText = findText || "";
    st.replaceText = replaceText || "";
    st.anchor = null;
    st.dirty = false;
}

// ─── findNext: the editor's own findMatch, bundled by CMake as FindMatch ─────

function findNext(dir) {
    if (!st.findText) return false;
    var m = FindMatch.findMatch(st.buf, st.findText, st.cy, st.cx, st.anchor, dir);
    if (!m) return false;
    st.cy = m.y;
    st.cx = m.x + st.findText.length;
    st.anchor = { x: m.x, y: m.y };
    return m.wrapped ? "wrapped" : "found";
}

// ─── Inlined replaceAll ──────────────────────────────────────────────────────

function replaceAll() {
    if (!st.findText) return 0;
    var count = 0;
    for (var i = 0; i < st.buf.length; i++) {
        var parts = st.buf[i].split(st.findText);
        if (parts.length > 1) {
            count += parts.length - 1;
            st.buf[i] = parts.join(st.replaceText);
        }
    }
    st.anchor = null;
    if (count) st.dirty = true;
    return count;
}

// ─── Inlined replaceCurrent ──────────────────────────────────────────────────

function replaceCurrent() {
    if (!st.findText || !st.anchor) return false;
    var ax = st.anchor.x;
    var ay = st.anchor.y;
    var bx = st.cx;
    var by = st.cy;
    // Only single-line selections
    if (ay !== by) return false;
    if (ax > bx) {
        var tmp = ax;
        ax = bx;
        bx = tmp;
    }
    var sel = st.buf[ay].slice(ax, bx);
    if (sel === st.findText) {
        st.buf[ay] = st.buf[ay].slice(0, ax) + st.replaceText + st.buf[ay].slice(bx);
        st.cx = ax + st.replaceText.length;
        st.cy = ay;
        st.anchor = null;
        st.dirty = true;
        return true;
    }
    return false;
}

// ═════════════════════════════════════════════════════════════════════════════
//  findNext — forward
// ═════════════════════════════════════════════════════════════════════════════

// Simple find on same line
(function test_find_same_line() {
    resetState(["hello world foo"], 0, 0, "world");
    var r = findNext(1);
    assertEq(r, "found", "should find");
    assertEq(st.cy, 0, "same line");
    assertEq(st.cx, 11, "cursor after match");
    assertEq(st.anchor.x, 6, "anchor at match start");
})();

// Find on next line
(function test_find_next_line() {
    resetState(["aaa", "bbb", "ccc"], 0, 0, "bbb");
    var r = findNext(1);
    assertEq(r, "found", "found on line 1");
    assertEq(st.cy, 1, "line 1");
    assertEq(st.cx, 3, "end of match");
})();

// Find wraps around
(function test_find_wraps() {
    resetState(["hello", "world"], 0, 1, "hello");
    var r = findNext(1);
    assertEq(r, "wrapped", "should wrap");
    assertEq(st.cy, 0, "wrapped to line 0");
})();

// Find not found
(function test_find_not_found() {
    resetState(["abc", "def"], 0, 0, "xyz");
    var r = findNext(1);
    assertEq(r, false, "not found");
})();

// Empty find text
(function test_find_empty() {
    resetState(["abc"], 0, 0, "");
    var r = findNext(1);
    assertEq(r, false, "empty search returns false");
})();

// Multiple occurrences: each find goes on from the end of the last
(function test_find_advances() {
    resetState(["aa aa aa"], 0, 0, "aa");
    assertEq(findNext(1), "found");
    assertEq(st.cx, 2, "a match at the cursor is found");
    assertEq(findNext(1), "found");
    assertEq(st.cx, 5, "second match end");
    assertEq(findNext(1), "found");
    assertEq(st.cx, 8, "third match end");
    assertEq(findNext(1), "wrapped", "and round to the first again");
    assertEq(st.cx, 2);
})();

// Adjacent matches are not skipped
(function test_find_adjacent() {
    resetState(["aaaa"], 0, 0, "aa");
    findNext(1);
    assertEq(st.cx, 2);
    findNext(1);
    assertEq(st.anchor.x, 2, "starts where the last ended");
})();

// A match on the cursor's line, left of the cursor, is found by wrapping
(function test_find_same_line_left_of_cursor() {
    resetState(["foo bar"], 7, 0, "foo");
    assertEq(findNext(1), "wrapped", "found on the only line");
    assertEq(st.anchor.x, 0);
})();

// ═════════════════════════════════════════════════════════════════════════════
//  findNext — backward (dir = -1)
// ═════════════════════════════════════════════════════════════════════════════

(function test_find_backward() {
    resetState(["abc", "def", "ghi"], 3, 2, "abc");
    var r = findNext(-1);
    assertEq(r, "found", "backward found");
    assertEq(st.cy, 0, "found on line 0");
})();

(function test_find_backward_wraps() {
    resetState(["abc", "def", "ghi"], 0, 0, "ghi");
    var r = findNext(-1);
    assertEq(r, "wrapped", "backward wraps");
    assertEq(st.cy, 2, "wrapped to line 2");
})();

// Find-previous leaves the current match, not lands on it again
(function test_find_previous_leaves_current() {
    resetState(["x x x"], 0, 0, "x");
    findNext(1);
    findNext(1);
    findNext(1);
    assertEq(st.anchor.x, 4, "at the third");
    findNext(-1);
    assertEq(st.anchor.x, 2, "back to the second");
    findNext(-1);
    assertEq(st.anchor.x, 0, "and the first");
    assertEq(findNext(-1), "wrapped", "then round to the last");
    assertEq(st.anchor.x, 4);
})();

// Find-previous with no selection finds a match ending at the cursor
(function test_find_previous_no_selection() {
    resetState(["abcabc"], 6, 0, "abc");
    findNext(-1);
    assertEq(st.anchor.x, 3, "the match that ends at the cursor");
})();

// ═════════════════════════════════════════════════════════════════════════════
//  replaceAll
// ═════════════════════════════════════════════════════════════════════════════

(function test_replace_all_basic() {
    resetState(["hello world", "world world"], 0, 0, "world", "earth");
    var count = replaceAll();
    assertEq(count, 3, "3 occurrences replaced");
    assertEq(st.buf[0], "hello earth", "line 0 replaced");
    assertEq(st.buf[1], "earth earth", "line 1 replaced");
    assert(st.dirty, "dirty flag set");
})();

(function test_replace_all_no_match() {
    resetState(["hello"], 0, 0, "xyz", "abc");
    var count = replaceAll();
    assertEq(count, 0, "no matches");
    assertEq(st.buf[0], "hello", "unchanged");
    assert(!st.dirty, "dirty not set");
})();

(function test_replace_all_empty_replacement() {
    resetState(["aXbXc"], 0, 0, "X", "");
    var count = replaceAll();
    assertEq(count, 2, "2 occurrences");
    assertEq(st.buf[0], "abc", "Xs removed");
})();

(function test_replace_all_longer() {
    resetState(["ab"], 0, 0, "a", "123");
    var count = replaceAll();
    assertEq(count, 1, "1 occurrence");
    assertEq(st.buf[0], "123b", "replaced with longer");
})();

// ═════════════════════════════════════════════════════════════════════════════
//  replaceCurrent
// ═════════════════════════════════════════════════════════════════════════════

(function test_replace_current_match() {
    resetState(["hello world"], 11, 0, "world", "earth");
    st.anchor = { x: 6, y: 0 };
    var r = replaceCurrent();
    assert(r, "replaced");
    assertEq(st.buf[0], "hello earth");
    assertEq(st.cx, 11, "cursor at end of replacement");
    assert(st.dirty, "dirty set");
    assertEq(st.anchor, null, "anchor cleared");
})();

(function test_replace_current_no_anchor() {
    resetState(["hello world"], 5, 0, "world", "earth");
    var r = replaceCurrent();
    assert(!r, "no anchor");
})();

(function test_replace_current_mismatch() {
    resetState(["hello world"], 11, 0, "xyz", "abc");
    st.anchor = { x: 6, y: 0 };
    var r = replaceCurrent();
    assert(!r, "selection does not match findText");
    assertEq(st.buf[0], "hello world", "unchanged");
})();

// ═════════════════════════════════════════════════════════════════════════════
//  replaceAll cursor clamping
// ═════════════════════════════════════════════════════════════════════════════

// Inlined replaceAll with cursor clamping (matches fixed find.js)
function replaceAllClamped() {
    if (!st.findText) return 0;
    var count = 0;
    for (var i = 0; i < st.buf.length; i++) {
        var parts = st.buf[i].split(st.findText);
        if (parts.length > 1) {
            count += parts.length - 1;
            st.buf[i] = parts.join(st.replaceText);
        }
    }
    st.anchor = null;
    // Clamp cursor to valid range after replacements
    if (st.cy >= st.buf.length) st.cy = st.buf.length - 1;
    if (st.cx > st.buf[st.cy].length) st.cx = st.buf[st.cy].length;
    if (count) st.dirty = true;
    return count;
}

// Cursor beyond line end after replacing with shorter text
(function test_replace_all_cursor_clamp() {
    resetState(["aaaaaa"], 6, 0, "aa", "");
    var count = replaceAllClamped();
    assertEq(count, 3, "3 pairs of aa");
    assertEq(st.buf[0], "", "all removed");
    assert(st.cx <= st.buf[0].length, "cursor should be clamped to line length");
})();

// Cursor on line 0 with valid position — no change needed
(function test_replace_all_cursor_stays_valid() {
    resetState(["hello world"], 0, 0, "world", "x");
    var count = replaceAllClamped();
    assertEq(count, 1);
    assertEq(st.buf[0], "hello x");
    assertEq(st.cx, 0, "cursor stays at 0");
})();
