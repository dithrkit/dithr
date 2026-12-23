// ─── The SFX tab ─────────────────────────────────────────────────────────────
//
// What the mouse and the keys do to the sound chosen, and what the panes ask
// for. The tab is laid out by sfx_layout.ts, the panes are sfx_panes.ts, the
// board with the notes sfx_view.ts. The sounds, their history and their file
// are sfx_data.ts, what can be done to one's notes sfx_notes.ts, and hearing
// it sfx_play.ts.

import { dropButtons, stepButtons, twoButtons } from './buttons.js';
import { command } from './commands.js';
import { TAB_MUSIC, TAB_SFX } from './config.js';
import { clamp, modKey, status, statusError } from './helpers.js';
import { choosePattern } from './music_play.js';
import { drawFooterText, hintOver } from './hint.js';
import { inRect } from './layout.js';
import { setShut } from './fold.js';
import { drawFolded } from './fold_pane.js';
import type { Shell } from './layout.js';
import { drawRail } from './rail.js';
import type { RailButton } from './rail.js';
import {
    chooseSfx,
    editSfx,
    freeSfx,
    getSfx,
    getWave,
    hasNotes,
    nameSfx,
    patternsWith,
    redoSfx,
    replaceSfx,
    revertSfx,
    saveSfxToDisk,
    settleSfx,
    sfxNames,
    sfxNumber,
    strokeSfx,
    switchEnv,
    undoSfx,
    waveReady,
} from './sfx_data.js';
import {
    NUM_ROWS,
    ROW_FX,
    ROW_H,
    ROW_NOTE,
    ROW_OCT,
    ROW_VOL,
    ROW_WAVE,
    sfxBoard,
    sfxShell,
} from './sfx_layout.js';
import type { SfxBoard } from './sfx_layout.js';
import {
    MAX_PITCH,
    MIN_PITCH,
    NUM_NOTES,
    OCT_MAX,
    NUM_SFX,
    SPEED_MAX,
    clearLoop,
    clearNote,
    cloneSfx,
    emptySfx,
    hasLoop,
    insertRest,
    lastNote,
    lineBetween,
    loopFrom,
    loopTo,
    makePitch,
    noteNumber,
    noteOf,
    octaveOf,
    removeNotes,
    setEnv,
    setField,
    setLoop,
    transpose,
} from './sfx_notes.js';
import type { NoteField, NotePoint, SfxData } from './sfx_notes.js';
import {
    NAME_FIELD,
    PIANO_KEYS,
    drawBrushPane,
    drawKeysPane,
    drawSfxHead,
    drawSoundPane,
} from './sfx_panes.js';
import type { SoundAsk } from './sfx_panes.js';
import { dropEnvDrag, envDragging } from './sfx_env.js';
import { hearNote, heardNote, playSfx, stopSfx, togglePattern, togglePlay } from './sfx_play.js';
import {
    drawAim,
    drawBoard,
    noteAt,
    noteText,
    pitchAt,
    selectedNotes,
    volumeAt,
} from './sfx_view.js';
import { showTab } from './shell.js';
import { drawSounds } from './sounds_list.js';
import { tellClash } from './sound_names.js';
import { shortText } from './music_view.js';
import { st } from './state.js';
import { askSure } from './tab_ask.js';
import { ICONS } from './icons.js';
import { askWave } from './wave_editor.js';
import { OWN_COUNT, OWN_FIRST } from './waves.js';
import * as kit from '../../sdk/uikit/index.js';

/** The engine's waves and the cart's own. */
const NUM_WAVES = OWN_FIRST + OWN_COUNT;

/** The tools, in the order of their numbers. They have no keys: the letters are the piano. */
const SFX_TOOLS: Omit<RailButton, 'on' | 'key'>[] = [
    { id: 'draw', icon: ICONS.pen, name: 'Draw', tip: 'Shift+drag draws a line with it' },
    { id: 'line', icon: ICONS.line, name: 'Line', tip: 'Pitches or volumes in a straight line' },
    { id: 'erase', icon: ICONS.eraser, name: 'Erase', tip: 'The right button does it too' },
];
const TOOL_LINE = 1;
const TOOL_ERASE = 2;

