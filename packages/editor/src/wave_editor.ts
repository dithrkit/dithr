// ─── Drawing a wave ──────────────────────────────────────────────────────────
//
// The pop-up that draws one of the cart's own waves: one turn of it in 64
// steps, started from a shape or from nothing. The engine has the wave as it
// is drawn, so that a sound that plays is heard with it. OK keeps it, as one
// step back on the tab; closing it any other way puts the old one back.

import { BG, UI_RAISED, UI_WHITE } from './config.js';
import { modKey } from './helpers.js';
import {
    SOUND_NAME_MAX,
    changeWave,
    getWave,
    restoreWave,
    soundsWith,
    sfxNames,
    sfxNumber,
} from './sfx_data.js';
import { lineBetween, makePitch } from './sfx_notes.js';
import type { NotePoint } from './sfx_notes.js';
import { waveColor } from './sfx_view.js';
import { st } from './state.js';
import { askWith } from './tab_ask.js';
import * as kit from './uikit/index.js';
import { SHAPES, STEP_MAX, WAVE_STEPS, sameWave, shapeSteps, smooth, toStep } from './waves.js';
import type { Wave } from './waves.js';

const POP_W = 484;
const STEP_W = 4;
const BOARD = { w: WAVE_STEPS * STEP_W, h: 127 };
const LABEL_W = 36;
const NAME_ID = 'waveEdit:name';

/** How long PLAY's note is: the slowest speed, a quarter of a second. */
const PLAY_SPEED = 32;

interface Drawing {
    number: number;
    /** The wave as the tab has it, which this began with. */
    from: Wave;
    steps: number[];
    name: string;
    /** The steps before each change made here, for Ctrl+Z. */
    was: number[][];
    /** Where the pointer drew last, while the button is held. */
    last: NotePoint | null;
    /** The sounds that use it. */
    users: number[];
}

let drawing: Drawing | null = null;

/** What the pop-up has, or null when it is not open. For tests. */
export function shownWave(): { number: number; steps: number[]; name: string } | null {
    return drawing && { number: drawing.number, steps: drawing.steps, name: drawing.name };
}

/** The sounds that use a wave, as a line. */
function usedText(users: number[]): string {
    if (users.length === 0) return 'No sound uses it yet';
    const names = users.map((slot) => `${sfxNumber(slot)} ${sfxNames[slot]}`.trim());
    return `Used by ${users.length === 1 ? 'sound' : `${users.length} sounds:`} ${names.join(', ')}`;
}

/** Open the pop-up for one of the cart's own waves. */
export function askWave(number: number): void {
    const from = getWave(number);

    drawing = { number, from, ...from, was: [], last: null, users: soundsWith(number) };
    askWith(drawPopup, () => {
        // Kept or not, the engine has what the tab has
        restoreWave(number);
        drawing = null;
    });
}

/** Change the steps, as one that can be taken back. */
function change(wave: Drawing, steps: number[]): void {
    if (sameSteps(wave.steps, steps)) return;
    wave.was.push(wave.steps);
    show(wave, steps);
}

function sameSteps(a: readonly number[], b: readonly number[]): boolean {
    return a.every((step, at) => step === b[at]);
}

/**
 * The sounds were loaded again while the pop-up is open, as when another
 * program saves them. What is drawn here stays, over the wave that came; when
 * nothing is, that wave is shown.
 */
function follow(wave: Drawing): void {
    const now = getWave(wave.number);

    if (now === wave.from) return;
    if (sameWave(wave, wave.from)) {
        wave.name = now.name;
        wave.steps = now.steps;
        wave.was = [];
    }
    wave.from = now;
    wave.users = soundsWith(wave.number);
    synth.setWave(wave.number, wave.steps);
}

/** Show other steps, and let the engine have them. */
function show(wave: Drawing, steps: number[]): void {
    wave.steps = steps;
    synth.setWave(wave.number, steps);
}

/** Play a note with it, over a sound that plays. */
function hear(wave: Drawing): void {
    synth.playNote(makePitch(0, st.sfxOct), wave.number, 5, 0, PLAY_SPEED, 0);
}

