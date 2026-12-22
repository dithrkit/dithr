// test_goto_find.js — how GO TO matches names, and their order
// The real packages/editor/src/goto_find.ts, bundled into the global GotoFind

(function () {
    const { matchOf, matchAt, findNamed, numberIn, WHOLE, START, INSIDE, NONE } = GotoFind;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    // The whole name, its start, anywhere else, or not at all; case ignored
    eq(matchOf("bell", "bell"), WHOLE, "the whole name");
    eq(matchOf("Bell", "bELL"), WHOLE, "case is ignored");
    eq(matchOf("bellhead", "bell"), START, "the start");
    eq(matchOf("atBell", "bell"), INSIDE, "inside");
    eq(matchOf("peal", "bell"), NONE, "not in it");
    eq(matchOf("bell", "bellhead"), NONE, "longer than the name");
    // Spaces round what is typed are not looked for; an empty text finds nothing
    eq(matchOf("bell", "  bell "), WHOLE, "spaces round it");
    eq(matchOf("great key", "t k"), INSIDE, "a space inside it is");
    eq(matchOf("bell", ""), NONE, "nothing typed");
    eq(matchOf("bell", "   "), NONE, "only spaces");
    // Letters apart do not match
    eq(matchOf("updateEnemies", "upE"), NONE, "letters apart");

    // Where it is, to light it
    eq(matchAt("hour-bell", "BELL"), { at: 5, len: 4 }, "lit where it is");
    eq(matchAt("hour-bell", " bell"), { at: 5, len: 4 }, "without the spaces");
    eq(matchAt("peal", "bell"), null, "nothing to light");
    eq(matchAt("bell", ""), null, "nothing typed");

    // The whole name first, then the start, then the rest; then by tab, then as given
    const things = [
        { tab: 4, name: "gravebell" },
        { tab: 0, name: "atBell" },
        { tab: 3, name: "bellhead" },
        { tab: 4, name: "bell" },
        { tab: 3, name: "bell" },
        { tab: 0, name: "ringBells" },
        { tab: 3, name: "door" },
        { tab: 3, name: "den-bell" },
    ];
    const rows = (text) => findNamed(things, text).map((each) => `${each.tab}${each.name}`);
    eq(
        rows("bell"),
        ["3bell", "4bell", "3bellhead", "0atBell", "0ringBells", "3den-bell", "4gravebell"],
        "best first",
    );
    eq(rows("BELLS"), ["0ringBells"], "case is ignored in the list");
    eq(rows("x"), [], "nothing found");
    eq(rows(""), [], "nothing typed");
    // What was given is not changed
    eq(things[0].name, "gravebell", "the things as they were");

    // A number: only digits, spaces round them aside
    eq(numberIn("12"), 12, "a number");
    eq(numberIn(" 7 "), 7, "spaces round it");
    eq(numberIn("0"), 0, "nought");
    eq(numberIn("1e3"), null, "not only digits");
    eq(numberIn("-3"), null, "no sign");
    eq(numberIn("1 2"), null, "two numbers");
    eq(numberIn(""), null, "nothing");
    eq(numberIn("1234567"), null, "too long to be a line");
})();

// Groups: a row each, with its things under it while it is open; each thing counts
(function () {
    const { rowsOf, countOf } = GotoFind;
    const found = [
        {
            tab: 3,
            name: "bell",
            key: "tower:bell",
            group: [
                { tab: 3, name: "bell 1" },
                { tab: 3, name: "bell 2" },
            ],
        },
        { tab: 4, name: "bell" },
        { tab: 3, name: "bellhead", key: "barrow:bellhead", group: [{ tab: 3, name: "head" }] },
    ];
    const shown = (open) =>
        rowsOf(found, new Set(open))
            .map((row) => `${row.thing.name}@${row.parent}`)
            .join();

    if (shown([]) !== "bell@-1,bell@-1,bellhead@-1") throw new Error(`all shut: ${shown([])}`);
    if (shown(["tower:bell"]) !== "bell@-1,bell 1@0,bell 2@0,bell@-1,bellhead@-1") {
        throw new Error(`one open: ${shown(["tower:bell"])}`);
    }
    if (
        shown(["tower:bell", "barrow:bellhead"]) !==
        "bell@-1,bell 1@0,bell 2@0,bell@-1,bellhead@-1,head@4"
    ) {
        throw new Error(`both open: ${shown(["tower:bell", "barrow:bellhead"])}`);
    }
    if (countOf(found) !== 4) throw new Error(`count: ${countOf(found)}`);
    if (countOf([]) !== 0) throw new Error("nothing found");
})();
