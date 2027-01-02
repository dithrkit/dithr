// ─── uikit: the stepper ──────────────────────────────────────────────────────
//
// A number between a minus and a plus button. A press steps it, by ten steps
// with Shift, and goes on stepping while the button is held. A press on the
// number lets you type one: the whole number is chosen, so what is typed takes
// its place, and a second press or an arrow key leaves it to be changed. Enter
// keeps the number, Esc puts the old one back.

import type { Changed, Icon } from './button.js';
import {
    type ControlOpts,
    appeared,
    covered,
    control,
    focus,
    setFocus,
    asParts,
    endTyping,
    justGiven,
    navigating,
    noteText,
    ringAround,
    stop,
    takesText,
    typing,
} from './core.js';
import { modKey } from './field.js';
import { charW, edge, fill, print, textMid, textW } from './text.js';
import { plainOver, size, theme } from './theme.js';

/** What a stepper takes. */
export interface StepperOpts extends ControlOpts {
    min: number;
    max: number;
    /** What a press adds or takes away. Default 1. */
    step?: number;
    /** What a number typed is brought onto, where that is finer than a step, such as 0.1. */
    grain?: number;
    /** Steps in a press with Shift held. Default 10. */
    big?: number;
    /**
     * Where a press goes from a number, for steps that are not all as long:
     * `steps` is 1 or -1, or `big` either way with Shift. A number typed is
     * then only kept within the limits, and `step` is not used.
     */
    move?: (value: number, steps: number) => number;
    /**
     * A number typed is given back as it is typed, and Esc gives back the one
     * it was before, for what shows the change at once.
     */
    live?: boolean;
    /** Text after the number, such as `px`. */
    unit?: string;
}

const MINUS: Icon = [[4, 6, 5]];
const PLUS: Icon = [
    [6, 4, 1],
    [6, 5, 1],
    [4, 6, 5],
    [6, 7, 1],
    [6, 8, 1],
];

/** Frames a button is held before it steps again, and between its steps after that. */
export const REPEAT_WAIT = 24;
export const REPEAT_EVERY = 3;

/** The button held, and for how many frames. */
let heldId = '';
let heldFrames = 0;

/** The number being typed: whose it is, its text and where the caret is. */
let typingId = '';
let typed = '';
let typedFrom = 0;
let caret = 0;
/** All of it is chosen: what is typed next takes its place. */
let whole = false;

/** A number that was being typed when another stepper took the keys: whose, and its text. */
let leftId = '';
let leftText = '';

/** The width a stepper needs for a number of `chars` characters and its unit. */
export function stepperW(chars: number, unit = ''): number {
    return 2 * size.ctrl + chars * charW() + 2 * size.pad + (unit ? size.gap + textW(unit) : 0);
}

/** A number brought onto one of a stepper's steps and within its limits. */
function settle(value: number, opts: StepperOpts): number {
    const step = opts.grain ?? (opts.move ? 1 : (opts.step ?? 1));
    const onStep = opts.min + Math.round((value - opts.min) / step) * step;
    // Without what adding parts of a whole leaves: 0.2 and 0.1 are 0.3, not 0.30000000000000004
    return Math.max(opts.min, Math.min(opts.max, Number(onStep.toFixed(9))));
}

/** The number that typed text stands for, or `value` when it stands for none. */
function typedNumber(text: string, value: number): number {
    return text === '' || isNaN(Number(text)) ? value : Number(text);
}

/** What a frame's keys did to the number being typed. */
interface Typing {
    changed: boolean;
    submitted: boolean;
    cancelled: boolean;
}