/** The switches of the rail. */
function railSwitches(): RailButton[] {
    return [
        {
            id: 'hear',
            icon: ICONS.speaker,
            name: 'Hear the notes',
            key: '',
            tip: 'Each note sounds as you write it',
            on: st.sfxHear,
        },
        {
            id: 'repeat',
            icon: ICONS.repeat,
            name: 'Keep playing',
            key: '',
            tip: 'PLAY starts again at the end',
            on: st.sfxRepeat,
        },
    ];
}

/** Do what a button of the rail does. */
function pressRail(id: string): void {
    if (id === 'hear') st.sfxHear = !st.sfxHear;
    else if (id === 'repeat') st.sfxRepeat = !st.sfxRepeat;
    else st.sfxTool = SFX_TOOLS.findIndex((tool) => tool.id === id);
}

/** The names of the waves, the cart's own after the engine's, and of the effects. */
let waves: string[] = [];
let effects: string[] = [];

/** The engine's names of its waves and effects, asked for once. */
let engineWaves: string[] = [];

/** Bring the names of the waves up to date: for BRUSH, or to say in words what a note is. */
function nameWaves(): void {
    if (engineWaves.length === 0) {
        engineWaves = synth.waveNames();
        effects = synth.fxNames();
    }
    waves = [...engineWaves];
    for (let wave = OWN_FIRST; wave < NUM_WAVES; wave++) {
        waves.push(getWave(wave).name || (waveReady(wave) ? 'no name' : 'empty'));
    }
}

/** The brush leaves a wave that is empty now: its notes would not be heard. */
function checkBrush(): void {
    if (!waveReady(st.sfxWave)) st.sfxWave = 0;
}

/** A wave's name in a line of text, where `no name` would not say which it is. */
function waveText(wave: number): string {
    return wave >= OWN_FIRST && !getWave(wave).name ? `wave ${wave}` : waves[wave];
}

/** The waves a note can have, as W and the arrows go through them: an empty one is left out. */
function readyWaves(): number[] {
    return Array.from({ length: NUM_WAVES }, (_, wave) => wave).filter(waveReady);
}

/**
 * Whether the keys are a control's: a name or a number is typed into a pane,
 * or a menu is open. The press that ends that draws nothing.
 */
let busy = false;

/** The left and the right button on the board. */
const buttons = twoButtons();

/** What a press on the board is doing, from where it began; null for none. */
type Drag =
    | { kind: 'select'; from: number }
    | { kind: 'loop'; fixed: number; from: number; moved: boolean }
    | { kind: 'pitch' | 'volume'; line: boolean; from: NotePoint; last: NotePoint; heard: string };
let drag: Drag | null = null;

/** Choose a sound; the one that plays stops. */
function choose(slot: number): void {
    const to = clamp(slot, 0, NUM_SFX - 1);

    if (to === st.sfxSel) return;
    settleSfx();
    stopSfx();
    chooseSfx(to);
}

/** Select no notes. */
function clearSelection(): void {
    st.sfxSelStart = -1;
    st.sfxSelEnd = -1;
}

/** The notes that a key changes: those selected, or the one at the cursor. */
function target(): { from: number; to: number } {
    return selectedNotes() ?? { from: st.sfxNote, to: st.sfxNote };
}

/** `note 04`, or `notes 04 to 09`. */
function targetText(): string {
    const { from, to } = target();
    return from === to
        ? `note ${noteNumber(from)}`
        : `notes ${noteNumber(from)} to ${noteNumber(to)}`;
}

/** Move the cursor; with `select` the notes it passes are selected. */
function moveCursor(to: number, select = false): void {
    const at = clamp(to, 0, NUM_NOTES - 1);

    if (!select) clearSelection();
    else if (!selectedNotes()) st.sfxSelStart = st.sfxNote;
    if (select) st.sfxSelEnd = at;
    st.sfxNote = at;
}

// ─── What the keys and the panes do ──────────────────────────────────────────

