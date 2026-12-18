// ─── The panes of the SFX tab ────────────────────────────────────────────────
//
// SOUNDS, KEYS, the bar over the board, BRUSH and SOUND: what they show, and
// the presses on them. What a press asks for is given back, for sfx_editor.ts
// to do once everything is drawn.

import { UI_BLACK, UI_GREEN, UI_LIGHT_GREY, UI_PINK, UI_WHITE } from './config.js';
import { MOD_NAME } from './helpers.js';
import { GAP, paneRow } from './pane_layout.js';
import { NUM_SFX, SFX_NAME_MAX, hasNotes, sfxNames, sfxNumber, sfxPitches } from './sfx_data.js';
import { PIANO_H } from './sfx_layout.js';
import { NUM_NOTES, OCT_MAX, SPEED_MAX, commonField, hasLoop, playLength } from './sfx_notes.js';
import type { NoteField, SfxData } from './sfx_notes.js';
import { hearIn } from './sfx_play.js';
import { FX_MARKS, LOOP_MARK, WAVE_COLORS, selectedNotes } from './sfx_view.js';
import { st } from './state.js';
import { ICONS } from './toolbar.js';
import * as kit from './uikit/index.js';

/** A note of music, at the sounds that the music uses: six wide. */
const MUSIC_MARK: kit.Icon = [
    [3, 0, 1],
    [3, 1, 2],
    [3, 2, 3],
    [3, 3, 1],
    [5, 3, 1],
    [3, 4, 1],
    [1, 5, 3],
    [0, 6, 4],
    [1, 7, 2],
];

// ─── SOUNDS ──────────────────────────────────────────────────────────────────

/** What a press on SOUNDS asks for: a sound to choose, or to name the one chosen. */
export interface SoundsAsk {
    choose?: number;
    rename?: boolean;
}

/** The width of a sound's shape in its row, and its height. */
const SHAPE_W = NUM_NOTES;
const SHAPE_H = 8;

/** The least a shape's height stands for, in semitones: a step of one does not look like a leap. */
const SHAPE_SPAN = 12;

/** Draw a sound's shape, a dot for each note: its lowest at the foot, its highest at the top. */
function drawShape(pitches: number[], x: number, y: number, col: number): void {
    const played = pitches.filter((pitch) => pitch > 0);
    const low = Math.min(...played);
    const high = Math.max(...played);
    const span = Math.max(high - low, SHAPE_SPAN);
    // One flatter than that lies in the middle
    const base = low - (span - (high - low)) / 2;

    pitches.forEach((pitch, note) => {
        if (pitch === 0) return;
        const up = Math.round(((pitch - base) / span) * (SHAPE_H - 1));
        gfx.pset(x + note, y + SHAPE_H - 1 - up, col);
    });
}

/** Draw SOUNDS: every sound with its name, the mark of one the music uses, and its shape. */
export function drawSoundsPane(rect: DithrRect, disabled: boolean): SoundsAsk {
    const { body } = kit.pane('sfxSounds', rect, 'SOUNDS');
    const inMusic = new Set(st.musPatterns?.flatMap((pattern) => pattern.ch));
    const ask: SoundsAsk = {};
    const used = { x: body.x, y: rect.y, w: body.w, h: kit.size.title };

    let count = 0;
    for (let i = 0; i < NUM_SFX; i++) if (hasNotes(i)) count++;
    kit.label(used, `${count} of ${NUM_SFX}`, { kind: 'dim', align: 'right' });
    const list = kit.list(
        'sfxList',
        body,
        NUM_SFX,
        st.sfxSel,
        (row, at, state) => {
            const full = hasNotes(row);
            const quiet = state.chosen ? kit.theme.onText : kit.theme.textDim;
            const numberCol = full || sfxNames[row] ? quiet : kit.theme.textOff;
            const shapeX = at.x + at.w - SHAPE_W - 2;
            const nameX = at.x + 2 + kit.textW('00 ');

            kit.label(
                { x: at.x + 2, y: at.y, w: nameX - at.x, h: at.h },
                sfxNumber(row),
                state.chosen ? { col: kit.theme.onText } : { col: numberCol },
            );
            kit.label(
                { x: nameX, y: at.y, w: shapeX - 9 - nameX, h: at.h },
                sfxNames[row],
                state.chosen ? { col: kit.theme.onText } : {},
            );
            if (inMusic.has(row)) kit.drawRuns(MUSIC_MARK, shapeX - 8, at.y + 2, UI_GREEN);
            if (!full) return;
            drawShape(sfxPitches(row), shapeX, at.y + ((at.h - SHAPE_H) >> 1), quiet);
        },
        { disabled },
    );
    if (list.opened) ask.rename = true;
    if (list.changed) ask.choose = list.chosen;
    // The arrows are the notes', not the list's
    if (kit.focus() === 'sfxList') kit.setFocus(null);
    return ask;
}

