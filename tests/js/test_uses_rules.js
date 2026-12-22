// test_uses_rules.js — what the code draws and plays, which USES lists
// The real packages/editor/src/uses_rules.ts, bundled into the global UsesRules

(function () {
    const { constsOf, codeUses, blockSprites, usesText } = UsesRules;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }
    const consts = (text) => [...constsOf(text)];
    const uses = (text, known = constsOf(text)) =>
        codeUses(text, known).map((use) => [use.kind, use.value, use.line, use.col]);

    // The constants that are a number or a name, and nothing more
    eq(
        consts(
            [
                "const S_MOTH = 64;",
                "export const S_OIL: number = 0x10",
                "const SND = 'lamp', OTHER = 2;",
                'const TUNE: string = "night";',
                "  const DEEP = 7",
                "const back = `tick`;",
            ].join("\n"),
        ),
        [
            ["S_MOTH", 64],
            ["S_OIL", 16],
            ["SND", "lamp"],
            ["TUNE", "night"],
            ["DEEP", 7],
            ["back", "tick"],
        ],
        "numbers and names",
    );
    // What is worked out is not one, nor a number that is not whole, nor a table
    eq(
        consts(
            [
                "const A = 64 + 1;",
                "const B = 1.5;",
                "const C = { lamp: 3 };",
                "const D = -1;",
                "const E = 'a' + 'b';",
                "const F = `a${1}`;",
                "const G = other;",
                "const H = '';",
                "let I = 3;",
                "x.const J = 4;",
                "const K = 8 as number;",
                "const L = 9 // the ninth",
                "const M = 1e3;",
                "const N = 12n;",
            ].join("\n"),
        ),
        // ... but one that is said to be of a type is what it is
        [
            ["K", 8],
            ["L", 9],
        ],
        "only plain ones",
    );
    // In a comment or in quotes it is not code
    eq(
        consts("// const A = 1;\n/* const B = 2; */ 'const C = 3;'\nconst D = 4;"),
        [["D", 4]],
        "code only",
    );
    // Made twice with two values, a name tells nothing; twice with one, it does
    eq(
        consts("const A = 1;\nfunction f() { const A = 2; }\nconst B = 5;\n{ const B = 5; }"),
        [["B", 5]],
        "made twice",
    );
    eq(
        consts("const A = 3\r\nconst B = 4\r\n"),
        [
            ["A", 3],
            ["B", 4],
        ],
        "with Windows line ends",
    );
    eq(consts(""), [], "of nothing");

    // The calls that draw or play, by a number, a name, or a constant
    eq(
        uses(
            [
                "const S_MOTH = 64;",
                "const SND = 'lamp';",
                "function _draw() {",
                "    gfx.spr(3, 0, 0);",
                "    gfx.spr(S_MOTH, x, y);",
                "    gfx.sprRot( 0x11 , x, y, 1);",
                "    gfx.sprAffine(S_MOTH, x, y, 1, 0);",
                "    sfx.play('oil');",
                "    sfx.play(SND, 2);",
                "    sfx.play(5);",
                '    mus.play("night");',
                "    mus.play(2)",
                "}",
            ].join("\n"),
        ),
        [
            ["sprite", 3, 4, 13],
            ["sprite", 64, 5, 13],
            ["sprite", 17, 6, 17],
            ["sprite", 64, 7, 19],
            ["sound", "oil", 8, 14],
            ["sound", "lamp", 9, 14],
            ["sound", 5, 10, 14],
            ["pattern", "night", 11, 14],
            ["pattern", 2, 12, 14],
        ],
        "each call",
    );
    // A sum counts by its first part; other sums, and what else is worked out, do not
    eq(
        uses(
            [
                "const S = 64;",
                "gfx.spr(S + frame, x, y);",
                "gfx.spr(8 + frame, x, y);",
                "gfx.spr(S * 2, x, y);",
                "gfx.spr(S - 1, x, y);",
                "gfx.spr(frame + S, x, y);",
                "gfx.spr(S.x, x, y);",
                "gfx.spr(S(), x, y);",
                "gfx.spr(tiles[S], x, y);",
                "gfx.spr(unknown, x, y);",
                "gfx.spr();",
                "gfx.spr(1.5, x, y);",
                "gfx.spr(-1, x, y);",
                "sfx.play('a' + n);",
                "sfx.play(`a${n}`);",
                "sfx.play('');",
            ].join("\n"),
        ),
        [
            ["sprite", 64, 2, 9],
            ["sprite", 8, 3, 9],
        ],
        "what is worked out",
    );
    // A sprite has no name, and a name is no sprite
    eq(
        uses("const S = 'moth';\ngfx.spr(S, 0, 0);\ngfx.spr('moth');\nsfx.play(S);"),
        [["sound", "moth", 4, 10]],
        "names",
    );
    // Other functions, other things' functions, comments and quotes are not calls
    eq(
        uses(
            [
                "gfx.sspr(3, 0, 0);",
                "gfx.sprBatch(3);",
                "gfx.spry(3);",
                "my.gfx.spr(3);",
                "mygfx.spr(3);",
                "this.sfx.play(3);",
                "// gfx.spr(3);",
                "'gfx.spr(3)';",
                "map.load(3);",
                "sfx.stop(3);",
            ].join("\n"),
        ),
        [],
        "not calls",
    );
    // Spread over lines, with comments between, and with Windows line ends
    eq(
        uses("gfx . spr (\n  /* the moth */ 7 ,\n 0, 0)"),
        [["sprite", 7, 2, 18]],
        "spread over lines",
    );
    eq(
        uses("x = 1;\r\ngfx.spr(7);\r\ngfx.spr(8);"),
        [
            ["sprite", 7, 2, 9],
            ["sprite", 8, 3, 9],
        ],
        "Windows",
    );
    eq(
        uses("gfx.spr(1); gfx.spr(2);\ngfx.spr(3);"),
        [
            ["sprite", 1, 1, 9],
            ["sprite", 2, 1, 21],
            ["sprite", 3, 2, 9],
        ],
        "two in a line",
    );
    // The constants may be another file's
    eq(
        uses("gfx.spr(S_OIL, 0, 0);", new Map([["S_OIL", 12]])),
        [["sprite", 12, 1, 9]],
        "given constants",
    );
    eq(uses("gfx.spr(S_OIL, 0, 0);", new Map()), [], "with none");

    // The sprites of a block, as far as they are on the sheet
    eq(blockSprites(64, 1, 1, 16, 256), [64], "one sprite");
    eq(blockSprites(64, 2, 2, 16, 256), [64, 65, 80, 81], "a block");
    eq(blockSprites(15, 2, 2, 16, 256), [15, 31], "at the sheet's right edge");
    eq(blockSprites(254, 2, 2, 16, 256), [254, 255], "at its end");
    eq(blockSprites(3, 0, 0, 16, 256), [3], "a size of none is one");
    eq(
        [
            blockSprites(-1, 1, 1, 16, 256),
            blockSprites(3, 1, 1, 0, 256),
            blockSprites(300, 1, 1, 16, 256),
        ],
        [[], [], []],
        "none",
    );

    // The list's first line
    eq(usesText(0, 0, 0, 0), "No uses", "none");
    eq(usesText(1, 1, 0, 0), "1 use in 1 map layer", "one");
    eq(usesText(10, 2, 0, 1), "10 uses in 2 map layers and 1 code file", "the board's");
    eq(usesText(7, 0, 3, 2), "7 uses in 3 patterns and 2 code files", "of a sound");
    eq(usesText(6, 1, 2, 3), "6 uses in 1 map layer, 2 patterns and 3 code files", "all three");
    eq(usesText(4, 0, 0, 1), "4 uses in 1 code file", "code only");
})();
