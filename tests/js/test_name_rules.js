// test_name_rules.js — the names the code asks for, which PROBLEMS checks
// The real packages/editor/src/name_rules.ts, bundled into the global NameRules

(function () {
    const { namedCalls, nearName, unknownText, unknownCalls } = NameRules;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }
    const calls = (text) => namedCalls(text).calls.map((c) => [c.kind, c.name, c.line, c.col]);

    // The four functions that take a name, in quotes of each kind; the place is the name's
    eq(
        calls(
            [
                "function _init() {",
                "    sfx.play('lamp');",
                '    mus.play("night", 1);',
                "    map.load(`attic`);",
                "  gfx.font('tall' , 'bold');",
                "}",
            ].join("\n"),
        ),
        [
            ["sound", "lamp", 2, 15],
            ["pattern", "night", 3, 15],
            ["map", "attic", 4, 15],
            ["font", "tall", 5, 13],
        ],
        "the four calls",
    );
    // Spaces and line ends may stand anywhere between the parts
    eq(calls("sfx . play (\n  'a b'\n)"), [["sound", "a b", 2, 4]], "spread over lines");
    eq(calls("x = 1;\r\nsfx.play('a');\r\n"), [["sound", "a", 2, 11]], "with Windows line ends");
    eq(
        calls("sfx.play('a'); sfx.play('b');\nsfx.play('c');"),
        [
            ["sound", "a", 1, 11],
            ["sound", "b", 1, 26],
            ["sound", "c", 2, 11],
        ],
        "two on a line",
    );

    // A number, a variable and a name put together are not names to look at
    eq(calls("sfx.play(3); sfx.play(name); sfx.play();"), [], "no text in quotes");
    eq(calls("sfx.play('step' + n); sfx.play('a'.trim())"), [], "more after the quotes");
    eq(calls("sfx.play(`step${n}`); mus.play(`a${1}b`, 0)"), [], "a template with code in it");
    eq(calls("sfx.play('it\\'s'); sfx.play('')"), [], "one with a backslash, and an empty one");
    eq(calls("sfx.play('open\n')"), [], "quotes that are not shut on their line");
    eq(calls("sfx.play('open"), [], "quotes that are not shut at all");
    // A comment may stand where a space may
    eq(calls("sfx.play(/* which */ 'a')"), [["sound", "a", 1, 23]], "a comment before the name");
    eq(
        calls("sfx.play(\n  // why\n  'a' /* x */ , 2)"),
        [["sound", "a", 3, 4]],
        "comments on both sides",
    );
    eq(calls("sfx.play(/ 'a')"), [], "a slash is not a comment");
    eq(calls("sfx.play(/* open 'a')"), [], "a comment that is not shut");
    eq(calls("sfx.play('a' // , \n + b)"), [], "more after a comment");
    // Another thing's function of the same name is not the engine's
    eq(
        calls("this.sfx.play('a'); my$sfx.play('b'); xsfx.play('c'); a.map.load('d')"),
        [],
        "others",
    );
    eq(calls("sfx.playing('a'); sfx.stop('a'); map.loaded('b')"), [], "other functions");
    // What is in a comment or in quotes is not code
    eq(calls("// sfx.play('a')\n/* mus.play('b') */ const t = \"map.load('c')\";"), [], "not code");
    eq(calls("const t = `${sfx.play('a')}`;"), [["sound", "a", 1, 24]], "the code of a template");
    // A size of the built-in font is not a font's name
    eq(
        calls("gfx.font('sm'); gfx.font('xl', 'mavee'); gfx.font('small')"),
        [["font", "small", 1, 52]],
        "sizes",
    );
    // The first argument only
    eq(calls("sfx.play(2, 'lamp')"), [], "a later argument");

    // A game that makes maps gives them names that no file has
    eq(namedCalls("map.load('a')").makesMaps, false, "no map made");
    eq(namedCalls("map.create(8, 8, 'made'); map.load('made')").makesMaps, true, "a map made");
    eq(namedCalls("// map.create(8, 8)").makesMaps, false, "not in a comment");
    eq(namedCalls("level.map.create(8, 8)").makesMaps, false, "not another thing's");
    eq(calls("map.create(8, 8, 'made')"), [], "making one asks for no name");

    // The calls whose name nothing has; a kind with null is not looked at
    {
        const list = namedCalls(
            "sfx.play('lamp'); sfx.play('lampp'); mus.play('x'); map.load('y')",
        ).calls;
        const names = { sound: ["", "lamp"], pattern: [], map: null, font: [] };
        eq(
            unknownCalls(list, names).map((c) => c.name),
            ["lampp", "x"],
            "unknown names",
        );
        eq(unknownCalls(list, { ...names, map: ["z"] }).length, 3, "the maps looked at too");
        eq(
            unknownCalls(list, { ...names, sound: ["lampp", "lamp"], pattern: ["x"] }),
            [],
            "all there",
        );
    }

    // The name that was meant: few letters off, and fewer than are right
    eq(nearName("lampp", ["door", "lamp", "lamps2"]), "lamp", "one letter more");
    eq(nearName("lmap", ["lamp"]), "lamp", "two letters turned");
    eq(nearName("Lamp", ["lamp", "Lamb"]), "lamp", "only the capital");
    eq(nearName("jump", ["jump2", "jmp", "bump"]), "jump2", "the first of those as near");
    eq(nearName("lamp", ["lantern", "door"]), "", "none near");
    eq(nearName("ab", ["cd", "a"]), "", "a short name is not another short one");
    eq(nearName("go", ["Go"]), "Go", "but for its capital");
    eq(nearName("lamp", ["", ""]), "", "no names");
    eq(nearName("abcdef", ["abc"]), "", "too much shorter");

    // What the row says
    {
        const call = { kind: "sound", name: "lampp", line: 1, col: 1 };
        eq(
            unknownText(call, ["lamp"]),
            "No sound is named lampp: did you mean lamp?",
            "with one near",
        );
        eq(unknownText(call, ["door"]), "No sound is named lampp", "with none near");
        eq(unknownText({ ...call, kind: "pattern" }, []), "No pattern is named lampp", "a pattern");
    }

    // A long file is gone through once, in lines or as one line: the work grows with the
    // text, not with its square
    for (const line of ["sfx.play('lamp'); // a note\n", "sfx.play('lamp'); /* a note */ "]) {
        const text = line.repeat(4000);
        const lines = line.endsWith("\n");
        let read = 0;
        const indexOf = String.prototype.indexOf;
        String.prototype.indexOf = function (what, from) {
            const at = indexOf.call(this, what, from);
            read += (at < 0 ? this.length : at) - (from || 0);
            return at;
        };
        let found;
        try {
            found = namedCalls(text).calls;
        } finally {
            String.prototype.indexOf = indexOf;
        }
        eq(
            [found.length, found[3999].line, found[3999].col],
            lines ? [4000, 4000, 11] : [4000, 1, 3999 * line.length + 11],
            "every call of a long file",
        );
        if (read > 4 * text.length) {
            throw new Error(`a long file: ${read} characters searched of ${text.length}`);
        }
    }
})();