/** Write a note of the piano at the cursor, and move on. One already there keeps its sound. */
function writeNote(pianoNote: number): void {
    const at = st.sfxNote;

    clearSelection();
    editSfx((data) => {
        const note = data.notes[at];
        if (note.pitch === 0) {
            data.notes[at] = {
                pitch: 0,
                waveform: st.sfxWave,
                volume: st.sfxVol,
                effect: st.sfxFx,
            };
        }
        data.notes[at].pitch = makePitch(pianoNote, st.sfxOct);
        hearNote(data, at);
    });
    moveCursor(at + 1);
}

/** The state that holds each value of the brush. */
function setBrushField(field: NoteField, value: number): void {
    if (field === 'waveform') st.sfxWave = value;
    else if (field === 'volume') st.sfxVol = value;
    else st.sfxFx = value;
}

/**
 * Set a wave, a volume or an effect: of the notes selected when some are, or
 * of the brush, and of the note at the cursor too when `atCursor` says so.
 */
function setValue(field: NoteField, value: number, atCursor: boolean): void {
    const names = { waveform: waveText(value), volume: `volume ${value}`, effect: effects[value] };
    const chosen = selectedNotes();

    if (!chosen) setBrushField(field, value);
    if (chosen || atCursor) {
        const { from, to } = target();
        editSfx((data) => setField(data, from, to, field, value));
    }
    status(`${chosen ? targetText() : 'Brush'}: ${names[field]}`);
}

/** Set the octave of the notes selected, or of the one at the cursor. */
function setOctave(octave: number): void {
    const { from, to } = target();

    editSfx((data) => {
        for (const note of data.notes.slice(from, to + 1)) {
            if (note.pitch > 0) note.pitch = makePitch(noteOf(note.pitch), octave);
        }
    });
}

/** Step the value in the cursor's row up or down, of the notes selected or the one at the cursor. */
function nudge(by: number): void {
    const { from, to } = target();
    const row = st.sfxField;

    if (row === ROW_NOTE || row === ROW_OCT) {
        move(row === ROW_OCT ? by * 12 : by);
        return;
    }
    const field: NoteField = row === ROW_WAVE ? 'waveform' : row === ROW_VOL ? 'volume' : 'effect';
    const ready = field === 'waveform' ? readyWaves() : [0, 1, 2, 3, 4, 5, 6, 7];
    editSfx((data) => {
        for (const note of data.notes.slice(from, to + 1)) {
            if (note.pitch === 0) continue;
            // From one that is empty now, to the nearest on that side
            const next = by > 0 ? ready.find((at) => at > note[field]) : undefined;
            const last = by < 0 ? ready.filter((at) => at < note[field]).pop() : undefined;
            note[field] = next ?? last ?? note[field];
        }
    });
}

/** Move the notes selected, or the one at the cursor, by semitones. */
function move(by: number): void {
    const { from, to } = target();
    let done = false;

    editSfx((data) => {
        done = transpose(data, from, to, by);
        if (done && from === to) hearNote(data, from);
    });
    if (!done) status(by > 0 ? 'No note can go higher' : 'No note can go lower');
}

/** The next wave or effect: of the notes selected, or of the brush. */
function nextValue(field: 'waveform' | 'effect'): void {
    const chosen = selectedNotes();
    const onRow = st.sfxField === (field === 'waveform' ? ROW_WAVE : ROW_FX);
    const note = getSfx(st.sfxSel).notes[chosen?.from ?? st.sfxNote];
    const brush = field === 'waveform' ? st.sfxWave : st.sfxFx;
    const now = (chosen || onRow) && note.pitch > 0 ? note[field] : brush;

    const next = field === 'waveform' ? readyWaves().find((at) => at > now) : (now + 1) % 8;
    setValue(field, next ?? 0, onRow);
}

