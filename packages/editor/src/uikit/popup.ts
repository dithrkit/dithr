// ─── uikit: the pop-up and the question ──────────────────────────────────────
//
// A box in the middle of the screen. What is behind it dims and takes no
// press until it closes. A pop-up has a title, a cross and a body the caller
// draws; a question is a line or two and its answers, asked before anything
// is lost.
//
// Call them after everything else of the screen, since they are drawn when
// they are called; when one lies over another, call the upper one last.

import { Icon, button, buttonW } from './button.js';
import { appeared, blocked, enterLayer, focus, leaveLayer, setFocus } from './core.js';
import { label } from './label.js';
import { edge, fill, print, textW, wrapText } from './text.js';
import { size, theme } from './theme.js';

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

/** Dim the screen, and draw the box of a pop-up with its shadow. */
function drawBox(box: DithrRect): void {
    gfx.fillp(0xa5a5);
    gfx.rectfill(0, 0, sys.width() - 1, sys.height() - 1, theme.back);
    gfx.fillp(0);
    fill({ x: box.x + 3, y: box.y + 3, w: box.w, h: box.h }, theme.back);
    fill(box, theme.panel);
    edge(box, theme.popEdge);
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

/**
 * A pop-up, `w` by `h`, open for as long as it is called. `draw` is given
 * the rect for what goes inside. `closed` says that its cross was pressed,
 * or Esc while no control in it had the keys: stop calling it. The press of
 * its cross is `<id>:close`.
 */
export function popup(
    id: string,
    title: string,
    w: number,
    h: number,
    draw: (body: DithrRect) => void,
): { closed: boolean } {
    const fresh = appeared(id);
    const prior = enterLayer(false);
    // Asked before its body: a field in it that Esc takes the keys from does not also close it
    const esc = !fresh && !blocked() && focus() === null && key.btnp(key.ESCAPE);
    const box = middle(w, h);
    const cross = {
        x: box.x + box.w - size.ctrl - 2,
        y: box.y + 2,
        w: size.ctrl,
        h: size.ctrl,
    };

    drawBox(box);
    label(
        { x: box.x + size.inner, y: box.y + 1, w: cross.x - box.x - size.inner, h: size.title },
        title,
    );
    const close = button(`${id}:close`, cross, '', { icon: CROSS_ICON, name: 'Close', key: 'Esc' });
    draw({
        x: box.x + size.inner,
        y: box.y + size.title + 1,
        w: box.w - 2 * size.inner,
        h: box.h - size.title - size.inner - 1,
    });
    leaveLayer(prior);
    return { closed: esc || close.pressed };
}

/** An answer to a question: its label, or its label and what kind of button it is. */
export type Answer = string | { label: string; kind?: 'plain' | 'accent' | 'danger' };

/** Between the edge of a question and what is in it. */
const ASK_PAD = 10;

/** The question last asked, and the answer that had the keys in it. */
let askId = '';
let askAt = 0;

/**
 * A question, asked for as long as it is called: gives the answer pressed,
 * as its place in `answers`, or null. The first answer is the safe one: it
 * has the keys when the question opens, and Esc gives it. Left, Right and
 * Tab go from answer to answer, Enter gives the one that has the keys. The
 * press of answer `n` is `<id>:<n>`.
 */
export function ask(id: string, text: string, answers: Answer[]): number | null {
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
    let at = ids.indexOf(focus() ?? '');
    let left = box.x + box.w - ASK_PAD - buttonsW;

    drawBox(box);
    lines.forEach((line, row) => {
        print(line, box.x + ASK_PAD, box.y + ASK_PAD + row * size.line, theme.text);
    });
    if (!blocked()) {
        if (at < 0) {
            // The safe answer has the keys; a press beside the answers leaves them where they were
            at = !fresh && askId === id && askAt < ids.length ? askAt : 0;
            setFocus(ids[at]);
        }
        if (!fresh) {
            const back = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
            let step = 0;
            if (key.btnp(key.LEFT) || (key.btnp(key.TAB) && back)) step = -1;
            else if (key.btnp(key.RIGHT) || key.btnp(key.TAB)) step = 1;
            if (step !== 0) {
                at = (at + step + ids.length) % ids.length;
                setFocus(ids[at]);
            }
            if (key.btnp(key.ENTER)) picked = at;
            if (key.btnp(key.ESCAPE)) picked = 0;
        }
        askId = id;
        askAt = at;
    }
    answers.forEach((answer, place) => {
        const wide = buttonW(labels[place]);
        const rect = {
            x: left,
            y: box.y + box.h - ASK_PAD - size.ctrl,
            w: wide,
            h: size.ctrl,
        };
        const kind = typeof answer === 'string' ? undefined : answer.kind;
        if (button(ids[place], rect, labels[place], { kind }).pressed) picked = place;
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