// ─── KEYS ────────────────────────────────────────────────────────────────────

/** A key of the piano: the letter that plays it, and its note from C. */
export interface PianoKey {
    key: string;
    note: number;
    black: boolean;
}

export const PIANO_KEYS: PianoKey[] = [
    { key: 'Z', note: 0, black: false },
    { key: 'S', note: 1, black: true },
    { key: 'X', note: 2, black: false },
    { key: 'D', note: 3, black: true },
    { key: 'C', note: 4, black: false },
    { key: 'V', note: 5, black: false },
    { key: 'G', note: 6, black: true },
    { key: 'B', note: 7, black: false },
    { key: 'H', note: 8, black: true },
    { key: 'N', note: 9, black: false },
    { key: 'J', note: 10, black: true },
    { key: 'M', note: 11, black: false },
];

const WHITE_W = 17;
const BLACK_W = 11;
const BLACK_H = 22;

/** What a press on KEYS asks for: a note to write, or the octave the keys write in. */
export interface KeysAsk {
    note?: number;
    octave?: number;
}

/** Draw KEYS: an octave of a piano with the letters that play it, and the octave they write in. */
export function drawKeysPane(rect: DithrRect, disabled: boolean): KeysAsk {
    const { body } = kit.pane('sfxKeys', rect, 'KEYS');
    const ask: KeysAsk = {};

    const draw = (item: PianoKey, box: DithrRect) => {
        // A black key lies over the white ones: it is asked first, and drawn last
        const res = kit.control(`sfxKey:${item.key}`, box, {
            name: 'Write this note',
            key: item.key,
            disabled,
        });
        if (res.pressed) ask.note = item.note;
        return res.held;
    };
    const boxes: { item: PianoKey; box: DithrRect; lit: boolean }[] = [];
    let white = 0;
    for (const item of PIANO_KEYS) {
        const x = body.x + white * WHITE_W;
        const box = item.black
            ? { x: x - (BLACK_W >> 1) - 1, y: body.y, w: BLACK_W, h: BLACK_H }
            : { x, y: body.y, w: WHITE_W - 1, h: PIANO_H };
        if (!item.black) white++;
        boxes.push({ item, box, lit: false });
    }
    for (const black of [true, false]) {
        for (const entry of boxes) {
            if (entry.item.black === black) entry.lit = draw(entry.item, entry.box);
        }
    }
    for (const black of [false, true]) {
        for (const { item, box, lit } of boxes) {
            if (item.black !== black) continue;
            kit.fill(box, lit ? kit.theme.focus : black ? UI_BLACK : UI_LIGHT_GREY);
            const at = { x: box.x, y: box.y + box.h - 11, w: box.w + 1, h: 10 };
            kit.label(at, item.key, { align: 'center', col: black && !lit ? UI_WHITE : UI_BLACK });
        }
    }

    const row = kit.formRow(paneRow(body, body.y + PIANO_H + kit.size.gap), 'Octave', 48);
    const octave = kit.stepper('sfxOctave', { ...row, w: kit.stepperW(1) }, st.sfxOct, {
        min: 0,
        max: OCT_MAX,
        name: 'Octave of the keys',
        key: '[/]',
        disabled,
    });
    if (octave.changed) ask.octave = octave.value;
    return ask;
}

// ─── The bar over the board ──────────────────────────────────────────────────

