// test_asset_rules.js — what PROBLEMS checks a cart's maps and music by
// The real packages/editor/src/asset_rules.ts, bundled into the global AssetRules

(function () {
    const { offSheetText, gidOffSheet, silentPlays, carryOver } = AssetRules;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    // The row names the tile as the MAP tab does, by its sprite
    eq(
        offSheetText({ tile: 300, x: 0, y: 1, cells: 1 }, "ground"),
        "Tile 299 on layer ground is not on the sprite sheet",
        "one cell",
    );
    eq(
        offSheetText({ tile: 300, x: 0, y: 1, cells: 2 }, "ground"),
        "Tile 299 on layer ground is not on the sprite sheet, nor is 1 more cell of the layer",
        "two cells",
    );
    eq(
        offSheetText({ tile: 9, x: 0, y: 0, cells: 41 }, "walls"),
        "Tile 8 on layer walls is not on the sprite sheet, nor are 40 more cells of the layer",
        "many cells",
    );

    // An object is drawn with a tile, or with none: a cell holds a sprite's number plus
    // one, so on a sheet of 8 sprites 8 is the last tile
    eq(
        [0, 1, 8, 9, 700, -3].map((gid) => gidOffSheet(gid, 8)),
        [false, false, false, true, true, true],
        "the tile of an object",
    );

    // The channels that play a sound with no notes: -1 plays none
    {
        const asked = [];
        const has = (sound) => {
            asked.push(sound);
            return sound === 3 || sound === 5;
        };
        const patterns = [
            { ch: [3, -1, -1, -1] },
            { ch: [-1, -1, -1, -1] },
            { ch: [3, 7, 5, 7] },
            { ch: [0, -1, -1, 9] },
        ];
        eq(
            silentPlays(patterns, has),
            [
                { pattern: 2, channel: 1, sound: 7 },
                { pattern: 2, channel: 3, sound: 7 },
                { pattern: 3, channel: 0, sound: 0 },
                { pattern: 3, channel: 3, sound: 9 },
            ],
            "the silent channels",
        );
        // A sound is asked about once, however many channels play it
        eq(asked, [3, 7, 5, 0, 9], "each sound asked about once");
        eq(silentPlays([], has), [], "no patterns");
        eq(
            silentPlays([{ ch: [-1, -1, -1, -1] }], () => false),
            [],
            "patterns that play nothing",
        );
    }
    // The problems found again are the messages they were, with where they lead now
    {
        const row = (kind, place, text, leads) => ({ kind, place, text, go: () => leads });
        const was = [row("MAP", "a 1,1", "tile", 1), row("MUSIC", "p 3", "plays", 2)];
        const [tile, plays] = was;

        eq(
            carryOver(was, [row("MAP", "a 1,1", "tile", 1), row("MUSIC", "p 3", "plays", 2)]),
            null,
            "the same ones",
        );
        eq(carryOver([], []), null, "none, as before");
        const more = carryOver(was, [
            row("MAP", "a 1,1", "tile", 7),
            row("MAP", "b 2,2", "tile", 8),
            row("MUSIC", "p 3", "plays", 9),
        ]);
        eq(
            [more.length, more[0] === tile, more[2] === plays, more[1] === tile],
            [3, true, true, false],
            "one more: the others are the messages they were",
        );
        eq([tile.go(), more[1].go(), plays.go()], [7, 8, 9], "each leads where it does now");
        const fewer = carryOver(more, [row("MUSIC", "p 3", "plays", 2)]);
        eq([fewer.length, fewer[0] === plays], [1, true], "one fewer");
        const turned = carryOver(was, [
            row("MUSIC", "p 3", "plays", 2),
            row("MAP", "a 1,1", "tile", 1),
        ]);
        eq([turned[0] === plays, turned[1] === tile], [true, true], "in another order");

        // Two that read the same stay two messages, each leading to its own place
        const twins = [row("MAP", "a 1,1", "object", 1), row("MAP", "a 1,1", "object", 2)];
        const again = carryOver(twins, [
            row("MAP", "a 1,1", "object", 5),
            row("MAP", "a 1,1", "object", 6),
            row("MAP", "a 1,1", "object", 7),
        ]);
        eq(
            [again[0] === twins[0], again[1] === twins[1], new Set(again).size],
            [true, true, 3],
            "two alike, and a third",
        );
        eq(
            again.map((each) => each.go()),
            [5, 6, 7],
            "each of those alike leads to its own",
        );
        eq(
            carryOver(twins, [row("MAP", "a 1,1", "object", 5), row("MAP", "a 1,1", "object", 6)]),
            null,
            "two alike, as before",
        );
    }
})();
