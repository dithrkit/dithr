// ─── The problems of the file shown, in its code ─────────────────────────────
//
// Each error and warning of the PROBLEMS list that names a place in the file
// shown is marked there: a wavy line under the word, a mark and the colour at
// the line's number, and a mark on the small picture of the file. draw.ts draws
// them. The pointer on either of the first two brings up the message as a tip,
// and the status bar says it while the caret is on the line.
//
// A problem names a place in the file as it was saved. The marks move with the
// text as it is edited, until the next build or check lists the problems again.

import { normalPath } from './fileio.js';
import { failedText } from './save_fail.js';
import { mover, wordAt } from './mark_text.js';
import type { Span } from './mark_text.js';
import { problems } from './problems.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** A problem, and where it is in the text as that is now. */
export interface CodeMark extends Span {
    msg: DevMessage;
    /** How far into the word the problem is said to be. */
    into: number;
}

/** The marks of a file, and what they were made from. */
interface Marked {
    list: readonly DevMessage[];
    lines: string[];
    marks: CodeMark[];
}

const marked = new Map<string, Marked>();

/** What the marks of the file shown were last made for. */
let seen = { path: '', version: -1 };

/** The marks of the file shown by line, the errors of a line before its warnings. */
let byLine = new Map<number, CodeMark[]>();

/** The most characters of a message that a tip shows. */
const TIP_MOST = 300;

/** Put a problem in the text it was found in, on the word it names. */
function markAt(msg: DevMessage, lines: string[]): CodeMark {
    const line = Math.max(0, Math.min((msg.line ?? 1) - 1, lines.length - 1));
    const col = Math.max(0, Math.min((msg.col ?? 1) - 1, lines[line].length));
    const word = wordAt(lines[line], col);
    return { msg, line, ...word, into: col - word.col };
}

/** The marks moved along with an edit, without those whose text it took away. */
function moved(marks: CodeMark[], was: string[], now: string[]): CodeMark[] {
    const move = mover(was, now);
    return marks.flatMap((mark) => {
        const at = move(mark);
        if (at === null) return [];
        // It goes on from its own start: what is typed just before it is not its word
        const word = wordAt(now[at.line], at.col);
        const len = word.col + word.len - at.col;
        return [{ ...mark, ...at, len, into: Math.min(mark.into, len - 1) }];
    });
}

/** Make the marks of the file shown again if it, its text or the problems changed. */
function refresh(): void {
    const path = normalPath(st.fname);
    const list = problems();
    const have = marked.get(path);

    if (have?.list === list && seen.path === path && seen.version === st._bufVersion) return;
    seen = { path, version: st._bufVersion };
    const lines: string[] = st.buf.slice();
    let marks = have ? moved(have.marks, have.lines, lines) : [];
    if (have?.list !== list) {
        // One that was listed before stays where the edits since have put it
        const kept = new Map(marks.map((mark) => [mark.msg, mark]));
        const saved: string[] = st.savedBuf.length > 0 ? st.savedBuf : lines;
        const fresh: CodeMark[] = [];
        marks = [];
        for (const msg of list) {
            if (!msg.file || !msg.line || normalPath(msg.file) !== path) continue;
            const old = kept.get(msg);
            if (old) marks.push(old);
            else fresh.push(markAt(msg, saved));
        }
        marks.push(...moved(fresh, saved, lines));
    }
    marked.set(path, { list, lines, marks });

    byLine = new Map();
    for (const mark of marks) {
        const own = byLine.get(mark.line);
        if (!own) byLine.set(mark.line, [mark]);
        else if (mark.msg.level === 'error') {
            const at = own.findIndex((other) => other.msg.level !== 'error');
            own.splice(at < 0 ? own.length : at, 0, mark);
        } else own.push(mark);
    }
}

/** The marks of the file shown, by the line they are on: the errors of a line come first. */
export function codeMarks(): ReadonlyMap<number, readonly CodeMark[]> {
    refresh();
    return byLine;
}

/** Where a problem of the file shown is now, or null when the text it is about is gone. */
export function markOf(msg: DevMessage): CodeMark | null {
    for (const marks of codeMarks().values()) {
        const mark = marks.find((one) => one.msg === msg);
        if (mark) return mark;
    }
    return null;
}

/** The colour of a problem. */
export function markColor({ msg }: CodeMark): number {
    return msg.level === 'error' ? kit.theme.error : kit.theme.warning;
}

/** What the TypeScript compiler calls a problem (`TS2345`), or '', and the message without it. */
function partsOf(msg: DevMessage): { code: string; text: string } {
    const code = /\s*\((TS\d+)\)/.exec(msg.text);
    if (!code) return { code: '', text: msg.text };
    return { code: code[1], text: msg.text.replace(code[0], '') };
}

/** Bring up the messages of some marks as the tip of `rect`, if the pointer rests there. */
export function tipOfMarks(rect: DithrRect, marks: readonly CodeMark[]): void {
    const [{ msg, line }] = marks;
    const { code } = partsOf(msg);
    const name = normalPath(st.fname).split('/').pop();
    const said = [...new Set(marks.map((mark) => partsOf(mark.msg).text))].join('\n');
    const text = said.length > TIP_MOST ? `${said.slice(0, TIP_MOST - 1).trimEnd()}…` : said;

    kit.tipOver(
        rect,
        `${code || (msg.level === 'error' ? 'Error' : 'Warning')} · ${name}:${line + 1}`,
        text,
    );
}

/**
 * Say on the status bar, from `left` on, what is wrong where the caret is: on
 * the word it is at, or else first on its line. News of the bar's own comes first.
 */
export function drawCaretMark(footer: DithrRect, left: number): void {
    const marks = codeMarks().get(st.cy);
    if (!marks || st.msg || failedText()) return;
    const at = marks.find(({ col, len }) => st.cx >= col && st.cx <= col + len) ?? marks[0];
    const { code, text } = partsOf(at.msg);
    const line = `${code ? `${code}: ` : ''}${text.split('\n')[0]}`;
    const box = { x: left, y: footer.y, w: footer.x + footer.w - left, h: footer.h };

    kit.label(box, line, { col: markColor(at) });
}
