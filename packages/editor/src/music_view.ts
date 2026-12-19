// ─── The lanes of the Music tab ──────────────────────────────────────────────
//
// The pattern chosen, drawn to time: a lane for each channel with the notes
// of its sound as bars, a ruler over them, and a line where the music is. A
// sound with a loop plays what is before it once and goes round to the
// pattern's end, its repeats darker; one without falls silent when its notes are over.

import {
    BG,
    GUTFG,
    UI_BLACK,
    UI_BLUE,
    UI_DARK_BLUE,
    UI_DARK_GREY,
    UI_DARK_PURPLE,
    UI_GREEN,
    UI_ORANGE,
    UI_PINK,
    UI_RAISED,
    UI_SHADE,
    UI_YELLOW,
} from './config.js';
import { fillRect } from './layout.js';
import type { MusBoard } from './music_layout.js';
import { patterns } from './music_data.js';
import { patternSeconds } from './music_play.js';
import { hasSound, laneNotes, rulerStep, soundSeconds } from './music_song.js';
import { SOUND_NAME_SHOWN, getSfx, sfxNames, sfxNumber } from './sfx_data.js';
import { MAX_PITCH, MIN_PITCH, hasLoop, isHeard, playLength } from './sfx_notes.js';
import type { SfxData } from './sfx_notes.js';
import { LOOP_MARK } from './sfx_view.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The colour of each channel, and of its notes when they are heard again. */
export const CHANNEL_COLORS = [UI_BLUE, UI_PINK, UI_ORANGE, UI_YELLOW];
const AGAIN_COLORS = [UI_DARK_BLUE, UI_DARK_PURPLE, UI_DARK_GREY, UI_DARK_GREY];

/** The least between two marks of the ruler. */
const MARK_GAP = 60;

/** Above the highest note of a lane, and the height of the lowest. */
const LANE_TOP = 6;
const NOTE_MIN_H = 4;

/** The least semitones a lane's height stands for: a step of one does not look like a leap. */
const LANE_SPAN = 24;

/** `2.0 s`, or `0.25 s` where the tenth would not say it. */
function secondsText(seconds: number): string {
    const tenths = seconds.toFixed(1);
    return `${Number(tenths) === seconds ? tenths : `${+seconds.toFixed(2)}`} s`;
}

/** A sound by its number and its name. */
export function soundText(idx: number): string {
    return `${sfxNumber(idx)} ${sfxNames[idx]}`.trim();
}

/** The number and the name of a sound or a pattern for the status bar, with a long name cut. */
export function shortText(idx: number, name: string): string {
    return `${sfxNumber(idx)} ${kit.cutText(name, kit.textW('0'.repeat(SOUND_NAME_SHOWN)))}`.trim();
}

/** When a sound is over, or goes round for the first time, in seconds. */
function firstEnd(data: SfxData): number {
    const { once, round } = playLength(data);
    return hasLoop(data) ? once + round : soundSeconds(data);
}

/** The line that says how fast a sound is and how long: `speed 8 · 2.0 s`. */
export function speedText(data: SfxData): string {
    return `speed ${data.speed} · ${secondsText(firstEnd(data))}`;
}

/** The lowest and the highest pitch that the pattern plays: the lanes share one scale. */
function pitchRange(sounds: number[]): { low: number; span: number } {
    const heard: number[] = [];

    for (const sound of sounds) {
        if (sound < 0) continue;
        const data = getSfx(sound);
        data.notes.forEach(({ pitch }, at) => {
            if (pitch > 0 && isHeard(data, at)) heard.push(pitch);
        });
    }
    if (heard.length === 0) return { low: MIN_PITCH, span: MAX_PITCH - MIN_PITCH };
    const low = Math.min(...heard);
    return { low, span: Math.max(Math.max(...heard) - low, LANE_SPAN) };
}

/** Draw a line of text in the middle of `rect`, on the lane's own colour: no line runs through it. */
function drawNotice(rect: DithrRect, text: string, opts: { kind: 'dim' } | { col: number }): void {
    const w = kit.textW(text) + 8;

    fillRect({ ...rect, x: rect.x + ((rect.w - w) >> 1), w }, BG);
    kit.label(rect, text, { ...opts, align: 'center' });
}

/** Draw what a lane with no sound says: a press puts the one chosen in it. */
function drawEmpty(lane: DithrRect): void {
    const line = kit.size.line;
    const top = lane.y + ((lane.h - 2 * line) >> 1);
    const text = `a click puts ${soundText(st.sfxSel)} here`;

    if (lane.h < 2 * line) return;
    drawNotice({ ...lane, y: top, h: line }, 'Empty', { kind: 'dim' });
    drawNotice({ ...lane, y: top + line, h: line }, text, { col: kit.theme.textOff });
}

/** Draw the part of a lane after a sound with no loop is over: hatched, and what it means. */
function drawSilence(lane: DithrRect, x: number, seconds: number): void {
    const rect = { ...lane, x, w: lane.x + lane.w - x };
    const text = `silent after ${secondsText(seconds)}`;

    if (rect.w <= 0) return;
    kit.clipPush(rect);
    for (let at = rect.x - rect.h; at < rect.x + rect.w; at += 8) {
        gfx.line(at, rect.y + rect.h, at + rect.h, rect.y, UI_SHADE);
    }
    kit.clipPop();
    const h = kit.size.line;
    if (kit.textW(text) + 8 > rect.w || rect.h < h) return;
    drawNotice({ ...rect, y: rect.y + ((rect.h - h) >> 1), h }, text, { kind: 'dim' });
}

