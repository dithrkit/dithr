// ─── SFX Editor ──────────────────────────────────────────────────────────────
//
// Chip-tune synthesizer editor. Each SFX is 32 notes with pitch, waveform,
// volume, and effect per note. Uses the C-side synth engine for PCM rendering
// and preview playback via the synth.* JS API.

import { readText, writeText } from './fileio.js';
import { command } from './commands.js';
import { drawStatus } from './hint.js';
import { files } from './project.js';
import { st } from './state.js';
import { pushAsset } from './live.js';
import {
    CW,
    CH,
    FG,
    BG,
    PANELBG,
    SEPC,
    GUTFG,
    FOOTBG,
    FOOTFG,
    UI_BLUE,
    UI_GREEN,
    UI_ORANGE,
    UI_PINK,
    UI_SHADE,
    UI_DARK_PURPLE,
    UI_DARK_GREEN,
    UI_DARK_BLUE,
    UI_LIGHT_GREY,
    UI_RED,
    UI_WHITE,
    UI_YELLOW,
    textMid,
    CAP_TOP,
    CAP_H,
} from './config.js';
import { clamp, modKey, status } from './helpers.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';
import { tabLayout, inRect, fillRect, cellList, cellSpan, scrollCells } from './layout.js';
import { printPrompt, promptField } from './prompt.js';
import {
    ICONS,
    TOOL_BTN,
    drawStepper,
    drawToolbar,
    stepperW,
    updateStepper,
    updateToolbar,
} from './toolbar.js';
import type { Toolbar } from './toolbar.js';

// ─── SFX types ───────────────────────────────────────────────────────────────

interface SfxNote {
    pitch: number;
    waveform: number;
    volume: number;
    effect: number;
}

interface SfxData {
    notes: SfxNote[];
    speed: number;
    loopStart: number;
    loopEnd: number;
}

// ─── Layout constants ────────────────────────────────────────────────────────

// Sizes in the editor's font
const listW = (): number => CW * 14; // SFX list panel width
const toolbarH = (): number => TOOL_BTN + 4; // height of the rows of buttons: the list's and the grid's
const noteW = (): number => CW * 3 + 3; // column width per note
const rowH = (): number => CH + 6; // row height for each field
const headerH = (): number => CH + 4; // column header height
const fieldH = (): number => rowH() * 5; // total height of the 5 field rows
const labelW = (): number => CW * 6; // row label width
const listRowH = (): number => CH + 2; // height of one SFX list row
const NUM_SFX = 64;
const NUM_NOTES = 32;

// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Left: the SFX list under its toolbar (the sound's number and Play); its
// `listRows` show whole rows and scroll. Right: the note grid, made of its
// `controls` (the sound's name and speed), the column header, the five field rows
// (`cells`, right of the row labels) and the pitch graph (`preview`). The
// `notes` inside `cells` show whole note columns and scroll sideways.

/** What the tips of the sound number's buttons say. */
const INDEX_TIPS = { less: 'Sound before', more: 'Next sound' };

/** What the tips of the speed's buttons say. */
const SPEED_TIPS = { less: 'Lower speed (-)', more: 'Higher speed (=)' };

/** The Play button of the list's toolbar: Stop while the sound plays. */
function playBar(): Toolbar {
    return [
        {
            id: 'play',
            icon: st.sfxPlaying ? ICONS.stop : ICONS.play,
            tip: st.sfxPlaying ? 'Stop (Space)' : 'Play (Space)',
        },
    ];
}

/** Where the Play button is in the list's toolbar: at its right end. */
function playX(toolbar: DithrRect): number {
    return toolbar.x + toolbar.w - TOOL_BTN - 3;
}

/** Where the speed's stepper is in the grid's controls: at their right end. */
function speedX(controls: DithrRect): number {
    return controls.x + controls.w - stepperW(2) - 4;
}

