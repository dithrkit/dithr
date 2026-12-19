// ─── The list of names under the caret ───────────────────────────────────────
//
// Ctrl+Space lists the names that go on from the one being typed, and a dot
// typed after a part of the API, as in `gfx.`, lists what it has. Typing on
// makes the list shorter. Up and Down choose, Enter and Tab take the name
// chosen, and so does a press on one. Esc closes the list, and so does
// anything that takes the caret away from the name.
//
// Beside a name are its arguments or the file it is in, and the foot shows
// the call that is chosen whole, in every way it can be made. complete.ts
// says what the names are.

import { codeOf } from './code_text.js';
import { FileNames, Suggestion, declares, namesIn, suggest, typedAt } from './complete.js';
import { CODE_CW, LINE_H } from './config.js';
import { pushUndo } from './buffer.js';
import { projectFiles } from './files_pane.js';
import { clamp, ensureVisible, modKey, resetBlink, wordEnd } from './helpers.js';
import { codeShell } from './layout.js';
import { linesOf, textStamp } from './project_text.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The list while it is open. */
interface List {
    /** The file and the line it is for, and the line's text up to the name. */
    file: string;
    row: number;
    before: string;
    /** The line and the caret as they were when the names were found. */
    text: string;
    cx: number;
    /** The column the name starts at. */
    start: number;
    /** The part of the API that the names are of, or `''`. */
    part: string;
    project: FileNames[];
    items: Suggestion[];
    /** The name chosen, and the first one that shows. */
    at: number;
    top: number;
}

/** The most names that show at once. */
const ROWS = 10;

/** Between a name and what stands beside it. */
const NOTE_GAP = 12;

/** The foot's rule, and the room around its text. */
const FOOT_PAD = 3;

/** Files that have code, and those of them that set up a tool, as `eslint.config.js` does. */
const CODE_FILE = /\.[cm]?[jt]sx?$/i;
const TOOL_FILE = /\.config\.[cm]?[jt]s$/i;

let list: List | null = null;

/** The last frame in which the code had the keys: the list goes away when something else has them. */
let keysAt = -1;

/** Where the list was drawn: its box, and the names that show. */
let box: DithrRect | null = null;
let rowsAt: DithrRect | null = null;

/** The names in a file read from disk, whose lines are another list when it is read again. */
const namesOf = new WeakMap<readonly string[], string[]>();

/** Whether the list of names is open. */
export function completing(): boolean {
    return list !== null;
}

/** The list as it is, for the tests. */
export function completion(): { names: string[]; notes: string[]; calls: string[]; at: number } {
    const items = list?.items ?? [];
    return {
        names: items.map((item) => item.name),
        notes: items.map((item) => item.note),
        calls: items[list?.at ?? 0]?.calls ?? [],
        at: list?.at ?? -1,
    };
}

/** The name chosen in the list, and the part of the API it is of; null while the list is shut. */
export function chosenName(): { part: string; name: string } | null {
    return list && { part: list.part, name: list.items[list.at].name };
}

/** Where the list is drawn in this frame; null while it is shut. */
export function listRect(): DithrRect | null {
    return list && box;
}

/** Where the list is, and the rows of its names, for the tests. */
export function completionAt(): { box: DithrRect; rows: DithrRect } | null {
    return list && box && rowsAt ? { box, rows: rowsAt } : null;
}

/** The names in every file of the project that has code. */
function projectNames(): FileNames[] {
    // The name being typed is not one yet, unless it is somewhere else too
    const { start } = typedAt(st.buf[st.cy], st.cx);
    const own = st.buf.slice();
    own[st.cy] = `${own[st.cy].slice(0, start)} ${own[st.cy].slice(wordEnd(own[st.cy], st.cx))}`;
    const found: FileNames[] = [{ file: '', names: namesIn(own.join('\n')) }];

    textStamp();
    for (const path of projectFiles()) {
        if (path === st.fname || !CODE_FILE.test(path) || TOOL_FILE.test(path)) continue;
        const lines = linesOf(path);
        if (lines === null) continue;
        // An open file's lines are edited where they are
        const open = st.openFiles.some((file) => file.path === path);
        let names = open ? undefined : namesOf.get(lines);
        if (!names) {
            names = namesIn(lines.join('\n'));
            if (!open) namesOf.set(lines, names);
        }
        found.push({ file: path.slice(path.lastIndexOf('/') + 1), names });
    }
    return found;
}

