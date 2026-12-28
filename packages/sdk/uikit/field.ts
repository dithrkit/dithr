// ─── uikit: the text field ───────────────────────────────────────────────────
//
// One line of text that can be typed into: a name, a path, what to find. A
// press gives it the keys and puts the caret there; a drag, a double press
// or Shift with an arrow key chooses text, and what is typed takes the place
// of what is chosen. Enter gives the keys back, Esc puts back the text the
// field had when it took them, and a press elsewhere keeps what was typed. Built on the engine's ui.textField, which
// knows nothing of chosen text or of the clipboard: those are added here.

import {
    type ControlOpts,
    appeared,
    blocked,
    control,
    setFocus,
    sideArrowsGone,
    asParts,
    endTyping,
    focusLit,
    justGiven,
    noteText,
    stop,
    takesText,
} from './core.js';
import { charW, cutText, drawingOnOn, edge, fill, fitting, print, textMid, textW } from './text.js';
import { theme } from './theme.js';

/** What a text field takes. */
export interface FieldOpts extends ControlOpts {
    /** Shown dim while the field is empty: what belongs in it. */
    hint?: string;
    /** Its text is not allowed: its edge says so. */
    invalid?: boolean;
    /** Its text is allowed, but something about it is wrong: said at its right end, as briefly. */
    warn?: string;
    /** The longest its text may get, in characters. */
    max?: number;
    /** The only characters that may be typed. */
    allow?: string;
    /** Only digits may be typed. */
    numeric?: boolean;
    /** What is taken of a text that is pasted, which has line breaks. Default: its first line. */
    paste?: (text: string) => string;
    /** Enter leaves it the keys, as in a field for what to find. */
    keepKeys?: boolean;
}

/** What a text field gives back. */
export interface FieldResult {
    /** The text is not the text it was given. */
    changed: boolean;
    text: string;
    /** Enter was pressed in it. */
    entered: boolean;
    /** Esc was pressed in it: `text` is the text it had when it took the keys. */
    cancelled: boolean;
    /** It has the keys. */
    focused: boolean;
}

/** Between a field's edge and its text. */
const PAD = 4;

/** The field being typed into, and the text it had when it took the keys. */
let editId = '';
let before = '';
/** Its caret, the other end of the text chosen, and the first character in view. */
let caret = 0;
let anchor = 0;
let first = 0;

/** Whether Ctrl is held, or Cmd. Ctrl with Alt is AltGr, which types. */
export function modKey(): boolean {
    const ctrl = key.btn(key.LCTRL) || key.btn(key.RCTRL);
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    return (ctrl && !alt) || key.btn(key.LGUI) || key.btn(key.RGUI);
}

/** The place between two characters that is nearest to `x`, from where the text in view starts. */
function placeAt(text: string, x: number): number {
    let at = first;
    // How far from the start of the view a place is, to its left or to its right
    const off = (to: number): number =>
        textW(to < first ? text.slice(to, first) : text.slice(first, to));
    while (x < 0 && at > 0 && -x > (off(at) + off(at - 1)) / 2) at--;
    while (x >= 0 && at < text.length && x >= (off(at) + off(at + 1)) / 2) at++;
    return at;
}

/** The characters a field may be given. */
function allowOf(opts: FieldOpts): string | undefined {
    return opts.numeric ? '0123456789' : opts.allow;
}

/** The start of `add` that a field takes: one line, its allowed characters, `room` at most. */
function taken(add: string, opts: FieldOpts, room: number): string {
    const allow = allowOf(opts);
    let out = '';
    for (const mark of add) {
        if (mark === '\n' || mark === '\r') break;
        if (mark >= ' ' && (allow === undefined || allow.includes(mark))) out += mark;
    }
    return out.slice(0, Math.max(0, room));
}

/** What a frame's keys did to a field's text. */
interface Edit {
    text: string;
    entered: boolean;
    cancelled: boolean;
}

