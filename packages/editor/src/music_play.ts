// ─── Playing the music ───────────────────────────────────────────────────────
//
// The patterns are kept in the engine's music player too (mus.set), which
// plays them exactly as the game will. Each edit reaches it, and the game
// that plays, in the same frame. One pattern can be played round and round
// as well, through dev.playPattern.

import { clamp, status, statusError } from './helpers.js';
import { pushAsset } from './live.js';
import { patterns } from './music_data.js';
import { NUM_CHANNELS, NUM_PATTERNS, hasSound, soundSeconds } from './music_song.js';
import { getSfx, sfxNumber } from './sfx_data.js';
import { st } from './state.js';

/** Each pattern as last given to the engine, to send only what changed. */
let synced: string[] | null = null;

/**
 * Give the engine's music player the patterns that changed since the last
 * call, and push them into the game. Call every frame: every edit, undo and
 * load changes the patterns, and this catches them all.
 */
export function syncMusic(): void {
    const first = synced === null;
    const done = synced ?? [];
    let changed = false;

    patterns().forEach((pattern, at) => {
        const key = `${pattern.ch.join(',')}/${pattern.flags}`;
        if (done[at] === key) return;
        done[at] = key;
        if (mus.set(at, { sfx: pattern.ch.slice(0, NUM_CHANNELS), flags: pattern.flags })) {
            changed = true;
        } else {
            statusError(`Pattern ${sfxNumber(at)} could not be played`);
        }
    });
    synced = done;
    // The game starts with the editor's music: only later edits are pushed
    if (changed && !first) pushAsset('music');
}

/** Give the engine the channels' mute settings. */
export function applyMute(): void {
    st.musMute.forEach((muted, channel) => mus.mute(channel, muted));
}

/** How long a pattern plays, in seconds: as long as its slowest sound. 0 when it has none. */
export function patternSeconds(at: number): number {
    return patterns()[at].ch.reduce(
        (most, sound) => (sound < 0 ? most : Math.max(most, soundSeconds(getSfx(sound)))),
        0,
    );
}

/** How far the clock may be from the audio's count before it is set by it, in seconds. */
const OUT_OF_STEP = 0.1;

/**
 * Follow the engine's player: which pattern plays, and since when. The audio
 * is counted in lumps, so the clock tells the time between them; a pattern
 * that starts again, or is another length now, puts it out of step.
 */
export function followPlayer(): void {
    const cur = mus.current();
    const start = sys.time() - dev.musicTime();

    if (cur >= 0) {
        const moved = !st.musPlaying || cur !== st.musPlayRow;
        if (moved || Math.abs(start - st.musPlayStart) > OUT_OF_STEP) st.musPlayStart = start;
        st.musPlayRow = cur;
    }
    st.musPlaying = cur >= 0;
}

/** Choose a pattern to work on. With another playing, Follow would take the choice away: it goes off. */
export function choosePattern(to: number): void {
    const at = clamp(to, 0, NUM_PATTERNS - 1);

    if (st.musFollow && mus.current() >= 0 && mus.current() !== at) {
        st.musFollow = false;
        status('Follow is off: you chose another pattern');
    }
    st.musSel = at;
}

/** Play the music from a pattern on, or with `round` that pattern alone, round and round. */
export function startMusic(from = st.musSel, round = false): void {
    // The SFX tab's sound would play on over it, on a channel the music may use
    if (st.sfxPlaying) synth.stop(0);
    st.sfxPlaying = false;
    syncMusic();
    applyMute();
    if (!(round ? dev.playPattern(from) : mus.play(from))) {
        st.musPlaying = false;
        status(
            hasSound(patterns()[from])
                ? 'There is nothing to hear it on'
                : `Pattern ${sfxNumber(from)} is empty`,
        );
        return;
    }
    st.musRound = round;
    // From its start, also when it was the one that played
    st.musPlaying = false;
    followPlayer();
    status(`Playing pattern ${sfxNumber(from)}${round ? ' round and round' : ''}`);
}

export function stopMusic(): void {
    mus.stop();
    st.musPlaying = false;
    status('Stopped');
}
