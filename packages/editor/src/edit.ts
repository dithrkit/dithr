// ─── Edit-mode update ────────────────────────────────────────────────────────

import { st } from './state.js';
import { command } from './commands.js';
import { LINE_H, CODE_CW, TAB } from './config.js';
import { codeShell, editRows } from './layout.js';
import {
    codeCellUnderPointer,
    ensureVisible,
    resetBlink,
    status,
    isWordChar,
    wordBoundaryLeft,
    wordBoundaryRight,
    getIndent,
    modKey,
    unitsAt,
    snapCol,
    unitsBefore,
} from './helpers.js';
import {
    selOrdered,
    selText,
    deleteSel,
    pushUndo,
    doUndo,
    doRedo,
    saveFile,
    switchToFile,
    requestClose,
} from './buffer.js';
import { focusFiles } from './files_pane.js';
import { openSearch, searchOn, stepSearch } from './search_pane.js';
import { foldSide } from './side.js';
import { askLine } from './goto.js';

// ─── Autocomplete word cache ─────────────────────────────────────────────────
let acWordCacheVersion = -1;
let acWordCache: any[] = []; // sorted unique words from the entire buffer

function rebuildWordCache() {
    if (acWordCacheVersion === st._bufVersion) return;
    acWordCacheVersion = st._bufVersion;
    const seen: Record<string, boolean> = {};
    const words: string[] = [];
    for (let i = 0; i < st.buf.length; i++) {
        const ln = st.buf[i];
        let j = 0;
        while (j < ln.length) {
            if (isWordChar(ln[j])) {
                const ws = j;
                while (j < ln.length && isWordChar(ln[j])) j++;
                const w = ln.slice(ws, j);
                if (w.length > 1 && !seen[w]) {
                    seen[w] = true;
                    words.push(w);
                }
            } else {
                j++;
            }
        }
    }
    words.sort();
    acWordCache = words;
}

// The word or line that a double or triple click selected; a drag grows the
// selection from it.
let clickPivot: { y: number; from: number; to: number } | null = null;

/**
 * The columns that the `clicks`th press in a row selects on a line: the word
 * at `col` for a double click, the whole line from the third on.
 */
function clickSpan(row: number, col: number, clicks: number) {
    const line = st.buf[row];
    let from = col;
    let to = col;

    if (clicks >= 3) return [0, line.length];
    while (from > 0 && isWordChar(line[from - 1])) from--;
    while (to < line.length && isWordChar(line[to])) to++;
    return [snapCol(line, from), snapCol(line, to)];
}

/** The wheel over the code scrolls it, whoever has the keys. Not over the tree of files. */
export function scrollCode(): void {
    st.targetOy = ui.scroll('code', codeShell().edit, st.targetOy, {
        size: 1,
        content: st.buf.length,
        step: 3,
    }).pos;
}

/** Where the caret was, and in what, when the completions opened: they close when that changes. */
let acAt = '';

/** The file, the caret and the text of its line. */
function caretAt(): string {
    return [st.fname, st.cy, st.cx, st.buf[st.cy]].join('\n');
}

/** The chords of the left column, with Mod held: its panes, and folding it. True when one was pressed. */
function sideKeys(shift: boolean): boolean {
    if (key.btnp(key.O) || (shift && key.btnp(key.E))) {
        // The keys go to the tree of files
        focusFiles();
    } else if (key.btnp(key.B)) {
        foldSide();
    } else if (key.btnp(key.F)) {
        // The SEARCH pane, with Shift or without. With Alt its replace
        // field shows: on macOS, Cmd+H hides the window instead
        openSearch(key.btn(key.LALT) || key.btn(key.RALT));
    } else if (key.btnp(key.H)) {
        openSearch(true);
    } else {
        return false;
    }
    return true;
}