/** Draw the notes of a channel's sound in its lane, which stands for `seconds`. */
function drawNotes(
    lane: DithrRect,
    channel: number,
    data: SfxData,
    seconds: number,
    range: { low: number; span: number },
): void {
    const floor = lane.y + lane.h;
    const room = Math.max(lane.h - LANE_TOP - NOTE_MIN_H, 0);
    const muted = st.musMute[channel];

    for (const { note, x, w, again } of laneNotes(data, seconds, lane.w)) {
        const { pitch, volume } = data.notes[note];
        const high = NOTE_MIN_H + Math.round(((pitch - range.low) / range.span) * room);
        // A pixel between two notes, where they are wide enough
        const bar = { x: lane.x + x, y: floor - high, w: w > 2 ? w - 1 : w, h: high };
        const col = muted ? UI_RAISED : (again ? AGAIN_COLORS : CHANNEL_COLORS)[channel];
        // One with no volume is its cap alone, as on the SFX tab
        fillRect(volume > 0 ? bar : { ...bar, h: 1 }, col);
    }
}

/** Draw a lane: its ground with the ruler's marks, and the sound in it. */
function drawLane(
    lane: DithrRect,
    channel: number,
    sound: number,
    seconds: number,
    marks: number[],
    range: { low: number; span: number },
): void {
    fillRect(lane, BG);
    for (const x of marks) gfx.line(x, lane.y, x, lane.y + lane.h - 1, UI_SHADE);
    if (sound >= 0) {
        const data = getSfx(sound);
        const end = firstEnd(data);
        const endX = lane.x + Math.round((end / seconds) * lane.w);
        if (!hasLoop(data)) drawSilence(lane, endX, end);
        drawNotes(lane, channel, data, seconds, range);
        if (hasLoop(data) && endX < lane.x + lane.w) {
            // Where it goes round the first time
            for (let y = lane.y; y < lane.y + lane.h; y += 4) {
                gfx.line(endX, y, endX, y + 1, UI_DARK_GREY);
            }
            if (endX + 46 < lane.x + lane.w && lane.h > 30) {
                kit.fill({ x: endX + 2, y: lane.y, w: 44, h: 11 }, BG);
                kit.drawRuns(LOOP_MARK, endX + 4, lane.y + 2, GUTFG);
                kit.label({ x: endX + 14, y: lane.y, w: 32, h: 11 }, 'again', { kind: 'dim' });
            }
        }
    }
    if (channel === st.musCol) kit.edge(lane, UI_DARK_GREY);
}

/** Draw the ruler: a mark every so many seconds, and the end. Gives the x of each mark. */
function drawRuler(ruler: DithrRect, seconds: number): number[] {
    const marks: number[] = [];
    const end = secondsText(seconds);
    const endX = ruler.x + ruler.w - kit.textW(end);
    const step = rulerStep(seconds, ruler.w, MARK_GAP);

    kit.label({ ...ruler, x: endX, w: kit.textW(end) }, end, { kind: 'dim' });
    for (let at = 0; at * step < seconds; at++) {
        const x = ruler.x + Math.round(((at * step) / seconds) * ruler.w);
        const text = `${+(at * step).toFixed(2)} s`;
        marks.push(x);
        gfx.line(x, ruler.y, x, ruler.y + ruler.h - 1, UI_RAISED);
        // The end is said whatever else there is room for
        if (x + 4 + kit.textW(text) + 4 > endX) continue;
        kit.label({ x: x + 4, y: ruler.y, w: kit.textW(text), h: ruler.h }, text, { kind: 'dim' });
    }
    return marks;
}

/** Draw the line where the music is, with its time on the ruler. */
function drawPlayhead(board: MusBoard, seconds: number): void {
    const { ruler, lanes } = board;
    const last = lanes[lanes.length - 1];
    const at = Math.min(Math.max(sys.time() - st.musPlayStart, 0), seconds);
    const x = ruler.x + Math.min(Math.floor((at / seconds) * ruler.w), ruler.w - 1);
    const text = `${at.toFixed(1)} s`;
    const wide = kit.textW(text) + 6;
    const left = Math.min(x, ruler.x + ruler.w - wide);

    gfx.line(x, ruler.y, x, last.y + last.h - 1, UI_GREEN);
    fillRect({ x: left, y: ruler.y, w: wide, h: ruler.h }, UI_GREEN);
    kit.label({ x: left + 3, y: ruler.y, w: wide, h: ruler.h }, text, { col: UI_BLACK });
}

/** Say once, over all the lanes, how a song is begun: no pattern has a sound yet. */
function drawNoSong(lanes: DithrRect[]): void {
    const last = lanes[lanes.length - 1];
    const over = { ...lanes[0], h: last.y + last.h - lanes[0].y };
    kit.emptyState('musNone', over, 'No pattern plays a sound yet', {
        detail: `A click on a lane puts ${soundText(st.sfxSel)} there.`,
        backed: true,
    });
}

/** Draw the ruler and the lanes of the pattern chosen. */
export function drawLanes(board: MusBoard): void {
    const { ch } = patterns()[st.musSel];
    const seconds = patternSeconds(st.musSel);
    const marks = seconds > 0 ? drawRuler(board.ruler, seconds) : [];
    const range = pitchRange(ch);
    const begun = patterns().some(hasSound);

    board.lanes.forEach((lane, channel) => {
        drawLane(lane, channel, ch[channel], seconds, marks, range);
        if (begun && ch[channel] < 0) drawEmpty(lane);
    });
    if (!begun) drawNoSong(board.lanes);
    if (st.musPlaying && st.musPlayRow === st.musSel && seconds > 0) drawPlayhead(board, seconds);
}
