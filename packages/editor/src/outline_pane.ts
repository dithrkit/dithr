// ─── The OUTLINE pane ────────────────────────────────────────────────────────
//
// Under FILES in the code tab's left column: the functions, classes, types
// and enums of the file the code shows (outline_text.ts), in the order they
// stand in it. The one the caret is in is lit, and a press on one goes to it.
// The arrow at its head folds it down to its title, which is kept with the
// editor's settings.
//
// FILES is as tall as its tree and the outline has the rest. When the two
// need more than the column has, the one that needs less than half has what
// it needs, and the other scrolls. A column too low for both has FILES alone,
// and so has one with no file open.

import { PANE_GAP, SCROLL_MARGIN } from './config.js';
import { fileRows } from './files_pane.js';
import { clamp, ensureVisible, resetBlink } from './helpers.js';
import { editRows } from './layout.js';
import { OutlineEntry, OutlineKind, entryAt, outlineOf } from './outline_text.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';
import { jumpMade } from './way_back.js';

/** The files that have an outline: those of code. */
export const CODE_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;

/** The least rows each pane shows when the other is there. */
const FILES_MIN_ROWS = 4;
const OUTLINE_MIN_ROWS = 3;

/** Between the pane's edge and the letter of a row, and between the letter and the name. */
const PAD = 4;
const NAME_AT = 16;

/** The letter that stands for each kind. */
const LETTER: Record<OutlineKind, string> = {
    function: 'f',
    class: 'C',
    type: 'T',
    enum: 'E',
};

/** What the letters are, for the tip of a row whose name is cut. */
const KIND_NAME: Record<OutlineKind, string> = {
    function: 'Function',
    class: 'Class',
    type: 'Type',
    enum: 'Enum',
};

/** The arrow that folds the pane down, and the one that brings it back. */
const DOWN_ICON: kit.Icon = [
    [3, 4, 7],
    [4, 5, 5],
    [5, 6, 3],
    [6, 7, 1],
];
const UP_ICON: kit.Icon = [
    [6, 4, 1],
    [5, 5, 3],
    [4, 6, 5],
    [3, 7, 7],
];

/**
 * The outline last read, and the file and the text it was read from: the
 * lines themselves, which are others when the file is read again from disk.
 */
let seen: {
    path: string;
    buf: readonly string[];
    version: number;
    list: OutlineEntry[];
} | null = null;

/**
 * How many frames the text rests before it is read again. Reading a long file
 * takes longer than a frame, so it is not done at every key.
 */
const REST = 10;

/** The text that waits to be read, and the frame it was first seen in. */
let waiting = -1;
let since = 0;

/**
 * The outline of the file the code shows. Another file is read at once, and
 * so is one loaded again; one that is being typed in, when the typing rests.
 */
export function outlineShown(): readonly OutlineEntry[] {
    const other = !seen || seen.path !== st.fname || seen.buf !== st.buf;

    if (!other && seen?.version === st._bufVersion) return seen.list;
    if (!other && waiting !== st._bufVersion) {
        waiting = st._bufVersion;
        since = sys.frame();
    }
    if (other || sys.frame() - since >= REST) {
        seen = {
            path: st.fname,
            buf: st.buf,
            version: st._bufVersion,
            list: CODE_FILE.test(st.fname) ? outlineOf(st.buf) : [],
        };
    }
    return seen?.list ?? [];
}

/** How tall FILES is with every row of its tree in sight, and the outline with every entry. */
function filesWant(rows: number): number {
    return kit.size.title + rows * kit.size.line + kit.size.gap + kit.size.ctrl + kit.size.inner;
}
function outlineWant(rows: number): number {
    return kit.size.title + rows * kit.size.line + kit.size.inner;
}

/**
 * The column's rect as the two panes share it. `outline` is null when the
 * column is too low for both.
 */
