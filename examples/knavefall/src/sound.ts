// What the game sounds like. The music of music.json has the first two channels, and what the cards do
// has the other two: one for what they are made of, paper and steel, and one for notes.

import { settings, VOLUME_MOST } from './save';

export type Sound =
    | 'deal'
    | 'move'
    | 'take'
    | 'slash'
    | 'punch'
    | 'hurt'
    | 'drink'
    | 'waste'
    | 'avoid'
    | 'undo'
    | 'coin'
    | 'won'
    | 'died';

/** The tunes, each named for its first pattern in music.json. */
export type Tune = 'title' | 'dungeon';

const TRIANGLE = 0;
const SAW = 2;
const NOISE = 6;
const DROP = 3;
const FADE_OUT = 5;
/** The channels of paper and steel, and of notes. */
const MATTER = 2;
const NOTES = 3;
/** How loud the music is behind a menu, as a share. */
const BEHIND_MENU = 0.4;

let tune: Tune | undefined;
let quiet = false;
/** Notes left to play, with the seconds until each. */
let later: { pitch: number; wait: number }[] = [];

export function setVolumes(): void {
    sfx.setVolume(settings.sound / VOLUME_MOST);
    mus.setVolume((settings.music / VOLUME_MOST) * (quiet ? BEHIND_MENU : 1));
}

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

function chime(every: number, ...pitches: number[]): void {
    later = pitches.map((pitch, i) => ({ pitch, wait: i * every }));
}

export function play(sound: Sound): void {
    if (sound === 'deal') synth.playNote(58 + math.rndInt(6), NOISE, 3, FADE_OUT, 3, MATTER);
    if (sound === 'move') synth.playNote(46, TRIANGLE, 2, FADE_OUT, 4, NOTES);
    if (sound === 'take') chime(0.06, 41, 53);
    if (sound === 'slash') synth.playNote(74, NOISE, 5, DROP, 9, MATTER);
    if (sound === 'punch') synth.playNote(26, NOISE, 6, DROP, 9, MATTER);
    if (sound === 'hurt') synth.playNote(22, SAW, 5, DROP, 16, NOTES);
    if (sound === 'drink') chime(0.07, 46, 49, 53, 58);
    if (sound === 'waste') chime(0.09, 41, 37);
    if (sound === 'avoid') synth.playNote(50, NOISE, 4, DROP, 24, MATTER);
    if (sound === 'undo') chime(0.05, 53, 46);
    if (sound === 'coin') chime(0.05, 65, 70);
    if (sound === 'won') chime(0.13, 46, 50, 53, 58, 62, 65);
    if (sound === 'died') chime(0.24, 46, 45, 41, 34);
}

export function updateSound(dt: number): void {
    for (const next of later) {
        next.wait -= dt;
        if (next.wait <= 0) synth.playNote(next.pitch, TRIANGLE, 5, FADE_OUT, 16, NOTES);
    }
    later = later.filter((next) => next.wait > 0);
}
