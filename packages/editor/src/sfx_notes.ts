// ─── The notes of a sound ────────────────────────────────────────────────────
//
// What a sound is made of, and the changes the SFX tab makes to one, with
// nothing of the editor's: tests/js/test_sfx_editor.js runs them alone. Each
// change is made in place, and a change that cannot be made leaves the sound
// as it was.

/** A note; one with pitch 0 is a rest. */
export interface SfxNote {
    /** 0 for a rest, or 1 to 96, a semitone each. */
    pitch: number;
    /** 0 to 7. */
    waveform: number;
    /** 0 to 7. */
    volume: number;
    /** 0 to 7. */
    effect: number;
}

/** What a note has besides its pitch: what the BRUSH pane sets. */
export type NoteField = 'waveform' | 'volume' | 'effect';

/** A sound. */
export interface SfxData {
    notes: SfxNote[];
    /** How long a note lasts, in 128ths of a second. */
    speed: number;
    /** The first and the last note of the loop. It has none while `loopEnd` is 0. */
    loopStart: number;
    loopEnd: number;
}

/** How many sounds a project has. */
export const NUM_SFX = 128;

export const NUM_NOTES = 32;
export const SPEED_MAX = 32;
export const SPEED_DEFAULT = 16;

/** A note's number, as the SFX tab shows it over its column. */
export function noteNumber(note: number): string {
    return `${note}`.padStart(2, '0');
}

/** The octaves the tab writes in, 0 to 5, and the engine's number of octave 0. */
export const OCT_MAX = 5;
const OCT_ENGINE = 2;

/** The pitches of the lowest and of the highest note the tab writes: C in octave 0, B in octave 5. */
export const MIN_PITCH = OCT_ENGINE * 12 + 1;
export const MAX_PITCH = (OCT_ENGINE + OCT_MAX + 1) * 12;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** The pitch of a note of the piano, 0 to 11 from C, in an octave. */
export function makePitch(note: number, octave: number): number {
    return (Math.min(Math.max(octave, 0), OCT_MAX) + OCT_ENGINE) * 12 + note + 1;
}

/** Which note of the piano a pitch is, 0 to 11. */
export function noteOf(pitch: number): number {
    return (pitch - 1) % 12;
}

/** The octave of a pitch: below 0 for one lower than the tab writes. */
export function octaveOf(pitch: number): number {
    return Math.floor((pitch - 1) / 12) - OCT_ENGINE;
}

/** The letter of a pitch: `C`, `C#`. */
export function letterOf(pitch: number): string {
    return NOTE_NAMES[noteOf(pitch)];
}

function rest(): SfxNote {
    return { pitch: 0, waveform: 0, volume: 0, effect: 0 };
}

/** A sound with no notes. */
export function emptySfx(): SfxData {
    const notes: SfxNote[] = [];
    for (let i = 0; i < NUM_NOTES; i++) notes.push(rest());
    return { notes, speed: SPEED_DEFAULT, loopStart: 0, loopEnd: 0 };
}

/** A copy of a sound that shares nothing with it. */
export function cloneSfx(data: SfxData): SfxData {
    const { speed, loopStart, loopEnd } = data;
    return { notes: data.notes.map((note) => ({ ...note })), speed, loopStart, loopEnd };
}

/** Whether two sounds are the same. */
export function sameSfx(a: SfxData, b: SfxData): boolean {
    return (
        a.speed === b.speed &&
        a.loopStart === b.loopStart &&
        a.loopEnd === b.loopEnd &&
        a.notes.every((note, at) => {
            const other = b.notes[at];
            return (
                note.pitch === other.pitch &&
                note.waveform === other.waveform &&
                note.volume === other.volume &&
                note.effect === other.effect
            );
        })
    );
}

/** The last note that is not a rest, or -1. */
export function lastNote(data: SfxData): number {
    let at = NUM_NOTES - 1;
    while (at >= 0 && data.notes[at].pitch === 0) at--;
    return at;
}

// ─── Notes ───────────────────────────────────────────────────────────────────

/** Make a note a rest. */
export function clearNote(data: SfxData, at: number): void {
    data.notes[at] = rest();
}

/** Put a rest in at a note: it and those after it move on one, and the last one falls off. */
export function insertRest(data: SfxData, at: number): void {
    data.notes.splice(at, 0, rest());
    data.notes.length = NUM_NOTES;
}

