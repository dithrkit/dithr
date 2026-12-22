// ─── The project's music ─────────────────────────────────────────────────────
//
// The patterns of the song and their names, every change made to them, the
// history of those changes, and music.json. The engine's player has the
// patterns too: music_play.ts gives them to it.
//
// A step of the history is the whole song as it was, as a pattern can be put
// in or taken out, which moves those after it.

import { readText, writeText } from './fileio.js';
import { jsonText } from './json_text.js';
import { status, statusError } from './helpers.js';
import {
    END_NEXT,
    NUM_CHANNELS,
    NUM_ENDS,
    NUM_PATTERNS,
    clonePattern,
    emptyPattern,
    hasSound,
} from './music_song.js';
import type { Pattern, Song } from './music_song.js';
import { files } from './project.js';
import { NUM_SFX } from './sfx_notes.js';
import { st } from './state.js';
import { assetSaved } from './save.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** The patterns' names, which a cart can play them by: sound_names.ts gives them to the engine. */
export const musNames: string[] = new Array(NUM_PATTERNS).fill('');

/** The patterns: empty ones until music.json is read. */
export function patterns(): Pattern[] {
    st.musPatterns ??= Array.from({ length: NUM_PATTERNS }, emptyPattern);
    return st.musPatterns;
}

// ─── Changes, and their history ──────────────────────────────────────────────

/** How many steps can be taken back. */
const STEPS_MAX = 50;

/** The song as it was before the change that goes on: a drag, or a name being typed. */
let before: Song | null = null;

function copySong(): Song {
    return { patterns: patterns().map(clonePattern), names: [...musNames] };
}

/** Whether a pattern is as it was in a song. */
function sameAt(song: Song, at: number): boolean {
    const now = patterns()[at];
    const then = song.patterns[at];
    return (
        song.names[at] === musNames[at] &&
        then.flags === now.flags &&
        then.ch.every((sound, channel) => sound === now.ch[channel])
    );
}

/** The first pattern that is not as it was in a song, or -1. */
function firstChanged(song: Song): number {
    for (let at = 0; at < NUM_PATTERNS; at++) if (!sameAt(song, at)) return at;
    return -1;
}

/** End the change that goes on: it is one step back, if it changed anything. */
export function settleSong(): void {
    const step = before;

    before = null;
    if (!step || firstChanged(step) < 0) return;
    st.musUndoStack.push(step);
    if (st.musUndoStack.length > STEPS_MAX) st.musUndoStack.shift();
    st.musRedoStack = [];
}

/** Make the song what it was. */
function putSong(song: Song): void {
    st.musPatterns = song.patterns.map(clonePattern);
    song.names.forEach((name, at) => (musNames[at] = name));
    st.musDirty = true;
}

/** Give the change that goes on up: the song is as it was before it. */
export function revertSong(): void {
    const step = before;

    before = null;
    if (step && firstChanged(step) >= 0) putSong(step);
}

/** Change the song as part of what goes on, which settleSong ends. */
export function strokeSong(change: (song: Song) => void): void {
    const now = copySong();

    before ??= now;
    change({ patterns: patterns(), names: musNames });
    if (firstChanged(now) >= 0) st.musDirty = true;
}

/** Change the song as a step of its own. */
export function editSong(change: (song: Song) => void): void {
    settleSong();
    strokeSong(change);
    settleSong();
}

/** Take the last change back, or make it again; gives the pattern to show for it, or -1. */
function stepHistory(from: Song[], to: Song[], done: string): number {
    const step = from.pop();

    if (!step) {
        status(`Nothing to ${done.toLowerCase()}`);
        return -1;
    }
    const at = sameAt(step, st.musSel) ? firstChanged(step) : st.musSel;
    to.push(copySong());
    putSong(step);
    status(done);
    return at;
}

export function undoSong(): number {
    settleSong();
    return stepHistory(st.musUndoStack, st.musRedoStack, 'Undo');
}

export function redoSong(): number {
    settleSong();
    return stepHistory(st.musRedoStack, st.musUndoStack, 'Redo');
}

/** Forget the history: the patterns were read again from the disk. */
export function clearSongHistory(): void {
    before = null;
    st.musUndoStack = [];
    st.musRedoStack = [];
}

// ─── The file ────────────────────────────────────────────────────────────────

/**
 * Save the patterns. quiet: say so only if it fails, as autosave does. path:
 * write a copy there instead.
 */
export function saveMusToDisk(quiet = false, path = files.music): boolean {
    if (refuseSave(path)) return false;
    const all: { i: number; ch: number[]; f: number; nm?: string }[] = [];
    patterns().forEach((pattern, i) => {
        if (!hasSound(pattern) && pattern.flags === END_NEXT && !musNames[i]) return;
        const entry: (typeof all)[0] = {
            i,
            ch: pattern.ch.slice(0, NUM_CHANNELS),
            f: pattern.flags,
        };
        if (musNames[i]) entry.nm = musNames[i];
        all.push(entry);
    });
    const ok = writeText(path, jsonText(all));
    if (path === files.music) st.musDirty = !ok;
    assetSaved(path, ok);
    if (!quiet && ok) status('Music saved');
    return ok;
}

/** A channel's sound from music.json, or -1 for none. */
function cleanSlot(value: unknown): number {
    const slot = value as number;
    return Number.isInteger(value) && slot >= -1 && slot < NUM_SFX ? slot : -1;
}

/** Whether an entry of music.json is a pattern with a number there is. */
function isPattern(entry: any): boolean {
    return Number.isInteger(entry?.i) && entry.i >= 0 && entry.i < NUM_PATTERNS;
}

/**
 * Load the patterns from disk: during _init, and again when the file changes
 * on disk, which replaces every pattern (replace).
 */
export function loadMusFromDisk(replace = false): boolean {
    clearUnloaded(files.music);
    const json = readText(files.music);
    if (json === undefined) return false;
    let all;
    try {
        // An empty file holds no patterns, and nothing to lose
        all = json.trim() === '' ? [] : JSON.parse(json);
    } catch {
        all = null;
    }
    // The engine plays none of a file with an entry it does not know: a save would drop it
    if (!Array.isArray(all) || !all.every(isPattern)) {
        markUnloaded(files.music);
        statusError(`Bad ${files.music}: the editor will not save over it`);
        return false;
    }
    if (replace) {
        st.musPatterns = null;
        musNames.fill('');
    }
    const have = patterns();
    for (const entry of all) {
        const ch = Array.isArray(entry.ch) ? entry.ch : [];
        const known = Number.isInteger(entry.f) && entry.f >= END_NEXT && entry.f < NUM_ENDS;
        have[entry.i] = {
            ch: Array.from({ length: NUM_CHANNELS }, (_, channel) => cleanSlot(ch[channel])),
            flags: known ? entry.f : END_NEXT,
        };
        musNames[entry.i] = typeof entry.nm === 'string' ? entry.nm : '';
    }
    return true;
}
