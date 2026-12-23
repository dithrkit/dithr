// ─── The board of the SFX tab ────────────────────────────────────────────────
//
// The sound chosen, all 32 notes of it, a column each: the loop, the notes'
// numbers, five rows of values, the pitches as bars and the volumes as bars.
// It is drawn here, and tells which note and which value is under a point.

import { BG, FG, GUTFG } from './config.js';
import { fillRect } from './layout.js';
import { NUM_ROWS, ROW_H, ROW_NOTE, ROW_OCT, ROW_VOL, ROW_WAVE, sfxBoard } from './sfx_layout.js';
import type { SfxBoard } from './sfx_layout.js';
import {
    MAX_PITCH,
    MIN_PITCH,
    NUM_NOTES,
    OCT_MAX,
    hasLoop,
    isHeard,
    letterOf,
    makePitch,
    noteNumber,
    octaveOf,
    playLength,
} from './sfx_notes.js';
import type { SfxData, SfxNote } from './sfx_notes.js';
import { st } from './state.js';
import { OWN_FIRST } from './waves.js';
import * as kit from '../../sdk/uikit/index.js';

/** The colour of each wave: its picture in BRUSH, and the cap of its notes. */
const WAVE_COLORS = [
    kit.theme.mark2, // triangle
    kit.theme.text, // tiltsaw
    kit.theme.error, // saw
    kit.theme.mark5, // square
    kit.theme.mark4, // pulse
    kit.theme.mark1, // organ
    kit.theme.textDim, // noise
    kit.theme.mark6, // phaser
];

/** The colour of a wave: those of the cart's own have the same eight, and a dashed cap. */
export function waveColor(wave: number): number {
    return WAVE_COLORS[wave % WAVE_COLORS.length];
}

/** Draw the cap of a note's bar, two high: dashed for a wave of the cart's own. */
function drawCap(x: number, y: number, w: number, wave: number, col: number): void {
    if (wave < OWN_FIRST) {
        fillRect({ x, y, w, h: 2 }, col);
        return;
    }
    for (let at = 0; at < w; at += 5) fillRect({ x: x + at, y, w: Math.min(3, w - at), h: 2 }, col);
}

/** The mark of each effect, five by five: over its notes, and in BRUSH. */
export const FX_MARKS: kit.Icon[] = [
    [],
    // slide: a line going up
    [
        [4, 0, 1],
        [3, 1, 1],
        [2, 2, 1],
        [1, 3, 1],
        [0, 4, 1],
    ],
    // vibrato: a wave
    [
        [1, 1, 1],
        [0, 2, 1],
        [2, 2, 1],
        [4, 2, 1],
        [3, 3, 1],
    ],
    // drop: an arrow down to the right
    [
        [0, 0, 1],
        [1, 1, 1],
        [4, 1, 1],
        [2, 2, 1],
        [4, 2, 1],
        [3, 3, 2],
        [1, 4, 4],
    ],
    // fade in: it opens
    [
        [4, 0, 1],
        [2, 1, 3],
        [0, 2, 5],
        [2, 3, 3],
        [4, 4, 1],
    ],
    // fade out: it closes
    [
        [0, 0, 1],
        [0, 1, 3],
        [0, 2, 5],
        [0, 3, 3],
        [0, 4, 1],
    ],
    // arp fast: steps close together
    [
        [2, 0, 1],
        [2, 2, 1],
        [2, 4, 1],
        [4, 0, 1],
        [4, 2, 1],
        [4, 4, 1],
        [0, 0, 1],
        [0, 2, 1],
        [0, 4, 1],
    ],
    // arp slow: steps apart
    [
        [2, 0, 1],
        [2, 2, 1],
        [2, 4, 1],
    ],
];

/** The mark of a note too low for the pitches: it lies below them. */
const BELOW: kit.Icon = [
    [0, 0, 5],
    [1, 1, 3],
    [2, 2, 1],
];

/** The turning arrow of a loop, seven wide. */
export const LOOP_MARK: kit.Icon = [
    [2, 0, 3],
    [6, 0, 1],
    [1, 1, 1],
    [5, 1, 2],
    [0, 2, 1],
    [4, 2, 3],
    [0, 3, 1],
    [0, 4, 1],
    [6, 4, 1],
    [1, 5, 1],
    [5, 5, 1],
    [2, 6, 3],
];

/** Above the highest note, for its effect. */
const TOP_PAD = 9;