/** Take notes `from` to `to` out: those after them close the gap. */
export function removeNotes(data: SfxData, from: number, to: number): void {
    const taken = data.notes.splice(from, to - from + 1);
    for (let i = 0; i < taken.length; i++) data.notes.push(rest());
}

/** Move notes `from` to `to` by semitones. False, moving none, if one would leave the range. */
export function transpose(data: SfxData, from: number, to: number, by: number): boolean {
    const moved = data.notes.slice(from, to + 1).filter((note) => note.pitch > 0);
    // One that is out of the range already may come nearer to it
    const stuck = moved.some(({ pitch }) =>
        by > 0 ? pitch + by > MAX_PITCH : pitch + by < MIN_PITCH,
    );
    if (stuck || moved.length === 0) return false;
    for (const note of moved) note.pitch += by;
    return true;
}

/** Set the wave, the volume or the effect of notes `from` to `to`. Rests have none. */
export function setField(
    data: SfxData,
    from: number,
    to: number,
    field: NoteField,
    value: number,
): void {
    for (let at = from; at <= to; at++) {
        if (data.notes[at].pitch > 0) data.notes[at][field] = value;
    }
}

/** What notes `from` to `to` have in common in a field, or -1: they differ, or are all rests. */
export function commonField(data: SfxData, from: number, to: number, field: NoteField): number {
    let common = -1;
    for (let at = from; at <= to; at++) {
        const note = data.notes[at];
        if (note.pitch === 0) continue;
        if (common >= 0 && note[field] !== common) return -1;
        common = note[field];
    }
    return common;
}

/** A value at a note: a point of a line. */
export interface NotePoint {
    col: number;
    value: number;
}

/** The notes and the values on the straight line between two points, both ends included. */
export function lineBetween(from: NotePoint, to: NotePoint): NotePoint[] {
    const count = Math.abs(to.col - from.col);
    const step = to.col < from.col ? -1 : 1;
    const points: NotePoint[] = [];
    for (let i = 0; i < count; i++) {
        const value = Math.round(from.value + ((to.value - from.value) * i) / count);
        points.push({ col: from.col + i * step, value });
    }
    points.push({ ...to });
    return points;
}

// ─── The loop ────────────────────────────────────────────────────────────────

/** Whether a sound goes round. */
export function hasLoop(data: SfxData): boolean {
    return data.loopEnd > 0 && data.loopEnd >= data.loopStart;
}

/**
 * Whether a note is ever heard. The engine plays what is before a loop once,
 * and then goes round the loop: it never gets to what is after it.
 */
export function isHeard(data: SfxData, at: number): boolean {
    return !hasLoop(data) || at <= data.loopEnd;
}

/** Take the loop away. */
export function clearLoop(data: SfxData): void {
    data.loopStart = 0;
    data.loopEnd = 0;
}

/** Loop from one note to another, in either order. The file cannot say note 0 alone: 0 to 1 then. */
export function setLoop(data: SfxData, one: number, other: number): void {
    data.loopStart = Math.min(one, other);
    data.loopEnd = Math.max(one, other, 1);
}

/** Start the loop at a note; one that starts there is taken away. A new one ends with the sound. */
export function loopFrom(data: SfxData, at: number): void {
    if (!hasLoop(data)) setLoop(data, at, Math.max(at, lastNote(data)));
    else if (data.loopStart === at) clearLoop(data);
    else setLoop(data, at, data.loopEnd);
}

/** End the loop with a note; one that ends there is taken away. A new one starts at note 0. */
export function loopTo(data: SfxData, at: number): void {
    if (!hasLoop(data)) setLoop(data, 0, at);
    else if (data.loopEnd === at) clearLoop(data);
    else setLoop(data, data.loopStart, at);
}

/** How long a sound plays, in seconds: what is played once, and with a loop one round of it. */
export function playLength(data: SfxData): { once: number; round: number } {
    const { loopStart, loopEnd } = data;
    const seconds = (notes: number) => (notes * data.speed) / 128;
    if (!hasLoop(data)) return { once: seconds(lastNote(data) + 1), round: 0 };
    return { once: seconds(loopStart), round: seconds(loopEnd - loopStart + 1) };
}
