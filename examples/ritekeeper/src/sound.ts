// What the game sounds like. The sounds are in sfx.json and the tunes in music.json, both made for the
// editor's SFX and MUSIC tabs, and played by their names.
//
// There are four channels. The music has the first two and the sounds the others. In a fight many more
// sounds are asked for than two channels can play, so each has a rank: one that matters cuts off one
// that doesn't, and never the other way round.

import { settings, VOLUME_MOST } from './save';

/** The names of the sounds in sfx.json. */
export type Sound =
    | 'lantern'
    | 'hit'
    | 'kill'
    | 'ember'
    | 'thorns'
    | 'bell'
    | 'fire'
    | 'orb 1'
    | 'orb 2'
    | 'orb 3'
    | 'orb 4'
    | 'orb 5'
    | 'heart'
    | 'pod'
    | 'slam'
    | 'hurt'
    | 'rune'
    | 'elder'
    | 'level'
    | 'treasure'
    | 'take'
    | 'lines'
    | 'portal'
    | 'heave'
    | 'land'
    | 'roar'
    | 'warning'
    | 'charge'
    | 'spikes'
    | 'stag falls'
    | 'keeper falls'
    | 'scroll'
    | 'move'
    | 'choose'
    | 'pause'
    | 'begin'
    | 'banish'
    | 'pull'
    | 'fire burst'
    | 'seal breaks';

/** The tunes, each named for its first pattern in music.json. */
export type Tune = 'title' | 'night' | 'late night' | 'stag' | 'won' | 'lost';

const CHANNELS = [2, 3];

/** The rank of the sounds that matter. All others have 0. */
const RANKS: Partial<Record<Sound, number>> = {
    heart: 1,
    pod: 1,
    slam: 1,
    warning: 2,
    charge: 2,
    spikes: 2,
    hurt: 3,
    rune: 3,
    elder: 3,
    level: 4,
    treasure: 4,
    take: 4,
    lines: 4,
    portal: 4,
    heave: 4,
    land: 4,
    roar: 4,
    'stag falls': 5,
    'keeper falls': 5,
    scroll: 4,
    move: 4,
    choose: 4,
    pause: 5,
    begin: 5,
    banish: 5,
    pull: 4,
    'fire burst': 4,
    'seal breaks': 5,
};
/** Seconds until a sound can be heard again, for those a crowd asks for all the time. */
const AGAIN: Partial<Record<Sound, number>> = { hit: 0.1, kill: 0.12, spikes: 0.13, pod: 0.1 };
const AGAIN_AT_ONCE = 0.04;

/** Orbs that come one soon after the other sound higher and higher, and then go down and up again. */
const ORBS: Sound[] = ['orb 1', 'orb 2', 'orb 3', 'orb 4', 'orb 5'];
const ORBS_AFTER = 0.07;
const ORBS_TOGETHER = 0.45;

/** How loud the sounds are at most, as a share: a fight has many, and the music is to be heard too. */
const SOUNDS_MOST = 0.85;
/** How loud the music is behind a menu, as a share. */
const BEHIND_MENU = 0.45;

const playedAt = new Map<Sound, number>();
/** What each channel played last: its rank, and when it began. */
const last = CHANNELS.map(() => ({ rank: 0, at: 0 }));
const orbs = { at: 0, step: 0 };

let tune: Tune | null = null;
/** The pattern after which the tune begins that waits for the end of it, or -1. */
let after = -1;
let quiet = false;

/** Make the sounds and the music as loud as they are set. Call it when that changes. */
export function setVolumes(): void {
    sfx.setVolume((settings.sound / VOLUME_MOST) * SOUNDS_MOST);
    mus.setVolume((settings.music / VOLUME_MOST) * (quiet ? BEHIND_MENU : 1));
}

/** Let the music step back while there is something to read, or come forward again. */
export function setQuiet(on: boolean): void {
    if (quiet === on) return;
    quiet = on;
    setVolumes();
}

export function play(name: Sound): void {
    const now = sys.time();
    const since = now - (playedAt.get(name) ?? -Infinity);
    if (since < (AGAIN[name] ?? AGAIN_AT_ONCE)) return;

    // A channel that is silent, or else the one with the least that can be cut off
    const rank = RANKS[name] ?? 0;
    let best = -1;
    CHANNELS.forEach((channel, i) => {
        if (!sfx.playing(channel)) last[i].rank = -1;
        if (last[i].rank > rank) return;
        const first = best < 0 || last[i].rank < last[best].rank;
        if (first || (last[i].rank === last[best].rank && last[i].at < last[best].at)) best = i;
    });
    if (best < 0) return;
    playedAt.set(name, now);
    last[best].rank = rank;
    last[best].at = now;
    sfx.play(name, CHANNELS[best]);
}

/** Let an orb be heard that the keeper took. */
export function playOrb(): void {
    const since = sys.time() - orbs.at;
    if (since < ORBS_AFTER) return;
    orbs.step = since < ORBS_TOGETHER ? orbs.step + 1 : 0;
    orbs.at = sys.time();
    const top = ORBS.length - 1;
    play(ORBS[top - math.abs(top - (orbs.step % (2 * top)))]);
}

/** Play a tune from its start unless it is on already. null is silence. */
export function setTune(next: Tune | null): void {
    if (next === tune) return;
    // The night gets wilder at the end of a line, not in the middle of it
    after = tune === 'night' && next === 'late night' ? mus.current() : -1;
    tune = next;
    if (after >= 0) return;
    if (next) mus.play(next);
    else mus.stop();
}

/** Call it once a frame. */
export function updateSound(): void {
    if (after < 0 || mus.current() === after) return;
    after = -1;
    if (tune) mus.play(tune);
}