/** Draw the board with the steps, and draw on it. */
function drawBoard(wave: Drawing, board: DithrRect): void {
    const middle = board.y + (board.h >> 1);
    const unit = (board.h - 1) / (2 * STEP_MAX);
    const res = kit.control('waveEdit:board', board);

    if (res.pressed) wave.was.push(wave.steps);
    if (res.held) {
        const col = Math.max(0, Math.min(WAVE_STEPS - 1, Math.floor(res.x / STEP_W)));
        const now = { col, value: toStep((board.h - 1 - 2 * res.y) / (2 * unit)) };
        const from = wave.last ?? now;
        if (!wave.last || from.col !== now.col || from.value !== now.value) {
            const steps = [...wave.steps];
            for (const point of lineBetween(from, now)) steps[point.col] = toStep(point.value);
            show(wave, steps);
        }
        wave.last = now;
    } else if (wave.last) {
        wave.last = null;
        // A press that changed nothing is no step back
        if (sameSteps(wave.was[wave.was.length - 1], wave.steps)) wave.was.pop();
    }

    kit.fill(board, BG);
    gfx.line(board.x, middle, board.x + board.w - 1, middle, UI_RAISED);
    const hot = res.hover || res.held ? Math.floor(res.x / STEP_W) : -1;
    wave.steps.forEach((step, at) => {
        const high = Math.round(step * unit);
        const x = board.x + at * STEP_W;
        const bar = {
            x,
            y: high >= 0 ? middle - high : middle,
            w: STEP_W - 1,
            h: Math.abs(high) + 1,
        };
        kit.fill(bar, at === hot ? UI_WHITE : waveColor(wave.number));
    });
}

/** Draw the pop-up; true once it is answered. */
function drawPopup(): boolean {
    const wave = drawing;
    if (!wave) return true;
    follow(wave);
    const { line, gap, ctrl, title, inner } = kit.size;
    const fresh = kit.appeared('waveEdit:open');
    let done = false;
    let quit = false;

    // Keys of its own, but not while the name is typed
    if (!fresh && kit.focus() === null && !wave.last) {
        if (key.btnp(key.ENTER)) done = true;
        if (key.btnp(key.SPACE)) hear(wave);
        if (modKey() && key.btnp(key.Z)) {
            const steps = wave.was.pop();
            if (steps) show(wave, steps);
        }
    }
    const high = title + 1 + BOARD.h + gap + line + gap + 2 * line + inner;
    const heading = `WAVE ${wave.number}${wave.name ? ` · ${wave.name}` : ''}`;
    const res = kit.popup('waveEdit', kit.cutText(heading, POP_W - 40), POP_W, high, (body) => {
        const board = { x: body.x, y: body.y, ...BOARD };
        drawBoard(wave, board);
        kit.label(
            { x: board.x, y: board.y + board.h + gap, w: board.w, h: line },
            `One turn of the wave, in ${WAVE_STEPS} steps`,
            { kind: 'dim' },
        );

        const left = board.x + board.w + inner * 2;
        const wide = body.x + body.w - left;
        let top = body.y;
        const name = kit.textField(
            NAME_ID,
            kit.formRow({ x: left, y: top, w: wide, h: ctrl }, 'Name', LABEL_W),
            wave.name,
            { max: SOUND_NAME_MAX, hint: 'no name', name: 'Name of the wave' },
        );
        wave.name = name.text;
        if (name.entered) done = true;
        top += ctrl + inner + 2;

        /** Buttons one after another, on as many lines as they need: the one pressed, or -1. */
        const buttons = (id: string, labels: string[]): number => {
            let pressed = -1;
            let x = left;
            labels.forEach((text, at) => {
                const w = kit.buttonW(text);
                if (x + w > left + wide) {
                    x = left;
                    top += ctrl + gap;
                }
                if (kit.button(`${id}:${at}`, { x, y: top, w, h: ctrl }, text).pressed) {
                    pressed = at;
                }
                x += w + gap;
            });
            top += ctrl + inner + 2;
            return pressed;
        };
        const group = (text: string) => {
            kit.label({ x: left, y: top, w: wide, h: line }, text, { kind: 'dim' });
            top += line + 1;
        };
        group('Start from');
        const shape = buttons(
            'waveEdit:shape',
            SHAPES.map((item) => item.name.toUpperCase()),
        );
        if (shape >= 0) change(wave, shapeSteps(shape));
        group('Change');
        const way = buttons('waveEdit:change', ['SMOOTH', 'CLEAR']);
        if (way === 0) change(wave, smooth(wave.steps));
        if (way === 1) change(wave, new Array(WAVE_STEPS).fill(0));
        const play = { x: left, y: top, w: kit.buttonW('PLAY'), h: ctrl };
        if (kit.button('waveEdit:play', play, 'PLAY', { name: 'Hear it', key: 'Space' }).pressed) {
            hear(wave);
        }

        const foot = { x: body.x, y: body.y + body.h - 2 * line, w: body.w, h: line };
        kit.label({ ...foot, w: body.w - 100 }, usedText(wave.users), { kind: 'dim' });
        if (wave.users.length > 1) {
            kit.label({ ...foot, y: foot.y + line }, 'They all change with it', { kind: 'dim' });
        }
        const answer = kit.popupFoot('waveEdit', body, 'OK');
        done ||= answer.done;
        quit ||= answer.quit;
    });
    if (res.closed || quit) return true;
    if (!done) return false;
    changeWave(wave.number, { steps: wave.steps, name: wave.name.trim() });
    return true;
}
