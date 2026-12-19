// ─── The patterns of a song ──────────────────────────────────────────────────
//
// What the music is made of, how the patterns follow each other, and where
// the notes of a pattern lie in time, with nothing of the editor's:
// tests/js/test_music_editor.js runs it alone.

import { NUM_NOTES, NUM_SFX, hasLoop } from './sfx_notes.js';
import type { SfxData } from './sfx_notes.js';

export const NUM_PATTERNS = 128;
export const NUM_CHANNELS = 4;

/** What a pattern does when it ends, as the engine's flags have it. */
export const END_NEXT = 0;
export const END_LOOP_START = 1; // goes on too: END_LOOP_BACK comes back here
export const END_LOOP_BACK = 2;
export const END_STOP = 3;
export const NUM_ENDS = 4;

/** A pattern: the sound of each channel, -1 for none, and what it does when it ends. */
export interface Pattern {
    ch: number[];
    flags: number;
}

/** The whole song: every pattern, and its name. */
export interface Song {
    patterns: Pattern[];
    names: string[];
}

export function emptyPattern(): Pattern {
    return { ch: [-1, -1, -1, -1], flags: END_NEXT };
}

export function clonePattern(pattern: Pattern): Pattern {
    return { ch: pattern.ch.slice(0, NUM_CHANNELS), flags: pattern.flags };
}

/** Whether a pattern has a sound: one without any ends the music. */
export function hasSound(pattern: Pattern): boolean {
    return pattern.ch.some((sound) => sound >= 0);
}

/** Whether there is anything to a pattern, its name left aside. */
export function isBlank(pattern: Pattern): boolean {
    return !hasSound(pattern) && pattern.flags === END_NEXT;
}

// ─── Changes ─────────────────────────────────────────────────────────────────

/** Put an empty pattern in at `at`: it and those after it move down one. False when the last is in use. */
export function insertPattern(song: Song, at: number): boolean {
    const last = NUM_PATTERNS - 1;

    if (!isBlank(song.patterns[last]) || song.names[last]) return false;
    song.patterns.splice(at, 0, emptyPattern());
    song.names.splice(at, 0, '');
    song.patterns.length = NUM_PATTERNS;
    song.names.length = NUM_PATTERNS;
    return true;
}

/** Take the pattern at `at` out: those after it move up one. */
export function removePattern(song: Song, at: number): void {
    song.patterns.splice(at, 1);
    song.names.splice(at, 1);
    song.patterns.push(emptyPattern());
    song.names.push('');
}

/** The first pattern after `at` with nothing in it, or before it, or -1. */
export function freePattern(song: Song, at: number): number {
    for (let i = 1; i < NUM_PATTERNS; i++) {
        const free = (at + i) % NUM_PATTERNS;
        if (isBlank(song.patterns[free]) && !song.names[free]) return free;
    }
    return -1;
}

/**
 * The sound a digit makes of one: typed one after the other, 1, 2 and 3 are
 * 123. With no such sound the first digits go: 4 after 12 gives 124, then 5 gives 45.
 */
export function typeSound(now: number, digit: number): number {
    const next = Math.max(now, 0) * 10 + digit;
    if (next % 1000 < NUM_SFX) return next % 1000;
    return next % 100;
}

/** The channels muted once `channel` is heard alone; or none, when it is already. */
export function soloOn(mute: boolean[], channel: number): boolean[] {
    const alone = isSolo(mute, channel);
    return mute.map((_, at) => !alone && at !== channel);
}

/** Whether a channel is the only one that is heard. */
export function isSolo(mute: boolean[], channel: number): boolean {
    return mute.every((muted, at) => muted === (at !== channel));
}

// ─── What follows what ───────────────────────────────────────────────────────

/** Where END_LOOP_BACK goes from a pattern: the nearest loop start above it, or the first pattern. */
export function loopTarget(patterns: Pattern[], from: number): number {
    for (let i = from - 1; i >= 0; i--) {
        if (patterns[i].flags === END_LOOP_START) return i;
    }
    return 0;
}

/** The pattern that plays after one, as the engine goes on, or -1 when the music stops. */
export function patternAfter(patterns: Pattern[], from: number): number {
    const { flags } = patterns[from];

    if (flags === END_STOP) return -1;
    const next = flags === END_LOOP_BACK ? loopTarget(patterns, from) : from + 1;
    return next < patterns.length && hasSound(patterns[next]) ? next : -1;
}

/** Patterns that play one after the other: a song of its own, among those of the project. */
export interface SongRun {
    from: number;
    to: number;
    /** The pattern the last one goes back to, or -1 when the music stops. */
    back: number;
}

/** The runs of patterns that follow each other, from the top. */
export function songRuns(patterns: Pattern[]): SongRun[] {
    const runs: SongRun[] = [];
    let from = -1;

    patterns.forEach((pattern, at) => {
        if (!hasSound(pattern)) return;
        if (from < 0) from = at;
        const next = patternAfter(patterns, at);
        if (next === at + 1) return;
        runs.push({ from, to: at, back: next });
        from = -1;
    });
    return runs;
}

/** A row of SONG: a pattern, or with `run` the heading over the run that starts at it. */
export interface SongRow {
    at: number;
    run?: SongRun;
}

/** The rows of SONG: every pattern, and a heading over each run. */
export function songRows(patterns: Pattern[]): SongRow[] {
    const starts = new Map(songRuns(patterns).map((run) => [run.from, run]));
    return patterns.flatMap((_, at) => {
        const run = starts.get(at);
        return run ? [{ at, run }, { at }] : [{ at }];
    });
}

// ─── Time ────────────────────────────────────────────────────────────────────

/** How long all the notes of a sound take, in seconds: a pattern lasts as long as its slowest. */
export function soundSeconds(data: SfxData): number {
    return (NUM_NOTES * data.speed) / 128;
}

/** The marks of the ruler over `seconds` drawn `wide` pixels wide: as many as do not crowd. */
export function rulerStep(seconds: number, wide: number, least: number): number {
    for (const step of [0.1, 0.25, 0.5, 1]) {
        if ((step / seconds) * wide >= least) return step;
    }
    return 2;
}

/** A note in a lane: where it is drawn, from the lane's left edge. */
export interface LaneNote {
    note: number;
    x: number;
    w: number;
    /** It is heard again, as the loop goes round. */
    again: boolean;
}

/**
 * Where the notes of a sound are in a lane `wide` pixels wide that stands for
 * `seconds`. A sound with a loop plays what is before it once, and goes round
 * it to the lane's end. No more notes are given than the lane has pixels.
 */
export function laneNotes(data: SfxData, seconds: number, wide: number): LaneNote[] {
    const loops = hasLoop(data);
    // How many notes until it goes round, and how many it then goes back
    const count = loops ? data.loopEnd + 1 : NUM_NOTES;
    const round = count - data.loopStart;
    const noteW = (data.speed / 128 / seconds) * wide;
    // Half a pixel over: the last note ends on the edge, whatever the rounding
    const steps = Math.floor((wide + 0.5) / noteW);
    const total = loops ? steps : Math.min(steps, count);
    const found: LaneNote[] = [];
    let lastX = -1;

    for (let i = 0; i < total; i++) {
        const x = Math.floor(i * noteW);
        const note = i < count ? i : data.loopStart + ((i - count) % round);
        if (x === lastX || x >= wide || data.notes[note].pitch === 0) continue;
        lastX = x;
        const w = Math.max(Math.min(Math.floor((i + 1) * noteW), wide) - x, 1);
        found.push({ note, x, w, again: i >= count });
    }
    return found;
}
