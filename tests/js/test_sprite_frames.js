// test_sprite_frames.js — the frames of an animation in the sprite tab
// The real packages/editor/src/sprite_frames.ts, bundled into the global SpriteFrames

(function () {
    const { FRAMES_MAX, frameList, frameOn, frameOfStep, frameUnder, roundSteps } = SpriteFrames;
    const { fitBlock, nextBlock, prevBlock, rowsOn } = SpriteFrames;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }

    const ones = { cols: 16, rows: 8, w: 1, h: 1 };
    const twos = { cols: 16, rows: 8, w: 2, h: 2 };

    // Single tiles: every sprite from one to the other, on over the end of a row
    eq(frameList(14, 17, ones), [14, 15, 16, 17], "single tiles");
    eq(frameList(5, 5, ones), [5], "one frame");
    eq(frameList(5, 3, ones), [5], "an end before the start");

    // Blocks: a block along, then the next row of blocks
    eq(frameList(4, 10, twos), [4, 6, 8, 10], "blocks along a row");
    eq(frameList(4, 9, twos), [4, 6, 8], "an end inside a block");
    eq(frameList(12, 34, twos), [12, 14, 32, 34], "blocks over two rows");
    // A sheet whose last column has no room for a block
    eq(frameList(0, 12, { cols: 5, rows: 6, w: 2, h: 2 }), [0, 2, 10, 12], "a column left over");
    // Nothing after the last row of blocks
    eq(frameList(110, 127, twos), [110], "the end of the sheet");
    eq(frameList(0, 5, { cols: 0, rows: 0, w: 1, h: 1 }), [], "no sheet");
    eq(
        frameList(0, 99999, { cols: 400, rows: 400, w: 1, h: 1 }).length,
        FRAMES_MAX,
        "as many as an animation has",
    );

    eq(frameOn(4, 3, twos), 10, "three frames on");
    eq(frameOn(110, 1, twos), 110, "none after the last");
    eq(frameOn(126, 3, ones), 127, "as far as the sheet goes");

    // A block kept on the sheet
    const odd = { cols: 5, rows: 6, w: 2, h: 2 };
    eq(
        [0, 15, 127, 112, 200].map((i) => fitBlock(i, twos)),
        [0, 14, 110, 96, 104],
        "kept on the sheet",
    );
    eq(fitBlock(7, { cols: 2, rows: 1, w: 4, h: 4 }), 0, "a block larger than the sheet");
    eq(fitBlock(3, { cols: 0, rows: 0, w: 1, h: 1 }), 0, "kept on no sheet");

    // A block on and a block back, over the ends of the rows
    const go = (step, from, sheet, count) => {
        const seen = [from];
        for (let i = 0; i < count; i++) seen.push(step(seen[i], sheet));
        return seen;
    };
    eq(go(nextBlock, 12, twos, 2), [12, 14, 32], "on to the next row of blocks");
    eq(go(prevBlock, 32, twos, 2), [32, 14, 12], "and back");
    eq(go(nextBlock, 0, odd, 6), [0, 2, 10, 12, 20, 22, 22], "the last block stays");
    eq(go(prevBlock, 22, odd, 6), [22, 20, 12, 10, 2, 0, 0], "the first block stays");
    eq(go(prevBlock, 3, twos, 3), [3, 1, 0, 0], "the first from a block between two");
    eq(go(nextBlock, 13, ones, 4), [13, 14, 15, 16, 17], "a tile on");

    // A row of blocks, or none where the sheet ends
    eq([rowsOn(4, 1, twos), rowsOn(36, -1, twos)], [36, 4], "a row");
    eq([rowsOn(4, -1, twos), rowsOn(100, 1, twos)], [4, 100], "no row");

    // The frame of each step of a round
    const round = (count, back, loop) =>
        Array.from({ length: roundSteps(count, back, loop) }, (_, at) => frameOfStep(at, count));
    eq(round(4, false, true), [0, 1, 2, 3], "round and round");
    eq(round(4, true, true), [0, 1, 2, 3, 2, 1], "there and back, again and again");
    eq(round(4, true, false), [0, 1, 2, 3, 2, 1, 0], "there and back once");
    eq(round(2, true, true), [0, 1], "there and back over two");
    eq(round(1, true, false), [0], "one frame, back");
    eq(round(1, false, true), [0], "one frame");

    // The frame that plays before one, which onion skin shows under it
    const under = (count, loop, back) =>
        Array.from({ length: count }, (_, at) => frameUnder(at, count, loop, back));
    eq(under(4, true, false), [3, 0, 1, 2], "round and round: the last is before the first");
    eq(under(4, false, false), [-1, 0, 1, 2], "once: nothing is before the first");
    eq(under(4, true, true), [1, 0, 1, 2], "there and back: the second is before the first");
    eq(under(4, false, true), [-1, 0, 1, 2], "there and back once");
    eq(under(1, true, false), [-1], "one frame has none");
    eq([frameUnder(-1, 4, true, false), frameUnder(4, 4, true, false)], [-1, -1], "not a frame");
})();
