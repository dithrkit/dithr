// ─── The arguments of the call being typed ───────────────────────────────────
//
// The bracket of a call to the API, or a comma in one, shows as it is typed what
// the function takes, with the argument that the caret is at lit. It is over the line, as
// the list of names is under it, and stays while the caret is in the call. Esc
// puts it away. Ctrl+Space brings it back where there is no name to go on from.

import { API } from './api_list.js';
import { Call, REACH, Way, callsAt, waysOf } from './call_args.js';
import { codeBefore, listRect, madeHere } from './complete_list.js';
import { CODE_CW, LINE_H } from './config.js';
import { clamp } from './helpers.js';
import { codeShell } from './layout.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The hint while it is up. */
interface Hint {
    file: string;
    /** The innermost call and the outermost: the hint is for all that is inside that one. */
    inner: Call;
    outer: Call;
    /** The ways to make the innermost call; none while that is not the API's. */
    ways: Way[];
    /** The line and the column that the innermost call starts at. */
    row: number;
    col: number;
    /** The text and the caret when this was found. */
    version: number;
    cy: number;
    cx: number;
    /** It was drawn, and not left out because its line is out of view. */
    shown: boolean;
}

/** Around the text of the hint. */
const PAD = 3;

let hint: Hint | null = null;

/** The last frame in which the code had the keys. */
let keysAt = -1;

/** The hint as it is, for the tests: each way to make the call, with `>` before its argument. */
export function callHint(): string[] {
    return (hint?.ways ?? []).map(
        ({ head, args, now }) =>
            `${head}${args.map((arg, at) => (at === now ? `>${arg}` : arg)).join(', ')})`,
    );
}

/** A part of the API, and the dot after it. */
const PART = new RegExp(`(?:${Object.keys(API).join('|')})(?:\\?|!)?\\.`);

/** Whether the API is named in the lines that callsAt looks at: if not, there is nothing to find. */
function apiNear(): boolean {
    let seen = 0;
    for (let row = st.cy; row >= 0 && seen <= REACH; row--) {
        if (PART.test(st.buf[row])) return true;
        seen += st.buf[row].length + 1;
    }
    return false;
}

/** The calls that the caret is in, the innermost first; none where the API is not named. */
export function callsHere(): Call[] {
    return apiNear() ? callsAt(codeBefore().code) : [];
}

/** Find the calls that the caret is in; null when it is in none. */
function find(): { made: Hint; inText: boolean } | null {
    const { code, open, placeOf } = codeBefore();
    const calls = callsAt(code);
    if (calls.length === 0) return null;
    const [inner] = calls;
    // The line of its bracket, and where the name before that starts on it
    let col = placeOf(inner.at);
    let row = 0;
    while (col > st.buf[row].length) col -= st.buf[row++].length + 1;
    col -= inner.part.length + 1 + inner.name.length;
    const made = {
        file: st.fname,
        inner,
        outer: calls[calls.length - 1],
        ways: waysOf(inner),
        row,
        col: Math.max(0, col),
        version: st._bufVersion,
        cy: st.cy,
        cx: st.cx,
        shown: false,
    };
    return { made, inText: open };
}

/** Whether a call found now is the one that the hint is up for. */
function sameInner(made: Hint): boolean {
    return hint !== null && hint.ways.length > 0 && hint.inner.at === made.inner.at;
}

/** Put the hint up for the call that the caret is in, if it is one of the API's. */
export function askHint(): void {
    const found = find();
    if (!found || found.made.ways.length === 0) return;
    hint = found.made;
    keysAt = sys.frame();
}

/**
 * Text was typed in the code: a bracket or a comma in a call to the API puts
 * the hint up. Not in a comment or in quotes, nor where the file has made a
 * thing of its own by the name of that part of the API.
 */