/** Apply a frame's keys to the text of the field that has them. */
function editKeys(text: string, opts: FieldOpts): Edit {
    const from = Math.min(caret, anchor);
    const upto = Math.max(caret, anchor);
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const room = (opts.max ?? Infinity) - (text.length - (upto - from));
    const limits: DithrUiTextFieldOpts = {};
    const allow = allowOf(opts);

    if (allow !== undefined) limits.allow = allow;
    if (modKey()) {
        if (key.btnp(key.A)) {
            anchor = 0;
            caret = text.length;
        } else if ((key.btnp(key.C) || key.btnp(key.X)) && upto > from) {
            sys.clipboardSet(text.slice(from, upto));
            if (key.btnp(key.X)) {
                text = text.slice(0, from) + text.slice(upto);
                caret = anchor = from;
            }
        } else if (key.btnp(key.V)) {
            const pasted = sys.clipboardGet();
            const add = taken(opts.paste ? opts.paste(pasted) : pasted, opts, room);
            text = text.slice(0, from) + add + text.slice(upto);
            caret = anchor = from + add.length;
        }
        return { text, entered: false, cancelled: false };
    }

    if (upto > from) {
        // Some text is chosen: ask what was typed, which takes its place
        if (isFinite(room)) limits.max = Math.max(0, room);
        const probe = ui.textField('', limits);
        if (probe.text !== '') {
            text = text.slice(0, from) + probe.text + text.slice(upto);
            caret = anchor = from + probe.text.length;
        } else if (key.btnr(key.BACKSPACE) || key.btnr(key.DELETE)) {
            text = text.slice(0, from) + text.slice(upto);
            caret = anchor = from;
        } else {
            // An arrow key goes to an end of what is chosen; with Shift it moves the caret
            let next = -1;
            const sides = !sideArrowsGone();
            if (sides && key.btnr(key.LEFT)) next = shift ? Math.max(0, caret - 1) : from;
            else if (sides && key.btnr(key.RIGHT))
                next = shift ? Math.min(text.length, caret + 1) : upto;
            else if (key.btnp(key.HOME)) next = 0;
            else if (key.btnp(key.END)) next = text.length;
            if (next >= 0) {
                caret = next;
                if (!shift) anchor = next;
            }
        }
        return { text, entered: probe.submitted, cancelled: probe.cancelled };
    }

    limits.caret = caret;
    if (opts.max !== undefined) limits.max = opts.max;
    const edit = ui.textField(text, limits);
    // Left and Right that the caller took leave the caret where it was
    const kept = sideArrowsGone() && !edit.changed && (key.btnr(key.LEFT) || key.btnr(key.RIGHT));
    if (kept) return { text, entered: edit.submitted, cancelled: edit.cancelled };
    // Shift with a key that only moves the caret chooses the text it passes
    if (!shift || edit.changed) anchor = edit.caret;
    caret = edit.caret;
    return { text: edit.text, entered: edit.submitted, cancelled: edit.cancelled };
}

/**
 * A text field. Give it the text and keep what it gives back: the text
 * changes as it is typed. To give it the keys from outside, as a shortcut
 * does, call `setFocus(id, true)`: its whole text is then chosen.
 */
export function textField(
    id: string,
    rect: DithrRect,
    text: string,
    opts: FieldOpts = {},
): FieldResult {
    // A field has a fill of its own, and keeps its colours on a chosen row
    const was = drawingOnOn(false);
    try {
        return drawField(id, rect, text, opts);
    } finally {
        drawingOnOn(was);
    }
}

