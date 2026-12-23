// ─── uikit: the pop-up and the question ──────────────────────────────────────
//
// A box in the middle of the screen. What is behind it dims and takes no
// press until it closes. A pop-up has a title, a cross and a body the caller
// draws; a question is a line or two and its answers, asked before anything
// is lost.
//
// Call them after everything else of the screen, since they are drawn when
// they are called; when one lies over another, call the upper one last.

import { type Icon, button, buttonW } from './button.js';
import {
    appeared,
    blocked,
    enterLayer,
    focus,
    leaveLayer,
    setFocus,
    asParts,
    layerTurn,
    navigating,
    startUnfocused,
} from './core.js';
import { label } from './label.js';
import { edge, fill, print, textW, wrapText } from './text.js';
import { size, theme, titleH } from './theme.js';

/** The cross that closes a pop-up. */
export const CROSS_ICON: Icon = [
    [3, 3, 1],
    [8, 3, 1],
    [4, 4, 1],
    [7, 4, 1],
    [5, 5, 2],
    [5, 6, 2],
    [4, 7, 1],
    [7, 7, 1],
    [3, 8, 1],
    [8, 8, 1],
];

/** Dim the screen unless `shade` is false, and draw the box of a pop-up with its shadow. */
function drawBox(box: DithrRect, shade = true): void {
    if (shade) {
        gfx.fillp(0xa5a5);
        gfx.rectfill(0, 0, sys.width() - 1, sys.height() - 1, theme.shadow);
        gfx.fillp(0);
    }
    fill({ x: box.x + 3, y: box.y + 3, w: box.w, h: box.h }, theme.shadow);
    fill(box, theme.panel);
    edge(box, theme.edgeStrong);
}

/** A box of a size in the middle of the screen. */
function middle(wide: number, tall: number): DithrRect {
    return {
        x: (sys.width() - wide) >> 1,
        y: (sys.height() - tall) >> 1,
        w: wide,
        h: tall,
    };
}

/** What a pop-up takes. */
export interface PopupOpts {
    /**
     * Dim the whole screen behind it. Default true; with false the game dims
     * what it likes before the pop-up, or nothing.
     */
    shade?: boolean | undefined;
}

/**
 * A pop-up, `w` by `h`, open for as long as it is called. `draw` is given
 * the rect for what goes inside. `closed` says that its cross was pressed,
 * or Esc while no control in it had the keys, or Back: stop calling it. The press of
 * its cross is `<id>:close`.
 */
export function popup(
    id: string,
    title: string,
    w: number,
    h: number,
    draw: (body: DithrRect) => void,
    opts: PopupOpts = {},
): { closed: boolean } {
    const fresh = appeared(id);
    const prior = enterLayer(false);
    // Asked before its body: a field in it that Esc takes the keys from does not also close it
    const turn = fresh ? null : layerTurn();
    const esc = navigating()
        ? turn !== null && turn.back
        : !fresh && !blocked() && focus() === null && key.btnp(key.ESCAPE);
    if (turn !== null) turn.back = false;
    const box = middle(w, h);
    const cross = {
        x: box.x + box.w - size.ctrl - 2,
        y: box.y + 2,
        w: size.ctrl,
        h: size.ctrl,
    };

    drawBox(box, opts.shade);
    label(
        { x: box.x + size.inner, y: box.y + 1, w: cross.x - box.x - size.inner, h: titleH() },
        title,
    );
    // The focus is never on the cross: Back closes the pop-up
    const was = asParts(true);
    const close = button(`${id}:close`, cross, '', { icon: CROSS_ICON, name: 'Close', key: 'Esc' });
    asParts(was);
    draw({
        x: box.x + size.inner,
        y: box.y + titleH() + 1,
        w: box.w - 2 * size.inner,
        h: box.h - titleH() - size.inner - 1,
    });
    leaveLayer(prior);
    return { closed: esc || close.pressed };
}

/** What the foot of a pop-up takes. */
export interface FootOpts {
    /** What is wrong, at its left. */
    error?: string;
    /** The button that does it cannot be pressed. */
    disabled?: boolean;
    kind?: 'accent' | 'danger';
}

/**
 * The foot of a pop-up: CANCEL, and the button `go` that does what it is
 * for, along the bottom of its body. Their presses are `<id>:cancel` and
 * `<id>:go`.
 */
export function popupFoot(
    id: string,
    body: DithrRect,
    go: string,
    opts: FootOpts = {},
): { done: boolean; quit: boolean } {
    const top = body.y + body.h - size.ctrl;
    const goRect = { x: 0, y: top, w: buttonW(go), h: size.ctrl };
    const noRect = { x: 0, y: top, w: buttonW('CANCEL'), h: size.ctrl };
    goRect.x = body.x + body.w - goRect.w;
    noRect.x = goRect.x - size.gap - noRect.w;

    if (opts.error) {
        const room = { x: body.x, y: top, w: noRect.x - body.x - size.gap, h: size.ctrl };
        label(room, opts.error, { kind: 'error' });
    }
    const quit = button(`${id}:cancel`, noRect, 'CANCEL').pressed;
    const look = { kind: opts.kind ?? 'accent', disabled: opts.disabled };
    const done = button(`${id}:go`, goRect, go, look).pressed;
    return { done, quit };
}