export function typedCall(text: string): void {
    if (!/[(,]$/.test(text) || !apiNear()) return;
    const found = find();
    if (!found || found.inText || found.made.ways.length === 0) return;
    if (!sameInner(found.made) && madeHere(found.made.inner.part)) return;
    hint = found.made;
    keysAt = sys.frame();
}

/** Find the calls again when the caret or the text is another, or put the hint away. */
function follow(): void {
    const edited = st._bufVersion !== hint.version;
    if (!edited && st.cy === hint.cy && st.cx === hint.cx) return;

    const made = find()?.made;
    const was = hint.outer;
    // An edit may move the call, as an indent does; the caret alone goes out of it
    const same = edited
        ? made?.outer.part === was.part && made.outer.name === was.name
        : made?.outer.at === was.at;
    if (!made || !same) {
        hint = null;
        return;
    }
    if (made.ways.length > 0 && !sameInner(made) && madeHere(made.inner.part)) made.ways = [];
    made.shown = hint.shown;
    hint = made;
}

/**
 * The hint's part of the code's update, after the list's, which may have `taken` this
 * frame's key. True when the hint had it.
 */
export function updateHint(taken: boolean): boolean {
    if (!hint) return false;
    const lapsed = sys.frame() - keysAt > 1;
    keysAt = sys.frame();

    if (lapsed || st.fname !== hint.file) hint = null;
    else follow();
    if (!taken && hint?.shown && key.btnp(key.ESCAPE)) {
        hint = null;
        return true;
    }
    return false;
}

/** A piece of the hint: its text, where it is, and whether it is the argument. */
interface Piece {
    text: string;
    x: number;
    row: number;
    lit: boolean;
}

/** Lay the ways out in lines of at most `wide` pixels, one under the other. */
function layOut(ways: Way[], wide: number): { pieces: Piece[]; w: number; rows: number } {
    const pieces: Piece[] = [];
    const indent = kit.textW('  ');
    let w = 0;
    let row = -1;

    for (const { head, args, now } of ways) {
        let x = 0;
        row++;
        const put = (text: string, lit: boolean) => {
            if (x > indent && x + kit.textW(text.trimEnd()) > wide) {
                row++;
                x = indent;
            }
            pieces.push({ text, x, row, lit });
            x += kit.textW(text);
            w = Math.max(w, x);
        };
        put(head, false);
        args.forEach((arg, at) => put(arg + (at < args.length - 1 ? ', ' : ')'), at === now));
        if (args.length === 0) put(')', false);
    }
    return { pieces, w: Math.min(w, wide), rows: row + 1 };
}

/** Draw the hint over the code, once the list of names is drawn. */
export function drawHint(): void {
    if (!hint) return;
    hint.shown = false;
    if (hint.ways.length === 0) return;
    const { edit, text } = codeShell();
    const { size, theme } = kit;
    const lineY = edit.y + (st.cy - st.oy) * LINE_H;

    // Something else has the keys
    if (keysAt !== sys.frame()) {
        hint = null;
        return;
    }
    // It comes back with the line
    if (lineY < edit.y || lineY + LINE_H > edit.y + edit.h) return;

    const { pieces, w, rows } = layOut(hint.ways, text.w - 2 * size.pad);
    const wide = w + 2 * size.pad;
    const tall = rows * size.line + 2 * PAD;
    // Where the call starts, or the line when the call is on one before it
    const col = hint.row === st.cy ? hint.col : st.buf[st.cy].search(/\S|$/);
    const box = {
        x: clamp(text.x + (col - st.ox) * CODE_CW - size.pad, text.x, text.x + text.w - wide),
        y: lineY - tall >= edit.y ? lineY - tall : lineY + LINE_H,
        w: wide,
        h: tall,
    };
    // The list of names is what is being used: it is not covered
    const list = listRect();
    if (list && box.y < list.y + list.h && list.y < box.y + box.h) return;

    hint.shown = true;
    kit.fill({ ...box, x: box.x + 2, y: box.y + 2 }, theme.shadow);
    kit.fill(box, theme.raised);
    kit.edge(box, theme.edgeStrong);
    for (const { text: piece, x, row, lit } of pieces) {
        const y = kit.textMid(box.y + PAD + row * size.line, size.line);
        const left = box.x + size.pad + x;
        const word = lit ? piece.replace(/[,)] ?$/, '') : piece;
        kit.print(word, left, y, lit ? theme.focus : theme.textDim);
        kit.print(piece.slice(word.length), left + kit.textW(word), y, theme.textDim);
    }
}