/** Apply a frame's keys to the number being typed, within a stepper's limits. */
function typeKeys({ min, max, step, grain }: StepperOpts): Typing {
    const fine = String(grain ?? step ?? 1);
    // The point, and what comes after it
    const after = fine.includes('.') ? fine.length - fine.indexOf('.') : 0;
    const limits: DithrUiTextFieldOpts = {
        max: Math.max(String(min).length, String(max).length) + after,
        allow: `${min < 0 ? '-' : ''}0123456789${after > 0 ? '.' : ''}`,
    };

    if (modKey()) {
        if (key.btnp(key.A)) whole = typed !== '';
        return { changed: false, submitted: false, cancelled: false };
    }
    if (whole) {
        // All of it is chosen: ask what was typed, which takes its place
        const probe = ui.textField('', limits);
        let changed = false;
        if (probe.text !== '') {
            typed = probe.text;
            caret = typed.length;
            whole = false;
            changed = true;
        } else if (key.btnr(key.BACKSPACE) || key.btnr(key.DELETE)) {
            typed = '';
            caret = 0;
            whole = false;
            changed = true;
        } else if (key.btnr(key.LEFT) || key.btnp(key.HOME)) {
            caret = 0;
            whole = false;
        } else if (key.btnr(key.RIGHT) || key.btnp(key.END)) {
            caret = typed.length;
            whole = false;
        }
        return { changed, submitted: probe.submitted, cancelled: probe.cancelled };
    }
    const edit = ui.textField(typed, { ...limits, caret });
    typed = edit.text;
    caret = edit.caret;
    return { changed: edit.changed, submitted: edit.submitted, cancelled: edit.cancelled };
}

/**
 * One of a stepper's two buttons: draw it, and give how many steps it makes
 * this frame, on its press and as it is held.
 */
function stepButton(
    id: string,
    rect: DithrRect,
    icon: Icon,
    opts: StepperOpts,
    off: boolean,
): number {
    const disabled = opts.disabled || off;
    const res = control(id, rect, { ...opts, disabled });
    const left = rect.x + Math.floor((rect.w - size.icon) / 2);
    const top = rect.y + Math.floor((rect.h - size.icon) / 2);
    const col = disabled ? theme.textOff : theme.text;
    let count = 0;

    fill(rect, res.held ? theme.held : res.hover && !disabled ? theme.over : theme.raised);
    if ((res.hover || res.held) && !disabled && plainOver()) edge(rect, theme.edgeStrong);
    for (const [runX = 0, runY = 0, len = 0] of icon) {
        gfx.line(left + runX, top + runY, left + runX + len - 1, top + runY, col);
    }
    if (res.pressed) {
        heldId = id;
        heldFrames = 0;
        count = 1;
    } else if (res.held && heldId === id) {
        heldFrames++;
        if (heldFrames >= REPEAT_WAIT && (heldFrames - REPEAT_WAIT) % REPEAT_EVERY === 0) count = 1;
    }
    return count;
}

/**
 * A stepper. Its presses are `<id>:minus`, `<id>:plus` and `<id>:value`, the
 * number, which has the keys while one is typed.
 */