/** Close the list. */
function close(): void {
    list = null;
    box = null;
    rowsAt = null;
}

/** Open the list for the name at the caret, when a name goes on from it. */
function open(project: FileNames[]): void {
    const text = st.buf[st.cy];
    const typed = typedAt(text, st.cx);
    const items = suggest(typed, project);

    close();
    if (items.length === 0) return;
    keysAt = sys.frame();
    list = {
        file: st.fname,
        row: st.cy,
        before: text.slice(0, typed.start),
        text,
        cx: st.cx,
        start: typed.start,
        part: typed.part,
        project,
        items,
        // A name that is all there stays as it is, until another is chosen
        at: Math.max(
            0,
            items.findIndex((item) => item.name === typed.prefix),
        ),
        top: 0,
    };
    list.top = Math.max(0, list.at - ROWS + 1);
}

/** Open the list because it was asked for (Ctrl+Space). False when there is no name to list. */
export function askNames(): boolean {
    open(projectNames());
    return completing();
}

/** The code before the caret, and whether the caret is in a comment or in quotes. */
export function codeBefore(): ReturnType<typeof codeOf> {
    return codeOf([...st.buf.slice(0, st.cy), st.buf[st.cy].slice(0, st.cx)].join('\n'));
}

/** Whether the file has made a thing of its own by a name, which is then not the API's. */
export function madeHere(name: string): boolean {
    return declares(codeOf(st.buf.join('\n')).code, name);
}

/**
 * Text was typed in the code: a dot after a part of the API opens the list.
 * Not in a comment or in quotes, nor in a file that has made a thing of its
 * own by that name, as `for (const key of keys)` does.
 */
export function typedText(text: string): void {
    if (!text.endsWith('.')) return;
    const { part } = typedAt(st.buf[st.cy], st.cx);
    if (part && !codeBefore().open && !madeHere(part)) open([]);
}

/** Find the names again when the one being typed has changed, or close the list. */
function follow(): void {
    const text = st.buf[st.cy] ?? '';
    const same = st.fname === list.file && st.cy === list.row;

    if (same && st.cx === list.cx && text === list.text) return;
    const typed = typedAt(text, st.cx);
    // The caret has left the name, or went through it with nothing typed
    const left = typed.start !== list.start || text.slice(0, typed.start) !== list.before;
    if (!same || left || text === list.text) {
        close();
        return;
    }
    open(list.project);
}

/** Put name `at` of the list in the code. False when all of it was there. */
function take(at: number): boolean {
    const { name } = list.items[at];
    const line = st.buf[st.cy];
    const { start } = list;

    close();
    if (line.slice(start, st.cx) === name) return false;
    pushUndo();
    st.anchor = null;
    st.buf[st.cy] = line.slice(0, start) + name + line.slice(st.cx);
    st.cx = start + name.length;
    st.dirty = true;
    ensureVisible();
    resetBlink();
    return true;
}

/** How many names show at once. */
function showing(): number {
    return rowsAt ? Math.round(rowsAt.h / kit.size.line) : ROWS;
}

/** The mouse on the list: the wheel scrolls it, and a press takes a name. True when one was pressed. */
function pointer(): boolean {
    if (!box || !rowsAt) return false;
    list.top = ui.scroll('complete', box, list.top, {
        size: 1,
        content: list.items.length - showing() + 1,
        step: 3,
    }).pos;
    if (!ui.press('complete', box).pressed) return false;
    const at = list.top + Math.floor((mouse.y() - rowsAt.y) / kit.size.line);
    if (kit.pointerIn(rowsAt) && at < list.items.length) take(at);
    return true;
}

/** The list's part of the code's update, before all else. True when it had this frame's key or press. */
export function updateList(): boolean {
    if (!list) return false;
    const lapsed = sys.frame() - keysAt > 1;
    keysAt = sys.frame();
    if (lapsed) close();
    else follow();
    if (!list) return false;

    if (key.btnp(key.ESCAPE)) {
        close();
        return true;
    }
    // With Mod or Shift these keys do something else: the arrows select, Tab goes to another file
    if (modKey() || key.btn(key.LSHIFT) || key.btn(key.RSHIFT)) {
        if (key.btnp(key.TAB) || key.btnp(key.ENTER)) close();
        return list ? pointer() : false;
    }
    const step = Number(key.btnr(key.DOWN)) - Number(key.btnr(key.UP));
    if (step !== 0) {
        const count = list.items.length;
        list.at = (list.at + step + count) % count;
        list.top = clamp(list.top, list.at - showing() + 1, list.at);
        return true;
    }
    if (key.btnp(key.TAB)) {
        take(list.at);
        return true;
    }
    // With all of the name typed, Enter is a new line
    if (key.btnp(key.ENTER)) return take(list.at);
    return pointer();
}