/** Type a digit at the cursor: its row's value, or on the row of notes their volume. */
function typeDigit(digit: number): void {
    if (st.sfxField === ROW_OCT) {
        if (digit <= OCT_MAX) setOctave(digit);
        return;
    }
    if (st.sfxField === ROW_WAVE) {
        if (waveReady(digit)) setValue('waveform', digit, true);
        else status(`Wave ${digit} is empty: draw it in BRUSH`);
        return;
    }
    if (digit > 7) return;
    if (st.sfxField === ROW_FX) setValue('effect', digit, true);
    else setValue('volume', digit, true);
}

function copy(): void {
    const data = getSfx(st.sfxSel);
    const chosen = selectedNotes();

    if (chosen) {
        st.sfxNoteClip = cloneSfx(data).notes.slice(chosen.from, chosen.to + 1);
        status(`Copied ${targetText()}`);
        return;
    }
    st.sfxClipboard = cloneSfx(data);
    st.sfxNoteClip = null;
    status(`Copied sound ${sfxNumber(st.sfxSel)}`);
}

/** Paste notes at the cursor, or a whole sound over the one chosen, which keeps its name. */
function paste(): void {
    const clip = st.sfxNoteClip;
    const whole = st.sfxClipboard;

    if (clip) {
        editSfx((data) => {
            clip.slice(0, NUM_NOTES - st.sfxNote).forEach((note, at) => {
                data.notes[st.sfxNote + at] = { ...note };
            });
        });
        status(
            `Pasted ${clip.length} note${clip.length === 1 ? '' : 's'} at ${noteNumber(st.sfxNote)}`,
        );
    } else if (whole) {
        editSfx((data) => Object.assign(data, cloneSfx(whole)));
        status('Pasted the sound');
    } else {
        status('Nothing to paste');
    }
}

/** Copy the sound to the next empty one, and choose that. */
function duplicate(): void {
    const from = st.sfxSel;
    const to = freeSfx();

    if (to < 0) {
        status('No sound is empty');
        return;
    }
    stopSfx();
    replaceSfx(to, getSfx(from), '');
    status(`Sound ${sfxNumber(from)} copied to ${sfxNumber(to)}`);
}

function exportWav(): void {
    const name = `sfx_${sfxNumber(st.sfxSel)}.wav`;
    if (synth.exportWav(st.sfxSel, name)) status(`Exported ${name}`);
    else statusError(`Could not export ${name}`);
}

/** Ask, and then make the sound an empty one with no name. */
function askClear(): void {
    const slot = st.sfxSel;
    const name = sfxNames[slot];
    const what = `sound ${sfxNumber(slot)}${name ? ` (${name})` : ''}`;
    const used = patternsWith(slot).length > 0 ? ' The music uses it.' : '';

    if (!hasNotes(slot) && !name) {
        status(`Sound ${sfxNumber(slot)} is empty`);
        return;
    }
    askSure(
        `Clear ${what}?${used}`,
        () => {
            stopSfx();
            replaceSfx(slot, emptySfx(), '');
            status(`Cleared ${what}`);
        },
        'CLEAR',
    );
}

/** Say what the loop is now. */
function tellLoop(): void {
    const data = getSfx(st.sfxSel);
    const { loopStart, loopEnd } = data;
    status(
        hasLoop(data) ? `Loop from ${noteNumber(loopStart)} to ${noteNumber(loopEnd)}` : 'No loop',
    );
}

/** Change the speed's number. */
function changeSpeed(by: number): void {
    editSfx((data) => {
        data.speed = clamp(data.speed + by, 1, SPEED_MAX);
    });
}

/** What SOUND changed last: going on with it is the same step back. */
let asked = '';

/** Go on with a change in SOUND, or begin another: a name typed just before is then a step. */
function askOn(what: string): void {
    if (what !== asked) settleSfx();
    asked = what;
}