/** The notes selected, the lower number first, or null. */
export function selectedNotes(): { from: number; to: number } | null {
    if (st.sfxSelStart < 0 || st.sfxSelEnd < 0) return null;
    return {
        from: Math.min(st.sfxSelStart, st.sfxSelEnd),
        to: Math.max(st.sfxSelStart, st.sfxSelEnd),
    };
}

// ─── Where things are ────────────────────────────────────────────────────────

/** The note under an x, kept on the board. */
export function noteAt(board: SfxBoard, x: number): number {
    const col = Math.floor((x - board.rows.x) / board.colW);
    return Math.min(Math.max(col, 0), NUM_NOTES - 1);
}

/** How many pixels a semitone is high. */
function semitone(rect: DithrRect): number {
    return (rect.h - TOP_PAD) / (MAX_PITCH - MIN_PITCH + 1);
}

/** The top of the bar of a pitch, kept among the pitches. */
function pitchTop(rect: DithrRect, pitch: number): number {
    const steps = Math.min(Math.max(pitch, MIN_PITCH - 1), MAX_PITCH) - MIN_PITCH + 1;
    return rect.y + rect.h - Math.round(steps * semitone(rect));
}

/** The pitch whose bar ends at a y. */
export function pitchAt(rect: DithrRect, y: number): number {
    const pitch = MIN_PITCH - 1 + Math.round((rect.y + rect.h - y) / semitone(rect));
    return Math.min(Math.max(pitch, MIN_PITCH), MAX_PITCH);
}

