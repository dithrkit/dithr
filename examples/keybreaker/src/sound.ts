// What the game sounds like. Each right key plays the next note of a tune, so steady typing is music and
// a mistake is a gap in it.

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
    | 'alarm'
    | 'gun'
    | 'boom';

/** The tune, as steps of the scale below. */
const TUNE = [
    0, 2, 3, 4, 3, 2, 4, 5, 7, 5, 4, 3, 4, 2, 0, 1, 2, 4, 5, 7, 8, 7, 5, 4, 5, 3, 2, 1, 2, 0,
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

let step = 0;
/** Notes left to play, with the seconds until each. */
let later: { note: number; wait: number }[] = [];

function pitchOf(degree: number): number {
    return LOWEST + math.flr(degree / SCALE.length) * 12 + SCALE[degree % SCALE.length];
}

/** The next note of the tune, for a right key. */
export function playKey(): void {
    synth.playNote(pitchOf(TUNE[step]), TRIANGLE, 5, FADE_OUT, 14, 1);
    step = (step + 1) % TUNE.length;
}

export function play(sound: Sound): void {
    if (sound === 'wrong') synth.playNote(22, PULSE, 3, DROP, 6, 2);
    if (sound === 'break') synth.playNote(30, NOISE, 4, FADE_OUT, 20, 3);
    if (sound === 'crack') synth.playNote(42, NOISE, 2, FADE_OUT, 7, 3);
    if (sound === 'drive') synth.playNote(60, NOISE, 6, DROP, 32, 3);
    if (sound === 'full') later = [5, 7, 10].map((n, i) => ({ note: n, wait: i * 0.07 }));
    if (sound === 'wave') later = [0, 4].map((n, i) => ({ note: n, wait: i * 0.14 }));
    if (sound === 'hurt') synth.playNote(18, NOISE, 6, DROP, 28, 3);
    if (sound === 'gun') synth.playNote(34, SAW, 5, DROP, 26, 2);
    if (sound === 'gun' || sound === 'boom') synth.playNote(14, NOISE, 7, FADE_OUT, 40, 3);
    if (sound === 'alarm') later = [1, 0, 1, 0].map((n, i) => ({ note: n, wait: i * 0.3 }));
    if (sound === 'start') later = [0, 2, 4, 5].map((n, i) => ({ note: n, wait: i * 0.09 }));
    if (sound === 'end') later = [5, 4, 2, 0].map((n, i) => ({ note: n, wait: i * 0.16 }));
}

export function updateSound(dt: number): void {
    for (const next of later) {
        next.wait -= dt;
        if (next.wait <= 0) synth.playNote(pitchOf(next.note), TRIANGLE, 5, FADE_OUT, 16, 0);
    }
    later = later.filter((next) => next.wait > 0);
}