/** Do what SOUND asks. A button held, and a name being typed, are one step back. */
function doSound(ask: SoundAsk): void {
    const { name, speed, loop, env, pattern } = ask;

    if (name !== undefined) {
        askOn('name');
        nameSfx(name);
        tellClash('sfx', st.sfxSel);
    }
    if (speed !== undefined) {
        askOn('speed');
        strokeSfx((data) => {
            data.speed = speed;
        });
    }
    if (ask.loopOn) {
        const chosen = selectedNotes();
        editSfx((data) => setLoop(data, chosen?.from ?? 0, chosen?.to ?? lastNote(data)));
    }
    if (loop) {
        askOn('loop');
        strokeSfx((data) => setLoop(data, loop.from, loop.to));
    } else if (loop === null) editSfx(clearLoop);
    if (env?.length) {
        askOn(env[0].part);
        strokeSfx((data) => env.forEach(({ part, percent }) => setEnv(data, part, percent)));
    }
    // After a number that the press on OFF ended the typing of: OFF has the last word
    if (ask.envOn !== undefined) switchEnv(ask.envOn);
    if (ask.picked === 'duplicate') duplicate();
    if (ask.picked === 'export') exportWav();
    if (ask.picked === 'clear') askClear();
    if (pattern !== undefined) {
        choosePattern(pattern);
        showTab(TAB_MUSIC);
    }
}

// ─── The keys ────────────────────────────────────────────────────────────────

/** The keys with Ctrl held. */
function chordKeys(shift: boolean): void {
    if (key.btnp(key.S) && !shift) saveSfxToDisk();
    else if (key.btnp(key.Z)) (shift ? redoSfx : undoSfx)();
    else if (key.btnp(key.Y)) redoSfx();
    else if (key.btnp(key.E) && shift) exportWav();
    else if (key.btnp(key.C)) copy();
    else if (key.btnp(key.V)) paste();
    else if (key.btnp(key.D)) duplicate();
    else if (key.btnp(key.A)) {
        st.sfxSelStart = 0;
        st.sfxSelEnd = NUM_NOTES - 1;
        st.sfxNote = NUM_NOTES - 1;
    } else if (key.btnp(key.L)) {
        editSfx((data) => (shift ? loopTo : loopFrom)(data, st.sfxNote));
        tellLoop();
    } else if (key.btnr(key.UP)) {
        if (shift) move(1);
        else choose(st.sfxSel - 1);
    } else if (key.btnr(key.DOWN)) {
        if (shift) move(-1);
        else choose(st.sfxSel + 1);
    }
}

/** Take notes out, or put a rest in. True when the key was one of these. */
function cutKeys(): boolean {
    const { from, to } = target();

    if (key.btnr(key.DELETE)) {
        editSfx((data) => {
            for (let at = from; at <= to; at++) clearNote(data, at);
        });
    } else if (key.btnr(key.BACKSPACE)) {
        editSfx((data) => removeNotes(data, from, to));
        moveCursor(from);
    } else if (key.btnp(key.ENTER)) {
        // Not again while it is held: the press may have answered a question
        const at = st.sfxNote;
        editSfx((data) => insertRest(data, at));
        moveCursor(at + 1);
    } else {
        return false;
    }
    return true;
}

/** Give the sound's name the keys, from the next frame on, or say that SOUND has no room. */
function nameSound(): void {
    setShut(TAB_SFX, 'right', false);
    if (sfxShell().soundPane.h > 0) kit.setFocus(NAME_FIELD, true);
    else status('No room for SOUND: make the panel smaller to name it');
}

