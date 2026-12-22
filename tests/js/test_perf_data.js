// test_perf_data.js — what the game's frames took, as the PERFORMANCE page counts it
// The real packages/editor/src/perf_data.ts, bundled into the global PerfData

(function () {
    const { Perf, PARTS, GRAPH_FRAMES, NOW_SPAN, MOST_MARKERS, msText, fpsText, memoryText } =
        PerfData;

    function eq(got, want, msg) {
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
    }
    const near = (got, want, msg) => {
        if (Math.abs(got - want) > 1e-6) throw new Error(`${msg}: expected ${want}, got ${got}`);
    };
    let number = 0;
    const frame = (update, fixed, draw, more = {}) => ({
        frame: ++number,
        dt: 0.1,
        fps: 0,
        update,
        fixed,
        draw,
        markers: {},
        ...more,
    });
    const stat = (perf, part) => {
        const one = perf.stat(part);
        return [one.now, one.avg, one.worst].map((ms) => Math.round(ms * 1000) / 1000);
    };

    eq(PARTS, ["update", "fixed", "draw"], "the parts, as they are stacked");

    // Nothing counted: nothing to show, and nothing divides by nothing
    {
        const perf = new Perf();
        eq([perf.count, perf.target, perf.budget()], [0, 0, 0], "an empty count");
        eq(stat(perf), [0, 0, 0], "an empty frame time");
        eq(perf.fps(), { now: 0, avg: 0, worst: 0 }, "no frames a second");
        eq(perf.markerStats(), [], "no markers");
        eq([perf.graphCount(), perf.graphWorst(0)], [0, 0], "an empty graph");
        perf.take([], 60);
        eq([perf.count, perf.target], [0, 60], "no frames, and the rate the game asks for");
        near(perf.budget(), 1000 / 60, "the time one frame may take");
    }

    // A frame's time is its three parts; each has its mean and its worst
    {
        const perf = new Perf();
        perf.take([frame(1, 2, 3), frame(3, 0, 7)], 50);
        eq(perf.count, 2, "two frames");
        eq(perf.budget(), 20, "the time a frame may take at 50 a second");
        // In the first half second "now" is the mean so far
        eq(stat(perf), [8, 8, 10], "the whole frame");
        eq(stat(perf, "update"), [2, 2, 3], "update");
        eq(stat(perf, "fixed"), [1, 1, 2], "fixed");
        eq(stat(perf, "draw"), [5, 5, 7], "draw");

        // Half a second of the game's time ends a span: "now" holds its mean until the next ends
        eq(NOW_SPAN, 0.5, "the span of now");
        perf.take([frame(1, 0, 0), frame(1, 0, 0)], 50);
        eq(stat(perf, "update"), [1.5, 1.5, 3], "four frames in, none over half a second");
        perf.take([frame(9, 0, 0)], 50);
        eq(stat(perf, "update"), [3, 3, 9], "the span's mean, once it has ended");
        perf.take([frame(30, 0, 0), frame(0, 0, 0)], 50);
        eq(stat(perf, "update"), [3, 6.429, 30], "now stands until the next span ends");
        eq(stat(perf), [5.4, 8.143, 30], "the frame");
        perf.take([frame(0, 0, 0), frame(0, 0, 0), frame(0, 0, 0)], 50);
        eq(stat(perf, "update"), [6, 4.5, 30], "the second span");
        eq(stat(perf, "draw")[0], 0, "each part has its own");
    }

    // A long frame ends a span by itself
    {
        const perf = new Perf();
        perf.take([frame(4, 0, 0, { dt: 0.7 }), frame(8, 0, 0, { dt: 0.01 })], 60);
        eq(stat(perf, "update"), [4, 6, 8], "one frame of over half a second");
    }

    // Frames a second: the engine's count as each frame ended; one of 0 is not known yet
    {
        const perf = new Perf();
        perf.take([frame(1, 0, 0), frame(1, 0, 0)], 60);
        eq(perf.fps(), { now: 0, avg: 0, worst: 0 }, "the first second has none");
        perf.take([frame(1, 0, 0, { fps: 60 }), frame(1, 0, 0, { fps: 60 })], 60);
        eq(perf.fps(), { now: 60, avg: 60, worst: 60 }, "the first count");
        perf.take([frame(1, 0, 0, { fps: 45 })], 60);
        eq(perf.fps(), { now: 45, avg: 55, worst: 45 }, "a slow second");
        perf.take([frame(1, 0, 0, { fps: 75 })], 60);
        eq(perf.fps(), { now: 75, avg: 60, worst: 45 }, "the worst is the fewest, and stays");
    }

    // Markers: each by its name, in the order first ended, over the frames that had it
    {
        const perf = new Perf();
        perf.take(
            [
                frame(1, 0, 0, { markers: { dark: 2, moths: 1 } }),
                frame(1, 0, 0, { markers: { dark: 6 } }),
                frame(1, 0, 0, { markers: { lamps: 0.5, moths: 3 } }),
            ],
            60,
        );
        eq(
            perf.markerStats(),
            [
                { name: "dark", avg: 4, worst: 6 },
                { name: "moths", avg: 2, worst: 3 },
                { name: "lamps", avg: 0.5, worst: 0.5 },
            ],
            "three markers",
        );
        // A name made anew each frame does not go on for ever
        for (let at = 0; at < 2 * MOST_MARKERS; ++at) {
            perf.take([frame(1, 0, 0, { markers: { [`m${at}`]: 1, dark: 8 } })], 60);
        }
        const all = perf.markerStats();
        eq(all.length, MOST_MARKERS, "no more markers than are told apart");
        eq([all[0].name, all[0].worst, all[3].name], ["dark", 8, "m0"], "those known go on");
        eq(all[MOST_MARKERS - 1].name, `m${MOST_MARKERS - 4}`, "the last one taken in");
    }

    // The graph: the last frames, newest first, and no more than are kept
    {
        const perf = new Perf();
        perf.take([frame(1, 2, 3), frame(4, 5, 6), frame(7, 8, 9)], 60);
        eq(perf.graphCount(), 3, "three frames to draw");
        eq(perf.graphCount(2), 2, "as many as there is room for");
        eq(perf.graphCount(-1), 0, "no room");
        eq(
            [0, 1, 2].map((back) => [0, 1, 2].map((part) => perf.graphAt(back, part))),
            [
                [7, 8, 9],
                [4, 5, 6],
                [1, 2, 3],
            ],
            "the newest is first",
        );
        eq(
            [perf.graphWorst(3), perf.graphWorst(2), perf.graphWorst(1)],
            [24, 24, 24],
            "the longest",
        );
        perf.take([frame(1, 1, 1)], 60);
        eq(
            [perf.graphWorst(1), perf.graphWorst(2), perf.graphWorst(4)],
            [3, 24, 24],
            "of those asked",
        );

        const many = [];
        for (let at = 0; at < GRAPH_FRAMES + 10; ++at) many.push(frame(at, 0, 0));
        perf.take(many, 60);
        eq(perf.count, GRAPH_FRAMES + 14, "every frame is counted");
        eq(perf.graphCount(), GRAPH_FRAMES, "the graph keeps the last ones");
        eq(
            [perf.graphAt(0, 0), perf.graphAt(1, 0), perf.graphAt(GRAPH_FRAMES - 1, 0)],
            [GRAPH_FRAMES + 9, GRAPH_FRAMES + 8, 10],
            "round its end",
        );
        eq(perf.graphWorst(GRAPH_FRAMES), GRAPH_FRAMES + 9, "the longest kept");
        eq(perf.stat("update").worst, GRAPH_FRAMES + 9, "the worst of all");
    }

    // A copy stands still while the numbers go on
    {
        const perf = new Perf();
        perf.take([frame(1, 2, 3, { fps: 60, markers: { dark: 2 } })], 60);
        const held = perf.copy();
        perf.take([frame(10, 20, 30, { fps: 30, markers: { dark: 9, more: 1 } })], 30);
        for (let at = 0; at < 6; ++at) perf.take([frame(10, 20, 30)], 30);
        eq([held.count, held.target, held.budget()], [1, 60, 1000 / 60], "the copy's count");
        eq(stat(held), [6, 6, 6], "the copy's frame");
        eq(stat(held, "fixed"), [2, 2, 2], "the copy's parts");
        eq(held.fps(), { now: 60, avg: 60, worst: 60 }, "the copy's frames a second");
        eq(held.markerStats(), [{ name: "dark", avg: 2, worst: 2 }], "the copy's markers");
        eq([held.graphCount(), held.graphAt(0, 2)], [1, 3], "the copy's graph");
        eq([perf.count, stat(perf)[2], perf.graphAt(0, 2)], [8, 60, 30], "the numbers went on");
        // And the copy counts on its own
        held.take([frame(0, 0, 0)], 60);
        eq([held.count, perf.count], [2, 8], "a copy is its own");
        // Its graph too, when the numbers have gone all the way round theirs
        const round = [];
        for (let at = 0; at < GRAPH_FRAMES; ++at) round.push(frame(0, 0, 77));
        perf.take(round, 30);
        eq([held.graphAt(0, 2), held.graphAt(1, 2)], [0, 3], "the copy's graph is its own");
    }

    // The page's text
    eq(
        [0, 0.04, 8.44, 8.46, 21.3, 99.94, 99.95, 104.4, 1234.5].map(msText),
        ["0.0", "0.0", "8.4", "8.5", "21.3", "99.9", "100", "104", "1235"],
        "milliseconds",
    );
    eq([0, 59.4, 59.5, 60, 143.9].map(fpsText), ["-", "59", "60", "60", "144"], "frames a second");
    const mb = 1024 * 1024;
    eq(
        [memoryText(6.2 * mb, 64 * mb), memoryText(0, 64 * mb), memoryText(12.34 * mb, 1.5 * mb)],
        ["6.2 of 64 MB", "0.0 of 64 MB", "12.3 of 1.5 MB"],
        "memory",
    );
})();
