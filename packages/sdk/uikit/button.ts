// ─── uikit: buttons ──────────────────────────────────────────────────────────
//
// The button, and the controls made of buttons: the toggle that stays down,
// the choice of one among several, the tick box.

import { asParts, type ControlOpts, control, focusLit, ringAround, ringed, stop } from './core.js';
import { drawingOnOn, edge, fill, ink, print, textMid, textW } from './text.js';
import { plainOver, size, theme } from './theme.js';

/** A picture of one colour, `size.icon` square, as rows of lit pixels: [x, y, length]. */
export type Icon = number[][];

/** What a button takes. */
export interface ButtonOpts extends ControlOpts {
    /** `accent` is the one bright button of a screen; `danger` stops or deletes. */
    kind?: 'plain' | 'accent' | 'danger' | undefined;
    /** It shows a state that is on: the tool chosen, a switch set. */
    on?: boolean | undefined;
    /** A picture before the label, or alone when the label is empty. */
    icon?: Icon | undefined;
    /** The picture after the label instead: a drop-down's arrow. */
    iconAfter?: boolean | undefined;
    /** Show the key after the label: `PLAY · F5`. */
    showKey?: boolean | undefined;
}

/** What the mouse did to a button this frame. */
export interface ButtonResult {
    /** The mouse button went down on it: act on this. */
    pressed: boolean;
    /** The mouse button came up on it after a press on it. */
    clicked: boolean;
    hover: boolean;
    held: boolean;
}

/** A value that a control may have changed. */
export interface Changed<T> {
    changed: boolean;
    value: T;
}

/** A button's text: its label, with its key when that is asked for. */
function buttonText(label: string, opts: ButtonOpts): string {
    if (!opts.showKey || !opts.key) return label;
    return label ? `${label} · ${opts.key}` : opts.key;
}

/** The width a button needs for its picture and its text. */
export function buttonW(label: string, opts: ButtonOpts = {}): number {
    const shown = buttonText(label, opts);
    if (!shown) return size.ctrl;
    return 2 * size.pad + textW(shown) + (opts.icon ? size.icon + size.gap : 0);
}

/** A button's fill and the colour of its text; a fill of -1 is none. */
function buttonColors(opts: ButtonOpts, lit: boolean, held: boolean): [number, number] {
    if (opts.disabled) return [opts.on ? theme.raised : -1, theme.textOff];
    if (opts.on) return [theme.on, theme.onText];
    if (opts.kind === 'accent') {
        return lit ? [theme.over, theme.ok] : [theme.ok, theme.back];
    }
    if (opts.kind === 'danger') {
        return lit ? [theme.error, theme.back] : [theme.raised, theme.error];
    }
    if (held) return [theme.held, theme.text];
    return [lit ? theme.over : theme.raised, theme.text];
}

/** Draw a button's face: its fill, its edge when it has the keys, its picture and its text. */
export function drawButton(
    id: string,
    rect: DithrRect,
    shown: string,
    opts: ButtonOpts,
    lit: boolean,
    held: boolean,
): void {
    const bare = !shown && opts.icon !== undefined;
    lit = lit || focusLit(id);
    let [back, col] = buttonColors(opts, lit, held);
    // A picture alone lies on its pane until the pointer comes, and is dim until then
    if (bare && !opts.on && !opts.kind) {
        if (!lit && !held) back = -1;
        if (!lit && !held && !opts.disabled) col = theme.textDim;
    } else if (opts.disabled) {
        back = theme.raised;
    }
    // A button with a fill of its own keeps its colours on a chosen row
    const was = drawingOnOn(false);
    if (back >= 0) fill(rect, back);
    else drawingOnOn(was);
    // On a fill of the same colour the focus is shown in that of text
    if (ringed(id)) edge(rect, back === theme.focus ? theme.text : theme.focus);
    else if (lit && !opts.disabled && plainOver()) edge(rect, theme.edgeStrong);

    const iconW = opts.icon ? size.icon : 0;
    const wide = iconW + (opts.icon && shown ? size.gap : 0) + textW(shown);
    let left = rect.x + Math.floor((rect.w - wide) / 2);
    const drawIcon = (icon: Icon): void => {
        const top = rect.y + Math.floor((rect.h - size.icon) / 2);
        for (const [runX = 0, runY = 0, len = 0] of icon) {
            gfx.line(left + runX, top + runY, left + runX + len - 1, top + runY, ink(col));
        }
        left += iconW + size.gap;
    };
    if (opts.icon && !opts.iconAfter) drawIcon(opts.icon);
    if (shown) print(shown, left, textMid(rect.y, rect.h), col);
    if (opts.icon && opts.iconAfter) {
        left += textW(shown) + (shown ? size.gap : 0);
        drawIcon(opts.icon);
    }
    drawingOnOn(was);
}