/** The keys without Ctrl. */
function plainKeys(shift: boolean): void {
    if (key.btnp(key.SPACE)) {
        if (shift) playSfx(st.sfxNote);
        else togglePlay();
        return;
    }
    if (key.btnp(key.F2)) {
        nameSound();
        return;
    }
    if (key.btnr(key.LEFT)) moveCursor(st.sfxNote - 1, shift);
    if (key.btnr(key.RIGHT)) moveCursor(st.sfxNote + 1, shift);
    if (key.btnp(key.HOME)) moveCursor(0, shift);
    if (key.btnp(key.END)) moveCursor(NUM_NOTES - 1, shift);
    for (const [code, by] of [
        [key.UP, 1],
        [key.DOWN, -1],
    ]) {
        if (!key.btnr(code)) continue;
        if (shift) nudge(by);
        else st.sfxField = clamp(st.sfxField - by, 0, NUM_ROWS - 1);
    }
    if (key.btnp(key.TAB)) {
        st.sfxField = (st.sfxField + (shift ? NUM_ROWS - 1 : 1)) % NUM_ROWS;
    }
    if (key.btnr(key.MINUS)) changeSpeed(-1);
    if (key.btnr(key.EQUALS)) changeSpeed(1);
    if (key.btnp(key.LBRACKET)) st.sfxOct = Math.max(0, st.sfxOct - 1);
    if (key.btnp(key.RBRACKET)) st.sfxOct = Math.min(OCT_MAX, st.sfxOct + 1);
    if (cutKeys() || shift) return;
    if (key.btnp(key.W)) nextValue('waveform');
    if (key.btnp(key.E)) nextValue('effect');
    for (let digit = 0; digit <= 9; digit++) {
        if (key.btnp(key.NUM0 + digit)) typeDigit(digit);
    }
    const codes = key as unknown as Record<string, number>;
    const played = PIANO_KEYS.find((item) => key.btnp(codes[item.key]));
    if (played) writeNote(played.note);
}

// ─── The mouse on the board ──────────────────────────────────────────────────

/** Begin what a press does where it went down. */
function beginDrag(board: SfxBoard, right: boolean, shift: boolean): void {
    const x = mouse.x();
    const y = mouse.y();
    const col = noteAt(board, x);
    const inside = (rect: DithrRect) => inRect(rect, x, y);

    // A press can come in the frame that ends the one before: each is a step of its own
    settleSfx();
    if (inside(board.loop)) {
        const data = getSfx(st.sfxSel);
        if (right) editSfx(clearLoop);
        else if (hasLoop(data) && col === data.loopStart) {
            drag = { kind: 'loop', fixed: data.loopEnd, from: col, moved: false };
        } else if (hasLoop(data) && col === data.loopEnd) {
            drag = { kind: 'loop', fixed: data.loopStart, from: col, moved: false };
        } else {
            drag = { kind: 'loop', fixed: col, from: col, moved: false };
        }
    } else if (inside(board.rows) || inside(board.numbers)) {
        if (right) {
            editSfx((data) => clearNote(data, col));
            return;
        }
        if (inside(board.rows)) st.sfxField = Math.floor((y - board.rows.y) / ROW_H);
        if (shift) {
            // From the cursor to here
            moveCursor(col, true);
            drag = { kind: 'select', from: st.sfxSelStart };
        } else {
            moveCursor(col);
            drag = { kind: 'select', from: col };
        }
    } else if (inside(board.pitches) || inside(board.volumes)) {
        const kind = inside(board.pitches) ? 'pitch' : 'volume';
        const from = { col, value: valueAt(board, kind, y) };
        const line = !right && (shift || st.sfxTool === TOOL_LINE);
        clearSelection();
        drag = { kind, line, from, last: from, heard: '' };
    }
}

/** The pitch or the volume under a y. */
function valueAt(board: SfxBoard, kind: 'pitch' | 'volume', y: number): number {
    return kind === 'pitch' ? pitchAt(board.pitches, y) : volumeAt(board.volumes, y);
}

/** Draw points with the brush: pitches, or the volumes of the notes there are. */
function drawPoints(data: SfxData, kind: 'pitch' | 'volume', points: NotePoint[]): void {
    for (const { col, value } of points) {
        if (kind === 'volume') setField(data, col, col, 'volume', value);
        else {
            data.notes[col] = {
                pitch: clamp(value, MIN_PITCH, MAX_PITCH),
                waveform: st.sfxWave,
                volume: st.sfxVol,
                effect: st.sfxFx,
            };
        }
    }
}