export function splitSide(rect: DithrRect): { files: DithrRect; outline: DithrRect | null } {
    const room = rect.h - PANE_GAP;
    const under = (tall: number) => ({
        files: { ...rect, h: room - tall },
        outline: { ...rect, y: rect.y + rect.h - tall, h: tall },
    });

    // No outline of no file
    if (
        st.openFiles.length === 0 ||
        room < filesWant(FILES_MIN_ROWS) + outlineWant(OUTLINE_MIN_ROWS)
    ) {
        return { files: rect, outline: null };
    }
    if (st.outlineShut) return under(kit.size.title);
    const files = filesWant(Math.max(FILES_MIN_ROWS, fileRows().length));
    const outline = outlineWant(Math.max(OUTLINE_MIN_ROWS, outlineShown().length));
    const half = room >> 1;
    // Each has its least rows, whatever the other needs
    const tall = clamp(
        files + outline <= room || files <= half
            ? room - files
            : outline <= half
              ? outline
              : room - half,
        outlineWant(OUTLINE_MIN_ROWS),
        room - filesWant(FILES_MIN_ROWS),
    );

    // Whole rows: what is left of one is FILES's
    return under(tall - ((tall - outlineWant(0)) % kit.size.line));
}

/** Put the caret at the start of a line, with the line in sight near the top of the code. */
export function goTo(line: number): void {
    const rows = editRows();

    st.cy = clamp(line, 0, st.buf.length - 1);
    st.cx = 0;
    st.anchor = null;
    // One that was out of sight has a few lines over it, as when the caret came down to it
    if (st.cy < st.oy || st.cy > st.oy + rows - 1) {
        st.oy = Math.max(0, st.cy - SCROLL_MARGIN);
        st.targetOy = st.oy;
    }
    ensureVisible();
    resetBlink();
}

/** Draw the pane in `rect`, and take its presses. */
export function drawOutlinePane(rect: DithrRect, disabled: boolean): void {
    const shut = st.outlineShut;
    const head = kit.pane('outline:pane', rect, 'OUTLINE', {
        after: [
            {
                id: 'fold',
                icon: shut ? UP_ICON : DOWN_ICON,
                name: shut ? 'Show the outline' : 'Hide the outline',
                disabled,
            },
        ],
    });
    // The file's name, dim, at the title's right: in the room the title leaves
    const name = st.fname.slice(st.fname.lastIndexOf('/') + 1);
    const titleEnd = rect.x + kit.size.inner + kit.textW('OUTLINE') + 2 * kit.size.gap;
    const nameEnd = rect.x + rect.w - 2 - kit.size.ctrl - kit.size.gap;
    const cut = kit.cutText(name, nameEnd - titleEnd);

    if (cut === name) {
        kit.print(
            name,
            nameEnd - kit.textW(name),
            kit.textMid(rect.y, kit.size.title),
            kit.theme.textDim,
        );
    }
    if (head.pressed === 'fold') {
        st.outlineShut = !shut;
        return;
    }
    if (shut) return;
    const list = outlineShown();

    if (list.length === 0) {
        kit.emptyState('outline:none', head.body, 'No functions or types');
        return;
    }
    const res = kit.list(
        'outline',
        head.body,
        list.length,
        entryAt(list, st.cy),
        (index, box, state) => {
            const entry = list[index];
            const midY = kit.textMid(box.y, box.h);
            const lit = state.chosen || state.hover;
            const shown = kit.cutText(entry.name, box.w - NAME_AT - PAD);

            kit.print(LETTER[entry.kind], box.x + PAD, midY, kit.theme.textDim);
            kit.print(shown, box.x + NAME_AT, midY, lit ? kit.theme.text : kit.theme.textDim);
            if (shown !== entry.name) kit.tipOver(box, `${KIND_NAME[entry.kind]} ${entry.name}`);
        },
        { disabled, name: 'Outline' },
    );
    // A press is a wish to be at the line: the keys stay the code's
    if (kit.focus() === 'outline') kit.setFocus(null);
    if (res.pressed !== null) {
        jumpMade();
        goTo(list[res.pressed].line);
    }
}
