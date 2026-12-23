// ─── The panes of the SFX tab ────────────────────────────────────────────────
//
// KEYS, the bar over the board, BRUSH and SOUND: what they show, and the
// presses on them. SOUNDS is in sounds_list.ts. What a press asks for is given back, for sfx_editor.ts
// to do once everything is drawn.

import { FIXED_BLACK, FIXED_GREY, FIXED_WHITE, TAB_SFX } from './config.js';
import { MOD_NAME } from './helpers.js';
import { columnPane, foldW } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { GAP, paneRow } from './pane_layout.js';
import {
    SOUND_NAME_MAX,
    SOUND_NAME_SHOWN,
    getWave,
    sfxNames,
    sfxNumber,
    waveReady,
} from './sfx_data.js';
import { FX_ROWS, PIANO_H, WAVE_ROWS } from './sfx_layout.js';
import {
    NUM_NOTES,
    NUM_SFX,
    OCT_MAX,
    SPEED_MAX,
    commonField,
    hasLoop,
    noteNumber,
} from './sfx_notes.js';
import type { NoteField, SfxData } from './sfx_notes.js';
import { drawEnvelope } from './sfx_env.js';
import type { EnvAsk } from './sfx_env.js';
import { hearIn } from './sfx_play.js';
import { FX_MARKS, drawLength, selectedNotes, waveColor } from './sfx_view.js';
import { nameClash } from './sound_names.js';
import { MUSIC_MARK } from './sounds_list.js';
import { st } from './state.js';
import { ICONS } from './icons.js';
import { OWN_FIRST, wavePicture } from './waves.js';
import * as kit from '../../sdk/uikit/index.js';
import { usesOf } from './uses_page.js';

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
            // The list of keys has the piano on two lines
            does: '',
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
            kit.fill(box, lit ? kit.theme.focus : black ? FIXED_BLACK : FIXED_GREY);
            const at = { x: box.x, y: box.y + box.h - 11, w: box.w + 1, h: 10 };
            kit.label(at, item.key, {
                align: 'center',
                col: black && !lit ? FIXED_WHITE : FIXED_BLACK,
            });
        }
    }

    const row = kit.formRow(paneRow(body, body.y + PIANO_H + kit.size.gap), 'Octave', 48);
    const octave = kit.stepper('sfxOctave', { ...row, w: kit.stepperW(1) }, st.sfxOct, {
        min: 0,
        max: OCT_MAX,
        name: 'Octave of the keys',
        key: '[ and ]',
        does: 'An octave down · up',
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

    const number = kit.stepper('sfxIndex', place(kit.stepperW(3)), st.sfxSel, {
        min: 0,
        max: NUM_SFX - 1,
        name: 'Sound',
        key: `${MOD_NAME}+Up and Down`,
        does: 'The sound before · after',
        disabled,
    });
    if (number.changed) ask.choose = number.value;
    kit.label(place(kit.textW('0'.repeat(SOUND_NAME_SHOWN))), sfxNames[st.sfxSel] || 'no name', {
        kind: sfxNames[st.sfxSel] ? 'plain' : 'dim',
    });
    const playing = st.sfxPlaying;
    const playOpts: kit.ButtonOpts = {
        icon: playing ? ICONS.stop : ICONS.play,
        key: 'Space',
        does: 'Play the sound, or stop it',
    };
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

/** What a press on BRUSH asks for: a value for the brush, or one of the cart's own waves to draw. */
export type BrushAsk = { field: NoteField; value: number } | { draw: number };

/** The pen on the row of a wave of the cart's own, and the width it is pressed in. */
const PEN_W = 13;
const PEN_MARK: kit.Icon = [
    [5, 0, 2],
    [4, 1, 4],
    [3, 2, 4],
    [2, 3, 4],
    [1, 4, 4],
    [0, 5, 4],
    [0, 6, 3],
];

/** A picture of each of the engine's waves, one round of it: the height of each pixel across, 0 to 6 from the top. */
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
    const shape = WAVE_SHAPES[wave] ?? wavePicture(getWave(wave).steps, 13, 6);
    let last = shape[0];

    shape.forEach((high, at) => {
        // From where the line was to where it goes, with no gap
        gfx.line(x + at, y + last, x + at, y + high, waveColor(wave));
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
    const title = chosen ? `NOTES ${noteNumber(chosen.from)} to ${noteNumber(chosen.to)}` : 'BRUSH';
    const column: Column = { tab: TAB_SFX, side: 'right' };
    const { body } = columnPane('sfxBrush', rect, title, column, { disabled });
    const line = kit.size.line;
    const value = (field: NoteField, brush: number) =>
        chosen ? commonField(data, chosen.from, chosen.to, field) : brush;
    let ask: BrushAsk | null = null;
    let top = body.y;

    kit.label(
        { x: body.x, y: rect.y, w: body.w - foldW(column), h: kit.size.title },
        chosen ? 'what is selected' : 'what a click draws',
        { kind: 'dim', align: 'right' },
    );
    /** Two columns of names, each with its picture: as much of them as there is room for. */
    const names = (
        id: string,
        field: NoteField,
        rows: number,
        list: string[],
        now: number,
        picture: (at: number, x: number, y: number) => void,
    ) => {
        const wide = (body.w - GAP) >> 1;
        list.forEach((name, at) => {
            const box = {
                x: body.x + Math.floor(at / rows) * (wide + GAP),
                y: top + (at % rows) * line,
                w: wide,
                h: line,
            };
            if (box.y + box.h > rect.y + rect.h) return;
            const own = field === 'waveform' && at >= OWN_FIRST;
            const empty = own && !waveReady(at);
            // The pen of a wave of one's own is asked first: it lies on the row
            const pen = { x: box.x + wide - PEN_W, y: box.y, w: PEN_W, h: line };
            const drawn =
                own && !empty
                    ? kit.control(`${id}:${at}:pen`, pen, {
                          name: `Draw wave ${at}`,
                          tip: 'Or double-click its name',
                          disabled,
                      })
                    : null;
            const res = kit.control(`${id}:${at}`, box, {
                name: empty ? `Draw wave ${at}` : name,
                tip: empty
                    ? 'A wave of your own, drawn by hand'
                    : field === 'waveform'
                      ? 'W: the next wave'
                      : 'E: the next effect',
                disabled,
            });
            const hover = res.hover || drawn?.hover === true;
            if (at === now) kit.fill(box, kit.theme.on);
            else if (hover) kit.fill(box, kit.theme.over);
            if (!empty) picture(at, box.x + 3, box.y + 2);
            const withPen = drawn !== null && (hover || at === now);
            kit.label(
                { x: box.x + 20, y: box.y, w: box.w - 20 - (withPen ? PEN_W : 0), h: box.h },
                `${at} ${name}`,
                at === now ? { col: kit.theme.onText } : empty ? { col: kit.theme.textOff } : {},
            );
            if (withPen) {
                const col = drawn.hover
                    ? kit.theme.text
                    : at === now
                      ? kit.theme.onText
                      : kit.theme.textDim;
                kit.drawRuns(PEN_MARK, pen.x + 3, pen.y + 2, col);
            }
            if (drawn?.pressed || (res.pressed && (empty || (own && res.clicks === 2)))) {
                ask = { draw: at };
            } else if (res.pressed) ask = { field, value: at };
        });
        top += rows * line + kit.size.inner;
    };
    const heading = (text: string) => {
        if (top + line <= rect.y + rect.h) kit.heading({ ...body, y: top, h: line }, text);
        top += line;
    };

    heading('Wave');
    if (top <= rect.y + rect.h) {
        const own = { x: body.x + ((body.w + GAP) >> 1), y: top - line, w: 60, h: line };
        kit.heading(own, 'Yours');
    }
    names('sfxWave', 'waveform', WAVE_ROWS, waves, value('waveform', st.sfxWave), drawWave);
    heading('Volume');
    if (top + kit.size.ctrl <= rect.y + rect.h) {
        const levels = ['0', '1', '2', '3', '4', '5', '6', '7'];
        const now = value('volume', st.sfxVol);
        const volume = kit.choice('sfxVolume', paneRow(body, top), levels, now, {
            name: 'Volume',
            key: '0 to 7',
            does: 'The volume, or the value in the row',
            disabled,
        });
        if (volume.changed) ask = { field: 'volume', value: volume.value };
    }
    top += kit.size.ctrl + kit.size.inner;
    heading('Effect');
    names('sfxEffect', 'effect', FX_ROWS, effects, value('effect', st.sfxFx), (at, x, y) => {
        kit.drawRuns(FX_MARKS[at], x + 4, y + 2, kit.theme.mark4);
    });
    return ask;
}

// ─── SOUND ───────────────────────────────────────────────────────────────────

/** The field of the sound's name: F2 and a double press in SOUNDS give it the keys. */
export const NAME_FIELD = 'sfxName';

/** What a press on SOUND, or the typing in it, asks for. */
export interface SoundAsk extends EnvAsk {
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

const LABEL_W = 52;

/** Draw SOUND: the sound's name, its speed, its loop, its envelope, and the music patterns that use it. */
export function drawSoundPane(
    rect: DithrRect,
    data: SfxData,
    patterns: number[],
    disabled: boolean,
): SoundAsk {
    const ask: SoundAsk = {};
    const pane = kit.pane('sfxSound', rect, `SOUND ${sfxNumber(st.sfxSel)}`, {
        disabled,
        menu: [
            { label: 'Duplicate', key: `${MOD_NAME}+D`, does: 'Duplicate the sound' },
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

    const clash = nameClash('sfx', st.sfxSel);
    // The name, and beside it where the sound is used
    const usesW = kit.buttonW('USES');
    const nameAt = row('Name');
    nameAt.w -= usesW + kit.size.gap;
    const uses = kit.button(
        'sfxUses',
        { ...nameAt, x: nameAt.x + nameAt.w + kit.size.gap, w: usesW },
        'USES',
        {
            name: 'Where the sound is used',
            tip: 'The patterns that play it, and the lines of the code that do',
            disabled,
        },
    );
    if (uses.pressed) usesOf({ kind: 'sound', index: st.sfxSel, w: 1, h: 1 });
    const name = kit.textField(NAME_FIELD, nameAt, sfxNames[st.sfxSel], {
        max: SOUND_NAME_MAX,
        warn: clash ? `also ${sfxNumber(clash.other)}` : undefined,
        tip: clash?.text,
        hint: 'no name',
        name: 'Name of the sound',
        key: 'F2',
        does: 'Name the sound',
        disabled,
    });
    if (name.changed) ask.name = name.text;

    const speedAt = row('Speed');
    const speed = kit.stepper('sfxSpeed', { ...speedAt, w: kit.stepperW(2) }, data.speed, {
        min: 1,
        max: SPEED_MAX,
        big: 8,
        name: 'Speed',
        key: '- and =',
        does: 'The speed down · up: lower is faster',
        tip: 'How long each note lasts: a lower number plays faster',
        disabled,
    });
    if (speed.changed) ask.speed = speed.value;
    const loops = hasLoop(data);
    const lengthX = speedAt.x + kit.stepperW(2) + kit.size.group;
    drawLength({ x: lengthX, y: speedAt.y, w: body.x + body.w - lengthX, h: high }, data);

    const loopAt = row('Loop');
    const onOff = kit.choice('sfxLoop', loopAt, ['ON', 'OFF'], loops ? 0 : 1, {
        name: 'Loop',
        key: `${MOD_NAME}+L`,
        does: 'The loop starts at the cursor',
        tip: 'Go round and round a part of the sound. What is before it plays once',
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
        does: 'The loop starts at the cursor',
        disabled: disabled || !loops,
    });
    kit.label({ x: toX, y: spanAt.y, w: 16, h: high }, 'to', { kind: 'dim' });
    const to = kit.stepper('sfxLoopTo', { ...spanAt, x: toX + 16, w: wide }, data.loopEnd, {
        min: loops ? Math.max(1, data.loopStart) : 0,
        max: loops ? NUM_NOTES - 1 : 0,
        name: 'Last note of the loop',
        key: `${MOD_NAME}+Shift+L`,
        does: 'The loop ends at the cursor',
        disabled: disabled || !loops,
    });
    if (from.changed || to.changed) ask.loop = { from: from.value, to: to.value };

    // The last row is kept for the patterns, so that nothing moves from sound to sound
    Object.assign(ask, drawEnvelope(body, top, body.y + body.h - high, LABEL_W, data, disabled));

    if (patterns.length > 0 && top <= body.y + body.h - high) {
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
        kit.drawRuns(MUSIC_MARK, at.x, at.y + 3, kit.theme.ok);
        kit.label(link, text, {
            kind: 'link',
            col: res.hover ? kit.theme.text : kit.theme.textDim,
        });
        if (res.pressed) {
            // The one after the pattern chosen there, when that is one of them
            const here = patterns.indexOf(st.musSel);
            ask.pattern = patterns[(here + 1) % patterns.length];
        }
    }
    return ask;
}