function sfxShell() {
    return tabLayout('sfx', () => ({
        dir: 'row',
        children: [
            {
                id: 'side',
                dir: 'col',
                w: listW(),
                children: [
                    { id: 'toolbar', h: toolbarH() },
                    {
                        id: 'list',
                        dir: 'col',
                        grow: 1,
                        children: [
                            {
                                ...cellList('listRows', 'col', NUM_SFX, listRowH()),
                                basis: 0,
                                grow: 1,
                            },
                        ],
                    },
                ],
            },
            { id: 'divider', w: 1 },
            {
                id: 'grid',
                dir: 'col',
                grow: 1,
                children: [
                    { id: 'controls', h: toolbarH() },
                    { id: 'header', h: headerH() },
                    {
                        h: fieldH(),
                        pad: [0, 0, 0, labelW()],
                        children: [
                            {
                                id: 'cells',
                                grow: 1,
                                children: [
                                    {
                                        ...cellList('notes', 'row', NUM_NOTES, noteW()),
                                        basis: 0,
                                        grow: 1,
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        grow: 1,
                        pad: [8, 4, 4, labelW()],
                        children: [{ id: 'preview', grow: 1 }],
                    },
                ],
            },
        ],
    }));
}

/** Number of note columns that fit in the grid. */
function visibleNotes() {
    return cellSpan(sfxShell().notes, 'row', noteW()).vis;
}

// Octave mapping — display octave = internal octave - OCT_OFFSET
// Display 1-4 corresponds to internal octaves 3-6
const OCT_OFFSET = 2;
const MIN_INT_OCT = 3; // internal octave for display octave 1
const MAX_INT_OCT = 6; // internal octave for display octave 4
const MIN_PITCH = MIN_INT_OCT * 12 + 1; // 37 = C at internal octave 3
const MAX_PITCH = (MAX_INT_OCT + 1) * 12; // 84 = B at internal octave 6

// Colors
const NOTE_COL = UI_BLUE; // blue for note names
const WAVE_COL = UI_GREEN; // green for waveform
const VOL_COL = UI_ORANGE; // orange for volume
const FX_COL = UI_PINK; // pink for effects
const REST_COL = UI_SHADE; // dim for rests
const SEL_COL = UI_DARK_PURPLE; // selection highlight
const LOOP_COL = UI_DARK_GREEN; // loop marker color
const PLAY_COL = UI_GREEN; // playback cursor color

// Waveform colors for pitch graph caps
const WAVE_COLORS = [
    UI_ORANGE, // triangle
    UI_WHITE, // tiltsaw
    UI_RED, // saw
    UI_GREEN, // square
    UI_PINK, // pulse
    UI_BLUE, // organ
    UI_LIGHT_GREY, // noise
    UI_YELLOW, // phaser
];

// ─── SFX list hasData cache ──────────────────────────────────────────────────

let sfxHasData: boolean[] | null = null;
let sfxSparkCache: (number[] | null)[] | null = null; // cached pitch arrays per SFX (null = needs rebuild)
let cachedWaveNames: string[] | null = null;
let cachedFxNames: string[] | null = null;

// Per-SFX names (editor-only, stored in sfx.json)
export const sfxNames = new Array(64).fill('');

function getWaveNames() {
    if (!cachedWaveNames) cachedWaveNames = synth.waveNames();
    return cachedWaveNames;
}

function getFxNames() {
    if (!cachedFxNames) cachedFxNames = synth.fxNames();
    return cachedFxNames;
}

function initHasDataCache() {
    sfxHasData = new Array(64);
    sfxSparkCache = new Array(64);
    for (let i = 0; i < 64; i++) {
        const data = synth.get(i);
        sfxHasData[i] = false;
        sfxSparkCache[i] = null;
        if (data) {
            for (let n = 0; n < 32; n++) {
                if (data.notes[n].pitch > 0) {
                    sfxHasData[i] = true;
                    break;
                }
            }
        }
    }
}

function markSfxHasData(idx: number, knownTrue = false) {
    if (!sfxHasData) return;
    if (sfxSparkCache) sfxSparkCache[idx] = null; // invalidate sparkline cache
    if (knownTrue) {
        sfxHasData[idx] = true;
        return;
    }
    const data = synth.get(idx);
    sfxHasData[idx] = false;
    if (data) {
        for (let n = 0; n < 32; n++) {
            if (data.notes[n].pitch > 0) {
                sfxHasData[idx] = true;
                break;
            }
        }
    }
}

// ─── Data helpers ────────────────────────────────────────────────────────────

/** Load SFX data from C into a JS array of note objects. */
function loadSfx(idx: number): SfxData {
    const data = synth.get(idx);
    if (data) {
        // Clamp speed to valid range (C struct may be zero-initialized)
        data.speed = clamp(data.speed || 16, 1, 32);
        return data as SfxData;
    }
    return emptySfx();
}

/** An SFX with no notes. */
function emptySfx(): SfxData {
    const notes = [];
    for (let i = 0; i < 32; i++) notes.push({ pitch: 0, waveform: 0, volume: 0, effect: 0 });
    return { notes, speed: 16, loopStart: 0, loopEnd: 0 };
}

/** Push current SFX data to the C synth engine. */
function saveSfx(idx: number, data: SfxData) {
    synth.set(idx, data.notes, data.speed, data.loopStart, data.loopEnd);
}

/** Save all SFX data to disk as JSON. */
export function saveSfxToDisk(quiet = false, path = files.sfx): boolean {
    if (refuseSave(path)) return false;
    const all = [];
    for (let i = 0; i < 64; i++) {
        const data = synth.get(i);
        if (!data) continue;
        let hasNotes = false;
        for (let n = 0; n < 32; n++) {
            if (data.notes[n].pitch > 0) {
                hasNotes = true;
                break;
            }
        }
        // A slot that is as a new one is (no notes, the default speed, no loop, no name) is not saved
        const plain = !data.speed || data.speed === emptySfx().speed;
        if (!hasNotes && plain && !data.loopStart && !data.loopEnd && !sfxNames[i]) continue;
        const notes = [];
        for (let n = 0; n < 32; n++) {
            const nt = data.notes[n];
            notes.push([nt.pitch, nt.waveform, nt.volume, nt.effect]);
        }
        const entry: any = { i, n: notes, s: data.speed, ls: data.loopStart, le: data.loopEnd };
        if (sfxNames[i]) entry.nm = sfxNames[i];
        all.push(entry);
    }
    const json = JSON.stringify(all);
    const ok = writeText(path, json);
    if (ok && path === files.sfx) st.sfxDirty = false;
    if (!quiet || !ok) status(ok ? 'SFX saved' : 'SFX save failed');
    return ok;
}

/**
 * Load SFX data from disk: during _init, and again when the file changes on
 * disk, which replaces every slot (replace). false if it could not be read:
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
    if (!Array.isArray(all)) {
        markUnloaded(files.sfx);
        status(`Bad ${files.sfx}: the editor will not save over it`, 8);
        return false;
    }
    if (replace) {
        for (let i = 0; i < 64; i++) {
            const empty = emptySfx();
            synth.set(i, empty.notes, empty.speed, empty.loopStart, empty.loopEnd);
            sfxNames[i] = '';
        }
        sfxHasData = null;
    }
    for (let si = 0; si < all.length; si++) {
        const entry = all[si];
        if (!entry || !Array.isArray(entry.n) || !Number.isInteger(entry.i)) continue;
        if (entry.i < 0 || entry.i >= 64) continue;
        const notes = [];
        for (let n = 0; n < 32; n++) {
            const src = Array.isArray(entry.n[n]) ? entry.n[n] : [0, 0, 0, 0];
            notes.push({ pitch: src[0], waveform: src[1], volume: src[2], effect: src[3] });
        }
        synth.set(entry.i, notes, entry.s, entry.ls, entry.le);
        // A name that is not text is no name
        if (typeof entry.nm === 'string' && entry.nm) sfxNames[entry.i] = entry.nm;
    }
    sfxHasData = null; // force cache rebuild
    return true;
}

/** Get the currently loaded SFX data. */
function curSfx() {
    return loadSfx(st.sfxSel);
}

/** Modify a note field and push to C. Accepts optional pre-loaded data
 *  to avoid redundant JS→C roundtrips when caller already has it. */
function setNoteField(noteIdx: number, field: string, value: number, data: SfxData | null = null) {
    if (!data) data = curSfx();
    (data.notes[noteIdx] as unknown as Record<string, number>)[field] = value;
    saveSfx(st.sfxSel, data);
    markSfxHasData(st.sfxSel);
    st.sfxDirty = true;
    pushAsset('sfx');
}

/** Generate a pitch value from note name index (0-11) and internal octave. */
function makePitch(noteInOctave: number, octave: number) {
    return clamp(octave, MIN_INT_OCT, MAX_INT_OCT) * 12 + noteInOctave + 1;
}

/** Nudge the current field value up or down by `dir` (+1 or -1). */
function nudgeField(dir: number) {
    pushSfxUndo();
    const data = curSfx();
    const note = data.notes[st.sfxNote];
    if (st.sfxField === 0) {
        let p = note.pitch + dir;
        if (p < 0) p = 0;
        if (p > 0 && p < MIN_PITCH) p = dir > 0 ? MIN_PITCH : 0;
        if (p > MAX_PITCH) p = MAX_PITCH;
        setNoteField(st.sfxNote, 'pitch', p, data);
    } else if (st.sfxField === 1) {
        setNoteField(st.sfxNote, 'waveform', clamp(note.waveform + dir, 0, 7), data);
    } else if (st.sfxField === 2) {
        setNoteField(st.sfxNote, 'volume', clamp(note.volume + dir, 0, 7), data);
    } else if (st.sfxField === 3) {
        setNoteField(st.sfxNote, 'effect', clamp(note.effect + dir, 0, 7), data);
    } else if (st.sfxField === 4) {
        if (note.pitch > 0) {
            const noteInOct = (note.pitch - 1) % 12;
            const curOct = Math.floor((note.pitch - 1) / 12);
            const newOct = clamp(curOct + dir, MIN_INT_OCT, MAX_INT_OCT);
            setNoteField(st.sfxNote, 'pitch', makePitch(noteInOct, newOct), data);
        }
    }
}

/** Get the currently playing note index, or -1 if not playing. */
function getPlaybackNote() {
    if (!st.sfxPlaying) return -1;
    return synth.noteIdx();
}

// ─── Undo / Redo ─────────────────────────────────────────────────────────────

const MAX_SFX_UNDO = 50;

function cloneSfx(data: SfxData): SfxData {
    const notes = [];
    for (let i = 0; i < 32; i++) {
        const n = data.notes[i];
        notes.push({ pitch: n.pitch, waveform: n.waveform, volume: n.volume, effect: n.effect });
    }
    return { notes, speed: data.speed, loopStart: data.loopStart, loopEnd: data.loopEnd };
}

/** The slot the undo history is of: a history is never used on another sound. */
let undoSlot = -1;

function syncUndoSlot() {
    if (undoSlot === st.sfxSel) return;
    undoSlot = st.sfxSel;
    st.sfxUndoStack = [];
    st.sfxRedoStack = [];
}

function pushSfxUndo() {
    syncUndoSlot();
    const snap = cloneSfx(curSfx());
    st.sfxUndoStack.push(snap);
    if (st.sfxUndoStack.length > MAX_SFX_UNDO) st.sfxUndoStack.shift();
    st.sfxRedoStack = [];
}

function sfxUndo() {
    syncUndoSlot();
    if (st.sfxUndoStack.length === 0) {
        status('Nothing to undo');
        return;
    }
    st.sfxRedoStack.push(cloneSfx(curSfx()));
    const prev = st.sfxUndoStack.pop();
    saveSfx(st.sfxSel, prev);
    st.sfxSpeed = prev.speed;
    st.sfxLoopStart = prev.loopStart;
    st.sfxLoopEnd = prev.loopEnd;
    markSfxHasData(st.sfxSel);
    st.sfxDirty = true;
    pushAsset('sfx');
    status('Undo');
}

function sfxRedo() {
    syncUndoSlot();
    if (st.sfxRedoStack.length === 0) {
        status('Nothing to redo');
        return;
    }
    st.sfxUndoStack.push(cloneSfx(curSfx()));
    const next = st.sfxRedoStack.pop();
    saveSfx(st.sfxSel, next);
    st.sfxSpeed = next.speed;
    st.sfxLoopStart = next.loopStart;
    st.sfxLoopEnd = next.loopEnd;
    markSfxHasData(st.sfxSel);
    st.sfxDirty = true;
    pushAsset('sfx');
    status('Redo');
}

// ─── Selection helpers ───────────────────────────────────────────────────────

function hasSelection() {
    return st.sfxSelStart >= 0 && st.sfxSelEnd >= 0;
}

function selMin() {
    return Math.min(st.sfxSelStart, st.sfxSelEnd);
}
function selMax() {
    return Math.max(st.sfxSelStart, st.sfxSelEnd);
}

function clearSelection() {
    st.sfxSelStart = -1;
    st.sfxSelEnd = -1;
}

// Key-to-note mapping (piano keyboard layout)
// Z=C, S=C#, X=D, D=D#, C=E, V=F, G=F#, B=G, H=G#, N=A, J=A#, M=B
const PIANO_KEYS = [
    { key: 'Z', note: 0 },
    { key: 'S', note: 1 },
    { key: 'X', note: 2 },
    { key: 'D', note: 3 },
    { key: 'C', note: 4 },
    { key: 'V', note: 5 },
    { key: 'G', note: 6 },
    { key: 'B', note: 7 },
    { key: 'H', note: 8 },
    { key: 'N', note: 9 },
    { key: 'J', note: 10 },
    { key: 'M', note: 11 },
];

// ─── Update ──────────────────────────────────────────────────────────────────

/** Play the sound chosen, or stop it. */
function toggleSfxPlay(): void {
    if (st.sfxPlaying) {
        synth.stop(0);
        st.sfxPlaying = false;
    } else {
        const data = curSfx();
        saveSfx(st.sfxSel, data);
        synth.play(st.sfxSel, 0);
        st.sfxPlaying = true;
        st.sfxPlayStart = sys.time();
    }
}

/** Change the speed of the sound chosen by `delta`, within what a sound can have. */
function changeSpeed(delta: number): void {
    const data = curSfx();
    const next = clamp(data.speed + delta, 1, 32);
    if (next === data.speed) return;
    pushSfxUndo();
    data.speed = next;
    st.sfxSpeed = data.speed;
    saveSfx(st.sfxSel, data);
    st.sfxDirty = true;
    pushAsset('sfx');
}

export function updateSfxEditor(_dt: number) {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    // ── Play/stop preview (only on first press, ignore key repeat) ──
    if (key.btnp(key.SPACE) && !st.sfxSpaceHeld) {
        st.sfxSpaceHeld = true;
        toggleSfxPlay();
        return;
    }
    if (!key.btn(key.SPACE)) {
        st.sfxSpaceHeld = false;
    }

    // Stop tracking when playback finishes
    if (st.sfxPlaying && !synth.playing()) {
        st.sfxPlaying = false;
    }

    // Init hasData cache on first frame
    if (!sfxHasData) initHasDataCache();

    // ── SFX rename mode ──
    if (st.sfxRenaming) {
        const name = promptField('sfxName', st.sfxRenameTxt, { max: 8 });

        st.sfxRenameTxt = name.text;
        if (name.cancelled) {
            st.sfxRenaming = false;
        } else if (name.submitted) {
            sfxNames[st.sfxSel] = st.sfxRenameTxt;
            st.sfxRenaming = false;
            st.sfxDirty = true;
            pushAsset('sfx');
        }
        return;
    }

    // ── Save to disk (Ctrl+S) ──
    if ((ctrl && !shift && key.btnp(key.S)) || command('save')) {
        saveSfxToDisk();
        return;
    }

    // ── Export WAV (Ctrl+Shift+E) ──
    if (ctrl && shift && key.btnp(key.E)) {
        const name = `sfx_${st.sfxSel < 10 ? '0' : ''}${st.sfxSel}.wav`;
        const ok = synth.exportWav(st.sfxSel, name);
        status(ok ? `Exported ${name}` : 'Export failed');
        return;
    }

    // ── Rename SFX (F2): N is a piano key ──
    if (!ctrl && key.btnp(key.F2)) {
        st.sfxRenaming = true;
        st.sfxRenameTxt = sfxNames[st.sfxSel] || '';
        return;
    }

    // ── Undo (Ctrl+Z) ──
    if ((ctrl && !shift && key.btnp(key.Z)) || command('undo')) {
        sfxUndo();
        return;
    }

    // ── Redo (Ctrl+Y or Ctrl+Shift+Z) ──
    if ((ctrl && (key.btnp(key.Y) || (shift && key.btnp(key.Z)))) || command('redo')) {
        sfxRedo();
        return;
    }

    // ── Copy (Ctrl+C) — range if selection, else full SFX ──
    if (ctrl && key.btnp(key.C)) {
        const data = curSfx();
        if (hasSelection()) {
            const lo = selMin();
            const hi = selMax();
            const clip = [];
            for (let i = lo; i <= hi; i++) {
                const n = data.notes[i];
                clip.push({
                    pitch: n.pitch,
                    waveform: n.waveform,
                    volume: n.volume,
                    effect: n.effect,
                });
            }
            st.sfxNoteClip = clip;
            status(`Copied notes ${lo}-${hi}`);
        } else {
            const notesCopy = [];
            for (let i = 0; i < 32; i++) {
                const n = data.notes[i];
                notesCopy.push({
                    pitch: n.pitch,
                    waveform: n.waveform,
                    volume: n.volume,
                    effect: n.effect,
                });
            }
            st.sfxClipboard = {
                notes: notesCopy,
                speed: data.speed,
                loopStart: data.loopStart,
                loopEnd: data.loopEnd,
            };
            st.sfxNoteClip = null;
            status(`Copied SFX ${st.sfxSel}`);
        }
        return;
    }

    // ── Paste (Ctrl+V) — range if note clip, else full SFX ──
    if (ctrl && key.btnp(key.V)) {
        if (st.sfxNoteClip) {
            pushSfxUndo();
            const data = curSfx();
            for (let i = 0; i < st.sfxNoteClip.length && st.sfxNote + i < 32; i++) {
                const src = st.sfxNoteClip[i];
                const dst = data.notes[st.sfxNote + i];
                dst.pitch = src.pitch;
                dst.waveform = src.waveform;
                dst.volume = src.volume;
                dst.effect = src.effect;
            }
            saveSfx(st.sfxSel, data);
            markSfxHasData(st.sfxSel);
            st.sfxDirty = true;
            pushAsset('sfx');
            status(`Pasted ${st.sfxNoteClip.length} notes at ${st.sfxNote}`);
        } else if (st.sfxClipboard) {
            pushSfxUndo();
            saveSfx(st.sfxSel, st.sfxClipboard);
            st.sfxSpeed = st.sfxClipboard.speed;
            st.sfxLoopStart = st.sfxClipboard.loopStart;
            st.sfxLoopEnd = st.sfxClipboard.loopEnd;
            markSfxHasData(st.sfxSel);
            st.sfxDirty = true;
            pushAsset('sfx');
            status(`Pasted to SFX ${st.sfxSel}`);
        } else {
            status('Nothing to paste');
        }
        return;
    }

    // ── Select all (Ctrl+A) ──
    if (ctrl && key.btnp(key.A)) {
        st.sfxSelStart = 0;
        st.sfxSelEnd = 31;
        st.sfxNote = 31;
        status('Selected all notes');
        return;
    }

    // ── Duplicate SFX to next empty slot (Ctrl+D) ──
    if (ctrl && key.btnp(key.D)) {
        const data = curSfx();
        let target = -1;
        for (let i = st.sfxSel + 1; i < 64; i++) {
            if (!sfxHasData || !sfxHasData[i]) {
                target = i;
                break;
            }
        }
        if (target < 0) {
            for (let i = 0; i < st.sfxSel; i++) {
                if (!sfxHasData || !sfxHasData[i]) {
                    target = i;
                    break;
                }
            }
        }
        if (target >= 0) {
            saveSfx(target, cloneSfx(data));
            markSfxHasData(target, true);
            st.sfxDirty = true;
            pushAsset('sfx');
            status(`Duplicated SFX ${st.sfxSel} → ${target}`);
        } else {
            status('No empty SFX slot');
        }
        return;
    }

    // ── SFX list navigation ──
    if (ctrl && key.btnp(key.UP)) {
        st.sfxSel = clamp(st.sfxSel - 1, 0, 63);
        st.sfxUndoStack = [];
        st.sfxRedoStack = [];
        clearSelection();
        ensureSfxVisible();
        return;
    }
    if (ctrl && key.btnp(key.DOWN)) {
        st.sfxSel = clamp(st.sfxSel + 1, 0, 63);
        st.sfxUndoStack = [];
        st.sfxRedoStack = [];
        clearSelection();
        ensureSfxVisible();
        return;
    }

    // ── Note cursor movement ──
    // Shift+Left/Right: extend selection
    if (!ctrl && shift && key.btnp(key.LEFT)) {
        if (!hasSelection()) {
            st.sfxSelStart = st.sfxNote;
            st.sfxSelEnd = st.sfxNote;
        }
        st.sfxNote = clamp(st.sfxNote - 1, 0, 31);
        st.sfxSelEnd = st.sfxNote;
        ensureNoteVisible();
        return;
    }
    if (!ctrl && shift && key.btnp(key.RIGHT)) {
        if (!hasSelection()) {
            st.sfxSelStart = st.sfxNote;
            st.sfxSelEnd = st.sfxNote;
        }
        st.sfxNote = clamp(st.sfxNote + 1, 0, 31);
        st.sfxSelEnd = st.sfxNote;
        ensureNoteVisible();
        return;
    }
    if (!ctrl && !shift && key.btnp(key.LEFT)) {
        clearSelection();
        st.sfxNote = clamp(st.sfxNote - 1, 0, 31);
        ensureNoteVisible();
        return;
    }
    if (!ctrl && !shift && key.btnp(key.RIGHT)) {
        clearSelection();
        st.sfxNote = clamp(st.sfxNote + 1, 0, 31);
        ensureNoteVisible();
        return;
    }

    // ── Home/End keys ──
    if (key.btnp(key.HOME)) {
        clearSelection();
        st.sfxNote = 0;
        ensureNoteVisible();
        return;
    }
    if (key.btnp(key.END)) {
        clearSelection();
        st.sfxNote = 31;
        ensureNoteVisible();
        return;
    }
    if (!ctrl && !shift && key.btnp(key.UP)) {
        st.sfxField = clamp(st.sfxField - 1, 0, 4);
        return;
    }
    if (!ctrl && !shift && key.btnp(key.DOWN)) {
        st.sfxField = clamp(st.sfxField + 1, 0, 4);
        return;
    }

    // ── Value nudging (Shift+Up/Down) ──
    if (!ctrl && shift && key.btnp(key.UP)) {
        nudgeField(1);
        return;
    }
    if (!ctrl && shift && key.btnp(key.DOWN)) {
        nudgeField(-1);
        return;
    }

    // ── Tab to cycle field ──
    if (key.btnp(key.TAB)) {
        st.sfxField = (st.sfxField + 1) % 5;
        return;
    }

    // ── Speed adjustment ──
    if (key.btnp(key.MINUS)) {
        changeSpeed(-1);
        return;
    }
    if (key.btnp(key.EQUALS)) {
        changeSpeed(1);
        return;
    }

    // ── Octave adjustment ([ and ] change selected note's octave) ──
    if (key.btnp(key.LBRACKET)) {
        const data = curSfx();
        const note = data.notes[st.sfxNote];
        if (note.pitch > 0) {
            pushSfxUndo();
            const noteInOct = (note.pitch - 1) % 12;
            const curOct = Math.floor((note.pitch - 1) / 12);
            const newOct = clamp(curOct - 1, MIN_INT_OCT, MAX_INT_OCT);
            setNoteField(st.sfxNote, 'pitch', makePitch(noteInOct, newOct), data);
            status(`Octave: ${newOct - OCT_OFFSET}`);
        }
        return;
    }
    if (key.btnp(key.RBRACKET)) {
        const data = curSfx();
        const note = data.notes[st.sfxNote];
        if (note.pitch > 0) {
            pushSfxUndo();
            const noteInOct = (note.pitch - 1) % 12;
            const curOct = Math.floor((note.pitch - 1) / 12);
            const newOct = clamp(curOct + 1, MIN_INT_OCT, MAX_INT_OCT);
            setNoteField(st.sfxNote, 'pitch', makePitch(noteInOct, newOct), data);
            status(`Octave: ${newOct - OCT_OFFSET}`);
        }
        return;
    }

    // ── Waveform cycle (W key) ──
    if (key.btnp(key.W)) {
        if (st.sfxField === 1) {
            pushSfxUndo();
            const data = curSfx();
            if (hasSelection()) {
                const lo = selMin();
                const hi = selMax();
                const nw = (data.notes[st.sfxNote].waveform + 1) % 8;
                for (let i = lo; i <= hi; i++) data.notes[i].waveform = nw;
                saveSfx(st.sfxSel, data);
                st.sfxDirty = true;
                pushAsset('sfx');
                status(`Wave ${getWaveNames()[nw]} (${lo}-${hi})`);
            } else {
                const nw = (data.notes[st.sfxNote].waveform + 1) % 8;
                setNoteField(st.sfxNote, 'waveform', nw, data);
                status(`Note wave: ${getWaveNames()[nw]}`);
            }
        } else {
            st.sfxWave = (st.sfxWave + 1) % 8;
            status(`Brush wave: ${getWaveNames()[st.sfxWave]}`);
        }
        return;
    }

    // ── Effect cycle (E key) ──
    if (key.btnp(key.E)) {
        if (st.sfxField === 3) {
            pushSfxUndo();
            const data = curSfx();
            if (hasSelection()) {
                const lo = selMin();
                const hi = selMax();
                const nf = (data.notes[st.sfxNote].effect + 1) % 8;
                for (let i = lo; i <= hi; i++) data.notes[i].effect = nf;
                saveSfx(st.sfxSel, data);
                st.sfxDirty = true;
                pushAsset('sfx');
                status(`FX ${getFxNames()[nf]} (${lo}-${hi})`);
            } else {
                const nf = (data.notes[st.sfxNote].effect + 1) % 8;
                setNoteField(st.sfxNote, 'effect', nf, data);
                status(`Note fx: ${getFxNames()[nf]}`);
            }
        } else {
            st.sfxFx = (st.sfxFx + 1) % 8;
            status(`Brush fx: ${getFxNames()[st.sfxFx]}`);
        }
        return;
    }

    // ── Volume / Octave direct set via number keys ──
    for (let i = 0; i <= 7; i++) {
        if (key.btnp(key.NUM1 + i)) {
            if (st.sfxField === 2) {
                pushSfxUndo();
                if (hasSelection()) {
                    const data = curSfx();
                    const lo = selMin();
                    const hi = selMax();
                    for (let j = lo; j <= hi; j++) data.notes[j].volume = i;
                    saveSfx(st.sfxSel, data);
                    st.sfxDirty = true;
                    pushAsset('sfx');
                    status(`Vol ${i} (${lo}-${hi})`);
                } else {
                    setNoteField(st.sfxNote, 'volume', i);
                }
            } else if (st.sfxField === 4) {
                const data = curSfx();
                const note = data.notes[st.sfxNote];
                if (note.pitch > 0) {
                    pushSfxUndo();
                    const intOct = clamp(i + 1 + OCT_OFFSET, MIN_INT_OCT, MAX_INT_OCT);
                    const noteInOct = (note.pitch - 1) % 12;
                    setNoteField(st.sfxNote, 'pitch', makePitch(noteInOct, intOct), data);
                    status(`Octave: ${intOct - OCT_OFFSET}`);
                }
            } else {
                st.sfxVol = i;
                status(`Volume: ${i}`);
            }
            return;
        }
    }

    // ── Delete note (or selection range) ──
    if (key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) {
        pushSfxUndo();
        const data = curSfx();
        if (hasSelection()) {
            const lo = selMin();
            const hi = selMax();
            for (let i = lo; i <= hi; i++) {
                data.notes[i].pitch = 0;
                data.notes[i].waveform = 0;
                data.notes[i].volume = 0;
                data.notes[i].effect = 0;
            }
            saveSfx(st.sfxSel, data);
            markSfxHasData(st.sfxSel);
            st.sfxDirty = true;
            pushAsset('sfx');
            clearSelection();
            status(`Cleared notes ${lo}-${hi}`);
        } else if (st.sfxField === 0) {
            data.notes[st.sfxNote].pitch = 0;
            data.notes[st.sfxNote].volume = 0;
            saveSfx(st.sfxSel, data);
            markSfxHasData(st.sfxSel);
            st.sfxDirty = true;
            pushAsset('sfx');
        } else if (st.sfxField === 1) {
            setNoteField(st.sfxNote, 'waveform', 0, data);
        } else if (st.sfxField === 2) {
            setNoteField(st.sfxNote, 'volume', 0, data);
        } else {
            setNoteField(st.sfxNote, 'effect', 0, data);
        }
        return;
    }

    // ── Transpose selection (Ctrl+Shift+Up/Down) ──
    if (ctrl && shift && hasSelection() && (key.btnp(key.UP) || key.btnp(key.DOWN))) {
        const dir = key.btnp(key.UP) ? 1 : -1;
        pushSfxUndo();
        const data = curSfx();
        const lo = selMin();
        const hi = selMax();
        for (let i = lo; i <= hi; i++) {
            const note = data.notes[i];
            if (note.pitch > 0) {
                const p = note.pitch + dir;
                if (p >= MIN_PITCH && p <= MAX_PITCH) note.pitch = p;
            }
        }
        saveSfx(st.sfxSel, data);
        markSfxHasData(st.sfxSel);
        st.sfxDirty = true;
        pushAsset('sfx');
        status(`Transpose ${dir > 0 ? '+1' : '-1'} (${lo}-${hi})`);
        return;
    }

    // ── Loop markers (Ctrl+L for start, Ctrl+Shift+L for end) ──
    if (ctrl && key.btnp(key.L)) {
        pushSfxUndo();
        const data = curSfx();
        if (shift) {
            // Ctrl+Shift+L: set loop end (toggle-clear if on existing end)
            if (data.loopEnd === st.sfxNote + 1) {
                data.loopEnd = 0;
                data.loopStart = 0;
                st.sfxLoopEnd = 0;
                st.sfxLoopStart = 0;
                status('Loop cleared');
            } else {
                data.loopEnd = st.sfxNote + 1;
                st.sfxLoopEnd = st.sfxNote + 1;
                // Validate: swap if start > end
                if (data.loopStart > 0 && data.loopStart >= data.loopEnd) {
                    const tmp = data.loopStart;
                    data.loopStart = data.loopEnd;
                    data.loopEnd = tmp;
                    st.sfxLoopStart = data.loopStart;
                    st.sfxLoopEnd = data.loopEnd;
                }
                status(`Loop end: ${st.sfxNote + 1}`);
            }
        } else if (data.loopStart === st.sfxNote && data.loopEnd > 0) {
            // Ctrl+L: set loop start (toggle-clear if on existing start)
            data.loopEnd = 0;
            data.loopStart = 0;
            st.sfxLoopEnd = 0;
            st.sfxLoopStart = 0;
            status('Loop cleared');
        } else {
            data.loopStart = st.sfxNote;
            st.sfxLoopStart = st.sfxNote;
            // Validate: swap if start > end
            if (data.loopEnd > 0 && data.loopStart > data.loopEnd) {
                const tmp = data.loopStart;
                data.loopStart = data.loopEnd;
                data.loopEnd = tmp;
                st.sfxLoopStart = data.loopStart;
                st.sfxLoopEnd = data.loopEnd;
            }
            status(`Loop start: ${st.sfxNote}`);
        }
        saveSfx(st.sfxSel, data);
        st.sfxDirty = true;
        pushAsset('sfx');
        return;
    }

    // ── Piano keyboard input ──
    if (st.sfxField === 0 || st.sfxField === 4) {
        for (let i = 0; i < PIANO_KEYS.length; i++) {
            const pk = PIANO_KEYS[i];
            if (key.btnp((key as unknown as Record<string, number>)[pk.key])) {
                pushSfxUndo();
                const data = curSfx();
                const curNote = data.notes[st.sfxNote];
                const isNew = curNote.pitch === 0;
                const oct = curNote.pitch > 0 ? Math.floor((curNote.pitch - 1) / 12) : MIN_INT_OCT;
                const pitch = makePitch(pk.note, oct);
                data.notes[st.sfxNote].pitch = pitch;
                if (isNew) {
                    data.notes[st.sfxNote].waveform = st.sfxWave;
                    data.notes[st.sfxNote].volume = st.sfxVol;
                    data.notes[st.sfxNote].effect = st.sfxFx;
                }
                saveSfx(st.sfxSel, data);
                markSfxHasData(st.sfxSel, true);
                st.sfxDirty = true;
                pushAsset('sfx');
                // Auto-advance cursor
                if (st.sfxNote < 31) {
                    st.sfxNote++;
                    ensureNoteVisible();
                }
                if (st.sfxPlaying) {
                    // Resume pattern playback with the edit applied
                    const elapsed = sys.time() - st.sfxPlayStart;
                    const sampleOff = Math.max(0, Math.floor(elapsed * 44100));
                    synth.play(st.sfxSel, 0, sampleOff);
                } else {
                    // Preview just the entered note
                    synth.playNote(pitch, st.sfxWave, st.sfxVol, st.sfxFx, data.speed, 0);
                }
                return;
            }
        }
    }

    // ── Waveform field: +/- or direct set via number when on wave row ──
    if (st.sfxField === 1) {
        if (key.btnp(key.EQUALS) || key.btnp(key.RIGHT)) {
            // already handled by cursor move; use scroll
        }
        for (let i = 0; i <= 7; i++) {
            if (key.btnp(key.NUM1 + i)) {
                pushSfxUndo();
                if (hasSelection()) {
                    const data = curSfx();
                    const lo = selMin();
                    const hi = selMax();
                    for (let j = lo; j <= hi; j++) data.notes[j].waveform = i;
                    saveSfx(st.sfxSel, data);
                    st.sfxDirty = true;
                    pushAsset('sfx');
                    status(`Wave ${getWaveNames()[i]} (${lo}-${hi})`);
                } else {
                    setNoteField(st.sfxNote, 'waveform', i);
                }
                return;
            }
        }
    }

    // ── Effect field: direct set via number when on fx row ──
    if (st.sfxField === 3) {
        for (let i = 0; i <= 7; i++) {
            if (key.btnp(key.NUM1 + i)) {
                pushSfxUndo();
                if (hasSelection()) {
                    const data = curSfx();
                    const lo = selMin();
                    const hi = selMax();
                    for (let j = lo; j <= hi; j++) data.notes[j].effect = i;
                    saveSfx(st.sfxSel, data);
                    st.sfxDirty = true;
                    pushAsset('sfx');
                    status(`FX ${getFxNames()[i]} (${lo}-${hi})`);
                } else {
                    setNoteField(st.sfxNote, 'effect', i);
                }
                return;
            }
        }
    }

    // ── Mouse interaction ──
    handleMouse();
}

function handleMouse() {
    const { side, toolbar, controls, listRows, grid, cells, notes, preview } = sfxShell();
    const mx = mouse.x();
    const my = mouse.y();

    // The list's toolbar: the sound's number, and Play or Stop
    const tipY = toolbar.y + toolbar.h + 1;
    const chosen = updateStepper('sfxIndex', toolbar.x + 2, toolbar.y + 2, 2, INDEX_TIPS, tipY);
    if (chosen !== 0) {
        st.sfxSel = clamp(st.sfxSel + chosen, 0, NUM_SFX - 1);
        ensureSfxVisible();
        return;
    }
    if (updateToolbar('sfxPlay', playBar(), playX(toolbar), toolbar.y + 2, tipY)) {
        toggleSfxPlay();
        return;
    }
    // The grid's controls: the speed
    const faster = updateStepper(
        'sfxSpeed',
        speedX(controls),
        controls.y + 2,
        2,
        SPEED_TIPS,
        tipY,
        8,
    );
    if (faster !== 0) {
        changeSpeed(faster);
        return;
    }

    // Click in SFX list
    const listRow = ui.cell(listRows, listRows.w, listRowH(), {
        firstRow: st.sfxListScroll,
        count: 64,
    });
    if (ui.press('sfxList', listRows).pressed) {
        if (listRow) {
            st.sfxSel = listRow.row;
            st.sfxUndoStack = [];
            st.sfxRedoStack = [];
            clearSelection();
            const data = curSfx();
            st.sfxSpeed = data.speed;
            st.sfxLoopStart = data.loopStart;
            st.sfxLoopEnd = data.loopEnd;
        }
        return;
    }

    // Click/drag in note grid
    const onCells = ui.press('sfxCells', cells);
    const noteCell = ui.cell(cells, noteW(), rowH(), {
        firstCol: st.sfxScrollX,
        cols: 32,
        count: 32 * 5,
    });
    if (onCells.held && inRect(cells, mx, my)) {
        if (noteCell) {
            if (onCells.pressed) clearSelection();
            st.sfxNote = noteCell.col;
            st.sfxField = noteCell.row;
        }
        return;
    }

    // Mouse drag painting in pitch graph
    const previewH = preview.h;
    const paint = ui.press('sfxPreview', preview);
    const bar = ui.cell(preview, noteW(), previewH, { firstCol: st.sfxScrollX, cols: 32 });
    if (previewH >= 16 && inRect(preview, mx, my)) {
        if (paint.pressed) pushSfxUndo();
        if (paint.held) {
            if (bar) {
                const { col } = bar;
                const range = MAX_PITCH - MIN_PITCH;
                let frac = 1.0 - paint.y / (previewH - 1);
                frac = Math.max(0, Math.min(1, frac));
                let pitch = Math.round(MIN_PITCH + frac * range);
                pitch = clamp(pitch, MIN_PITCH, MAX_PITCH);
                const data = curSfx();
                const note = data.notes[col];
                note.pitch = pitch;
                if (note.volume === 0) {
                    note.waveform = st.sfxWave;
                    note.volume = st.sfxVol;
                    note.effect = st.sfxFx;
                }
                saveSfx(st.sfxSel, data);
                markSfxHasData(st.sfxSel, true);
                st.sfxDirty = true;
                pushAsset('sfx');
                st.sfxNote = col;
            }
        }
    }

    // Scroll SFX list, from anywhere in its column
    st.sfxListScroll = scrollCells('sfxList', listRows, 'col', listRowH(), st.sfxListScroll, side);

    // Scroll note grid horizontally
    st.sfxScrollX = scrollCells('sfxNotes', notes, 'row', noteW(), st.sfxScrollX, grid);
}

function ensureSfxVisible() {
    const visRows = cellSpan(sfxShell().listRows, 'col', listRowH()).vis;
    if (st.sfxSel < st.sfxListScroll) st.sfxListScroll = st.sfxSel;
    if (st.sfxSel >= st.sfxListScroll + visRows) st.sfxListScroll = st.sfxSel - visRows + 1;
}

function ensureNoteVisible() {
    const visNotes = visibleNotes();
    if (st.sfxNote < st.sfxScrollX) st.sfxScrollX = st.sfxNote;
    if (st.sfxNote >= st.sfxScrollX + visNotes) st.sfxScrollX = st.sfxNote - visNotes + 1;
}

// ─── Draw ────────────────────────────────────────────────────────────────────

export function drawSfxEditor() {
    const playNote = getPlaybackNote();
    const data = curSfx();
    drawSfxList();
    drawNoteGrid(playNote);
    drawFooter(data);
}

function drawSfxList() {
    const { toolbar, list, listRows, divider } = sfxShell();
    const listTop = listRows.y;
    const visRows = cellSpan(listRows, 'col', listRowH()).vis;

    // ── Toolbar (the sound's number and Play) ──
    const tbY = toolbar.y;
    const tbBottom = tbY + toolbar.h - 1;
    fillRect(toolbar, FOOTBG);
    gfx.line(toolbar.x, tbBottom, toolbar.x + toolbar.w - 1, tbBottom, SEPC);

    // The sound's number between its two buttons, and Play or Stop
    const label = (st.sfxSel < 10 ? '0' : '') + st.sfxSel;
    drawStepper('sfxIndex', toolbar.x + 2, toolbar.y + 2, 2, label);
    drawToolbar('sfxPlay', playBar(), playX(toolbar), toolbar.y + 2, () => st.sfxPlaying);

    // Background
    fillRect(list, PANELBG);
    // Separator
    gfx.line(divider.x, divider.y, divider.x, divider.y + divider.h - 1, SEPC);

    for (let i = 0; i < visRows; i++) {
        const idx = i + st.sfxListScroll;
        if (idx >= NUM_SFX) break;
        const yy = listTop + i * listRowH() + 1;
        const label2 = (idx < 10 ? '0' : '') + idx;
        const isSelected = idx === st.sfxSel;

        if (isSelected) {
            gfx.rectfill(list.x, yy - 1, list.x + list.w - 2, yy + CH, SEL_COL);
        }

        // Check if SFX has any notes (cached)
        const hd = sfxHasData ? sfxHasData[idx] : false;

        gfx.print(`#${label2}`, 2, yy, isSelected ? FG : hd ? GUTFG : UI_SHADE);

        // SFX name (truncated to fit between index and sparkline)
        if (sfxNames[idx]) {
            const nameX = 2 + CW * 4 + 2;
            const maxChars = hd ? 3 : 6;
            const nm = sfxNames[idx].slice(0, maxChars);
            gfx.print(nm, nameX, yy, isSelected ? FG : GUTFG);
        }

        // Mini pitch sparkline (32 notes compressed into ~30px)
        if (hd) {
            // Build or reuse cached pitch array
            let pitches = sfxSparkCache ? sfxSparkCache[idx] : null;
            if (!pitches) {
                const data = synth.get(idx);
                if (data) {
                    pitches = new Array(32);
                    for (let n = 0; n < 32; n++) pitches[n] = data.notes[n].pitch;
                    if (sfxSparkCache) sfxSparkCache[idx] = pitches;
                }
            }
            if (pitches) {
                const sparkX = 2 + CW * 4 + 4;
                const sparkW = list.x + list.w - sparkX - CW * 3;
                const sparkH = CH - 2;
                const sparkY = yy + 1;
                for (let n = 0; n < 32; n++) {
                    const p = pitches[n];
                    if (p < MIN_PITCH || p > MAX_PITCH) continue;
                    const frac = (p - MIN_PITCH) / (MAX_PITCH - MIN_PITCH);
                    const px = sparkX + Math.floor((n * sparkW) / 32);
                    const py = sparkY + sparkH - 1 - Math.floor(frac * (sparkH - 1));
                    gfx.pset(px, py, isSelected ? FG : GUTFG);
                }
            }
        }

        // Playing indicator
        if (isSelected && st.sfxPlaying) {
            gfx.print('\u25B6', list.x + list.w - CW * 2 - 2, yy, PLAY_COL);
        }
    }
}

function drawNoteGrid(playNote: number) {
    const { grid, controls, header, cells } = sfxShell();
    const visNotes = visibleNotes();
    const contentX = cells.x;
    const contentY = cells.y;

    // Background
    fillRect(grid, BG);

    const data = curSfx();

    // ── Controls: the sound's name, or the prompt that renames it, and its speed ──
    const ctlTextY = textMid(controls.y, controls.h);
    fillRect(controls, FOOTBG);
    if (st.sfxRenaming) {
        gfx.print('NAME:', controls.x + 4, ctlTextY, NOTE_COL);
        printPrompt('sfxName', st.sfxRenameTxt, controls.x + 4 + CW * 6, ctlTextY, NOTE_COL);
    } else {
        gfx.print(sfxNames[st.sfxSel] || 'F2: name', controls.x + 4, ctlTextY, GUTFG);
    }
    const stepX = speedX(controls);
    gfx.print('SPEED', stepX - CW * 6, ctlTextY, GUTFG);
    drawStepper('sfxSpeed', stepX, controls.y + 2, 2, `${data.speed}`);

    // ── Column headers (note indices) ──
    fillRect(header, PANELBG);
    for (let i = 0; i < visNotes && i + st.sfxScrollX < 32; i++) {
        const col = i + st.sfxScrollX;
        const xx = contentX + i * noteW();
        const isSelected = col === st.sfxNote;

        // Column number
        const colStr = col < 10 ? `0${col}` : `${col}`;
        gfx.print(colStr, xx + 1, textMid(header.y, headerH()), isSelected ? FG : GUTFG);
    }

    // ── Row labels ──
    const rowLabels = ['NOTE', 'WAVE', 'VOL', 'FX', 'OCT'];
    for (let r = 0; r < 5; r++) {
        const yy = textMid(contentY + r * rowH(), rowH() - 1);
        gfx.print(rowLabels[r], grid.x + 1, yy, r === st.sfxField ? FG : GUTFG);
    }

    // ── Note data ──
    for (let i = 0; i < visNotes && i + st.sfxScrollX < 32; i++) {
        const col = i + st.sfxScrollX;
        const xx = contentX + i * noteW();
        const note = data.notes[col];
        const isSelCol = col === st.sfxNote;
        const isPlayCol = col === playNote;

        // Loop markers
        // Show loop start marker even before loop end is set
        if (data.loopEnd > 0) {
            if (col >= data.loopStart && col <= data.loopEnd) {
                gfx.rectfill(xx, contentY - 1, xx + noteW() - 2, contentY + fieldH() - 2, UI_SHADE);
            }
            if (col === data.loopStart) {
                gfx.line(xx, contentY - 1, xx, contentY + fieldH() - 2, LOOP_COL);
            }
            if (col === data.loopEnd) {
                gfx.line(
                    xx + noteW() - 2,
                    contentY - 1,
                    xx + noteW() - 2,
                    contentY + fieldH() - 2,
                    LOOP_COL,
                );
            }
        } else if (st.sfxLoopStart > 0 && col === st.sfxLoopStart) {
            // Loop start set but no end yet — show a dashed start marker
            for (let dy = 0; dy < fieldH(); dy += 3) {
                gfx.pset(xx, contentY + dy, LOOP_COL);
            }
        }

        // Playback cursor highlight (full column)
        if (isPlayCol) {
            gfx.rectfill(xx, contentY - 1, xx + noteW() - 2, contentY + fieldH() - 2, UI_DARK_BLUE);
        }

        // Multi-note selection highlight
        if (hasSelection()) {
            const slo = selMin();
            const shi = selMax();
            if (col >= slo && col <= shi) {
                gfx.rectfill(xx, contentY - 1, xx + noteW() - 2, contentY + fieldH() - 2, SEL_COL);
            }
        }

        // Cursor cell highlight
        if (isSelCol) {
            const selY = contentY + st.sfxField * rowH();
            gfx.rectfill(xx, selY, xx + noteW() - 2, selY + rowH() - 2, SEL_COL);
        }

        // Pitch row (note letter only — octave shown in OCT row)
        // A value is centred in its column
        const valueX = Math.floor((noteW() - 1 - CW) / 2) + 1;
        const pitchY = textMid(contentY, rowH() - 1);
        if (note.pitch > 0) {
            let name = synth.noteName(note.pitch).substring(0, 2);
            if (name[1] === '-') [name] = name;
            gfx.print(name, xx + 2, pitchY, isSelCol && st.sfxField === 0 ? FG : NOTE_COL);
        } else {
            gfx.print('--', xx + 2, pitchY, REST_COL);
        }

        // Waveform row
        const waveY = textMid(contentY + rowH(), rowH() - 1);
        if (note.pitch > 0) {
            gfx.print(
                `${note.waveform}`,
                xx + valueX,
                waveY,
                isSelCol && st.sfxField === 1 ? FG : WAVE_COL,
            );
        } else {
            gfx.print('-', xx + valueX, waveY, REST_COL);
        }

        // Volume row
        const volY = textMid(contentY + rowH() * 2, rowH() - 1);
        if (note.pitch > 0) {
            gfx.print(
                `${note.volume}`,
                xx + valueX,
                volY,
                isSelCol && st.sfxField === 2 ? FG : VOL_COL,
            );
        } else {
            gfx.print('-', xx + valueX, volY, REST_COL);
        }

        // Effect row
        const fxY = textMid(contentY + rowH() * 3, rowH() - 1);
        if (note.pitch > 0) {
            gfx.print(
                `${note.effect}`,
                xx + valueX,
                fxY,
                isSelCol && st.sfxField === 3 ? FG : FX_COL,
            );
        } else {
            gfx.print('-', xx + valueX, fxY, REST_COL);
        }

        // Octave row (display = internal - OCT_OFFSET)
        const octY = textMid(contentY + rowH() * 4, rowH() - 1);
        if (note.pitch > 0) {
            const oct = Math.floor((note.pitch - 1) / 12) - OCT_OFFSET;
            gfx.print(`${oct}`, xx + valueX, octY, isSelCol && st.sfxField === 4 ? FG : NOTE_COL);
        } else {
            gfx.print('-', xx + valueX, octY, REST_COL);
        }

        // Column separator
        if (i > 0) {
            gfx.line(xx - 1, contentY, xx - 1, contentY + fieldH() - 2, UI_SHADE);
        }
    }

    // ── Row separators ──
    for (let r = 1; r < 5; r++) {
        const yy = contentY + r * rowH() - 1;
        gfx.line(contentX, yy, cells.x + cells.w - 1, yy, UI_SHADE);
    }

    // ── Waveform mini-preview ──
    drawWavePreview(data, playNote);
}

function drawWavePreview(data: SfxData, playNote: number) {
    const { grid, preview } = sfxShell();
    const visNotes = visibleNotes();
    // Draw a pitch graph with fixed octave 1-4 range
    const previewY = preview.y;
    const previewH = preview.h;
    if (previewH < 16) return;

    const previewX = preview.x;
    const previewW = preview.w;

    // Border
    gfx.rect(previewX - 1, previewY - 1, previewX + previewW, previewY + previewH, SEPC);

    // Fixed range: display octaves 1-4 (internal 3-6, pitch 37-84)
    const minP = MIN_PITCH;
    const maxP = MAX_PITCH;
    const range = maxP - minP;

    // Draw octave grid lines with labels
    for (let intOct = MIN_INT_OCT; intOct <= MAX_INT_OCT; intOct++) {
        const p = intOct * 12 + 1; // first note of octave
        const py = previewY + previewH - 1 - Math.floor(((p - minP) / range) * (previewH - 4));
        gfx.line(previewX, py, previewX + previewW - 1, py, UI_SHADE);
        gfx.print(
            `${intOct - OCT_OFFSET}`,
            grid.x + 1,
            py - CAP_TOP - Math.floor(CAP_H / 2),
            GUTFG,
        );
    }

    // Draw pitch bars anchored at the bottom, aligned with tracker columns
    // Reserve 2px at top for waveform cap to avoid clipping
    const capH = 2;
    for (let i = 0; i < visNotes && i + st.sfxScrollX < 32; i++) {
        const col = i + st.sfxScrollX;
        const note = data.notes[col];
        if (note.pitch === 0) continue;
        const bx = previewX + i * noteW();
        // Clamp pitch to display range
        const clampedP = Math.max(minP, Math.min(maxP, note.pitch));
        const pitchFrac = (clampedP - minP) / range;
        const barTop =
            previewY + capH + (previewH - 1 - capH) - Math.floor(pitchFrac * (previewH - 2 - capH));
        const barBot = previewY + previewH - 1;
        const barCol = col === playNote ? PLAY_COL : col === st.sfxNote ? FG : NOTE_COL;
        if (note.volume === 0) continue;

        // Volume bar (thin, proportional height at bottom of column)
        const volFrac = note.volume / 7;
        const volBarH = Math.max(1, Math.floor((barBot - barTop) * volFrac));
        const volTop = barBot - volBarH + 1;
        gfx.rectfill(bx, volTop, bx + noteW() - 2, barBot, UI_SHADE);

        // Pitch bar (full height)
        gfx.rectfill(bx, barTop, bx + noteW() - 2, barBot, barCol);

        // Volume overlay (darken top portion to show volume < max)
        if (note.volume < 7) {
            const darkTop = barTop;
            const darkBot = volTop - 1;
            if (darkBot >= darkTop) {
                gfx.rectfill(bx, darkTop, bx + noteW() - 2, darkBot, UI_DARK_BLUE);
            }
        }

        // Draw a cap colored by waveform at the pitch position
        if (barBot - barTop > capH) {
            const capCol = WAVE_COLORS[note.waveform] || FG;
            gfx.rectfill(bx, barTop - 1, bx + noteW() - 2, barTop + capH - 2, capCol);
        }
    }

    // ── Effect visualization lines ──
    for (let i = 0; i < visNotes && i + st.sfxScrollX < 32; i++) {
        const col = i + st.sfxScrollX;
        const note = data.notes[col];
        if (note.pitch === 0 || note.volume === 0 || note.effect === 0) continue;
        const bx = previewX + i * noteW();
        const midX = bx + Math.floor(noteW() / 2) - 1;
        const clampedP = Math.max(minP, Math.min(maxP, note.pitch));
        const pitchFrac = (clampedP - minP) / range;
        const noteY =
            previewY + capH + (previewH - 1 - capH) - Math.floor(pitchFrac * (previewH - 2 - capH));

        if (note.effect === 1 && col + 1 < 32) {
            // Slide: line to next note's pitch
            const next = data.notes[col + 1];
            if (next.pitch > 0) {
                const nextP = Math.max(minP, Math.min(maxP, next.pitch));
                const nextFrac = (nextP - minP) / range;
                const nextY =
                    previewY +
                    capH +
                    (previewH - 1 - capH) -
                    Math.floor(nextFrac * (previewH - 2 - capH));
                const nextX = previewX + (i + 1) * noteW() + Math.floor(noteW() / 2) - 1;
                gfx.line(midX, noteY, nextX, nextY, UI_LIGHT_GREY);
            }
        } else if (note.effect === 2) {
            // Vibrato: wavy dots
            for (let dx = 0; dx < noteW() - 2; dx += 2) {
                const vy = noteY + Math.round(Math.sin(dx * 1.5) * 2);
                gfx.pset(bx + dx, vy, UI_LIGHT_GREY);
            }
        } else if (note.effect === 3) {
            // Drop: descending diagonal
            gfx.line(midX, noteY, midX, previewY + previewH - 3, UI_RED);
        } else if (note.effect === 4) {
            // Fade in: ascending triangle
            gfx.line(bx, previewY + previewH - 3, bx + noteW() - 2, noteY, UI_GREEN);
        } else if (note.effect === 5) {
            // Fade out: descending triangle
            gfx.line(bx, noteY, bx + noteW() - 2, previewY + previewH - 3, UI_RED);
        } else if (note.effect === 6 || note.effect === 7) {
            // Arpeggio: horizontal ticks
            for (let t = 0; t < 3; t++) {
                const ty = noteY - 2 + t * 3;
                gfx.line(bx + 1, ty, bx + noteW() - 3, ty, UI_PINK);
            }
        }
    }

    // Label
    gfx.print('OCT', grid.x + 1, previewY + 2 - CAP_TOP, GUTFG);
}

function drawFooter(data: SfxData) {
    const { footer } = sfxShell();
    const fy = footer.y;
    fillRect(footer, FOOTBG);
    gfx.line(footer.x, fy, footer.x + footer.w - 1, fy, SEPC);

    let tx = 4;
    const ty = textMid(fy, footer.h);

    // SFX index
    gfx.print(`SFX:${st.sfxSel < 10 ? '0' : ''}${st.sfxSel}`, tx, ty, FOOTFG);
    tx += CW * 8;

    // Speed
    gfx.print(`SPD:${data.speed}`, tx, ty, FOOTFG);
    tx += CW * 7;

    // Loop
    if (data.loopEnd > 0) {
        gfx.print(`LP:${data.loopStart}-${data.loopEnd}`, tx, ty, LOOP_COL);
    } else if (st.sfxLoopStart > 0) {
        gfx.print(`LP:${st.sfxLoopStart}...`, tx, ty, LOOP_COL);
    } else {
        gfx.print('LP:off', tx, ty, GUTFG);
    }
    tx += CW * 9;

    // Playing indicator
    if (st.sfxPlaying) {
        gfx.print('\u25B6 PLAYING', tx, ty, PLAY_COL);
        tx += CW * 10;
    }

    // Wave/effect name and frequency tooltip
    {
        const note = data.notes[st.sfxNote];
        if (st.sfxField === 1) {
            gfx.print(
                `W:${getWaveNames()[note.pitch > 0 ? note.waveform : st.sfxWave]}`,
                tx,
                ty,
                WAVE_COL,
            );
        } else if (st.sfxField === 3) {
            gfx.print(
                `FX:${getFxNames()[note.pitch > 0 ? note.effect : st.sfxFx]}`,
                tx,
                ty,
                FX_COL,
            );
        } else if (note.pitch > 0 && typeof synth.pitchFreq === 'function') {
            const hz = synth.pitchFreq(note.pitch);
            gfx.print(`${Math.round(hz)}Hz`, tx, ty, GUTFG);
        }
    }

    // Status message or hint (right-aligned)
    drawStatus(footer, FG);
}
