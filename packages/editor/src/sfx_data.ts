// ─── The project's sounds ────────────────────────────────────────────────────
//
// The sounds are in the engine (synth.get and synth.set), their names here,
// and both in the project's sfx.json, with the waves of the cart's own. This
// module has the one chosen, every change made to it, the history of those
// changes, and the file.
//
// The history is one for all the sounds and waves: a step is a whole sound or a
// whole wave as it was, with its name, and going back to a sound shows it.

import { readText, writeText } from './fileio.js';
import { jsonText } from './json_text.js';
import { status, statusError } from './helpers.js';
import { pushAsset } from './live.js';
import { files } from './project.js';
import {
    NUM_SFX,
    SPEED_DEFAULT,
    SPEED_MAX,
    addEnv,
    clearEnv,
    cloneSfx,
    emptySfx,
    envOf,
    hasEnv,
    lastNote,
    sameSfx,
} from './sfx_notes.js';
import type { SfxData, SfxEnv } from './sfx_notes.js';
import { st } from './state.js';
import { assetSaved } from './save.js';
import { OWN_COUNT, OWN_FIRST, emptyWave, isFlat, readWave, sameWave, waveEntry } from './waves.js';
import type { Wave } from './waves.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** The longest name a sound or a pattern can be given here, in characters, as for a layer or a flag. */
export const SOUND_NAME_MAX = 31;

/** How many characters of one show where there is little room: the rest is cut. */
export const SOUND_NAME_SHOWN = 12;

/** The sounds' names, which a cart can play them by: sound_names.ts gives them to the engine. */
export const sfxNames: string[] = new Array(NUM_SFX).fill('');

/** The number of a sound or a pattern, as the editor shows it. */
export function sfxNumber(idx: number): string {
    return `${idx}`.padStart(3, '0');
}

/** The pitches of each sound, as its row in SOUNDS draws them; null for one to be read again. */
const pitches: (number[] | null)[] = new Array(NUM_SFX).fill(null);

/** The pitch of each note of a sound, 0 for a rest. */
export function sfxPitches(idx: number): number[] {
    let have = pitches[idx];
    if (!have) {
        have = getSfx(idx).notes.map((note) => note.pitch);
        pitches[idx] = have;
    }
    return have;
}

/** Whether a sound has a note. */
export function hasNotes(idx: number): boolean {
    return sfxPitches(idx).some((pitch) => pitch > 0);
}

/** A sound, as the engine has it. */
export function getSfx(idx: number): SfxData {
    const data = synth.get(idx);

    if (!data) return emptySfx();
    // One never set has no speed
    data.speed = Math.min(Math.max(data.speed || SPEED_DEFAULT, 1), SPEED_MAX);
    return data as SfxData;
}

function setSynth(idx: number, data: SfxData): void {
    const { notes, speed, loopStart, loopEnd } = data;
    const { envAttack, envDecay, envSustain, envRelease } = data;

    synth.set(idx, notes, speed, loopStart, loopEnd, envAttack, envDecay, envSustain, envRelease);
}

/** Give the engine a sound, here and in the game that plays. */
function putSfx(idx: number, data: SfxData): void {
    setSynth(idx, data);
    pitches[idx] = null;
    st.sfxDirty = true;
    pushAsset('sfx');
}

// ─── The waves of the cart's own ─────────────────────────────────────────────

/** Waves 8 to 15, as they are kept. The engine has the one being drawn as it is drawn. */
const ownWaves: Wave[] = Array.from({ length: OWN_COUNT }, emptyWave);

/** One of the cart's own waves, by its number. */
export function getWave(number: number): Wave {
    return ownWaves[number - OWN_FIRST];
}

/**
 * The engine has the waves as they are kept again, after one was drawn. A game
 * that started meanwhile, in its own window, has the one being drawn.
 */
export function restoreWave(number: number): void {
    synth.setWave(number, getWave(number).steps);
    pushAsset('sfx');
}

/** Whether a note can use a wave: it is the engine's, or something is drawn in it. */
export function waveReady(number: number): boolean {
    return number < OWN_FIRST || !isFlat(getWave(number).steps);
}

/** The sounds that use a wave. */
export function soundsWith(number: number): number[] {
    const found: number[] = [];

    for (let slot = 0; slot < NUM_SFX; slot++) {
        const uses = getSfx(slot).notes.some((note) => note.pitch > 0 && note.waveform === number);
        if (uses) found.push(slot);
    }
    return found;
}

function setWave(number: number, wave: Wave): void {
    ownWaves[number - OWN_FIRST] = wave;
    synth.setWave(number, wave.steps);
}

/** Change a wave, here and in the game that plays, as a step of its own. */
export function changeWave(number: number, wave: Wave): void {
    settleSfx();
    if (sameWave(wave, getWave(number))) return;
    pushStep({ number, wave: getWave(number) });
    putStep({ number, wave });
}

