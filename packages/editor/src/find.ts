// ─── Find & Replace ──────────────────────────────────────────────────────────

import { st } from './state.js';
import { CW, FG, HEADBG, textMid } from './config.js';
import { codeShell, fillRect } from './layout.js';
import { clamp, ensureVisible, resetBlink, snapCol, status, modKey, MOD_NAME } from './helpers.js';
import { selOrdered, pushUndo } from './buffer.js';
import { DIGITS, printPrompt, promptField } from './prompt.js';
import { findMatch } from './find_match.js';
import { findMatches } from './draw.js';
import * as kit from './uikit/index.js';

/** The two fields of the bar. */
const FIND_ID = 'find:text';
const REPLACE_ID = 'find:replace';

/** How wide a field of the bar is, its label and the count of matches. */
const FIELD_W = 220;
const LABEL_W = 52;
const COUNT_W = 76;

/** The arrows of the match before and the next, and of the replace row shut and open. */
const UP_ICON: kit.Icon = [
    [5, 4, 2],
    [4, 5, 4],
    [3, 6, 6],
    [2, 7, 8],
];
const DOWN_ICON: kit.Icon = [
    [2, 4, 8],
    [3, 5, 6],
    [4, 6, 4],
    [5, 7, 2],
];
const SHUT_ICON: kit.Icon = [
    [4, 2, 2],
    [4, 3, 3],
    [4, 4, 4],
    [4, 5, 5],
    [4, 6, 4],
    [4, 7, 3],
    [4, 8, 2],
];

/**
 * The field that had the keys when something came to lie over the bar (the
 * help, the settings, a question): it has them again when that is gone.
 */
let heldId: string | null = null;

/** Open the find bar, with its replace row or without, and give its find field the keys. */
export function openFind(replace: boolean): void {
    st.findMode = true;
    st.findReplace = replace;
    st.findField = 0;
    kit.setFocus(FIND_ID, true);
}

/** Shut the find bar; the keys are the code's. */
export function closeFind(): void {
    if (kit.focus() === FIND_ID || kit.focus() === REPLACE_ID) kit.setFocus(null);
    st.findMode = false;
    heldId = null;
}

/** Whether a field of the find bar has the keys. */
export function findFocused(): boolean {
    return st.findMode && (kit.focus() === FIND_ID || kit.focus() === REPLACE_ID);
}

/** Whether the pointer is over the find bar: a press there is the bar's, not the code's. */
export function overFind(): boolean {
    const { footer, replace } = codeShell();

    if (!st.findMode) return false;
    return kit.pointerIn(footer) || (st.findReplace && kit.pointerIn(replace));
}

/** Replace the match chosen and go to the next, as Enter in the replace field does. */
function replaceOne(): void {
    replaceCurrent();
    findNext(1);
}

export function findNext(dir: number) {
    if (!st.findText) return;
    const found = findMatch(st.buf, st.findText, st.cy, st.cx, st.anchor, dir);
    if (!found) {
        status(`Not found: ${st.findText}`);
        return;
    }
    st.cy = found.y;
    st.anchor = { x: snapCol(st.buf[found.y], found.x), y: found.y };
    st.cx = snapCol(st.buf[found.y], found.x + st.findText.length);
    ensureVisible();
    resetBlink();
    if (found.wrapped) status('Search wrapped');
}

export function replaceCurrent() {
    if (!st.findText) return;
    const s = selOrdered();
    if (s && s.a.y === s.b.y) {
        const sel = st.buf[s.a.y].slice(s.a.x, s.b.x);
        if (sel === st.findText) {
            pushUndo();
            st.buf[s.a.y] =
                st.buf[s.a.y].slice(0, s.a.x) + st.replaceText + st.buf[s.a.y].slice(s.b.x);
            st.cx = s.a.x + st.replaceText.length;
            st.cy = s.a.y;
            st.anchor = null;
            st.dirty = true;
        }
    }
}

