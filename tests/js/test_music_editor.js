// ─── The patterns of a song ──────────────────────────────────────────────────
//
// Runs the real music_song.ts, bundled into the global MusicSong, in a bare
// QuickJS context.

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

/** A song of every pattern: those given as [sounds, flags, name], the rest empty. */
function makeSong(given) {
    var song = { patterns: [], names: [] };
    for (var i = 0; i < MusicSong.NUM_PATTERNS; i++) {
        var item = given[i];
        var pattern = MusicSong.emptyPattern();
        if (item) {
            item[0].forEach((sound, channel) => (pattern.ch[channel] = sound));
            pattern.flags = item[1] || 0;
        }
        song.patterns.push(pattern);
        song.names.push((item && item[2]) || "");
    }
    return song;
}

/** The last pattern */
var LAST = MusicSong.NUM_PATTERNS - 1;

function makeSound(speed, loopStart, loopEnd) {
    var notes = [];
    for (var i = 0; i < 32; i++) notes.push({ pitch: 30 + i, waveform: 0, volume: 5, effect: 0 });
    return { notes, speed, loopStart: loopStart || 0, loopEnd: loopEnd || 0 };
}

// ─── A pattern put in, and taken out ─────────────────────────────────────────

(function test_insert_and_remove() {
    var song = makeSong([
        [[1, 2, 3, 4], 1, "a"],
        [[5], 2, "b"],
    ]);
    assert(MusicSong.insertPattern(song, 1), "there is room");
    assertEq(song.patterns.length, MusicSong.NUM_PATTERNS);
    assertEq(song.names.length, MusicSong.NUM_PATTERNS);
    assertEq(song.patterns[1].ch.join(), "-1,-1,-1,-1");
    assertEq(song.patterns[2].ch[0] + "," + song.patterns[2].flags + song.names[2], "5,2b");
    // Each is its own
    song.patterns[1].ch[0] = 9;
    assertEq(song.patterns[3].ch[0], -1);

    MusicSong.removePattern(song, 0);
    assertEq(song.patterns.length, MusicSong.NUM_PATTERNS);
    assertEq(song.patterns[0].ch[0], 9);
    assertEq(song.names[1], "b");
    assertEq(song.patterns[LAST].ch.join(), "-1,-1,-1,-1");

    // What is in the last pattern is not pushed out, nor its name
    song.patterns[LAST].flags = 3;
    assert(!MusicSong.insertPattern(song, 0), "the last is in use");
    assertEq(song.patterns[0].ch[0], 9);
    song.patterns[LAST].flags = 0;
    song.names[LAST] = "end";
    assert(!MusicSong.insertPattern(song, 0), "the last has a name");
})();

(function test_free_pattern() {
    var song = makeSong([[[1]], [[1]], null, null, [[2]]]);
    song.names[2] = "kept";
    assertEq(MusicSong.freePattern(song, 0), 3);
    assertEq(MusicSong.freePattern(song, LAST), 3, "from the top again");
    song.patterns.forEach((pattern) => (pattern.ch[0] = 1));
    assertEq(MusicSong.freePattern(song, 0), -1);
})();

// ─── A sound typed, and the channels that are heard ──────────────────────────

(function test_type_sound() {
    assertEq(MusicSong.typeSound(-1, 5), 5);
    assertEq(MusicSong.typeSound(1, 2), 12);
    assertEq(MusicSong.typeSound(12, 7), 127);
    assertEq(MusicSong.typeSound(12, 8), 128);
    assertEq(MusicSong.typeSound(25, 7), 57, "there is no 257");
    assertEq(MusicSong.typeSound(6, 4), 64);
    assertEq(MusicSong.typeSound(99, 9), 99, "nor a 999");
    assertEq(MusicSong.typeSound(100, 7), 7, "zeros first give one digit");
    assertEq(MusicSong.typeSound(120, 5), 205);
    assertEq(MusicSong.typeSound(130, 5), 5);
    assertEq(MusicSong.typeSound(0, 0), 0);
})();

(function test_solo() {
    var none = [false, false, false, false];
    var one = MusicSong.soloOn(none, 1);
    assertEq(one.join(), "true,false,true,true");
    assert(MusicSong.isSolo(one, 1));
    assert(!MusicSong.isSolo(one, 0));
    assert(!MusicSong.isSolo(none, 1));
    assertEq(MusicSong.soloOn(one, 2).join(), "true,true,false,true");
    assertEq(MusicSong.soloOn(one, 1).join(), none.join(), "again: every one is heard");
    assertEq(MusicSong.soloOn([true, true, true, true], 0).join(), "false,true,true,true");
})();

// ─── What follows what: as prv_next_pattern of the engine ────────────────────