/** What a press on the bar asks for. */
export interface HeadAsk {
    choose?: number;
    play?: boolean;
    pattern?: boolean;
}

/** Draw the bar: the sound's number and name, PLAY, and the music pattern to hear it in. */
export function drawSfxHead(rect: DithrRect, disabled: boolean): HeadAsk {
    const ask: HeadAsk = {};
    const musicOn = mus.current() >= 0;
    const pattern = hearIn();
    let x = rect.x;
    const place = (w: number, gap = kit.size.group): DithrRect => {
        const at = { x, y: rect.y, w, h: kit.size.ctrl };
        x += w + gap;
        return at;
    };

    const number = kit.stepper('sfxIndex', place(kit.stepperW(2)), st.sfxSel, {
        min: 0,
        max: NUM_SFX - 1,
        name: 'Sound',
        key: `${MOD_NAME}+Up/Down`,
        disabled,
    });
    if (number.changed) ask.choose = number.value;
    kit.label(place(kit.textW('0'.repeat(SFX_NAME_MAX))), sfxNames[st.sfxSel] || 'no name', {
        kind: sfxNames[st.sfxSel] ? 'plain' : 'dim',
    });
    const playing = st.sfxPlaying;
    const playOpts: kit.ButtonOpts = { icon: playing ? ICONS.stop : ICONS.play, key: 'Space' };
    const playW = kit.buttonW('PLAY', playOpts);
    const play = kit.button('sfxPlay', place(playW, kit.size.gap), playing ? 'STOP' : 'PLAY', {
        ...playOpts,
        kind: 'accent',
        name: playing ? 'Stop' : 'Play the sound',
        tip: 'Shift+Space plays it from the cursor',
        disabled,
    });
    if (play.pressed) ask.play = true;
    if (pattern < 0 && !musicOn) return ask;
    const text = musicOn ? 'STOP THE MUSIC' : `IN PATTERN ${sfxNumber(pattern)}`;
    const opts: kit.ButtonOpts = { icon: musicOn ? ICONS.stop : ICONS.play };
    const inMusic = kit.button('sfxInPattern', place(kit.buttonW(text, opts)), text, {
        ...opts,
        name: musicOn ? 'Stop the music' : 'Hear it in the music',
        tip: musicOn ? undefined : 'Plays the music from this pattern on',
        disabled,
    });
    if (inMusic.pressed) ask.pattern = true;
    return ask;
}

// ─── BRUSH ───────────────────────────────────────────────────────────────────

/** A value chosen in BRUSH. */
export interface BrushAsk {
    field: NoteField;
    value: number;
}

/** A picture of each wave, one round of it: the height of each pixel across, 0 to 6 from the top. */
const WAVE_SHAPES = [
    [3, 2, 1, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3],
    [6, 5, 4, 4, 3, 2, 2, 1, 0, 0, 2, 4, 6],
    [6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 6],
    [0, 0, 0, 0, 0, 0, 6, 6, 6, 6, 6, 6, 6],
    [0, 0, 0, 0, 6, 6, 6, 6, 6, 6, 6, 6, 6],
    [6, 3, 0, 3, 6, 4, 2, 4, 6, 3, 0, 3, 6],
    [3, 1, 5, 2, 6, 0, 4, 1, 5, 2, 6, 3, 4],
    [3, 1, 0, 0, 1, 3, 4, 6, 6, 5, 3, 2, 3],
];

/** Draw a wave's picture, 13 wide and 7 high. */
function drawWave(wave: number, x: number, y: number): void {
    const shape = WAVE_SHAPES[wave];
    let last = shape[0];

    shape.forEach((high, at) => {
        // From where the line was to where it goes, with no gap
        gfx.line(x + at, y + last, x + at, y + high, WAVE_COLORS[wave]);
        last = high;
    });
}

/**
 * Draw BRUSH: what a press on the board draws. While notes are selected it
 * shows those, and changes them.
 */