function drawField(id: string, rect: DithrRect, text: string, opts: FieldOpts): FieldResult {
    const turn = stop(id, rect, opts);
    const parts = asParts(true);
    const res = control(id, rect, opts);
    asParts(parts);
    if (!opts.disabled && (res.hover || res.held)) noteText();
    if (turn !== null && turn.confirm) {
        turn.confirm = false;
        setFocus(id, true);
    }
    const warnW = opts.warn ? textW(opts.warn) + PAD : 0;
    const room = Math.max(charW(), rect.w - 2 * PAD - warnW);
    const given = text;
    const midY = textMid(rect.y, rect.h);
    const left = rect.x + PAD;
    let entered = false;
    let cancelled = false;

    // A field that was not on screen is not being typed into, whatever it was when it left
    if (appeared(`field:${id}`) && editId === id) editId = '';
    if (takesText(id) && editId !== id) {
        // Given the keys from outside
        editId = id;
        before = text;
        first = 0;
        anchor = 0;
        caret = text.length;
    }
    if (res.pressed) {
        const fresh = editId !== id;
        // The first character in view is that of the field typed into before, until now
        if (fresh) first = 0;
        const at = placeAt(text, res.x - PAD);
        if (fresh) {
            setFocus(id, true);
            editId = id;
            before = text;
            anchor = at;
        }
        if (res.clicks >= 2) {
            anchor = 0;
            caret = text.length;
        } else {
            if (!key.btn(key.LSHIFT) && !key.btn(key.RSHIFT)) anchor = at;
            caret = at;
        }
    } else if (res.held && editId === id && res.clicks < 2) {
        // A drag chooses from where the press was
        caret = placeAt(text, res.x - PAD);
    }

    if (takesText(id) && editId === id && !blocked()) {
        caret = Math.min(caret, text.length);
        anchor = Math.min(anchor, text.length);
        // Given the keys by a key or a button, it is typed into from the next frame
        if (!res.held && !justGiven(id)) {
            const edit = editKeys(text, opts);
            text = edit.text;
            entered = edit.entered;
            cancelled = edit.cancelled;
        }
        if (cancelled) text = before;
        if (cancelled || (entered && !opts.keepKeys)) {
            endTyping(id);
            editId = '';
        }
    } else if (editId === id && !takesText(id)) {
        // The keys went elsewhere
        editId = '';
    }

    const typed = editId === id;
    fill(rect, opts.disabled ? theme.raised : theme.back);
    const calm = typed || focusLit(id) ? theme.focus : theme.edgeStrong;
    if (!opts.disabled) {
        edge(rect, opts.invalid ? theme.error : opts.warn ? theme.warning : calm);
    }
    // In a theme with one colour for both, a second edge tells it from one typed into
    if (opts.invalid && typed && theme.error === theme.focus) {
        edge({ x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 }, theme.error);
    }
    if (opts.warn) {
        const at = rect.x + rect.w - textW(opts.warn) - PAD;
        print(opts.warn, at, midY, opts.disabled ? theme.textOff : theme.warning);
    }
    if (typed) {
        const from = Math.min(caret, anchor);
        const upto = Math.max(caret, anchor);
        // The caret stays in view
        const sees = fitting(text.slice(0, caret), room, true);
        first = Math.max(caret - sees, Math.min(first, caret));
        // ... and no room is left at the end that more of the text would fit in
        first = Math.min(first, text.length - fitting(text, room, true));
        const last = first + Math.max(1, fitting(text.slice(first), room));
        const xOf = (at: number): number => left + textW(text.slice(first, at));
        const selFrom = Math.max(from, first);
        const selUpto = Math.min(upto, last);
        if (selUpto > selFrom) {
            fill(
                {
                    x: xOf(selFrom),
                    y: rect.y + 2,
                    w: xOf(selUpto) - xOf(selFrom),
                    h: rect.h - 4,
                },
                theme.held,
            );
        }
        print(text.slice(first, last), left, midY, theme.text);
        gfx.line(xOf(caret), rect.y + 2, xOf(caret), rect.y + rect.h - 3, theme.text);
    } else if (text === '') {
        if (opts.hint) print(cutText(opts.hint, room), left, midY, theme.textOff);
    } else {
        print(cutText(text, room), left, midY, opts.disabled ? theme.textOff : theme.text);
    }
    return { changed: text !== given, text, entered, cancelled, focused: typed };
}
