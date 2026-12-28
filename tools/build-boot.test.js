"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");

const { NOTES, chimeNotes } = require("../packages/sdk/lib/boot-chime.js");
const { FILE, SOURCE, WEB_FILE, webSource } = require("./build-boot.js");

test("the engine's logo and chime are what the SDK's files give", () => {
    const text = fs.readFileSync(FILE, "utf8").replace(/\r\n/g, "\n");
    assert.ok(text === SOURCE, `${FILE} is out of date: run node tools/build-boot.js`);
});

test("so are the web page's", () => {
    const text = fs.readFileSync(WEB_FILE, "utf8").replace(/\r\n/g, "\n");
    assert.ok(text === webSource(text), `${WEB_FILE} is out of date: run node tools/build-boot.js`);
});

test("the chime is notes the synth can play", () => {
    const voices = chimeNotes();
    assert.equal(voices.length, 4);
    for (const notes of voices) {
        assert.equal(notes.length, NOTES);
        for (const [pitch, wave, volume] of notes) {
            assert.ok(Number.isInteger(pitch) && pitch >= 0 && pitch <= 96);
            assert.ok(Number.isInteger(wave) && wave >= 0 && wave <= 7);
            assert.ok(Number.isInteger(volume) && volume >= 0 && volume <= 7);
            assert.equal(pitch === 0, volume === 0);
        }
    }
});