export function replaceAll() {
    if (!st.findText) return;
    pushUndo();
    let count = 0;
    for (let i = 0; i < st.buf.length; i++) {
        const parts = st.buf[i].split(st.findText);
        if (parts.length > 1) {
            count += parts.length - 1;
            st.buf[i] = parts.join(st.replaceText);
        }
    }
    st.anchor = null;
    st.cy = clamp(st.cy, 0, st.buf.length - 1);
    st.cx = snapCol(st.buf[st.cy], st.cx);
    if (count) {
        st.dirty = true;
        status(`Replaced ${count} occurrences`);
    } else {
        status('No occurrences found');
    }
}

/** How many matches the file has, and which of them is chosen: 1 for the first, 0 for none. */
function matchCount(): { total: number; at: number } {
    const found = findMatches(st.findText);
    const sel = selOrdered();
    let total = 0;
    let at = 0;

    for (let row = 0; row < found.length; row++) {
        const hits: number[] = found[row] ?? [];
        if (sel && sel.a.y === row && sel.b.y === row) {
            const here = hits.indexOf(sel.a.x);
            if (here >= 0 && sel.b.x - sel.a.x === st.findText.length) at = total + here + 1;
        }
        total += hits.length;
    }
    return { total, at };
}

/**
 * Draw the find bar over the tab's footer and take its keys and presses. With
 * its replace row it is two rows, find over replace, and the upper one lies
 * over the last lines of the code. Enter in the find field
 * goes to the next match and Shift+Enter to the one before, Enter in the
 * replace field replaces the match chosen and goes on, with Mod it replaces
 * them all, Tab goes from one field to the other and Esc shuts the bar.
 */