(function test_pattern_after() {
    var { patterns } = makeSong([
        [[1]],
        [[1], 1],
        [[1]],
        [[1], 2],
        [[1], 3],
        [[1]],
        null,
        [[1], 2],
    ]);
    var after = patterns.slice(0, 8).map((_, at) => MusicSong.patternAfter(patterns, at));
    // 5 is followed by an empty one, and 7 goes back to the nearest start above it
    assertEq(after.join(), "1,2,3,1,-1,-1,7,1");
})();

(function test_loop_target() {
    var { patterns } = makeSong([[[1], 2], [[1]], [[1], 2]]);
    assertEq(MusicSong.loopTarget(patterns, 2), 0, "no start above it: the first");
    assertEq(MusicSong.patternAfter(patterns, 0), 0, "round itself");
    patterns[0] = MusicSong.emptyPattern();
    assertEq(MusicSong.patternAfter(patterns, 2), -1, "the first is empty");
    assertEq(
        MusicSong.patternAfter(
            makeSong(new Array(MusicSong.NUM_PATTERNS).fill([[1]])).patterns,
            LAST,
        ),
        -1,
    );
})();

(function test_song_runs() {
    function runs(given) {
        return MusicSong.songRuns(makeSong(given).patterns)
            .map(({ from, to, back }) => from + "-" + to + ">" + back)
            .join(" ");
    }
    assertEq(runs([]), "");
    assertEq(runs([[[1]], [[1], 1], [[1], 2], [[1], 3], null, [[4]]]), "0-2>1 3-3>-1 5-5>-1");
    // One that goes back to another run
    assertEq(runs([[[1], 1], null, [[2]], [[2], 2]]), "0-0>-1 2-3>0");
    assertEq(runs(new Array(MusicSong.NUM_PATTERNS).fill([[1]])), "0-" + LAST + ">-1");
})();

(function test_song_rows() {
    var rows = MusicSong.songRows(makeSong([[[1]], null, [[2]], [[2], 2]]).patterns);
    assertEq(rows.length, MusicSong.NUM_PATTERNS + 2, "every pattern, and a head for each run");
    assertEq(
        rows
            .slice(0, 6)
            .map(({ at, run }) => (run ? "h" : "") + at)
            .join(),
        "h0,0,1,h2,2,3",
    );
})();

// ─── Time ────────────────────────────────────────────────────────────────────

(function test_seconds() {
    assertEq(MusicSong.soundSeconds(makeSound(16)), 4);
    assertEq(MusicSong.soundSeconds(makeSound(1)), 0.25);
    assertEq(MusicSong.soundSeconds(makeSound(32)), 8);
})();

(function test_ruler() {
    assertEq(MusicSong.rulerStep(4, 400, 60), 1);
    assertEq(MusicSong.rulerStep(8, 400, 60), 2);
    assertEq(MusicSong.rulerStep(0.25, 400, 60), 0.1);
    assertEq(MusicSong.rulerStep(2, 400, 60), 0.5);
})();

(function test_lane_notes() {
    // As long as the lane: every note, side by side to the edge
    var all = MusicSong.laneNotes(makeSound(16), 4, 320);
    assertEq(all.length, 32);
    assertEq([all[0].x, all[0].w, all[31].x, all[31].w].join(), "0,10,310,10");
    assert(all.every(({ again }) => !again));

    // Half as long: it fills half the lane, and a rest is left out
    var sound = makeSound(8);
    sound.notes[1].pitch = 0;
    var half = MusicSong.laneNotes(sound, 4, 320);
    assertEq(half.length, 31);
    assertEq([half[1].note, half[1].x, half[30].x + half[30].w].join(), "2,10,160");

    // What is before a loop is played once, then the loop goes round to the lane's end
    var loop = MusicSong.laneNotes(makeSound(16, 8, 15), 4, 320);
    assertEq(loop.length, 32);
    assertEq(
        loop
            .filter((_, at) => at % 4 === 0)
            .map(({ note, again }) => note + (again ? "+" : ""))
            .join(),
        "0,4,8,12,8+,12+,8+,12+",
    );
    // One that ends with a loop of a single note
    var held = MusicSong.laneNotes(makeSound(16, 5, 5), 4, 320);
    assertEq([held[4].note, held[5].note, held[6].note, held[31].note].join(), "4,5,5,5");
    assertEq([held[5].again, held[6].again].join(), "false,true");

    // Widths that do not divide leave no note out, and none past the edge
    var odd = MusicSong.laneNotes(makeSound(16), 4, 413);
    assertEq(odd.length, 32);
    assertEq(odd[31].x + odd[31].w, 413);

    // Notes thinner than a pixel: no more than there are pixels
    var thin = MusicSong.laneNotes(makeSound(1, 0, 1), 8, 400);
    assert(thin.length <= 400, "one a pixel at most");
    assert(thin.every(({ x, w }) => w === 1 && x < 400));
})();