/** Draw the list over the code. */
export function drawList(): void {
    if (!list) return;
    const { edit, text } = codeShell();
    const lineY = edit.y + (list.row - st.oy) * LINE_H;
    // A question, the help or another control has the keys, or the line has scrolled away
    if (keysAt !== sys.frame() || lineY < edit.y || lineY + LINE_H > edit.y + edit.h) {
        close();
        return;
    }
    const { theme, size } = kit;
    const { items, at } = list;
    const widest = (texts: string[]) =>
        texts.reduce((most, one) => Math.max(most, kit.textW(one)), 0);
    const nameW = widest(items.map((item) => item.name));
    const noteW = widest(items.map((item) => item.note));
    const barW = items.length > ROWS ? size.bar + 2 : 0;
    const wide = Math.min(
        Math.max(nameW + (noteW ? NOTE_GAP + noteW : 0), widest(items[at].calls)) +
            2 * size.pad +
            barW,
        text.w,
    );
    const chars = Math.floor((wide - 2 * size.pad) / kit.charW());
    const foot = items[at].calls.flatMap((call) => kit.wrapText(call, chars));
    const footH = foot.length ? foot.length * size.line + 2 * FOOT_PAD : 0;

    // Under the line when there is room, or else where there is more
    const below = edit.y + edit.h - (lineY + LINE_H);
    const above = lineY - edit.y;
    const want = Math.min(items.length, ROWS);
    const under = want * size.line + footH + 2 <= below || below >= above;
    const room = Math.floor(((under ? below : above) - footH - 2) / size.line);
    const shows = clamp(room, 1, want);
    const tall = shows * size.line + footH + 2;

    // The foot is on the far side of the line, so that the names stay where they are
    box = {
        x: clamp(
            text.x + (list.start - st.ox) * CODE_CW - size.pad,
            text.x,
            text.x + text.w - wide,
        ),
        y: under ? lineY + LINE_H : lineY - tall,
        w: wide,
        h: tall,
    };
    rowsAt = { x: box.x, y: box.y + 1 + (under ? 0 : footH), w: box.w, h: shows * size.line };
    list.top = clamp(list.top, 0, items.length - shows);

    kit.fill({ ...box, x: box.x + 2, y: box.y + 2 }, theme.back);
    kit.fill(box, theme.raised);
    for (let row = 0; row < shows; row++) {
        const item = items[list.top + row];
        const chosen = list.top + row === at;
        const at0 = { x: rowsAt.x, y: rowsAt.y + row * size.line, w: rowsAt.w, h: size.line };
        const midY = kit.textMid(at0.y, at0.h);
        const left = at0.x + size.pad;
        const right = at0.x + at0.w - size.pad - barW;
        if (chosen) kit.fill(at0, theme.on);
        kit.print(
            kit.cutText(item.name, right - left),
            left,
            midY,
            chosen ? theme.onText : theme.text,
        );
        // What a name leaves free
        const note = kit.cutText(item.note, right - left - kit.textW(item.name) - NOTE_GAP);
        kit.print(note, right - kit.textW(note), midY, chosen ? theme.onText : theme.textDim);
    }
    if (barW) {
        const barTall = Math.max(8, Math.floor((rowsAt.h * shows) / items.length));
        const most = Math.max(1, items.length - shows);
        const barY = rowsAt.y + Math.round(((rowsAt.h - barTall) * list.top) / most);
        kit.fill({ x: box.x + box.w - size.bar - 1, y: barY, w: size.bar, h: barTall }, theme.held);
    }
    if (footH) {
        const footY = under ? rowsAt.y + rowsAt.h : box.y + 1;
        const ruleY = under ? footY : footY + footH - 1;
        gfx.line(box.x, ruleY, box.x + box.w - 1, ruleY, theme.popEdge);
        foot.forEach((call, row) => {
            const y = footY + FOOT_PAD + row * size.line;
            kit.print(call, box.x + size.pad, kit.textMid(y, size.line), theme.text);
        });
    }
    kit.edge(box, theme.popEdge);
}
