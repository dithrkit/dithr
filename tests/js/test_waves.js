// ─── The waves of a cart's own ───────────────────────────────────────────────
//
// The editor's own source (packages/editor/src/waves.ts, bundled as `Waves`)
// runs before this file.

var __failures = 0;
var __tests = 0;

function assertEq(a, b, msg) {
    __tests++;
    if (a !== b) {
        __failures++;
        throw new Error(
            "ASSERT_EQ: " + JSON.stringify(a) + " !== " + JSON.stringify(b) + " — " + msg,
        );
    }
}

var W = Waves;
var shape = (name) => W.shapeSteps(W.SHAPES.findIndex((item) => item.name === name));
var peak = (steps) => Math.max(...steps.map(Math.abs));

// ─── Shapes ──────────────────────────────────────────────────────────────────

for (const { name } of W.SHAPES) {
    const steps = shape(name);
    assertEq(steps.length, 64, name + " has 64 steps");
    assertEq(
        steps.every((step) => Number.isInteger(step) && Math.abs(step) <= 127),
        true,
        name,
    );
    assertEq(W.isFlat(steps), false, name + " is drawn");
}
// As loud as the engine's: 127 is the peak of its triangle, 0.5
assertEq(shape("triangle")[32], 127, "the peak of the triangle is in the middle");
assertEq(shape("triangle")[0], -127, "and it starts at the bottom");
assertEq([0, 31, 32, 63].map((at) => shape("square")[at]).join(), "64,64,-63,-63", "a quarter");
assertEq(shape("pulse").filter((step) => step > 0).length, 21, "a third of the turn");
assertEq(peak(shape("saw")), 83, "0.327");
assertEq(peak(shape("organ")), 85, "a third");
assertEq([0, 16, 32, 48].map((at) => shape("sine")[at]).join(), "0,127,0,-127", "a sine");
assertEq(shape("tiltsaw")[56], 127, "its peak is at seven eighths");

// ─── Changes ─────────────────────────────────────────────────────────────────

assertEq(W.toStep(300), 127, "kept in its range");
assertEq(W.toStep(-300), -127, "below too");
assertEq(Object.is(W.toStep(-0.2), 0), true, "no -0, which the file does not give back");

var spike = new Array(64).fill(0);
spike[0] = 100;
assertEq(
    [63, 0, 1, 2].map((at) => W.smooth(spike)[at]).join(),
    "25,50,25,0",
    "a spike goes to both sides, and the last step is beside the first",
);
assertEq(W.smooth(new Array(64).fill(9)).join(), new Array(64).fill(9).join(), "flat stays");
assertEq(spike[0], 100, "what it was given is not changed");

assertEq(W.wavePicture(shape("triangle"), 13, 6).join(), "6,5,4,3,2,1,0,1,2,3,4,5,6", "a picture");
assertEq(W.wavePicture(new Array(64).fill(0), 3, 6).join(), "3,3,3", "a flat one is in the middle");

// ─── The file ────────────────────────────────────────────────────────────────

assertEq(W.waveEntry(8, W.emptyWave()), null, "an empty one is not saved");
var named = { steps: new Array(64).fill(0), name: "later" };
assertEq(W.waveEntry(8, named).nm, "later", "one with a name is");
var wave = { steps: shape("organ"), name: "pipe" };
var entry = JSON.parse(JSON.stringify(W.waveEntry(15, wave)));
assertEq(W.readWave(entry).number, 15, "its number");
assertEq(W.sameWave(W.readWave(entry).wave, wave), true, "as it was saved");
assertEq("nm" in W.waveEntry(9, { steps: spike, name: "" }), false, "no name is left out");
assertEq(W.sameWave(wave, { steps: wave.steps, name: "other" }), false, "another name");
assertEq(W.sameWave(wave, { steps: spike, name: "pipe" }), false, "other steps");

var bad = (change) => W.readWave(Object.assign({}, entry, change));
assertEq(bad({ w: 7 }), null, "an engine's wave");
assertEq(bad({ w: 16 }), null, "there is no 16");
assertEq(bad({ v: [1, 2] }), null, "too few steps");
assertEq(bad({ v: new Array(64).fill(128) }), null, "a step too high");
assertEq(bad({ v: new Array(64).fill("1") }), null, "text");
assertEq(bad({ nm: 7 }).wave.name, "", "a name that is no text");
assertEq(W.readWave({ i: 3, n: [] }), null, "a sound");
assertEq(W.readWave(null), null, "nothing");