/** The volume whose bar ends at a y. */
export function volumeAt(rect: DithrRect, y: number): number {
    return Math.min(Math.max(Math.round(((rect.y + rect.h - y) * 7) / rect.h), 0), 7);
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

/** A note in words: `A2 organ vol 5 slide`, or `rest`. */
export function noteText(note: SfxNote, wave: string, effects: string[]): string {
    if (note.pitch === 0) return 'rest';
    const text = `${letterOf(note.pitch)}${octaveOf(note.pitch)} ${wave} vol ${note.volume}`;
    return note.effect > 0 ? `${text} ${effects[note.effect]}` : text;
}

/** A value of a note as its row shows it. */
function valueText(note: SfxNote, row: number): string {
    if (note.pitch === 0) return '·';
    if (row === ROW_NOTE) return letterOf(note.pitch);
    if (row === ROW_OCT) return `${octaveOf(note.pitch)}`;
    if (row === ROW_WAVE) return `${note.waveform}`;
    if (row === ROW_VOL) return `${note.volume}`;
    return `${note.effect}`;
}

/** Draw how long a sound plays, from `rect`'s left edge: `1.0 s ⟲ 2.0 s`, once and then round. */
export function drawLength(rect: DithrRect, data: SfxData): void {
    const { once, round } = playLength(data);
    const end = rect.x + rect.w;
    let x = rect.x;
    const part = (seconds: number) => {
        const text = `${seconds.toFixed(1)} s`;
        kit.label({ ...rect, x, w: end - x }, text, { kind: 'dim' });
        x += kit.textW(text) + 4;
    };

    if (once > 0 || round === 0) part(once);
    if (round === 0) return;
    kit.drawRuns(LOOP_MARK, x, rect.y + ((rect.h - 7) >> 1), kit.theme.textDim);
    x += 10;
    part(round);
}

/** The label and the colour of each row. */
const ROW_LABELS = ['Note', 'Oct', 'Wave', 'Vol', 'Fx'];
const ROW_COLORS = [
    kit.theme.mark1,
    kit.theme.mark1,
    kit.theme.mark5,
    kit.theme.mark2,
    kit.theme.mark4,
];

/** Draw the loop: a bar over its notes, and over the others how often they are heard. */
function drawLoop(board: SfxBoard, data: SfxData): void {
    const { loop, colW } = board;
    const row = { ...loop, h: loop.h - 2 };
    const note = (from: number, to: number, text: string) => {
        const rect = { x: loop.x + from * colW + 2, y: row.y, w: (to - from) * colW - 4, h: row.h };
        // It is said whole or not at all
        if (kit.textW(text) <= rect.w) kit.label(rect, text, { col: kit.theme.textOff });
    };
    if (!hasLoop(data)) {
        note(0, NUM_NOTES, 'plays once · drag here for a loop');
        return;
    }
    const { loopStart, loopEnd } = data;
    const bar = { ...row, x: loop.x + loopStart * colW, w: (loopEnd - loopStart + 1) * colW - 1 };
    note(0, loopStart, 'plays once');
    note(loopEnd + 1, NUM_NOTES, 'never plays');
    fillRect(bar, kit.theme.over);
    fillRect({ ...bar, w: 2 }, kit.theme.ok);
    fillRect({ ...bar, x: bar.x + bar.w - 2, w: 2 }, kit.theme.ok);
    if (bar.w < 14) return;
    kit.drawRuns(LOOP_MARK, bar.x + 4, bar.y + 2, kit.theme.text);
    const text = `${noteNumber(loopStart)} to ${noteNumber(loopEnd)}`;
    if (kit.textW(text) + 18 <= bar.w) {
        kit.label({ x: bar.x + 14, y: bar.y, w: bar.w - 16, h: bar.h }, text);
    }
}

/** Draw the numbers of the notes and the rows of their values. */
function drawValues(board: SfxBoard, data: SfxData, playing: number): void {
    const { numbers, rows, colW } = board;
    const chosen = selectedNotes();
    const narrow = kit.textW('00') + 2 > colW;

    for (let row = 0; row < NUM_ROWS; row++) {
        const rect = { x: rows.x - 36, y: rows.y + row * ROW_H, w: 34, h: ROW_H };
        kit.label(rect, ROW_LABELS[row], { col: row === st.sfxField ? FG : GUTFG });
    }
    data.notes.forEach((note, at) => {
        const x = rows.x + at * colW;
        const column = { x, y: numbers.y, w: colW - 1, h: ROW_H * (NUM_ROWS + 1) };
        const middle = (text: string) => x + ((colW - kit.textW(text)) >> 1);
        const heard = isHeard(data, at);
        const here = at === st.sfxNote;

        if (at === playing) fillRect(column, kit.theme.bar);
        else if (chosen && at >= chosen.from && at <= chosen.to) fillRect(column, kit.theme.over);
        const number = noteNumber(at);
        // With no room for them all, every other one, and the cursor's in place of those beside it
        if (!narrow || here || (at % 2 === 0 && Math.abs(at - st.sfxNote) > 1)) {
            kit.print(
                number,
                middle(number),
                kit.textMid(numbers.y, ROW_H),
                here ? FG : heard ? GUTFG : kit.theme.textOff,
            );
        }
        for (let row = 0; row < NUM_ROWS; row++) {
            const cell = { x, y: rows.y + row * ROW_H, w: colW - 1, h: ROW_H };
            const cursor = here && row === st.sfxField;
            const text = valueText(note, row);
            if (cursor) fillRect(cell, kit.theme.on);
            const col = note.pitch === 0 || !heard ? kit.theme.textOff : ROW_COLORS[row];
            kit.print(text, middle(text), kit.textMid(cell.y, ROW_H), cursor ? FG : col);
        }
    });
}

/** The colours of the part of a bar that is the note, and of one that is never heard. */
function barColor(at: number, playing: number, heard: boolean): number {
    if (at === playing) return kit.theme.ok;
    if (at === st.sfxNote) return kit.theme.text;
    return heard ? kit.theme.mark1 : kit.theme.textOff;
}

/** Fill the part of the pitches or of the volumes that goes round, and the notes selected. */
function drawGround(rect: DithrRect, colW: number, data: SfxData): void {
    const chosen = selectedNotes();

    fillRect(rect, BG);
    if (hasLoop(data)) {
        const { loopStart, loopEnd } = data;
        const wide = (loopEnd - loopStart + 1) * colW;
        fillRect({ ...rect, x: rect.x + loopStart * colW, w: wide }, kit.theme.raised);
    }
    if (chosen) {
        const wide = (chosen.to - chosen.from + 1) * colW;
        fillRect({ ...rect, x: rect.x + chosen.from * colW, w: wide }, kit.theme.over);
    }
}

/** Draw the pitches: a bar for each note, capped in its wave's colour, with its effect over it. */
function drawPitches(board: SfxBoard, data: SfxData, playing: number): void {
    const { pitches, colW } = board;
    const floor = pitches.y + pitches.h;

    drawGround(pitches, colW, data);
    // A line under each C; as many are named as there is room for
    const apart = 12 * semitone(pitches);
    const every = Math.max(1, Math.ceil(kit.size.line / apart));
    for (let oct = 0; oct <= OCT_MAX; oct++) {
        const y = pitchTop(pitches, makePitch(0, oct) - 1);
        if (oct > 0) gfx.line(pitches.x, y, pitches.x + pitches.w - 1, y, kit.theme.edge);
        if (oct % every === 0) {
            const rect = { x: pitches.x - 36, y: y - 6, w: 34, h: 11 };
            kit.label(rect, `C${oct}`, { kind: 'dim' });
        }
    }
    data.notes.forEach((note, at) => {
        if (note.pitch === 0) return;
        const x = pitches.x + at * colW;
        const wide = colW - 2;
        const heard = isHeard(data, at);
        const below = note.pitch < MIN_PITCH;
        const top = below ? floor - 2 : pitchTop(pitches, note.pitch);
        const cap = heard ? waveColor(note.waveform) : kit.theme.textOff;

        // One with no volume is its cap alone
        if (note.volume > 0) {
            fillRect({ x, y: top, w: wide, h: floor - top }, barColor(at, playing, heard));
        }
        drawCap(x, top, wide, note.waveform, cap);
        const markX = x + ((wide - 5) >> 1);
        if (below) kit.drawRuns(BELOW, markX, top - 5, heard ? kit.theme.mark2 : kit.theme.textOff);
        kit.drawRuns(
            FX_MARKS[note.effect],
            markX,
            top - (below ? 12 : 7),
            heard ? kit.theme.mark4 : kit.theme.textOff,
        );
    });
}

/** Draw the volumes: a grey bar for each note. */
function drawVolumes(board: SfxBoard, data: SfxData, playing: number): void {
    const { volumes, colW } = board;
    const floor = volumes.y + volumes.h;

    drawGround(volumes, colW, data);
    kit.label({ x: volumes.x - 36, y: volumes.y, w: 34, h: ROW_H }, 'Vol', { kind: 'dim' });
    data.notes.forEach((note, at) => {
        if (note.pitch === 0) return;
        const x = volumes.x + at * colW;
        const high = Math.round((note.volume * volumes.h) / 7);
        const heard = isHeard(data, at);
        const bar = { x, y: floor - high, w: colW - 2, h: high };
        fillRect(bar, at === playing ? kit.theme.ok : heard ? kit.theme.textOff : kit.theme.panel);
        const cap = { ...bar, y: Math.min(bar.y, floor - 2), h: 2 };
        fillRect(cap, heard ? kit.theme.mark2 : kit.theme.textOff);
    });
}

/** Draw the board: the sound, the note that is heard, and where a press would draw. */
export function drawBoard(rect: DithrRect, data: SfxData, playing: number): void {
    const board = sfxBoard(rect);

    fillRect(rect, kit.theme.panel);
    kit.label({ x: board.loop.x - 36, y: board.loop.y, w: 34, h: ROW_H - 2 }, 'Loop', {
        kind: 'dim',
    });
    drawLoop(board, data);
    drawValues(board, data, playing);
    if (board.pitches.h > 0) drawPitches(board, data, playing);
    if (board.volumes.h > 0) drawVolumes(board, data, playing);
}

/** Draw where a press on the pitches or on the volumes would put the note, with its name. */
export function drawAim(rect: DithrRect): void {
    const { pitches, volumes, colW } = sfxBoard(rect);
    const mx = mouse.x();
    const my = mouse.y();
    const over = (part: DithrRect) =>
        mx >= part.x && mx < part.x + part.w && my >= part.y && my < part.y + part.h;

    if (over(pitches)) {
        const x = pitches.x + Math.floor((mx - pitches.x) / colW) * colW;
        const pitch = pitchAt(pitches, my);
        const top = pitchTop(pitches, pitch);
        const text = `${letterOf(pitch)}${octaveOf(pitch)}`;
        // Beside the pointer's column, on the side that has room
        const wide = kit.textW(text) + 4;
        const left = x + colW + wide <= pitches.x + pitches.w ? x + colW : x - wide - 1;
        const high = kit.size.line;
        const boxY = Math.min(Math.max(top - (high >> 1), pitches.y), pitches.y + pitches.h - high);
        fillRect({ x, y: top, w: colW - 2, h: 1 }, kit.theme.text);
        fillRect({ x: left, y: boxY, w: wide, h: high }, kit.theme.back);
        kit.print(text, left + 2, kit.textMid(boxY, high), GUTFG);
    } else if (over(volumes)) {
        const x = volumes.x + Math.floor((mx - volumes.x) / colW) * colW;
        const top = volumes.y + volumes.h - Math.round((volumeAt(volumes, my) * volumes.h) / 7);
        fillRect(
            { x, y: Math.min(top, volumes.y + volumes.h - 1), w: colW - 2, h: 1 },
            kit.theme.text,
        );
    }
}