export function drawFind(disabled = false): void {
    const { text, footer, replace } = codeShell();
    // Find is the upper row when there are two
    const findRow = st.findReplace ? replace : footer;
    const high = kit.size.ctrl;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const top = (row: DithrRect): number => row.y + ((row.h - high) >> 1);
    const left = text.x;
    const count = matchCount();
    let x = left;

    // Under the help, the settings or a question the bar takes no key: the
    // field that had them gets them back when the bar shows again, which is
    // after this frame's keys, so that the Esc that shut the help is not its own
    if (disabled && findFocused()) {
        heldId = kit.focus();
        kit.setFocus(null);
    }
    const had = findFocused() ? kit.focus() : null;

    fillRect(footer, HEADBG);
    if (st.findReplace) fillRect(replace, HEADBG);
    if (
        kit.button('find:more', ui.rect(left - high - 4, top(findRow), high, high), '', {
            icon: st.findReplace ? DOWN_ICON : SHUT_ICON,
            name: st.findReplace ? 'Hide replace' : 'Replace',
            key: `${MOD_NAME}+H`,
            disabled,
        }).pressed
    ) {
        st.findReplace = !st.findReplace;
        kit.setFocus(st.findReplace ? REPLACE_ID : FIND_ID, true);
    }
    const find = kit.textField(
        FIND_ID,
        kit.formRow(ui.rect(x, top(findRow), LABEL_W + FIELD_W, high), 'Find', LABEL_W),
        st.findText,
        { keepKeys: true, disabled },
    );
    // Esc gives back the text the field had: what was typed is what is looked for next time
    if (find.cancelled) {
        closeFind();
        return;
    }
    st.findText = find.text;
    if (find.entered) findNext(shift ? -1 : 1);
    x += LABEL_W + FIELD_W + kit.size.gap;
    kit.label(
        ui.rect(x, top(findRow), COUNT_W, high),
        !st.findText
            ? ''
            : count.total === 0
              ? 'No results'
              : `${count.at || '?'} of ${count.total}`,
        { kind: st.findText && count.total === 0 ? 'error' : 'dim' },
    );
    x += COUNT_W;
    if (
        kit.button('find:prev', ui.rect(x, top(findRow), high, high), '', {
            icon: UP_ICON,
            name: 'The match before',
            key: 'Shift+Enter',
            disabled: disabled || count.total === 0,
        }).pressed
    ) {
        findNext(-1);
    }
    x += high + 2;
    if (
        kit.button('find:next', ui.rect(x, top(findRow), high, high), '', {
            icon: DOWN_ICON,
            name: 'The next match',
            key: 'Enter',
            disabled: disabled || count.total === 0,
        }).pressed
    ) {
        findNext(1);
    }
    x += high + kit.size.gap;
    if (
        kit.button('find:close', ui.rect(x, top(findRow), high, high), '', {
            icon: kit.CROSS_ICON,
            name: 'Close',
            key: 'Esc',
            disabled,
        }).pressed
    ) {
        closeFind();
        return;
    }

    // The replace row, under it
    if (st.findReplace) {
        const oneW = kit.buttonW('REPLACE');
        const allW = kit.buttonW('ALL');

        const repl = kit.textField(
            REPLACE_ID,
            kit.formRow(ui.rect(left, top(footer), LABEL_W + FIELD_W, high), 'Replace', LABEL_W),
            st.replaceText,
            { keepKeys: true, disabled },
        );
        if (repl.cancelled) {
            closeFind();
            return;
        }
        st.replaceText = repl.text;
        if (repl.entered) replaceOne();
        // With Mod a field is given no key, Enter among them
        if (!disabled && kit.focus() === REPLACE_ID && modKey() && key.btnp(key.ENTER)) {
            replaceAll();
        }
        x = left + LABEL_W + FIELD_W + kit.size.gap;
        if (
            kit.button('find:one', ui.rect(x, top(footer), oneW, high), 'REPLACE', {
                tip: 'Replace the match chosen and go to the next',
                key: 'Enter',
                disabled: disabled || count.total === 0,
            }).pressed
        ) {
            replaceOne();
        }
        x += oneW + 2;
        if (
            kit.button('find:all', ui.rect(x, top(footer), allW, high), 'ALL', {
                tip: 'Replace every match in the file',
                key: `${MOD_NAME}+Enter`,
                disabled: disabled || count.total === 0,
            }).pressed
        ) {
            replaceAll();
        }
        // Tab goes from one field to the other
        if (findFocused() && !disabled && key.btnp(key.TAB) && !modKey()) {
            kit.setFocus(kit.focus() === FIND_ID ? REPLACE_ID : FIND_ID, true);
        }
    }
    if (!disabled) {
        // A press on the bar's buttons, or between them, leaves the keys with
        // the bar: Enter after a press on an arrow goes on to the next match,
        // and is not typed over the match the code has chosen
        if (mouse.btnp(mouse.LEFT) && overFind() && kit.focus() === had) {
            kit.setFocus(had ?? FIND_ID, true);
        }
        if (heldId !== null) {
            kit.setFocus(heldId, true);
            heldId = null;
        }
    }
    // Which field has the keys, for as long as one has
    if (kit.focus() === FIND_ID) st.findField = 0;
    else if (kit.focus() === REPLACE_ID) st.findField = 1;
}

// ─── Go to line ──────────────────────────────────────────────────────────────

export function updateGoto() {
    // Backspace in an empty field closes it
    const empty = st.gotoText.length === 0;
    const field = promptField('goto', st.gotoText, { allow: DIGITS });

    st.gotoText = field.text;
    if (field.cancelled || (empty && key.btnr(key.BACKSPACE))) {
        st.gotoMode = false;
        return;
    }
    if (field.submitted) {
        const line = parseInt(st.gotoText, 10);
        if (line > 0) {
            st.cy = clamp(line - 1, 0, st.buf.length - 1);
            st.cx = 0;
            st.anchor = null;
            ensureVisible();
            resetBlink();
        }
        st.gotoMode = false;
    }
}

export function drawGoto() {
    const { text, footer } = codeShell();
    const footY = footer.y;
    const gutterPx = text.x;
    fillRect(footer, HEADBG);
    const footTextY = textMid(footY, footer.h);
    const gl = 'Go to line: ';
    gfx.print(gl, gutterPx, footTextY, FG);
    printPrompt('goto', st.gotoText, gutterPx + gl.length * CW, footTextY, FG);
}