// ─── Changes, and their history ──────────────────────────────────────────────

/** A sound as it was before a change, or before one was taken back. */
interface SoundStep {
    slot: number;
    data: SfxData;
    name: string;
}

/** A wave as it was. */
interface WaveStep {
    number: number;
    wave: Wave;
}

export type SfxStep = SoundStep | WaveStep;

/** How many steps can be taken back. */
const STEPS_MAX = 100;

/** The sound as it was before the change that goes on: a drag, or a name being typed. */
let before: SoundStep | null = null;

function stepOf(slot: number): SoundStep {
    return { slot, data: cloneSfx(getSfx(slot)), name: sfxNames[slot] };
}

/** Whether a sound is no longer as a step has it. */
function differs(step: SoundStep): boolean {
    return sfxNames[step.slot] !== step.name || !sameSfx(getSfx(step.slot), step.data);
}

/** Add a step to take back: what was taken back before it cannot be made again. */
function pushStep(step: SfxStep): void {
    st.sfxUndoStack.push(step);
    if (st.sfxUndoStack.length > STEPS_MAX) st.sfxUndoStack.shift();
    st.sfxRedoStack = [];
}

/** End the change that goes on: it is one step back, if it changed anything. */
export function settleSfx(): void {
    const step = before;

    before = null;
    if (step && differs(step)) pushStep(step);
}

/** Give the change that goes on up: the sound is as it was before it. */
export function revertSfx(): void {
    const step = before;

    before = null;
    if (step && differs(step)) putStep(step);
}

/**
 * Change the sound chosen as part of what goes on, which settleSfx ends. With
 * `fresh` the change is made to the sound as it was before that began, as for
 * a line that follows the pointer.
 */
export function strokeSfx(change: (data: SfxData) => void, fresh = false): void {
    if (before && before.slot !== st.sfxSel) settleSfx();
    if (!before) before = stepOf(st.sfxSel);
    const now = getSfx(st.sfxSel);
    const data = cloneSfx(fresh ? before.data : now);
    change(data);
    if (!sameSfx(data, now)) putSfx(st.sfxSel, data);
}

/** Change the sound chosen as a step of its own. */
export function editSfx(change: (data: SfxData) => void): void {
    settleSfx();
    strokeSfx(change);
    settleSfx();
}

/** Name the sound chosen, as part of what goes on: a name is typed letter by letter. */
export function nameSfx(name: string): void {
    if (before && before.slot !== st.sfxSel) settleSfx();
    if (sfxNames[st.sfxSel] === name) return;
    if (!before) before = stepOf(st.sfxSel);
    sfxNames[st.sfxSel] = name;
    st.sfxDirty = true;
    pushAsset('sfx');
}

/** The envelope each sound had when it was put off: ON gives it back. */
const envWas = new Map<number, SfxEnv>();

/** Put the envelope of the sound chosen on or off, to hear it with and without. */
export function switchEnv(on: boolean): void {
    if (!on) envWas.set(st.sfxSel, envOf(getSfx(st.sfxSel)));
    editSfx((data) => (on ? addEnv(data, envWas.get(st.sfxSel)) : clearEnv(data)));
}

/** Replace a sound and its name, as a step of its own, and choose it. */
export function replaceSfx(slot: number, data: SfxData, name: string): void {
    settleSfx();
    before = stepOf(slot);
    envWas.delete(slot);
    sfxNames[slot] = name;
    putSfx(slot, cloneSfx(data));
    chooseSfx(slot);
    settleSfx();
}

/** Make a sound or a wave what a step has. */
function putStep(step: SfxStep): void {
    if ('wave' in step) {
        setWave(step.number, step.wave);
        st.sfxDirty = true;
        pushAsset('sfx');
        return;
    }
    sfxNames[step.slot] = step.name;
    putSfx(step.slot, step.data);
    chooseSfx(step.slot);
}

/** Take the last change back, or make it again, on the sound or the wave it was made to. */
function stepHistory(from: SfxStep[], to: SfxStep[], done: string): void {
    const step = from.pop();

    if (!step) {
        status(`Nothing to ${done.toLowerCase()}`);
        return;
    }
    if ('wave' in step) {
        to.push({ number: step.number, wave: getWave(step.number) });
        putStep(step);
        status(`${done} in wave ${step.number}`);
        return;
    }
    const elsewhere = step.slot !== st.sfxSel;
    to.push(stepOf(step.slot));
    putStep(step);
    status(elsewhere ? `${done} in sound ${sfxNumber(step.slot)}` : done);
}

export function undoSfx(): void {
    settleSfx();
    stepHistory(st.sfxUndoStack, st.sfxRedoStack, 'Undo');
}

export function redoSfx(): void {
    settleSfx();
    stepHistory(st.sfxRedoStack, st.sfxUndoStack, 'Redo');
}

