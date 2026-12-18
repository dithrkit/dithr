// ─── Playing a sound in the SFX tab ──────────────────────────────────────────
//
// The sound chosen is played alone, from its start or from a note on, or in
// the music, from a pattern that uses it. It plays on the first of the
// engine's four channels, which the music uses too: one stops the other.

import { status } from './helpers.js';
import { startMusic, stopMusic } from './music_editor.js';
import { patternsWith } from './sfx_data.js';
import type { SfxNote } from './sfx_notes.js';
import { st } from './state.js';

/** The sound that plays alone, while st.sfxPlaying. */
let played = -1;

/** Stop the sound, if it plays. */
export function stopSfx(): void {
    if (!st.sfxPlaying) return;
    synth.stop(0);
    st.sfxPlaying = false;
}

/** Play the sound chosen, from a note on or from where the game would start it. */
export function playSfx(from = -1): void {
    if (mus.current() >= 0) stopMusic();
    played = st.sfxSel;
    if (from >= 0) st.sfxPlaying = dev.playSfx(st.sfxSel, from);
    else {
        synth.play(st.sfxSel, 0);
        st.sfxPlaying = synth.playing(0);
    }
    if (!st.sfxPlaying) status('There is nothing to hear it on');
}

/** Stop what plays, the sound or the music, or play the sound. */
export function togglePlay(): void {
    if (mus.current() >= 0) stopMusic();
    else if (st.sfxPlaying) stopSfx();
    else playSfx();
}

/** The pattern the sound is heard in: the one chosen on the Music tab if it plays it, or the first. */
export function hearIn(): number {
    const using = patternsWith(st.sfxSel);
    return using.includes(st.musSel) ? st.musSel : (using[0] ?? -1);
}

/** Play the music from that pattern, or stop it. */
export function togglePattern(): void {
    if (mus.current() >= 0) {
        stopMusic();
        return;
    }
    stopSfx();
    startMusic(hearIn());
}

/**
 * Once a frame, on every tab: whether the sound still plays. On its own tab
 * (`shown`) it stops when another sound is chosen, as undo may do, and with
 * "keep playing" it starts again at its end.
 */
export function followSfx(shown: boolean): void {
    if (!st.sfxPlaying) return;
    if (shown && played !== st.sfxSel) stopSfx();
    else if (!synth.playing(0)) {
        st.sfxPlaying = false;
        if (shown && st.sfxRepeat) playSfx();
    }
}

/** The note of the sound chosen that is heard now, alone or in the music, or -1. */
export function heardNote(): number {
    const pattern = mus.current();

    if (pattern < 0) return st.sfxPlaying ? synth.noteIdx(0) : -1;
    const channel = st.musPatterns?.[pattern]?.ch.indexOf(st.sfxSel) ?? -1;
    return channel < 0 ? -1 : synth.noteIdx(channel);
}

/** Let one note be heard, as it is written, unless something plays or the switch is off. */
export function hearNote(note: SfxNote, speed: number): void {
    if (!st.sfxHear || note.pitch === 0 || st.sfxPlaying || mus.current() >= 0) return;
    synth.playNote(note.pitch, note.waveform, note.volume, note.effect, speed, 0);
}