export function drawBrushPane(
    rect: DithrRect,
    data: SfxData,
    waves: string[],
    effects: string[],
    disabled: boolean,
): BrushAsk | null {
    const chosen = selectedNotes();
    const title = chosen ? `NOTES ${sfxNumber(chosen.from)} to ${sfxNumber(chosen.to)}` : 'BRUSH';
    const { body } = kit.pane('sfxBrush', rect, title);
    const line = kit.size.line;
    const value = (field: NoteField, brush: number) =>
        chosen ? commonField(data, chosen.from, chosen.to, field) : brush;
    let ask: BrushAsk | null = null;
    let top = body.y;

    kit.label(
        { x: body.x, y: rect.y, w: body.w, h: kit.size.title },
        chosen ? 'what is selected' : 'what a click draws',
        { kind: 'dim', align: 'right' },
    );
    /** Two columns of four names, each with its picture: as much of them as there is room for. */
    const names = (
        id: string,
        field: NoteField,
        list: string[],
        now: number,
        picture: (at: number, x: number, y: number) => void,
    ) => {
        const wide = (body.w - GAP) >> 1;
        list.forEach((name, at) => {
            const box = {
                x: body.x + (at >> 2) * (wide + GAP),
                y: top + (at & 3) * line,
                w: wide,
                h: line,
            };
            if (box.y + box.h > rect.y + rect.h) return;
            const res = kit.control(`${id}:${at}`, box, {
                name,
                tip: field === 'waveform' ? 'W: the next wave' : 'E: the next effect',
                disabled,
            });
            if (at === now) kit.fill(box, kit.theme.on);
            else if (res.hover) kit.fill(box, kit.theme.hover);
            picture(at, box.x + 3, box.y + 2);
            kit.label(
                { x: box.x + 20, y: box.y, w: box.w - 20, h: box.h },
                `${at} ${name}`,
                at === now ? { col: kit.theme.onText } : {},
            );
            if (res.pressed) ask = { field, value: at };
        });
        top += 4 * line + kit.size.inner;
    };
    const heading = (text: string) => {
        if (top + line <= rect.y + rect.h) kit.heading({ ...body, y: top, h: line }, text);
        top += line;
    };

    heading('Wave');
    names('sfxWave', 'waveform', waves, value('waveform', st.sfxWave), drawWave);
    heading('Volume');
    if (top + kit.size.ctrl <= rect.y + rect.h) {
        const levels = ['0', '1', '2', '3', '4', '5', '6', '7'];
        const now = value('volume', st.sfxVol);
        const volume = kit.choice('sfxVolume', paneRow(body, top), levels, now, {
            name: 'Volume',
            key: '0-7',
            disabled,
        });
        if (volume.changed) ask = { field: 'volume', value: volume.value };
    }
    top += kit.size.ctrl + kit.size.inner;
    heading('Effect');
    names('sfxEffect', 'effect', effects, value('effect', st.sfxFx), (at, x, y) => {
        kit.drawRuns(FX_MARKS[at], x + 4, y + 2, UI_PINK);
    });
    return ask;
}

// ─── SOUND ───────────────────────────────────────────────────────────────────

/** The field of the sound's name: F2 and a double press in SOUNDS give it the keys. */
export const NAME_FIELD = 'sfxName';

/** What a press on SOUND, or the typing in it, asks for. */
export interface SoundAsk {
    name?: string;
    speed?: number;
    /** The loop's first and last note, or null for none. */
    loop?: { from: number; to: number } | null;
    /** Put the loop on, where it fits the sound. */
    loopOn?: boolean;
    picked?: 'duplicate' | 'export' | 'clear';
    /** A music pattern to show on its tab. */
    pattern?: number;
}

const LABEL_W = 40;

