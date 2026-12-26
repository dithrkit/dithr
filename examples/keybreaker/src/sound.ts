// What the game sounds like. Each right key plays the next note of the sector's tune, so steady typing
// is music and a mistake is a gap in it.
//
// There are four channels. The music of music.json has the first two, and it is kept low and quiet, as
// the melody over it is the player's. The keys have the third, and all else the fourth.

import { saved, VOLUME_MOST } from './save';

export type Sound =
    | 'wrong'
    | 'break'
    | 'crack'
    | 'hurt'
    | 'start'
    | 'wave'
    | 'drive'
    | 'full'
    | 'end'
    | 'move'
    | 'alarm'
    | 'gun'
    | 'boom';

/** The tunes behind it, each named for its first pattern in music.json. */
export type Tune = 'title' | 'drift' | 'chase' | 'mothership' | 'calm';

/** What the keys play in each sector, as steps of the scale below. */
const MELODIES = [
    [0, 2, 3, 4, 3, 2, 4, 5, 7, 5, 4, 3, 4, 2, 0, 1, 2, 4, 5, 7, 8, 7, 5, 4, 5, 3, 2, 1, 2, 0],
    [5, 4, 5, 7, 5, 4, 2, 3, 5, 4, 5, 8, 7, 5, 4, 3, 2, 3, 4, 5, 4, 2, 1, 0],
    [0, 3, 5, 3, 1, 3, 6, 3, 2, 4, 7, 4, 1, 3, 6, 5, 0, 3, 5, 8, 7, 6, 5, 3, 4, 2, 1, 2],
    [7, 5, 4, 5, 7, 8, 10, 8, 7, 5, 4, 2, 4, 5, 3, 4, 7, 5, 4, 5, 2, 3, 4, 0, 1, 2],
    [0, 0, 5, 4, 3, 3, 4, 2, 1, 1, 6, 5, 4, 4, 5, 3, 2, 2, 7, 6, 5, 5, 4, 3, 2, 1],
    [2, 4, 5, 9, 7, 5, 4, 5, 3, 5, 6, 10, 8, 6, 5, 4, 2, 4, 5, 7, 5, 4, 3, 2, 1, 0],
    [5, 6, 7, 5, 3, 5, 4, 2, 5, 6, 7, 10, 8, 7, 5, 7, 6, 5, 3, 5, 4, 3, 2, 3, 0],
    [0, 2, 4, 7, 5, 4, 5, 9, 8, 7, 5, 4, 7, 5, 3, 4, 2, 3, 5, 8, 7, 5, 10, 8, 7, 5, 4, 2, 1, 0],
];
/** A minor scale of five notes, from the lowest A that is used. */
const SCALE = [0, 3, 5, 7, 10];
const LOWEST = 46;

const TRIANGLE = 0;
const SAW = 2;
const PULSE = 4;
const NOISE = 6;
const DROP = 3;
const FADE_OUT = 5;

/** The channels of the keys and of all else. */
const KEYS = 2;
const REST = 3;
/** How loud the music is behind a pause, as a share. */
const BEHIND_PAUSE = 0.35;

let melody = MELODIES[0];
let step = 0;
/** Notes left to play, with the seconds until each. */
let later: { note: number; wait: number }[] = [];
let tune: Tune | undefined;
let quiet = false;

/** Make the sounds and the music as loud as they are set. Call it when that changes. */
export function setVolumes(): void {
    sfx.setVolume(saved.sound / VOLUME_MOST);
    mus.setVolume((saved.music / VOLUME_MOST) * (quiet ? BEHIND_PAUSE : 1));
}

/** Let the music step back in a pause, or come forward again. */
export function setQuiet(on: boolean): void {
    if (quiet === on) return;
    quiet = on;
    setVolumes();
}

/** Play a tune from its start unless it is on already. Nothing is silence. */
export function setTune(next?: Tune): void {
    if (next === tune) return;
    tune = next;
    if (next) mus.play(next);
    else mus.stop();
}

/** Take the melody of a sector for the keys, from its start. */
export function startTune(sector: number): void {
    melody = MELODIES[sector % MELODIES.length];
    step = 0;
}

function pitchOf(degree: number): number {
    return LOWEST + math.flr(degree / SCALE.length) * 12 + SCALE[degree % SCALE.length];
}

/** The next note of the melody, for a right key. */
export function playKey(): void {
    synth.playNote(pitchOf(melody[step]), TRIANGLE, 5, FADE_OUT, 14, KEYS);
    step = (step + 1) % melody.length;
}

/** Play some steps of the scale one after the other. */
function chime(notes: number[], every: number): void {
    later = notes.map((note, i) => ({ note, wait: i * every }));
}

export function play(sound: Sound): void {
    if (sound === 'wrong') synth.playNote(22, PULSE, 3, DROP, 6, KEYS);
    // A chime says something, so what only bursts waits for its end
    if (sound === 'break' && later.length === 0) synth.playNote(30, NOISE, 4, FADE_OUT, 20, REST);
    if (sound === 'crack' && later.length === 0) synth.playNote(42, NOISE, 2, FADE_OUT, 7, REST);
    if (sound === 'drive') synth.playNote(60, NOISE, 6, DROP, 32, REST);
    if (sound === 'hurt') synth.playNote(18, NOISE, 6, DROP, 28, REST);
    if (sound === 'gun') synth.playNote(34, SAW, 5, DROP, 26, KEYS);
    if (sound === 'gun' || sound === 'boom') synth.playNote(14, NOISE, 7, FADE_OUT, 40, REST);
    if (sound === 'move') synth.playNote(pitchOf(2), TRIANGLE, 3, FADE_OUT, 8, REST);
    if (sound === 'full') chime([5, 7, 10], 0.07);
    if (sound === 'wave') chime([0, 4], 0.14);
    if (sound === 'alarm') chime([1, 0, 1, 0], 0.3);
    if (sound === 'start') chime([0, 2, 4, 5], 0.09);
    if (sound === 'end') chime([5, 4, 2, 0], 0.16);
}

export function updateSound(dt: number): void {
    for (const next of later) {
        next.wait -= dt;
        if (next.wait <= 0) synth.playNote(pitchOf(next.note), TRIANGLE, 5, FADE_OUT, 16, REST);
    }
    later = later.filter((next) => next.wait > 0);
}
