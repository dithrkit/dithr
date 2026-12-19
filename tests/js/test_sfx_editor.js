// ─── The notes of a sound ────────────────────────────────────────────────────
//
// The SFX tab's own source (packages/editor/src/sfx_notes.ts, bundled as
// `SfxNotes`) runs before this file.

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

var N = SfxNotes;

/** The pitches of a sound up to its last note. */
function pitches(data) {
    return data.notes
        .map((note) => note.pitch)
        .join()
        .replace(/(,0)+$/, "");
}

/** A sound with these pitches. */
function sound(list) {
    var data = N.emptySfx();
    list.forEach((pitch, at) => {
        if (pitch > 0) data.notes[at] = { pitch, waveform: at % 8, volume: 5, effect: 0 };
    });
    return data;
}

function loop(data) {
    return N.hasLoop(data) ? data.loopStart + "-" + data.loopEnd : "none";
}

// ─── Pitches ─────────────────────────────────────────────────────────────────

assertEq(N.MIN_PITCH, 25, "C in octave 0");
assertEq(N.MAX_PITCH, 96, "B in octave 5, the engine's highest");
assertEq(N.makePitch(0, 0), N.MIN_PITCH, "the lowest note");
assertEq(N.makePitch(11, 5), N.MAX_PITCH, "the highest note");
assertEq(N.makePitch(9, 2), 58, "A in octave 2 is the engine's A-4");
assertEq(N.makePitch(0, -3), N.MIN_PITCH, "no lower octave");
assertEq(N.makePitch(0, 9), N.makePitch(0, 5), "no higher octave");
for (var oct = 0; oct <= N.OCT_MAX; oct++) {
    for (var key = 0; key < 12; key++) {
        var made = N.makePitch(key, oct);
        assertEq(N.octaveOf(made), oct, "octave of " + made);
        assertEq(N.noteOf(made), key, "note of " + made);
    }
}
assertEq(N.letterOf(58), "A", "a white key");
assertEq(N.letterOf(59), "A#", "a black key");
assertEq(N.octaveOf(24), -1, "one below the octaves the tab writes in");
assertEq(N.octaveOf(1), -2, "the engine's lowest");

// ─── Copies ──────────────────────────────────────────────────────────────────

var first = sound([40, 0, 42]);
var copy = N.cloneSfx(first);
assert(N.sameSfx(first, copy), "a copy is the same");
copy.notes[0].pitch = 41;
assertEq(first.notes[0].pitch, 40, "and shares nothing");
["speed", "loopStart", "loopEnd"].forEach((field) => {
    var other = N.cloneSfx(first);
    other[field]++;
    assert(!N.sameSfx(first, other), "another " + field);
});
["pitch", "waveform", "volume", "effect"].forEach((field) => {
    var other = N.cloneSfx(first);
    other.notes[31][field]++;
    assert(!N.sameSfx(first, other), "another " + field + " in the last note");
});

// ─── Notes ───────────────────────────────────────────────────────────────────

var data = sound([40, 41, 42, 43]);
assertEq(N.lastNote(data), 3, "the last note");
assertEq(N.lastNote(N.emptySfx()), -1, "no last note");
N.insertRest(data, 1);
assertEq(pitches(data), "40,0,41,42,43", "a rest put in");
assertEq(data.notes[2].waveform, 1, "a note moves whole");
assertEq(data.notes.length, 32, "still 32");
N.removeNotes(data, 1, 1);
assertEq(pitches(data), "40,41,42,43", "and taken out");
N.removeNotes(data, 1, 2);
assertEq(pitches(data), "40,43", "two taken out");
assertEq(data.notes.length, 32, "still 32");
N.removeNotes(data, 0, 31);
assertEq(N.lastNote(data), -1, "all taken out");
assertEq(data.notes.length, 32, "still 32");

data = N.emptySfx();
data.notes[31].pitch = 50;
N.insertRest(data, 31);
assertEq(N.lastNote(data), -1, "the last one falls off");

data = sound([40, 41]);
N.clearNote(data, 0);
assertEq(JSON.stringify(data.notes[0]), JSON.stringify(N.emptySfx().notes[0]), "a rest");

data = sound([30, 0, 95]);
assert(N.transpose(data, 0, 2, 1), "up by one");
assertEq(pitches(data), "31,0,96", "a rest stays a rest");
assert(!N.transpose(data, 0, 2, 1), "no higher");
assertEq(pitches(data), "31,0,96", "and the others stay with it");
assert(N.transpose(data, 0, 1, 12), "the first alone");
assertEq(pitches(data), "43,0,96", "an octave up");
assert(!N.transpose(data, 1, 1, 1), "a rest alone");
data = sound([10]);
assert(!N.transpose(data, 0, 0, -1), "below the octaves: not lower");
assert(N.transpose(data, 0, 0, 1), "but higher");

data = sound([40, 0, 42]);
N.setField(data, 0, 2, "volume", 3);
assertEq(
    data.notes
        .map((note) => note.volume)
        .slice(0, 3)
        .join(),
    "3,0,3",
    "rests have none",
);
assertEq(N.commonField(data, 0, 2, "volume"), 3, "all the same, rests left out");
assertEq(N.commonField(data, 0, 2, "waveform"), -1, "not the same");
assertEq(N.commonField(data, 1, 1, "volume"), -1, "only a rest");