/** Go on with the press: the pointer may have moved. */
function goOnDrag(board: SfxBoard, right: boolean): void {
    const col = noteAt(board, mouse.x());

    if (!drag) return;
    if (drag.kind === 'select') {
        if (col === drag.from && !selectedNotes()) return;
        st.sfxSelStart = drag.from;
        st.sfxSelEnd = col;
        st.sfxNote = col;
        return;
    }
    if (drag.kind === 'loop') {
        const { fixed } = drag;
        if (col !== drag.from) drag.moved = true;
        // A press alone makes no loop: a drag does
        if (drag.moved) strokeSfx((data) => setLoop(data, fixed, col));
        return;
    }
    const { kind, line, from, last } = drag;
    const now = { col, value: valueAt(board, kind, mouse.y()) };
    if (right || st.sfxTool === TOOL_ERASE) {
        strokeSfx((data) => {
            for (const point of lineBetween(last, now)) {
                if (kind === 'volume') setField(data, point.col, point.col, 'volume', 0);
                else clearNote(data, point.col);
            }
        });
    } else if (line) {
        strokeSfx((data) => drawPoints(data, kind, lineBetween(from, now)), true);
    } else {
        strokeSfx((data) => drawPoints(data, kind, lineBetween(last, now)));
    }
    drag.last = now;
    st.sfxNote = col;
    // Each note once, as the pointer comes to it
    const heard = `${col}:${now.value}`;
    if (heard !== drag.heard && !right && st.sfxTool !== TOOL_ERASE) {
        hearNote(getSfx(st.sfxSel), col);
    }
    drag.heard = heard;
}

/** Take the wave, the volume and the effect of the note under the pointer into the brush. */
function pickUp(board: SfxBoard): void {
    if (mouse.y() < board.numbers.y) return;
    const col = noteAt(board, mouse.x());
    const note = getSfx(st.sfxSel).notes[col];

    moveCursor(col);
    if (note.pitch === 0) {
        status('A rest: nothing to pick up');
        return;
    }
    st.sfxWave = note.waveform;
    st.sfxVol = note.volume;
    st.sfxFx = note.effect;
    st.sfxOct = clamp(octaveOf(note.pitch), 0, OCT_MAX);
    status(`Picked up ${noteText(note, waveText(note.waveform), effects)}`);
}

/** The presses on the board. */
function boardPresses(shell: Shell, shift: boolean): void {
    const board = sfxBoard(shell.board);
    // From the first note to the last, and from the loop to the volumes
    const area = {
        x: board.loop.x,
        y: board.loop.y,
        w: board.loop.w,
        h: shell.board.y + shell.board.h - board.loop.y,
    };
    const left = ui.press('sfxBoard', area);
    const right = ui.press('sfxBoard', area, mouse.RIGHT);

    // The press that ends the typing of a name, or a menu, draws nothing
    if (busy) {
        dropButtons(buttons);
        drag = null;
        return;
    }
    const wasHeld = buttons.hold;
    const press = stepButtons(buttons, left, right, key.btn(key.LALT) || key.btn(key.RALT));
    if (buttons.hold?.pick && !wasHeld) pickUp(board);
    if (press.pressed) beginDrag(board, buttons.hold?.right ?? false, shift);
    if (press.held) goOnDrag(board, buttons.hold?.right ?? false);
    else if (drag) {
        if (drag.kind === 'loop' && drag.moved) tellLoop();
        drag = null;
    }
}

// ─── Update ──────────────────────────────────────────────────────────────────

export function updateSfxEditor(): void {
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const shell = sfxShell();

    busy = kit.typing() || kit.overlayOpen();
    // Once neither the mouse nor the keys are changing the sound, the change is one step back
    if (!drag && !mouse.btn(mouse.LEFT) && !kit.typing()) settleSfx();

    if (command('undo')) undoSfx();
    if (command('redo')) redoSfx();

    hintOver(shell.soundsPane, 'Click: choose  Double-click: name');
    hintOver(shell.keysPane, 'Click or letters: write a note  [ ]: octave');
    const { loop, rows, numbers, pitches, volumes } = sfxBoard(shell.board);
    hintOver(loop, 'Drag: the loop, or one of its ends');
    hintOver(numbers, 'Drag: select  Alt+click: pick up');
    hintOver(rows, 'Drag: select  Alt+click: pick up');
    hintOver(pitches, `${buttonsText()}  Shift+drag: a line  Alt+click: pick up`);
    hintOver(volumes, 'Drag: volumes  Shift+drag: a line');

    if (!busy) {
        if (key.btnp(key.ESCAPE)) {
            if (buttons.hold) {
                // The press that goes on is given up, with what it drew
                dropButtons(buttons);
                drag = null;
                revertSfx();
            } else if (envDragging()) {
                dropEnvDrag();
                revertSfx();
            } else {
                clearSelection();
            }
        } else if (!buttons.hold && !envDragging()) {
            // While a press draws, or drags the envelope, the keys wait
            if (modKey()) chordKeys(shift);
            else if (!key.btn(key.LALT) && !key.btn(key.RALT)) plainKeys(shift);
        }
    }
    boardPresses(shell, shift);
}

