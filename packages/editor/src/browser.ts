// ─── File browser ────────────────────────────────────────────────────────────

import { st } from './state.js';
import { CW, CH, FG, GUTFG, SELBG, HEADBG, HEADFG, textMid } from './config.js';
import { clamp } from './helpers.js';
import { codeShell, bodyRect } from './layout.js';
import { openFile, refreshBrowser } from './buffer.js';

/** A file's row: the list is in the interface's font, not the code's. */
const rowH = (): number => CH + 2;

/** Number of files that fit in the list. */
function browserRows(): number {
    return Math.floor(codeShell().edit.h / rowH());
}

export function updateBrowser() {
    const rows = browserRows();
    if (key.btnr(key.UP)) st.brIdx = Math.max(0, st.brIdx - 1);
    if (key.btnr(key.DOWN) && st.brEntries.length)
        st.brIdx = Math.min(st.brEntries.length - 1, st.brIdx + 1);
    if (st.brIdx < st.brScroll) st.brScroll = st.brIdx;
    if (st.brIdx >= st.brScroll + rows) st.brScroll = st.brIdx - rows + 1;

    // Mouse click in browser list
    const { edit } = codeShell();
    const entry = ui.cell(edit, edit.w, rowH(), {
        firstRow: st.brScroll,
        count: st.brEntries.length,
    });
    if (ui.press('browser', edit).pressed && entry) st.brIdx = entry.row;

    // Mouse wheel scroll
    const scrolled = ui.scroll('browser', bodyRect(), st.brScroll, {
        size: rows,
        content: st.brEntries.length,
        step: 3,
    }).pos;
    if (scrolled !== st.brScroll) {
        st.brScroll = scrolled;
        st.brIdx = clamp(st.brIdx, st.brScroll, st.brScroll + rows - 1);
    }

    if (key.btnp(key.ENTER) && st.brEntries.length) {
        const entry = st.brEntries[st.brIdx];
        if (entry.isDir) {
            if (entry.name === '..') {
                // Go up one level
                const parts = st.brDir.split('/').filter((p) => p);
                parts.pop();
                st.brDir = parts.length ? `${parts.join('/')}/` : '';
            } else {
                st.brDir = `${st.brDir + entry.name}/`;
            }
            refreshBrowser();
        } else {
            openFile(st.brDir + entry.name);
            st.brMode = false;
        }
    }
    if (key.btnp(key.ESCAPE)) st.brMode = false;
}

export function drawBrowser() {
    // Header
    const { edit, fileTabs: tabs } = codeShell();
    const rows = browserRows();
    const right = edit.x + edit.w - 1;
    // Over the row of open files
    gfx.rectfill(tabs.x, tabs.y, tabs.x + tabs.w - 1, tabs.y + tabs.h - 1, HEADBG);
    const hdr = `Open: /${st.brDir}  Up/Down select  Enter open  Esc cancel`;
    gfx.print(hdr, CW, textMid(tabs.y, tabs.h), HEADFG);

    const editY = edit.y;
    for (let i = 0; i < rows && st.brScroll + i < st.brEntries.length; i++) {
        const fi = st.brScroll + i;
        const entry = st.brEntries[fi];
        const py = editY + i * rowH();
        if (fi === st.brIdx) {
            gfx.rectfill(edit.x, py, right, py + rowH() - 1, SELBG);
        }
        const label = entry.isDir ? `${entry.name}/` : entry.name;
        gfx.print(label, CW * 2, py + 2, fi === st.brIdx ? FG : GUTFG);
    }

    if (!st.brEntries.length) {
        gfx.print('Empty directory', CW * 2, editY + 2, GUTFG);
    }
}