// ─── Lines ───────────────────────────────────────────────────────────────────

function line(a, b, c, d) {
    return N.lineBetween({ col: a, value: b }, { col: c, value: d })
        .map((point) => point.col + ":" + point.value)
        .join(" ");
}
assertEq(line(2, 10, 5, 40), "2:10 3:20 4:30 5:40", "to the right");
assertEq(line(5, 40, 2, 10), "5:40 4:30 3:20 2:10", "to the left");
assertEq(line(3, 7, 3, 9), "3:9", "straight up: where it ends");

// ─── The loop ────────────────────────────────────────────────────────────────

data = sound([40, 41, 42, 43, 44, 45]);
function long(data) {
    const { once, round } = N.playLength(data);
    return once + " " + round;
}
assertEq(long(data), "0.75 0", "once, to the end of the last note");
N.loopFrom(data, 2);
assertEq(loop(data), "2-5", "a new loop ends with the sound");
assertEq(long(data), "0.25 0.5", "what is before it once, and a round of it");
assert(N.isHeard(data, 0) && N.isHeard(data, 2), "what is before it is heard");
assert(N.isHeard(data, 5) && !N.isHeard(data, 6), "nothing after it is");
N.loopTo(data, 4);
assertEq(loop(data), "2-4", "its last note is the one given, not the one after");
N.loopFrom(data, 9);
assertEq(loop(data), "4-9", "a start past the end: the ends change places");
N.loopTo(data, 1);
assertEq(loop(data), "1-4", "and an end before the start");
N.loopTo(data, 4);
assertEq(loop(data), "none", "the same end again takes it away");
assert(N.isHeard(data, 0), "all is heard");
N.loopTo(data, 31);
assertEq(loop(data), "0-31", "a new loop to a note starts at 0, and may end with the last");
assertEq(long(data), "0 4", "nothing before it");
N.loopFrom(data, 0);
assertEq(loop(data), "none", "the same start again takes it away");
N.loopFrom(data, 20);
assertEq(loop(data), "20-20", "a loop of one note, past the last");
N.setLoop(data, 0, 0);
assertEq(loop(data), "0-1", "which the file cannot say of note 0");
N.clearLoop(data);
assertEq(data.loopStart + data.loopEnd, 0, "none is 0 and 0, as in the file");

// ─── The envelope ────────────────────────────────────────────────────────────

function env(data) {
    return [data.envAttack, data.envDecay, data.envSustain, data.envRelease]
        .map(N.envPercent)
        .join();
}
data = sound([40]);
assert(!N.hasEnv(data), "a new sound has none");
data.envSustain = 128;
assert(!N.hasEnv(data), "a sustain alone is none, as in the engine");
N.addEnv(data);
assertEq(env(data), "10,25,60,20", "a new one");
assert(N.hasEnv(data), "it has one");
var copy = N.cloneSfx(data);
assert(N.sameSfx(data, copy), "a copy has it too");
N.setEnv(copy, "envSustain", 61);
assert(!N.sameSfx(data, copy), "another envelope is another sound");
N.clearEnv(copy);
assertEq(env(copy), "0,0,0,0", "taken away");
N.addEnv(copy, N.envOf(data));
assert(N.sameSfx(data, copy), "and given back");

// Each percentage is kept as it was set
for (var percent = 0; percent <= 100; percent++) {
    N.setEnv(data, "envSustain", percent);
    assertEq(N.envPercent(data.envSustain), percent, "sustain " + percent);
}
// The times go into one note together
N.setEnv(data, "envAttack", 90);
assertEq(env(data), "55,25,100,20", "the attack, with the room the others leave");
N.setEnv(data, "envAttack", -4);
N.setEnv(data, "envDecay", 0);
N.setEnv(data, "envRelease", 0);
assertEq(env(data), "0,0,100,1", "the last time is not 0, which is no envelope");
N.setEnv(data, "envAttack", 200);
assertEq(env(data), "99,0,100,1", "up to all that is left");
// A number between two percentages, from code, is left alone when it is set to what it shows
data.envAttack = 127;
N.setEnv(data, "envAttack", 50);
assertEq(data.envAttack, 127, "not 128");
// Times that code set to more than fits: each can go down a step at a time, and not up
Object.assign(data, { envAttack: 0, envDecay: 128, envSustain: 128, envRelease: 255 });
N.setEnv(data, "envDecay", 49);
assertEq(env(data), "0,49,50,100", "down by one");
N.setEnv(data, "envDecay", 60);
assertEq(env(data), "0,49,50,100", "and not up");

function corners(...parts) {
    const [envAttack, envDecay, envSustain, envRelease] = parts;
    return N.envCorners({ envAttack, envDecay, envSustain, envRelease })
        .map(({ at, level }) => at.toFixed(1) + ":" + level.toFixed(1))
        .join(" ");
}
assertEq(corners(51, 51, 51, 51), "0.2:1.0 0.4:0.2 0.8:0.2", "the three corners");
assertEq(corners(102, 51, 255, 255), "0.4:1.0 0.6:1.0 0.6:1.0", "a release too long is cut");
assertEq(corners(255, 255, 0, 9), "1.0:1.0 1.0:0.0 1.0:0.0", "times longer than the note");