/** An answer to a question: its label, or its label with what kind of button it is and its key. */
export type Answer =
    | string
    | {
          label: string;
          kind?: 'plain' | 'accent' | 'danger';
          /** A key that gives it, by its code, and that key's name for the tip. */
          code?: number;
          key?: string;
      };

/** What a question takes. */
export interface AskOpts extends PopupOpts {
    /**
     * No answer is safe: none has the keys until an arrow key or Tab chooses
     * one, and Esc gives none. Enter pressed by someone who was typing as the
     * question opened then answers nothing.
     */
    unsafe?: boolean;
}

/** Between the edge of a question and what is in it. */
const ASK_PAD = 10;

/** The question last asked, and the answer that had the keys in it. */
let askId = '';
let askAt = 0;

/**
 * A question, asked for as long as it is called: gives the answer pressed,
 * as its place in `answers`, or null. The first answer is the safe one: it
 * has the keys when the question opens, and Esc gives it. Left, Right and
 * Tab go from answer to answer, Enter gives the one that has the keys, and an
 * answer may have a key of its own. The press of answer `n` is `<id>:<n>`.
 */
export function ask(
    id: string,
    text: string,
    answers: Answer[],
    opts: AskOpts = {},
): number | null {
    const fresh = appeared(id);
    const prior = enterLayer(false);
    const lines = wrapText(text, size.askChars);
    const labels = answers.map((answer) => (typeof answer === 'string' ? answer : answer.label));
    const ids = answers.map((_, at) => `${id}:${at}`);
    const buttonsW =
        labels.reduce((sum, text) => sum + buttonW(text), 0) + (labels.length - 1) * size.gap;
    const textsW = Math.max(...lines.map((line) => textW(line)));
    const box = middle(
        Math.max(textsW, buttonsW) + 2 * ASK_PAD,
        lines.length * size.line + size.group + size.ctrl + 2 * ASK_PAD,
    );
    let picked: number | null = null;
    // Asked anew, also after one that was dropped: its first answer has the keys,
    // not the one chosen then
    if (fresh) askId = '';
    let at = ids.indexOf(focus() ?? '');
    let left = box.x + box.w - ASK_PAD - buttonsW;

    drawBox(box, opts.shade);
    lines.forEach((line, row) => {
        print(line, box.x + ASK_PAD, box.y + ASK_PAD + row * size.line, theme.text);
    });
    // Also in its first frame under a menu that has just closed
    if (opts.unsafe) startUnfocused();
    if (!blocked()) {
        if (at < 0) {
            // The safe answer has the keys; a press beside the answers leaves them where they were
            const first = opts.unsafe ? -1 : 0;
            at = !fresh && askId === id && askAt < ids.length ? askAt : first;
            // ... and what had them before the question gives them up
            setFocus(at < 0 ? null : (ids[at] ?? null));
        }
        if (!fresh) {
            answers.forEach((answer, place) => {
                if (typeof answer === 'string' || answer.code === undefined) return;
                if (key.btnp(answer.code)) picked = place;
            });
        }
        const turn = layerTurn();
        if (turn !== null) {
            // The focus goes from answer to answer as it does elsewhere
            if (!fresh && turn.back && !opts.unsafe) picked = 0;
            turn.back = false;
        } else if (!fresh) {
            const back = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
            let step = 0;
            if (key.btnp(key.LEFT) || (key.btnp(key.TAB) && back)) step = -1;
            else if (key.btnp(key.RIGHT) || key.btnp(key.TAB)) step = 1;
            if (step !== 0) {
                if (at < 0) at = step > 0 ? 0 : ids.length - 1;
                else at = (at + step + ids.length) % ids.length;
                setFocus(ids[at] ?? null);
            }
            if (key.btnp(key.ENTER) && at >= 0) picked = at;
            if (key.btnp(key.ESCAPE) && !opts.unsafe) picked = 0;
        }
        askId = id;
        askAt = at;
    }
    answers.forEach((answer, place) => {
        const text = labels[place] ?? '';
        const wide = buttonW(text);
        const rect = {
            x: left,
            y: box.y + box.h - ASK_PAD - size.ctrl,
            w: wide,
            h: size.ctrl,
        };
        const look = typeof answer === 'string' ? {} : { kind: answer.kind, key: answer.key };
        if (button(ids[place] ?? '', rect, text, look).pressed) picked = place;
        left += wide + size.gap;
    });
    leaveLayer(prior);
    if (picked !== null) {
        // Answered: asked again, it starts from its safe answer
        askId = '';
        if (ids.includes(focus() ?? '')) setFocus(null);
    }
    return picked;
}