/** Forget the history: the sounds were read again from the disk. */
export function clearSfxHistory(): void {
    before = null;
    st.sfxUndoStack = [];
    st.sfxRedoStack = [];
}

/** Choose a sound to work on. */
export function chooseSfx(slot: number): void {
    if (slot === st.sfxSel || slot < 0 || slot >= NUM_SFX) return;
    st.sfxSel = slot;
    st.sfxSelStart = -1;
    st.sfxSelEnd = -1;
}

/** The first empty sound after the one chosen, or before it, or -1. */
export function freeSfx(): number {
    for (let i = 1; i < NUM_SFX; i++) {
        const slot = (st.sfxSel + i) % NUM_SFX;
        if (!hasNotes(slot) && !sfxNames[slot]) return slot;
    }
    return -1;
}

/** The music patterns that play a sound. */
export function patternsWith(idx: number): number[] {
    const found: number[] = [];

    st.musPatterns?.forEach((pattern, at) => {
        if (pattern.ch.includes(idx)) found.push(at);
    });
    return found;
}

// ─── The file ────────────────────────────────────────────────────────────────

/** Write every sound to sfx.json, or to another path. `quiet` says nothing when it went well. */
export function saveSfxToDisk(quiet = false, path = files.sfx): boolean {
    if (refuseSave(path)) return false;
    const all: any[] = [];
    for (let i = 0; i < NUM_SFX; i++) {
        const data = getSfx(i);
        const { speed, loopStart, loopEnd } = data;
        const env = hasEnv(data);
        // A sound that is as a new one is (no notes, the default speed, no loop, no envelope, no
        // name) is not saved
        const plain = speed === SPEED_DEFAULT && !loopStart && !loopEnd && !env && !sfxNames[i];
        if (plain && lastNote(data) < 0) continue;
        const entry: any = {
            i,
            n: data.notes.map((note) => [note.pitch, note.waveform, note.volume, note.effect]),
            s: speed,
            ls: loopStart,
            le: loopEnd,
        };
        if (env) entry.env = Object.values(envOf(data));
        if (sfxNames[i]) entry.nm = sfxNames[i];
        all.push(entry);
    }
    ownWaves.forEach((wave, at) => {
        const entry = waveEntry(OWN_FIRST + at, wave);
        if (entry) all.push(entry);
    });
    const ok = writeText(path, jsonText(all));
    if (path === files.sfx) st.sfxDirty = !ok;
    assetSaved(path, ok);
    if (!quiet && ok) status('SFX saved');
    return ok;
}

/** Whether an entry of sfx.json is a sound with a number there is, or a wave. */
function isSound(entry: any): boolean {
    if (readWave(entry)) return true;
    if (!entry || entry.w !== undefined || !Array.isArray(entry.n)) return false;
    return Number.isInteger(entry.i) && entry.i >= 0 && entry.i < NUM_SFX;
}

/**
 * Read the sounds from disk: during _init, and again when the file changes on
 * disk, which replaces every sound (replace). false if it could not be read:
 * a file that is there but is not a list of sounds is then not saved over.
 */
export function loadSfxFromDisk(replace = false): boolean {
    clearUnloaded(files.sfx);
    const json = readText(files.sfx);
    if (json === undefined) return false;
    let all;
    try {
        // An empty file holds no sounds, and nothing to lose
        all = json.trim() === '' ? [] : JSON.parse(json);
    } catch {
        all = null;
    }
    // The engine plays none of a file with an entry it does not know: a save would drop it
    if (!Array.isArray(all) || !all.every(isSound)) {
        markUnloaded(files.sfx);
        statusError(`Bad ${files.sfx}: the editor will not save over it`);
        return false;
    }
    envWas.clear();
    if (replace) {
        const empty = emptySfx();
        for (let i = 0; i < NUM_SFX; i++) {
            setSynth(i, empty);
            sfxNames[i] = '';
        }
        for (let i = 0; i < OWN_COUNT; i++) setWave(OWN_FIRST + i, emptyWave());
    }
    for (const entry of all) {
        const own = readWave(entry);
        if (own) {
            setWave(own.number, own.wave);
            continue;
        }
        const notes = [];
        for (let n = 0; n < 32; n++) {
            const src = Array.isArray(entry.n[n]) ? entry.n[n] : [0, 0, 0, 0];
            notes.push({ pitch: src[0], waveform: src[1], volume: src[2], effect: src[3] });
        }
        synth.set(
            entry.i,
            notes,
            entry.s,
            entry.ls,
            entry.le,
            ...(Array.isArray(entry.env) ? entry.env.slice(0, 4) : []),
        );
        // A name that is not text is no name, and the last entry of a slot counts, as in the engine
        sfxNames[entry.i] = typeof entry.nm === 'string' ? entry.nm : '';
    }
    pitches.fill(null);
    return true;
}