// ─── Draw ────────────────────────────────────────────────────────────────────

/** What the two buttons do with the tool chosen. */
function buttonsText(): string {
    if (st.sfxTool === TOOL_ERASE) return 'Click: clear';
    return st.sfxTool === TOOL_LINE
        ? 'Click: draw a line  Right-click: clear'
        : 'Click: draw  Right-click: clear';
}

/** The status bar: the sound, the cursor and its note. */
function drawFooter(footer: DithrRect, data: SfxData): void {
    const chosen = selectedNotes();
    const parts = [shortText(st.sfxSel, sfxNames[st.sfxSel])];
    parts.push(targetText());
    const note = data.notes[st.sfxNote];
    if (!chosen) parts.push(noteText(note, waveText(note.waveform), effects));
    const text = parts.join(' · ');

    drawFooterText(footer, text);
}

/**
 * Draw the SFX tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawSfxEditor(covered: boolean): void {
    const shell = sfxShell();
    const { soundsPane, keysPane, brushPane, soundPane, board } = shell;
    const data = getSfx(st.sfxSel);

    nameWaves();
    checkBrush();
    drawBoard(board, data, heardNote());
    if (!hasNotes(st.sfxSel)) {
        const { pitches } = sfxBoard(board);
        if (pitches.h > 0) {
            kit.emptyState('sfxNone', pitches, `Sound ${sfxNumber(st.sfxSel)} is empty`, {
                detail: 'Drag here to draw notes, or play the keys.',
                backed: true,
            });
        }
    }
    if (!covered && !kit.blocked() && !kit.overlayOpen() && !drag) drawAim(board);

    // The panes; what they ask for is done after the drawing
    drawFolded(shell.leftShut, { tab: TAB_SFX, side: 'left' }, { disabled: covered });
    drawFolded(shell.rightShut, { tab: TAB_SFX, side: 'right' }, { disabled: covered });
    const sounds =
        soundsPane.h > 0
            ? drawSounds('sfxSounds', soundsPane, {
                  tab: TAB_SFX,
                  side: 'left',
                  list: 'sfxList',
                  disabled: covered,
              })
            : {};
    const keys = keysPane.h > 0 ? drawKeysPane(keysPane, covered) : {};
    const tools = SFX_TOOLS.map((item, at) => ({ ...item, key: '', on: at === st.sfxTool }));
    const rail = drawRail('sfxTools', shell.rail, tools, railSwitches(), covered);
    const head = drawSfxHead(shell.head, covered);
    const brush = brushPane.h > 0 ? drawBrushPane(brushPane, data, waves, effects, covered) : null;
    const sound =
        soundPane.h > 0 ? drawSoundPane(soundPane, data, patternsWith(st.sfxSel), covered) : {};
    drawFooter(shell.footer, data);

    if (rail !== null) pressRail(rail);
    // Of the sound shown: before another is chosen
    doSound(sound);
    if (brush) {
        if ('draw' in brush) askWave(brush.draw);
        else setValue(brush.field, brush.value, false);
    }
    if (keys.octave !== undefined) st.sfxOct = keys.octave;
    if (keys.note !== undefined) writeNote(keys.note);
    if (head.play) togglePlay();
    if (head.pattern) togglePattern();
    if (head.choose !== undefined) choose(head.choose);
    if (sounds.choose !== undefined) choose(sounds.choose);
    if (sounds.opened) nameSound();
}
