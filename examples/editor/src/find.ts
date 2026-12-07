// ─── Find & Replace ──────────────────────────────────────────────────────────

import { st } from './state.js';
import { CH, CW, FG, GUTFG, HEADBG } from './config.js';
import { codeShell, fillRect } from './layout.js';
import { clamp, ensureVisible, resetBlink, status, modKey, MOD_NAME } from './helpers.js';
import { selOrdered, pushUndo } from './buffer.js';
import { DIGITS, printPrompt, promptField } from './prompt.js';

export function updateFind() {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    const field =
        st.findField === 0
            ? promptField('find', st.findText)
            : promptField('replace', st.replaceText);

    if (st.findField === 0) st.findText = field.text;
    else st.replaceText = field.text;

    if (field.cancelled) {
        if (st.findText) st.lastFindText = st.findText;
        st.findMode = false;
        return;
    }

    if (key.btnp(key.TAB) && st.findReplace) {
        st.findField = 1 - st.findField;
        return;
    }

    if (field.submitted) {
        if (st.findField === 0) {
            findNext(shift ? -1 : 1);
        } else if (ctrl) {
            replaceAll();
        } else {
            replaceCurrent();
            findNext(1);
        }
    }
}

export function findNext(dir: number) {
    if (!st.findText) return;
    const total = st.buf.length;
    const startCol = st.cx + (dir > 0 ? 1 : 0);
    const startRow = st.cy;

    for (let i = 0; i < total; i++) {
        const li = (st.cy + i * dir + total) % total;
        const line = st.buf[li];
        let col;

        if (i === 0) {
            col =
                dir > 0
                    ? line.indexOf(st.findText, startCol)
                    : line.lastIndexOf(st.findText, Math.max(0, startCol - 1));
        } else {
            col = dir > 0 ? line.indexOf(st.findText) : line.lastIndexOf(st.findText);
        }

        if (col >= 0) {
            st.cy = li;
            st.cx = col;
            st.anchor = { x: col, y: li };
            st.cx = col + st.findText.length;
            ensureVisible();
            resetBlink();
            // Detect wrap-around
            const wrapped = dir > 0 ? li < startRow : li > startRow;
            if (wrapped) status('Search wrapped');
            return;
        }
    }
    status(`Not found: ${st.findText}`);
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
    st.cx = clamp(st.cx, 0, Math.max(0, st.buf[st.cy].length));
    if (count) {
        st.dirty = true;
        status(`Replaced ${count} occurrences`);
    } else {
        status('No occurrences found');
    }
}

export function drawFind() {
    const { text, footer, replace } = codeShell();
    const footY = footer.y;
    const gutterPx = text.x;

    // Find field on footer row
    fillRect(footer, HEADBG);
    const footTextY = footY + Math.floor((footer.h - CH) / 2);
    const fl = 'Find: ';
    gfx.print(fl, gutterPx, footTextY, st.findField === 0 ? FG : GUTFG);
    if (st.findField === 0)
        printPrompt('find', st.findText, gutterPx + fl.length * CW, footTextY, FG);
    else gfx.print(st.findText, gutterPx + fl.length * CW, footTextY, FG);

    // Hint on right
    const hint = st.findReplace ? `Tab:switch  ${MOD_NAME}+Ent:all` : 'Enter:next  Shift+Ent:prev';
    const hw = gfx.textWidth(hint);
    gfx.print(hint, footer.x + footer.w - hw - CW, footTextY, GUTFG);

    // Replace field one row above footer
    if (st.findReplace) {
        fillRect(replace, HEADBG);
        const replTextY = replace.y + Math.floor((replace.h - CH) / 2);
        const rl = 'Repl: ';
        gfx.print(rl, gutterPx, replTextY, st.findField === 1 ? FG : GUTFG);
        if (st.findField === 1)
            printPrompt('replace', st.replaceText, gutterPx + rl.length * CW, replTextY, FG);
        else gfx.print(st.replaceText, gutterPx + rl.length * CW, replTextY, FG);
    }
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
    const footTextY = footY + Math.floor((footer.h - CH) / 2);
    const gl = 'Go to line: ';
    gfx.print(gl, gutterPx, footTextY, FG);
    printPrompt('goto', st.gotoText, gutterPx + gl.length * CW, footTextY, FG);
}
