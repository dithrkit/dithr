// test_limit_rules.js — when a limit's bar turns amber or red, when PROBLEMS lists it, and its words
// The real packages/editor/src/limit_rules.ts, bundled into the global LimitRules

(function () {
    const {
        NEAR,
        PROBLEM_AT,
        limitTone,
        limitWarns,
        limitBarW,
        limitText,
        limitTip,
        limitProblemText,
    } = LimitRules;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    eq([NEAR, PROBLEM_AT], [0.8, 0.9], "the thresholds");

    // Room, then amber from 80% with full included, then red past the limit
    eq(limitTone(0, 32), "room", "none used");
    eq(limitTone(25, 32), "room", "under 80%");
    eq(limitTone(26, 32), "near", "80% and more: 25.6 of 32");
    eq(limitTone(32, 32), "near", "full is near, not past");
    eq(limitTone(33, 32), "past", "past the limit");
    eq(limitTone(0, 0), "room", "a limit of nothing, unused");

    // PROBLEMS from 90%
    const of = (kind, used, most) => limitWarns({ kind, used, most });
    eq(of("maps", 28, 32), false, "under 90%");
    eq(of("maps", 29, 32), true, "28.8 of 32 is 90%");
    eq(of("fonts", 16, 16), true, "full");
    eq(of("sprites", 1100, 1024), true, "past");
    eq(of("sounds", 0, 0), false, "a limit of nothing");
    // A limit of one map only past it: a map may have all its layers
    eq(of("layers", 6, 6), false, "a map's layers, full");
    eq(of("layers", 7, 6), true, "a map's layers, past");
    eq(of("mapSize", 1000, 1024), false, "a large map");
    eq(of("mapSize", 1025, 1024), true, "a map too large");
    eq(of("objects", 2048, 2048), false, "a layer's objects, full");
    eq(of("objects", 2049, 2048), true, "a layer's objects, past");

    // The bar: a pixel for any use, all of it when full or past
    eq(limitBarW(0, 2048, 100), 0, "nothing used");
    eq(limitBarW(1, 2048, 100), 1, "a little shows");
    eq(limitBarW(1024, 2048, 100), 50, "half");
    eq(limitBarW(2048, 2048, 100), 100, "full");
    eq(limitBarW(4000, 2048, 100), 100, "past fills it");
    eq(limitBarW(5, 10, 0), 0, "no room");

    // The words
    eq(limitText({ kind: "objects", used: 330, most: 2048 }), "330 of 2048", "a count");
    eq(
        limitText({ kind: "mapSize", used: 320, most: 1024 }),
        "320 of 1024 tiles",
        "a map's length",
    );
    eq(
        limitTip({ kind: "layers", used: 6, most: 6, map: "indoors" }),
        "The most layers of a map, on indoors",
        "a tip names the map",
    );
    eq(
        limitProblemText({ kind: "layers", used: 6, most: 6, map: "indoors" }),
        "Map indoors has 6 of the 6 layers a map can have",
        "layers",
    );
    eq(
        limitProblemText({ kind: "objects", used: 1900, most: 2048, map: "town", layer: "things" }),
        "Layer things of map town holds 1900 of the 2048 objects a layer can",
        "objects",
    );
    eq(
        limitProblemText({ kind: "sounds", used: 240, most: 256 }),
        "240 of the 256 sounds have notes",
        "sounds",
    );
    eq(
        limitProblemText({ kind: "buttons", used: 30, most: 32 }),
        "The game has 30 of the 32 buttons it can have",
        "buttons",
    );

    // The cart file: in MiB, rounded up so that just past the limit never reads as it
    const MIB = 1024 * 1024;
    const file = { kind: "cartFile", used: 3.9e6, most: 4 * MIB, alone: 300000 };
    eq(limitText(file), "3.72 of 4 MiB", "a cart file");
    eq(limitText({ ...file, used: 4 * MIB + 1 }), "4.01 of 4 MiB", "just past");
    eq(limitWarns(file), true, "93% of a cart file");
    eq(
        limitProblemText(file),
        "As a cartridge picture the cart takes 3.72 of the 4 MiB a cart file can",
        "cart file",
    );
    eq(
        limitTip(file),
        "The cart as export packs it, as a cartridge picture: the largest file it makes. " +
            "As a .dithr file, 0.29 MiB. Counted when a file is saved",
        "a cart file's tip has the .dithr file",
    );
    // One not counted says why, and is no problem
    const none = { kind: "cartFile", used: 0, most: 0, none: "only dithrkit dev counts it" };
    eq(limitText(none), "-", "not counted");
    eq(limitWarns(none), false, "not counted is no problem");
    eq(limitTip(none), "Not counted: only dithrkit dev counts it", "why not");

    // A sheet with more cells than the engine draws: the row and PROBLEMS say both
    const cells = { kind: "sprites", used: 1280, most: 1024 };
    eq(limitText(cells), "1280 cells, 1024 drawn", "cells past the sprites drawn");
    eq(
        limitText({ kind: "sprites", used: 16384, most: 1024 }).length,
        23,
        "the longest a row says",
    );
    eq(limitText({ kind: "sprites", used: 1024, most: 1024 }), "1024 of 1024", "full is not past");
    eq(
        limitProblemText(cells),
        "The sprite sheet has 1280 cells, and the engine draws the first 1024",
        "PROBLEMS for cells past",
    );
    eq(
        limitTip(cells),
        "Cells of the sprite sheet: the engine draws the first 1024 as sprites. " +
            "The rest are shaded on the sheet",
        "the tip says where they are",
    );

    // What the game reaches: the most, with now in the tip
    const tweens = { kind: "tweens", used: 9, most: 256, now: 3 };
    eq(limitText(tweens), "9 of 256", "the game's tweens");
    eq(
        limitTip(tweens),
        "Tweens running at once. The most since the game started; 3 now.",
        "the tip says now",
    );
    eq(limitText({ kind: "saveValue", used: 48, most: 4095 }), "48 of 4095 bytes", "in bytes");
    const memory = { kind: "memory", used: 2.01, most: 64, now: 1.5 };
    eq(limitText(memory), "2.1 of 64 MiB", "memory rounds up to a tenth");
    eq(
        limitTip(memory),
        "What the game's code holds, of runtime.memoryLimitMB. The most since the game " +
            "started; 1.5 MiB now.",
        "memory's tip",
    );
    // Past the limit is red, and the tip says why
    const refused = { kind: "particles", used: 2000, most: 1024, now: 1024 };
    eq(limitTone(refused.used, refused.most), "past", "refused particles are red");
    eq(
        limitTip(refused),
        "Particles alive at once. The most since the game started; 1024 now. " +
            "Past the limit: some were refused or dropped.",
        "a refusal's tip",
    );
})();