export function stepper(
    id: string,
    rect: DithrRect,
    value: number,
    opts: StepperOpts,
): Changed<number> {
    const valueId = `${id}:value`;
    const unitW = opts.unit ? size.gap + textW(opts.unit) : 0;
    const minus = { x: rect.x, y: rect.y, w: size.ctrl, h: rect.h };
    const plus = { x: rect.x + rect.w - unitW - size.ctrl, y: rect.y, w: size.ctrl, h: rect.h };
    const field = { x: minus.x + minus.w, y: rect.y, w: plus.x - minus.x - minus.w, h: rect.h };
    const big = key.btn(key.LSHIFT) || key.btn(key.RSHIFT) ? (opts.big ?? 10) : 1;
    const midY = textMid(rect.y, rect.h);
    const face = { x: rect.x, y: rect.y, w: rect.w - unitW, h: rect.h };

    // The typing was ended from outside: the focus is on the stepper again
    if (navigating() && focus() === valueId && !typing()) setFocus(id);
    const turn = stop(id, face, opts);
    const was = asParts(true);
    let steps = -big * stepButton(`${id}:minus`, minus, MINUS, opts, value <= opts.min);
    steps += big * stepButton(`${id}:plus`, plus, PLUS, opts, value >= opts.max);
    if (turn !== null) {
        if (turn.dx < 0 ? value > opts.min : value < opts.max) steps += big * turn.dx;
        turn.dx = 0;
    }
    const stepped = (from: number): number => {
        if (steps === 0) return from;
        return opts.move ? opts.move(from, steps) : from + steps * (opts.step ?? 1);
    };
    let next = stepped(value);

    const fresh = appeared(valueId);
    if (fresh) {
        // It was off the screen: what was typed before that is dropped
        if (typingId === valueId) typingId = '';
        if (leftId === valueId) leftId = '';
    }
    const res = control(valueId, field, opts);
    if (!opts.disabled && res.hover) noteText();
    asParts(was);
    if (leftId === valueId) {
        // Another stepper took the keys from this one: what was typed is kept
        leftId = '';
        if (!opts.live) next = typedNumber(leftText, next);
    }
    // A press on it, or the keys given to it from outside as a form's Tab does, starts the typing
    if (
        typingId !== valueId &&
        !opts.disabled &&
        !covered() &&
        ((res.pressed && !takesText(valueId)) || (takesText(valueId) && !fresh))
    ) {
        if (typingId !== '' && typingId !== valueId) {
            leftId = typingId;
            leftText = typed;
        }
        setFocus(valueId, true);
        typingId = valueId;
        typed = String(value);
        typedFrom = value;
        caret = typed.length;
        whole = true;
    } else if (typingId === valueId && res.pressed) {
        // A press on a number being typed leaves it to be changed, a double press chooses it again
        whole = res.clicks >= 2 && typed !== '';
        caret = typed.length;
    }
    // Something lies over it now: the keys are no longer its own
    if ((opts.disabled || covered()) && focus() === valueId) endTyping(id);
    if (takesText(valueId) && typingId === valueId && !justGiven(valueId)) {
        const edit = typeKeys(opts);
        if (edit.submitted || edit.cancelled) {
            endTyping(id);
            typingId = '';
            if (edit.submitted) next = typedNumber(typed, next);
            else if (opts.live) next = typedFrom;
        } else if (opts.live) {
            if (edit.changed) next = typedNumber(typed, next);
            if (navigating() && mouse.btnp(mouse.LEFT) && !res.hover) {
                // A press elsewhere ends the typing here too, and the focus stays on the stepper
                endTyping(id);
                typingId = '';
            }
        } else if (mouse.btnp(mouse.LEFT) && !res.hover) {
            // A press elsewhere ends the typing. What is pressed may use the number, as the
            // button of a pop-up does, so it is given back now and not in the next frame
            endTyping(id);
            typingId = '';
            next = stepped(settle(typedNumber(typed, value), opts));
        }
    } else if (typingId === valueId && !takesText(valueId)) {
        // The keys went elsewhere: what was typed is kept, or has been given back
        typingId = '';
        if (!opts.live) next = typedNumber(typed, next);
    }

    fill(field, theme.back);
    if (typingId === valueId) {
        const left = field.x + Math.floor((field.w - textW(typed)) / 2);
        const caretX = left + textW(typed.slice(0, caret));
        edge(field, theme.focus);
        if (whole && typed !== '') {
            fill({ x: left, y: field.y + 2, w: textW(typed), h: field.h - 4 }, theme.held);
        }
        print(typed, left, midY, theme.text);
        gfx.line(caretX, field.y + 2, caretX, field.y + field.h - 3, theme.text);
    } else {
        const text = String(value);
        const left = field.x + Math.floor((field.w - textW(text)) / 2);
        print(text, left, midY, opts.disabled ? theme.textOff : theme.text);
    }
    ringAround(id, face);
    if (opts.unit) print(opts.unit, plus.x + plus.w + size.gap, midY, theme.textDim);

    // One that is not changed is left as it is, also past the limits
    if (next !== value) next = settle(next, opts);
    return { changed: next !== value, value: next };
}