export function updateEdit() {
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    // With no file open there is nothing to type in
    if (st.openFiles.length === 0) {
        if (ctrl) sideKeys(shift);
        return;
    }

    // ── Autocomplete popup handling ──
    if (st.acActive && caretAt() !== acAt) st.acActive = false;
    if (st.acActive) {
        if (key.btnp(key.ESCAPE)) {
            st.acActive = false;
            return;
        }
        if (key.btnr(key.UP)) {
            st.acIdx = (st.acIdx - 1 + st.acItems.length) % st.acItems.length;
            return;
        }
        if (key.btnr(key.DOWN)) {
            st.acIdx = (st.acIdx + 1) % st.acItems.length;
            return;
        }
        if (key.btnp(key.ENTER) || key.btnp(key.TAB)) {
            // Accept completion
            const word = st.acItems[st.acIdx];
            const suffix = word.slice(st.acPrefix.length);
            pushUndo();
            st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + suffix + st.buf[st.cy].slice(st.cx);
            st.cx += suffix.length;
            st.dirty = true;
            st.acActive = false;
            ensureVisible();
            resetBlink();
            return;
        }
    }

    // ── Undo, redo and save from the top bar ──
    if (command('undo')) {
        doUndo();
        return;
    }
    if (command('redo')) {
        doRedo();
        return;
    }
    if (command('save')) {
        saveFile();
        return;
    }

    // ── Ctrl shortcuts ──
    if (ctrl) {
        if (key.btnp(key.TAB)) {
            if (st.openFiles.length > 1) {
                const next = shift
                    ? (st.fileIdx - 1 + st.openFiles.length) % st.openFiles.length
                    : (st.fileIdx + 1) % st.openFiles.length;
                switchToFile(next);
            }
            return;
        }
        if (key.btnp(key.W)) {
            requestClose(st.fileIdx);
            return;
        }
        if (key.btnp(key.S)) {
            saveFile();
            return;
        }
        if (sideKeys(shift)) return;
        if (key.btnp(key.Z)) {
            if (shift) {
                doRedo();
            } else {
                doUndo();
            }
            return;
        }
        if (key.btnp(key.Y)) {
            doRedo();
            return;
        }
        if (key.btnp(key.A)) {
            st.anchor = { x: 0, y: 0 };
            st.cy = st.buf.length - 1;
            st.cx = st.buf[st.cy].length;
            return;
        }
        if (key.btnp(key.C)) {
            const t = selText();
            if (t) sys.clipboardSet(t);
            else sys.clipboardSet(st.buf[st.cy]);
            status('Copied');
            return;
        }
        if (key.btnp(key.X)) {
            const t = selText();
            if (t) {
                sys.clipboardSet(t);
                deleteSel();
            } else {
                sys.clipboardSet(`${st.buf[st.cy]}\n`);
                pushUndo();
                st.buf.splice(st.cy, 1);
                if (!st.buf.length) st.buf = [''];
                st.cy = Math.min(st.cy, st.buf.length - 1);
                st.cx = snapCol(st.buf[st.cy], st.cx);
                st.dirty = true;
            }
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnp(key.V)) {
            const t = sys.clipboardGet();
            if (!t) return;
            deleteSel();
            pushUndo();
            const parts = t.replace(/\r\n/g, '\n').split('\n');
            if (parts.length === 1) {
                st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + t + st.buf[st.cy].slice(st.cx);
                st.cx += t.length;
            } else {
                const after = st.buf[st.cy].slice(st.cx);
                st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + parts[0];
                for (let i = 1; i < parts.length - 1; i++) {
                    st.buf.splice(st.cy + i, 0, parts[i]);
                }
                st.buf.splice(st.cy + parts.length - 1, 0, parts[parts.length - 1] + after);
                st.cy += parts.length - 1;
                st.cx = parts[parts.length - 1].length;
            }
            st.dirty = true;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnp(key.D)) {
            if (shift && st.anchor) {
                // Ctrl+Shift+D: duplicate selection inline
                const t = selText();
                if (t) {
                    const s = selOrdered();
                    pushUndo();
                    st.buf[s.b.y] = st.buf[s.b.y].slice(0, s.b.x) + t + st.buf[s.b.y].slice(s.b.x);
                    st.dirty = true;
                }
            } else {
                // Ctrl+D: duplicate line
                pushUndo();
                st.buf.splice(st.cy + 1, 0, st.buf[st.cy]);
                st.cy++;
                st.dirty = true;
            }
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnp(key.G)) {
            askLine();
            return;
        }
        if (key.btnp(key.SPACE)) {
            // Autocomplete: find cached words matching prefix at cursor
            const line = st.buf[st.cy];
            const end = st.cx;
            let start = end;
            while (start > 0 && isWordChar(line[start - 1])) start--;
            const prefix = line.slice(start, end);
            if (prefix.length > 0) {
                rebuildWordCache();
                const items = [];
                for (let i = 0; i < acWordCache.length; i++) {
                    const w = acWordCache[i];
                    if (w.length > prefix.length && w.slice(0, prefix.length) === prefix) {
                        items.push(w);
                        if (items.length >= 10) break;
                    }
                }
                if (items.length > 0) {
                    st.acActive = true;
                    acAt = caretAt();
                    st.acItems = items;
                    st.acIdx = 0;
                    st.acPrefix = prefix;
                    const { edit, text } = codeShell();
                    st.acX = text.x + (st.cx - st.ox) * CODE_CW;
                    st.acY = edit.y + (st.cy - st.oy) * LINE_H + LINE_H;
                }
            }
            return;
        }
        if (shift && key.btnp(key.K)) {
            pushUndo();
            const s = selOrdered();
            if (s) {
                st.buf.splice(s.a.y, s.b.y - s.a.y + 1);
                st.anchor = null;
                st.cy = Math.min(s.a.y, st.buf.length - 1);
            } else {
                st.buf.splice(st.cy, 1);
            }
            if (!st.buf.length) st.buf = [''];
            st.cy = Math.min(st.cy, st.buf.length - 1);
            st.cx = snapCol(st.buf[st.cy], st.cx);
            st.dirty = true;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnr(key.LEFT)) {
            const ox0 = st.cx;
            const oy0 = st.cy;
            if (st.cx > 0) {
                const line = st.buf[st.cy];
                st.cx--;
                if (isWordChar(line[st.cx])) {
                    while (st.cx > 0 && isWordChar(line[st.cx - 1])) st.cx--;
                } else {
                    while (st.cx > 0 && !isWordChar(line[st.cx - 1]) && line[st.cx - 1] !== ' ')
                        st.cx--;
                }
            } else if (st.cy > 0) {
                st.cy--;
                st.cx = st.buf[st.cy].length;
            }
            if (shift && !st.anchor) st.anchor = { x: ox0, y: oy0 };
            if (!shift) st.anchor = null;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnr(key.RIGHT)) {
            const ox0 = st.cx;
            const oy0 = st.cy;
            const line = st.buf[st.cy];
            if (st.cx < line.length) {
                if (isWordChar(line[st.cx])) {
                    while (st.cx < line.length && isWordChar(line[st.cx])) st.cx++;
                } else if (line[st.cx] !== ' ') {
                    while (st.cx < line.length && !isWordChar(line[st.cx]) && line[st.cx] !== ' ')
                        st.cx++;
                }
                while (st.cx < line.length && line[st.cx] === ' ') st.cx++;
            } else if (st.cy < st.buf.length - 1) {
                st.cy++;
                st.cx = 0;
            }
            if (shift && !st.anchor) st.anchor = { x: ox0, y: oy0 };
            if (!shift) st.anchor = null;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnp(key.SLASH)) {
            // Toggle line comment
            pushUndo();
            const s = selOrdered();
            const startLine = s ? s.a.y : st.cy;
            const endLine = s ? s.b.y : st.cy;
            // Check if all lines are commented
            let allCommented = true;
            for (let i = startLine; i <= endLine; i++) {
                const stripped = st.buf[i].replace(/^\s*/, '');
                if (stripped.length && stripped.slice(0, 2) !== '//') {
                    allCommented = false;
                    break;
                }
            }
            for (let i = startLine; i <= endLine; i++) {
                if (allCommented) {
                    const idx = st.buf[i].indexOf('//');
                    if (idx >= 0) {
                        const after = st.buf[i][idx + 2] === ' ' ? idx + 3 : idx + 2;
                        st.buf[i] = st.buf[i].slice(0, idx) + st.buf[i].slice(after);
                    }
                } else {
                    let fnb = 0;
                    while (
                        fnb < st.buf[i].length &&
                        (st.buf[i][fnb] === ' ' || st.buf[i][fnb] === '\t')
                    )
                        fnb++;
                    st.buf[i] = `${st.buf[i].slice(0, fnb)}// ${st.buf[i].slice(fnb)}`;
                }
            }
            st.dirty = true;
            resetBlink();
            return;
        }
        if (shift && key.btnr(key.UP)) {
            // Move line(s) up
            const s = selOrdered();
            const startLine = s ? s.a.y : st.cy;
            const endLine = s ? s.b.y : st.cy;
            if (startLine > 0) {
                pushUndo();
                const removed = st.buf.splice(startLine - 1, 1)[0];
                st.buf.splice(endLine, 0, removed);
                st.cy--;
                // The anchor moves with the cursor: either may be the top end
                if (st.anchor) st.anchor = { x: st.anchor.x, y: st.anchor.y - 1 };
                st.dirty = true;
                ensureVisible();
                resetBlink();
            }
            return;
        }
        if (shift && key.btnr(key.DOWN)) {
            // Move line(s) down
            const s = selOrdered();
            const startLine = s ? s.a.y : st.cy;
            const endLine = s ? s.b.y : st.cy;
            if (endLine < st.buf.length - 1) {
                pushUndo();
                const removed = st.buf.splice(endLine + 1, 1)[0];
                st.buf.splice(startLine, 0, removed);
                st.cy++;
                if (st.anchor) st.anchor = { x: st.anchor.x, y: st.anchor.y + 1 };
                st.dirty = true;
                ensureVisible();
                resetBlink();
            }
            return;
        }
        if (shift && key.btnp(key.ENTER)) {
            // Insert line above
            pushUndo();
            const indent = getIndent(st.cy);
            st.buf.splice(st.cy, 0, indent);
            st.cx = indent.length;
            st.dirty = true;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnr(key.BACKSPACE)) {
            // Ctrl+Backspace: delete word left
            if (deleteSel()) {
                ensureVisible();
                resetBlink();
                return;
            }
            pushUndo();
            if (st.cx > 0) {
                const nc = wordBoundaryLeft(st.buf[st.cy], st.cx);
                st.buf[st.cy] = st.buf[st.cy].slice(0, nc) + st.buf[st.cy].slice(st.cx);
                st.cx = nc;
            } else if (st.cy > 0) {
                st.cx = st.buf[st.cy - 1].length;
                st.buf[st.cy - 1] += st.buf[st.cy];
                st.buf.splice(st.cy, 1);
                st.cy--;
            }
            st.dirty = true;
            ensureVisible();
            resetBlink();
            return;
        }
        if (key.btnr(key.DELETE)) {
            // Ctrl+Delete: delete word right
            if (deleteSel()) {
                ensureVisible();
                resetBlink();
                return;
            }
            pushUndo();
            if (st.cx < st.buf[st.cy].length) {
                const nc = wordBoundaryRight(st.buf[st.cy], st.cx);
                st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + st.buf[st.cy].slice(nc);
            } else if (st.cy < st.buf.length - 1) {
                st.buf[st.cy] += st.buf[st.cy + 1];
                st.buf.splice(st.cy + 1, 1);
            }
            st.dirty = true;
            resetBlink();
            return;
        }
        return;
    }

    scrollCode();

    // ── Navigation (with key repeat) ──
    const pcx = st.cx;
    const pcy = st.cy;

    if (key.btnr(key.LEFT)) {
        if (st.cx > 0) st.cx -= unitsBefore(st.buf[st.cy], st.cx);
        else if (st.cy > 0) {
            st.cy--;
            st.cx = st.buf[st.cy].length;
        }
    }
    if (key.btnr(key.RIGHT)) {
        if (st.cx < st.buf[st.cy].length) st.cx += unitsAt(st.buf[st.cy], st.cx);
        else if (st.cy < st.buf.length - 1) {
            st.cy++;
            st.cx = 0;
        }
    }
    if (key.btnr(key.UP) && st.cy > 0) {
        st.cy--;
        st.cx = snapCol(st.buf[st.cy], st.cx);
    }
    if (key.btnr(key.DOWN) && st.cy < st.buf.length - 1) {
        st.cy++;
        st.cx = snapCol(st.buf[st.cy], st.cx);
    }
    if (key.btnr(key.HOME)) {
        let fnb = 0;
        while (
            fnb < st.buf[st.cy].length &&
            (st.buf[st.cy][fnb] === ' ' || st.buf[st.cy][fnb] === '\t')
        )
            fnb++;
        st.cx = st.cx === fnb ? 0 : fnb;
    }
    if (key.btnr(key.END)) st.cx = st.buf[st.cy].length;
    if (key.btnr(key.PAGEUP)) {
        st.cy = Math.max(0, st.cy - editRows());
        st.cx = snapCol(st.buf[st.cy], st.cx);
    }
    if (key.btnr(key.PAGEDOWN)) {
        st.cy = Math.min(st.buf.length - 1, st.cy + editRows());
        st.cx = snapCol(st.buf[st.cy], st.cx);
    }

    // Update selection anchor if shifted, clear if not
    if (st.cx !== pcx || st.cy !== pcy) {
        if (shift && !st.anchor) st.anchor = { x: pcx, y: pcy };
        if (!shift) st.anchor = null;
        ensureVisible();
        resetBlink();
    }

    // ── Editing keys ──
    if (key.btnr(key.BACKSPACE)) {
        if (deleteSel()) {
            ensureVisible();
            resetBlink();
            return;
        }
        pushUndo();
        if (st.cx > 0) {
            // A character outside the BMP is two units: both go, never half
            const n = unitsBefore(st.buf[st.cy], st.cx);
            st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx - n) + st.buf[st.cy].slice(st.cx);
            st.cx -= n;
        } else if (st.cy > 0) {
            st.cx = st.buf[st.cy - 1].length;
            st.buf[st.cy - 1] += st.buf[st.cy];
            st.buf.splice(st.cy, 1);
            st.cy--;
        }
        st.dirty = true;
        ensureVisible();
        resetBlink();
    }

    if (key.btnr(key.DELETE)) {
        if (deleteSel()) {
            ensureVisible();
            resetBlink();
            return;
        }
        pushUndo();
        if (st.cx < st.buf[st.cy].length) {
            const n = unitsAt(st.buf[st.cy], st.cx);
            st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + st.buf[st.cy].slice(st.cx + n);
        } else if (st.cy < st.buf.length - 1) {
            st.buf[st.cy] += st.buf[st.cy + 1];
            st.buf.splice(st.cy + 1, 1);
        }
        st.dirty = true;
        resetBlink();
    }

    if (key.btnp(key.ENTER)) {
        deleteSel();
        pushUndo();
        // Auto-indent: match leading whitespace of current line
        let indent = '';
        const m = st.buf[st.cy].match(/^(\s+)/);
        if (m) [, indent] = m;
        const charBefore = st.cx > 0 ? st.buf[st.cy][st.cx - 1] : '';
        const charAfter = st.cx < st.buf[st.cy].length ? st.buf[st.cy][st.cx] : '';
        const after = st.buf[st.cy].slice(st.cx);
        st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx);
        if (charBefore === '{') {
            const newIndent = indent + TAB;
            st.cy++;
            if (charAfter === '}') {
                // Split braces: cursor on indented middle line, closing brace on dedented line below
                st.buf.splice(st.cy, 0, newIndent, indent + after);
            } else {
                st.buf.splice(st.cy, 0, newIndent + after);
            }
            st.cx = newIndent.length;
        } else {
            st.cy++;
            st.buf.splice(st.cy, 0, indent + after);
            st.cx = indent.length;
        }
        st.dirty = true;
        ensureVisible();
        resetBlink();
    }

    if (key.btnr(key.TAB)) {
        const s = selOrdered();
        if (s && s.a.y !== s.b.y) {
            // Indent / dedent selected lines
            pushUndo();
            for (let i = s.a.y; i <= s.b.y; i++) {
                if (shift) {
                    // Dedent: remove leading TAB
                    if (st.buf[i].slice(0, TAB.length) === TAB) {
                        st.buf[i] = st.buf[i].slice(TAB.length);
                    }
                } else {
                    st.buf[i] = TAB + st.buf[i];
                }
            }
            st.dirty = true;
            resetBlink();
        } else if (shift) {
            // Dedent current line
            pushUndo();
            if (st.buf[st.cy].slice(0, TAB.length) === TAB) {
                st.buf[st.cy] = st.buf[st.cy].slice(TAB.length);
                st.cx = Math.max(0, st.cx - TAB.length);
                st.dirty = true;
            }
            resetBlink();
        } else {
            deleteSel();
            pushUndo();
            st.buf[st.cy] = st.buf[st.cy].slice(0, st.cx) + TAB + st.buf[st.cy].slice(st.cx);
            st.cx += TAB.length;
            st.dirty = true;
            ensureVisible();
            resetBlink();
        }
    }

    // The next match of the SEARCH pane, or the one before
    if (key.btnp(key.F3) && searchOn()) {
        stepSearch(shift ? -1 : 1);
        return;
    }

    if (key.btnp(key.ESCAPE)) {
        st.anchor = null;
    }

    // ── Mouse ──
    const sel = ui.press('codeText', codeShell().text);
    const at = codeCellUnderPointer();
    if (at) {
        const row = at.row;
        const col = snapCol(st.buf[row], at.col);
        if (sel.pressed) {
            if (sel.clicks >= 2) {
                // Double click selects the word, triple click the line
                const [from, to] = clickSpan(row, col, sel.clicks);
                clickPivot = { y: row, from, to };
                st.anchor = { x: from, y: row };
                st.cx = to;
            } else {
                // Click to place cursor
                if (shift) {
                    if (!st.anchor) st.anchor = { x: st.cx, y: st.cy };
                } else {
                    st.anchor = null;
                }
                st.cx = col;
            }
            st.cy = row;
            ensureVisible();
            resetBlink();
        } else if (sel.held) {
            if (sel.clicks >= 2 && clickPivot) {
                // Drag to extend the selection by whole words or lines
                const [from, to] = clickSpan(row, col, sel.clicks);
                const back = row < clickPivot.y || (row === clickPivot.y && from < clickPivot.from);
                st.anchor = { x: back ? clickPivot.to : clickPivot.from, y: clickPivot.y };
                st.cx = back ? from : to;
            } else {
                // Drag to extend selection
                if (!st.anchor) st.anchor = { x: st.cx, y: st.cy };
                st.cx = col;
            }
            st.cy = row;
            ensureVisible();
            resetBlink();
        }
    }
}