/** Draw SOUND: the sound's name, its speed, its loop, and the music patterns that use it. */
export function drawSoundPane(
    rect: DithrRect,
    data: SfxData,
    patterns: number[],
    disabled: boolean,
): SoundAsk {
    const ask: SoundAsk = {};
    const pane = kit.pane('sfxSound', rect, `SOUND ${sfxNumber(st.sfxSel)}`, {
        menu: disabled
            ? undefined
            : [
                  { label: 'Duplicate', key: `${MOD_NAME}+D` },
                  { label: 'Export WAV', key: `${MOD_NAME}+Shift+E` },
                  'line',
                  { label: 'Clear…' },
              ],
    });
    if (pane.picked === 0) ask.picked = 'duplicate';
    if (pane.picked === 1) ask.picked = 'export';
    if (pane.picked === 3) ask.picked = 'clear';
    const { body } = pane;
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    let top = body.y;
    const row = (text: string): DithrRect => {
        const at = kit.formRow(paneRow(body, top), text, LABEL_W);
        top += step;
        return at;
    };

    const name = kit.textField(NAME_FIELD, row('Name'), sfxNames[st.sfxSel], {
        max: SFX_NAME_MAX,
        hint: 'no name',
        name: 'Name of the sound',
        key: 'F2',
        disabled,
    });
    if (name.changed) ask.name = name.text;

    const speedAt = row('Speed');
    const speed = kit.stepper('sfxSpeed', { ...speedAt, w: kit.stepperW(2) }, data.speed, {
        min: 1,
        max: SPEED_MAX,
        big: 8,
        name: 'Speed',
        key: '-/=',
        tip: 'How long each note lasts: a lower number plays faster',
        disabled,
    });
    if (speed.changed) ask.speed = speed.value;
    const loops = hasLoop(data);
    let lengthX = speedAt.x + kit.stepperW(2) + kit.size.group;
    if (loops) {
        kit.drawRuns(LOOP_MARK, lengthX, speedAt.y + 3, kit.theme.textDim);
        lengthX += 10;
    }
    kit.label(
        { x: lengthX, y: speedAt.y, w: body.x + body.w - lengthX, h: high },
        `${playLength(data).toFixed(1)} s`,
        { kind: 'dim' },
    );

    const loopAt = row('Loop');
    const onOff = kit.choice('sfxLoop', loopAt, ['ON', 'OFF'], loops ? 0 : 1, {
        name: 'Loop',
        key: `${MOD_NAME}+L`,
        tip: 'Go round and round a part of the sound',
        disabled,
    });
    if (onOff.changed) {
        if (onOff.value === 0) ask.loopOn = true;
        else ask.loop = null;
    }
    const spanAt = row('From');
    const wide = kit.stepperW(2);
    const toX = spanAt.x + wide + kit.size.gap;
    const from = kit.stepper('sfxLoopFrom', { ...spanAt, w: wide }, data.loopStart, {
        min: 0,
        max: loops ? data.loopEnd : 0,
        name: 'First note of the loop',
        key: `${MOD_NAME}+L`,
        disabled: disabled || !loops,
    });
    kit.label({ x: toX, y: spanAt.y, w: 16, h: high }, 'to', { kind: 'dim' });
    const to = kit.stepper('sfxLoopTo', { ...spanAt, x: toX + 16, w: wide }, data.loopEnd, {
        min: loops ? Math.max(1, data.loopStart) : 0,
        max: loops ? NUM_NOTES - 1 : 0,
        name: 'Last note of the loop',
        key: `${MOD_NAME}+Shift+L`,
        disabled: disabled || !loops,
    });
    if (from.changed || to.changed) ask.loop = { from: from.value, to: to.value };

    if (patterns.length > 0) {
        const at = paneRow(body, body.y + body.h - high);
        const numbers = patterns.map(sfxNumber);
        const last = numbers.pop();
        const list = numbers.length > 0 ? `${numbers.join(', ')} and ${last}` : last;
        const text = kit.cutText(
            `Used by pattern${numbers.length > 0 ? 's' : ''} ${list}`,
            at.w - 12,
        );
        const link = { x: at.x + 12, y: at.y, w: kit.textW(text), h: at.h };
        const res = kit.control('sfxUsedBy', link, {
            name: 'Show it on the MUSIC tab',
            tip: patterns.length > 1 ? 'A press more shows the next one' : undefined,
            disabled,
        });
        kit.drawRuns(MUSIC_MARK, at.x, at.y + 3, UI_GREEN);
        kit.label(link, text, { kind: 'link', col: res.hover ? UI_WHITE : kit.theme.textDim });
        if (res.pressed) {
            // The one after the pattern chosen there, when that is one of them
            const here = patterns.indexOf(st.musSel);
            ask.pattern = patterns[(here + 1) % patterns.length];
        }
    }
    return ask;
}