/**
 * A button. With a picture and an empty label it is an icon button, which
 * must have a `name` and a `tip`: nothing else says what it does.
 */
export function button(
    id: string,
    rect: DithrRect,
    label: string,
    opts: ButtonOpts = {},
): ButtonResult {
    const res = control(id, rect, opts, label);
    drawButton(id, rect, buttonText(label, opts), opts, res.hover || res.held, res.held);
    return { pressed: res.pressed, clicked: res.clicked, hover: res.hover, held: res.held };
}

/** A button that stays down: a switch. A press turns it over. */
export function toggle(
    id: string,
    rect: DithrRect,
    label: string,
    on: boolean,
    opts: ButtonOpts = {},
): Changed<boolean> {
    const res = button(id, rect, label, { ...opts, on });
    return { changed: res.pressed, value: res.pressed ? !on : on };
}

/** What a choice takes. */
export interface ChoiceOpts extends ControlOpts {
    /** A tip for each option, in place of the one tip for them all. */
    tips?: string[];
}

/** The width of each option of a choice. */
function optionW(option: string): number {
    return 2 * size.pad + textW(option);
}

/** The width a choice needs: its options side by side, a pixel between them. */
export function choiceW(options: string[]): number {
    return options.reduce((sum, option) => sum + optionW(option), 0) + options.length - 1;
}

/**
 * One of several: joined buttons with the one chosen lit. The press of
 * option `n` is `<id>:<n>`. Its options start at the rect's left edge, each
 * as wide as its text needs. With the focus, Left and Right choose the one
 * beside it, and confirm the next, round to the first.
 */
export function choice(
    id: string,
    rect: DithrRect,
    options: string[],
    index: number,
    opts: ChoiceOpts = {},
): Changed<number> {
    let value = index;
    let left = rect.x;
    const whole = { x: rect.x, y: rect.y, w: choiceW(options), h: rect.h };
    const turn = stop(id, whole, opts);
    if (turn !== null) {
        if (turn.dx !== 0) value = Math.max(0, Math.min(options.length - 1, index + turn.dx));
        else if (turn.confirm) value = (index + 1) % options.length;
        turn.dx = 0;
        turn.confirm = false;
    }
    const was = asParts(true);
    options.forEach((option, at) => {
        const part = { x: left, y: rect.y, w: optionW(option), h: rect.h };
        const partOpts = { ...opts, tip: opts.tips?.[at] ?? opts.tip, on: at === index };
        const res = control(`${id}:${at}`, part, { ...partOpts, name: opts.name ?? option });
        drawButton(`${id}:${at}`, part, option, partOpts, res.hover || res.held, res.held);
        if (res.pressed) value = at;
        left += part.w + 1;
    });
    asParts(was);
    ringAround(id, whole);
    return { changed: value !== index, value };
}

/** The width a tick box needs with its label. */
export function checkW(label: string): number {
    return size.box + (label ? size.pad + textW(label) : 0);
}

/**
 * A tick box with its label. `mixed` is the dash of a box that stands for
 * several, some on and some off; a press on it turns them all on.
 */
export function check(
    id: string,
    rect: DithrRect,
    label: string,
    state: boolean | 'mixed',
    opts: ControlOpts = {},
): Changed<boolean> {
    const res = control(id, rect, opts, label);
    const lit = (res.hover || res.held || focusLit(id)) && !opts.disabled;
    const col = opts.disabled ? theme.textOff : theme.text;
    const box = {
        x: rect.x,
        y: rect.y + Math.floor((rect.h - size.box) / 2),
        w: size.box,
        h: size.box,
    };
    fill(box, theme.back);
    edge(box, opts.disabled ? theme.textOff : lit ? theme.text : theme.textDim);
    if (ringed(id)) edge(box, theme.focus);
    // The mark is drawn for a box of 9, and lies in the middle of a larger one
    const markX = box.x + ((size.box - 9) >> 1);
    const markY = box.y + ((size.box - 9) >> 1);
    if (state === 'mixed') {
        gfx.line(markX + 2, markY + 4, markX + 6, markY + 4, col);
    } else if (state) {
        gfx.line(markX + 2, markY + 4, markX + 3, markY + 5, col);
        gfx.line(markX + 3, markY + 5, markX + 6, markY + 2, col);
    }
    if (label) print(label, box.x + size.box + size.pad, textMid(rect.y, rect.h), col);
    return { changed: res.pressed, value: res.pressed ? state !== true : state === true };
}
