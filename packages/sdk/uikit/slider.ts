// ─── uikit: the slider ───────────────────────────────────────────────────────
//
// A value on a line, set by a press or a drag, or shown as pips: a row of
// squares lit up to the value, for the power given to a system in a game.

import type { Changed } from './button.js';
import {
    type ControlOpts,
    control,
    focus,
    setFocus,
    asParts,
    navigating,
    ringAround,
    ringed,
    stop,
} from './core.js';
import { edge, fill } from './text.js';
import { size, theme } from './theme.js';

/** What a slider takes. */
export interface SliderOpts extends ControlOpts {
    min: number;
    max: number;
    /** The values it can have are `min` and every `step` from it. Default 1. */
    step?: number;
    /** `line` is a thumb on a line; `pips` is a row of squares. Default `line`. */
    look?: 'line' | 'pips';
}

/** How wide a slider's thumb is. */
const THUMB_W = 5;

/** The space between two pips. */
const PIP_GAP = 2;

/** How many steps a slider has from its lowest value to its highest. */
function stepCount(opts: SliderOpts): number {
    return Math.max(1, Math.round((opts.max - opts.min) / (opts.step ?? 1)));
}

/** The width a slider of pips needs. */
export function pipsW(opts: SliderOpts): number {
    const count = stepCount(opts);
    return count * size.pip + (count - 1) * PIP_GAP;
}

/** A slider drawn as pips: a press on a pip lights up to it, or puts out the last one lit. */
function pips(id: string, rect: DithrRect, value: number, opts: SliderOpts): Changed<number> {
    const step = opts.step ?? 1;
    const lit = Math.round((value - opts.min) / step);
    const top = rect.y + Math.floor((rect.h - size.pip) / 2);
    let next = lit;
    const whole = { x: rect.x, y: top, w: pipsW(opts), h: size.pip };
    const turn = stop(id, whole, opts);
    if (turn !== null) {
        next = Math.max(0, Math.min(stepCount(opts), lit + turn.dx));
        turn.dx = 0;
    }
    const was = asParts(true);
    for (let at = 0; at < stepCount(opts); at++) {
        const pip = { x: rect.x + at * (size.pip + PIP_GAP), y: top, w: size.pip, h: size.pip };
        const res = control(`${id}:${at}`, pip, opts);
        if (res.pressed) next = lit === at + 1 ? at : at + 1;
        if (at < lit) fill(pip, opts.disabled ? theme.textOff : theme.ok);
        else edge(pip, res.hover && !opts.disabled ? theme.textDim : theme.held);
    }
    asParts(was);
    // A pixel off the squares, which may be lit in its colour
    ringAround(id, { x: whole.x - 1, y: whole.y - 1, w: whole.w + 2, h: whole.h + 2 });
    return { changed: next !== lit, value: opts.min + next * step };
}

/**
 * A slider. A press gives it the keys: Left and Right then move it a step,
 * and Esc or Enter gives them back. As pips, the press of pip `n` is
 * `<id>:<n>`.
 */
export function slider(
    id: string,
    rect: DithrRect,
    value: number,
    opts: SliderOpts,
): Changed<number> {
    if (opts.look === 'pips') return pips(id, rect, value, opts);

    const step = opts.step ?? 1;
    const count = stepCount(opts);
    const run = rect.w - THUMB_W;
    const turn = stop(id, rect, opts);
    const before = asParts(true);
    const res = control(id, rect, opts);
    asParts(before);
    let at = Math.max(0, Math.min(count, Math.round((value - opts.min) / step)));
    const was = at;

    if (res.pressed) setFocus(id);
    if (res.held && run > 0) {
        const share = (res.x - Math.floor(THUMB_W / 2)) / run;
        at = Math.max(0, Math.min(count, Math.round(share * count)));
    }
    if (turn !== null) {
        at = Math.max(0, Math.min(count, at + turn.dx));
        turn.dx = 0;
    } else if (!navigating() && focus() === id) {
        if (key.btnp(key.LEFT)) at = Math.max(0, at - 1);
        if (key.btnp(key.RIGHT)) at = Math.min(count, at + 1);
        if (key.btnp(key.ESCAPE) || key.btnp(key.ENTER)) setFocus(null);
    }

    const midY = rect.y + Math.floor(rect.h / 2) - 1;
    const thumb = {
        x: rect.x + Math.round((at / count) * run),
        y: rect.y + 1,
        w: THUMB_W,
        h: rect.h - 2,
    };
    fill({ x: rect.x, y: midY, w: rect.w, h: 2 }, theme.held);
    fill(
        { x: rect.x, y: midY, w: thumb.x - rect.x, h: 2 },
        opts.disabled ? theme.textOff : theme.focus,
    );
    fill(thumb, opts.disabled ? theme.textOff : theme.text);
    if (ringed(id)) edge(thumb, theme.focus);
    ringAround(id, rect);
    return { changed: at !== was, value: at === was ? value : opts.min + at * step };
}
