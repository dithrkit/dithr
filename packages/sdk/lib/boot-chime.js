"use strict";

// The chime of the boot screen: four voices with the waves of dithr's synth. The first notes
// are the stars coming out, the logo is written from note 16 on, and the last chord fades
// out until the picture is gone.
// After a change here or in logo.js, run tools/build-boot.js for the engine's copy.

/** How long a note lasts, as the speed of a sound effect: 8 is 62.4 ms */
const SPEED = 8;
/** How many notes a voice has: 4 seconds */
const NOTES = 64;
/** How many notes it takes to come in, which only softens the first, and to fade out */
const FADE_IN = 2;
const FADE_OUT = 28;

const WAVES = { triangle: 0, noise: 6, phaser: 7 };

/** What each voice plays: from note `at`, `pitch` for as many notes as there are volumes */
const VOICES = [
    [
        { at: 0, pitch: "E-6", wave: "triangle", volumes: "421" },
        { at: 4, pitch: "B-6", wave: "triangle", volumes: "421" },
        { at: 8, pitch: "G#6", wave: "triangle", volumes: "421" },
        { at: 12, pitch: "D#7", wave: "triangle", volumes: "421" },
        { at: 16, pitch: "E-5", wave: "triangle", volumes: "4" },
        { at: 17, pitch: "G#5", wave: "triangle", volumes: "4" },
        { at: 18, pitch: "B-5", wave: "triangle", volumes: "5" },
        { at: 19, pitch: "E-6", wave: "triangle", volumes: "5" },
        { at: 20, pitch: "G#6", wave: "triangle", volumes: "5" },
        { at: 21, pitch: "B-6", wave: "triangle", volumes: "55444".padEnd(43, "3") },
    ],
    [
        { at: 2, pitch: "B-5", wave: "triangle", volumes: "321" },
        { at: 6, pitch: "F#6", wave: "triangle", volumes: "321" },
        { at: 10, pitch: "E-6", wave: "triangle", volumes: "321" },
        { at: 14, pitch: "B-6", wave: "triangle", volumes: "32" },
        { at: 21, pitch: "G#5", wave: "triangle", volumes: "44".padEnd(43, "3") },
    ],
    [
        { at: 0, pitch: "E-3", wave: "phaser", volumes: "2222" },
        { at: 4, pitch: "E-3", wave: "phaser", volumes: "3333" },
        { at: 8, pitch: "C#3", wave: "phaser", volumes: "3333" },
        { at: 12, pitch: "B-2", wave: "phaser", volumes: "4444" },
        { at: 16, pitch: "E-3", wave: "phaser", volumes: "55555".padEnd(48, "4") },
    ],
    [
        { at: 16, pitch: "C-4", wave: "noise", volumes: "11111" },
        { at: 22, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 24, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 26, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 28, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 30, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 32, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 34, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 36, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 38, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 40, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 42, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 44, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 46, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 48, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 50, pitch: "E-7", wave: "triangle", volumes: "2" },
        { at: 52, pitch: "B-6", wave: "triangle", volumes: "2" },
        { at: 54, pitch: "E-7", wave: "triangle", volumes: "2" },
    ],
];

const NAMES = ["C-", "C#", "D-", "D#", "E-", "F-", "F#", "G-", "G#", "A-", "A#", "B-"];

/** The synth's number for a pitch: 1 is C-0, and 0 is a rest */
function pitchOf(name) {
    return NAMES.indexOf(name.slice(0, 2)) + 12 * Number(name[2]) + 1;
}

/** Every voice as its notes, each `[pitch, wave, volume]`; all 0 is a rest */
function chimeNotes() {
    return VOICES.map((parts) => {
        const notes = Array.from({ length: NOTES }, () => [0, 0, 0]);
        for (const { at, pitch, wave, volumes } of parts) {
            [...volumes].forEach((volume, i) => {
                notes[at + i] = [pitchOf(pitch), WAVES[wave], Number(volume)];
            });
        }
        return notes;
    });
}

module.exports = { FADE_IN, FADE_OUT, NOTES, SPEED, chimeNotes };
