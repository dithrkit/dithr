// ─── The code tab's drawing ──────────────────────────────────────────────────

import { st } from './state.js';
import { askCommand } from './commands.js';
import { drawFooterText } from './hint.js';
import { questionOpen } from './settings_screen.js';
import {
    CODE_CW,
    CODE_CH,
    CODE_FONT,
    UI_FONT,
    LINE_H,
    LINE_PAD,
    GUTTER,
    TAB,
    FG,
    GUTBG,
    GUTFG,
    CURFG,
    LINEBG,
    SELBG,
    MATCHBG,
    TRAILBG,
    GUIDECOL,
    BRACKETBG,
    BRACKET_PAIRS,
    BRACKET_COLORS,
    SCROLLBG,
    SCROLLFG,
    MINIMAP_W,
    MODCOL,
    ADDCOL,
    FILETABBG,
    TAB_CODE,
} from './config.js';
import { MOD_NAME, clamp, ensureCaches, getCachedBracketMatch } from './helpers.js';
import { codeShell, editRows, editCols, fillRect } from './layout.js';
import { askPointer } from './pointer.js';
import { tokenize } from './tokenizer.js';
import { selOrdered, switchToFile, requestClose } from './buffer.js';
import { drawApiPane, drawApiShut } from './api_pane.js';
import { codeMarks, drawCaretMark, markColor, tipOfMarks } from './code_marks.js';
import { drawHint } from './call_hint.js';
import { isShut } from './fold.js';
import { completing, drawList, listRect } from './complete_list.js';
import { drawFilesPane, focusFiles } from './files_pane.js';
import { drawOutlinePane, splitSide } from './outline_pane.js';
import { drawSearchPane, searchMarks } from './search_pane.js';
import { SIDE_SEARCH, drawSideShut } from './side.js';
import { standInOf } from './stand_in.js';
import { tourOpen } from './help_tour.js';
import * as kit from '../../sdk/uikit/index.js';

/** Whether the code can show a character past ASCII: there is a shape that fits its cell. */
function isShown(ch: string): boolean {
    // Half of a character that takes two: the engine cannot tell which one it is of
    if (ch < '\xa0' || (ch >= '\ud800' && ch <= '\udfff')) return false;
    // The no-break space has none, as it would look like a space
    const shape = standInOf(ch);
    return shape !== null && shape.width <= CODE_CW;
}

// ─── File tab bar (open files, code mode only) ─────────────────────────────────

/** Between SAVE and the end of the row of open files, and between it and the last tab. */
const SAVE_PAD = 3;

export function drawFileTabs() {
    const { files, api } = codeShell();
    // Not under a question or the help
    const disabled = questionOpen() || st.helpOverlay;
    const items: kit.Tab[] = st.openFiles.map((file, at) => ({
        label: file.path.split('/').pop() ?? file.path,
        dot: at === st.fileIdx ? st.dirty : file.dirty,
        closes: true,
        tip: file.path,
    }));

    // The left column: the tree of the project's files with the outline of the
    // one shown under it, or the search
    if (isShut(TAB_CODE, 'left')) {
        drawSideShut(files, disabled && !tourOpen());
    } else if (st.sideTab === SIDE_SEARCH) {
        drawSearchPane(files, disabled);
    } else {
        const split = splitSide(files);
        // The gap between the two, which was a pane's when the split was another
        if (split.outline) kit.fill(files, kit.theme.back);
        drawFilesPane(split.files, disabled);
        if (split.outline) drawOutlinePane(split.outline, disabled && !tourOpen());
    }
    // A press that showed its other pane, or folded it, gave it another
    // width: the pane is drawn in it from the next frame
    const { files: now } = codeShell();
    if (now.w !== files.w) {
        kit.fill({ ...now, w: Math.max(now.w, files.w) }, kit.theme.back);
        kit.fill(now, kit.theme.panel);
    }
    // The right one, the same
    if (isShut(TAB_CODE, 'right')) drawApiShut(api, disabled && !tourOpen());
    else drawApiPane(api, disabled && !tourOpen());
    const { fileTabs, api: apiNow } = codeShell();
    let left = fileTabs.x;
    if (apiNow.w !== api.w) kit.fill(apiNow, kit.theme.panel);

    fillRect(fileTabs, FILETABBG);
    if (!items.length) return;
    // SAVE, for the file shown, at the row's end
    const saveW = kit.buttonW('SAVE');
    const saveRect = {
        x: fileTabs.x + fileTabs.w - saveW - SAVE_PAD,
        y: fileTabs.y + ((fileTabs.h - kit.size.ctrl) >> 1),
        w: saveW,
        h: kit.size.ctrl,
    };
    const save = kit.button('file:save', saveRect, 'SAVE', {
        key: `${MOD_NAME}+S`,
        does: 'Save this file',
        tip: 'Save this file, and build the code',
        disabled: disabled || !st.dirty,
    });
    if (save.pressed) askCommand('save');
    // More tabs than fit are cut before it
    kit.clipPush({ ...fileTabs, w: saveRect.x - SAVE_PAD - fileTabs.x });
    const picked = kit.tabs('file', { ...fileTabs, w: kit.tabsW(items) }, items, st.fileIdx, {
        disabled,
    });
    // The middle button closes a tab too
    let shut = picked.closed;
    items.forEach((item, at) => {
        const start = left + kit.tabGap(item);
        const rect = { x: start, y: fileTabs.y, w: kit.tabW(item), h: fileTabs.h };
        if (!disabled && ui.press(`file:${at}`, rect, mouse.MIDDLE).pressed) shut = at;
        left = start + rect.w;
    });
    kit.clipPop();
    if (shut !== null) requestClose(shut);
    else if (picked.changed) switchToFile(picked.value);
}

/** Draw the code's place while no file is open. */
function drawNoFile(edit: DithrRect, footer: DithrRect): void {
    const disabled = (questionOpen() || st.helpOverlay) && !tourOpen();
    const show = kit.emptyState('codeNone', edit, 'No file is open', {
        button: 'SHOW FILES',
        key: `${MOD_NAME}+O`,
        does: 'Go to the files',
        tip: 'Show the files, and give them the keys',
        disabled,
    });
    if (show.pressed) focusFiles();
    drawFooterText(footer, 'No file open');
}

// ─── Editor drawing ──────────────────────────────────────────────────────────

/** Draw a wavy line along the foot of a line of code, from x0 to x1. */
function drawWave(x0: number, x1: number, foot: number, col: number): void {
    for (let x = x0; x <= x1; x++) gfx.pset(x, foot - ((x >> 1) & 1), col);
}

/** Ask for the beam while the pointer is over the code, and not over the list of names on it. */
export function askCodePointer(): void {
    const list = listRect();
    if (st.openFiles.length === 0 || !kit.pointerIn(codeShell().text)) return;
    if (!list || !kit.pointerIn(list)) askPointer('text');
}

/** Draw the code and what is around it. */
export function drawEditor() {
    const { edit, gutter, text, minimap, scrollbar, footer } = codeShell();
    if (st.openFiles.length === 0) {
        drawNoFile(edit, footer);
        return;
    }
    const editY = edit.y;
    const footY = footer.y;
    const gutterPx = text.x;
    const textRight = text.x + text.w - 1;
    const rows = editRows();
    const cols = editCols();

    // ── Gutter background ──
    gfx.rectfill(gutter.x, editY, gutter.x + gutter.w - 2, footY - 1, GUTBG);

    // ── Use cached block comment and bracket depth state ──
    ensureCaches();

    // Pre-compute selection bounds once for the entire frame
    const sel = selOrdered();

    // The problems in the code, with no tips under the list of names to complete
    const marks = codeMarks();
    const tips = !completing();

    // ── Text area, in the code's own font ──
    gfx.font(CODE_FONT);
    for (let r = 0; r < rows; r++) {
        const li = st.oy + r;
        if (li >= st.buf.length) break;
        const py = editY + r * LINE_H;

        // Current-line highlight
        if (li === st.cy) {
            gfx.rectfill(gutterPx, py, textRight, py + LINE_H - 1, LINEBG);
        }

        // Selection highlight
        drawSelection(li, py, sel);

        // The matches of the SEARCH pane, while it shows
        const hits = searchMarks()?.[li];
        if (hits) {
            for (const hit of hits) {
                let x0 = gutterPx + (hit.x - st.ox) * CODE_CW;
                let x1 = gutterPx + (hit.x + hit.len - st.ox) * CODE_CW - 1;
                x0 = clamp(x0, gutterPx, textRight);
                x1 = clamp(x1, gutterPx, textRight);
                if (x1 >= x0 && hit.x + hit.len > st.ox && hit.x < st.ox + cols) {
                    gfx.rectfill(x0, py, x1, py + LINE_H - 1, MATCHBG);
                }
            }
        }

        // Trailing whitespace highlight (skip current line)
        if (li !== st.cy) {
            const line = st.buf[li];
            let trimEnd = line.length;
            while (trimEnd > 0 && (line[trimEnd - 1] === ' ' || line[trimEnd - 1] === '\t'))
                trimEnd--;
            if (trimEnd < line.length && trimEnd >= st.ox) {
                let x0 = gutterPx + Math.max(0, trimEnd - st.ox) * CODE_CW;
                let x1 = gutterPx + (line.length - st.ox) * CODE_CW - 1;
                x0 = clamp(x0, gutterPx, textRight);
                x1 = clamp(x1, gutterPx, textRight);
                if (x1 >= x0) {
                    gfx.rectfill(x0, py, x1, py + LINE_H - 2, TRAILBG);
                }
            }
        }

        // Indent guides
        let indentLevel = 0;
        const line = st.buf[li];
        while (indentLevel < line.length && line[indentLevel] === ' ') indentLevel++;
        const tabW = TAB.length;
        for (let g = tabW; g < indentLevel; g += tabW) {
            const gx = gutterPx + (g - st.ox) * CODE_CW - 1;
            if (gx > gutterPx && gx < textRight + 1 - MINIMAP_W) {
                for (let dy = 0; dy < LINE_H; dy += 2) {
                    gfx.pset(gx, py + dy, GUIDECOL);
                }
            }
        }

        // Line number (highlight current line number)
        const num = String(li + 1);
        const pad = GUTTER - 1 - num.length;
        const wrong = marks.get(li);
        if (wrong) {
            const bad = wrong[0].msg.level === 'error';
            const col = markColor(wrong[0]);
            const markY = py + ((LINE_H - kit.MARK_W) >> 1);
            kit.drawRuns(bad ? kit.ERROR_MARK : kit.WARNING_MARK, gutter.x + 1, markY, col);
            gfx.print(num, gutter.x + pad * CODE_CW, py + LINE_PAD, col);
            if (tips) tipOfMarks({ x: gutter.x, y: py, w: gutter.w, h: LINE_H }, wrong);
        } else if (li === st.cy) {
            gfx.rectfill(gutter.x, py, gutterPx - 2, py + LINE_H - 1, GUTBG);
            gfx.print(num, gutter.x + pad * CODE_CW, py + LINE_PAD, CURFG);
        } else {
            gfx.print(num, gutter.x + pad * CODE_CW, py + LINE_PAD, GUTFG);
        }

        // Modified line indicator in gutter
        if (st.savedBuf.length > 0) {
            if (li >= st.savedBuf.length || st.buf[li] !== st.savedBuf[li]) {
                const indicatorCol = li >= st.savedBuf.length ? ADDCOL : MODCOL;
                gfx.rectfill(gutterPx - 2, py, gutterPx - 2, py + LINE_H - 2, indicatorCol);
            }
        }

        // Syntax-highlighted text (from token cache)
        // Tokens are made for the lines shown, and kept while the line and the block
        // comment state it starts in are what they were
        const lineText = st.buf[li];
        const startsInBlock = li < st._blockStateCache.length ? st._blockStateCache[li] : false;
        let cached = st._tokenCache[li];
        if (!cached || cached.src !== lineText || cached.inBlock !== startsInBlock) {
            cached = {
                src: lineText,
                inBlock: startsInBlock,
                toks: tokenize(lineText, startsInBlock).toks,
            };
            st._tokenCache[li] = cached;
        }
        const tokens = cached.toks;
        let col = 0;
        // Running bracket depth from cached line-start value
        let bDepth = li < st._bracketDepthCache.length ? st._bracketDepthCache[li] : 0;

        // Batched printing: accumulate same-color runs and flush as one gfx.print() call
        let runStr = '';
        let runCol = -1;
        let runX = 0;

        for (let t = 0; t < tokens.length; t++) {
            const tok = tokens[t];
            const tokCol = tok.col;
            // Past the right edge nothing more is drawn
            if (col - st.ox >= cols) break;
            // A token wholly left of the view is not walked: only its brackets count
            if (col + tok.text.length <= st.ox) {
                if (tokCol === FG && tok.text.length === 1 && BRACKET_PAIRS[tok.text]) {
                    bDepth += tok.text === '(' || tok.text === '[' || tok.text === '{' ? 1 : -1;
                }
                col += tok.text.length;
                continue;
            }
            for (let c = 0; c < tok.text.length; c++) {
                let ch = tok.text[c];
                const vc = col - st.ox;
                let charCol = tokCol;
                let isBracket = false;

                // Track bracket depth inline
                if (tokCol === FG && BRACKET_PAIRS[ch]) {
                    isBracket = true;
                    const isOpen = ch === '(' || ch === '[' || ch === '{';
                    if (!isOpen) bDepth--;
                    charCol = BRACKET_COLORS[Math.abs(bDepth) % BRACKET_COLORS.length];
                    if (isOpen) bDepth++;
                }

                if (ch === '\t') {
                    charCol = GUIDECOL;
                    ch = '\x1a';
                } else if ((ch > '~' || ch < ' ') && !isShown(ch)) {
                    // One cell for each UTF-16 unit, as the cursor counts them
                    charCol = GUIDECOL;
                    ch = '?';
                }

                if (vc >= 0 && vc < cols) {
                    if (charCol !== runCol || isBracket) {
                        // Flush previous run
                        if (runStr) gfx.print(runStr, runX, py + LINE_PAD, runCol);
                        runStr = ch;
                        runCol = charCol;
                        runX = gutterPx + vc * CODE_CW;
                    } else {
                        runStr += ch;
                    }
                } else if (runStr) {
                    // Off-screen: flush any pending run
                    gfx.print(runStr, runX, py + LINE_PAD, runCol);
                    runStr = '';
                    runCol = -1;
                }
                col++;
            }
        }
        // Flush final run
        if (runStr) gfx.print(runStr, runX, py + LINE_PAD, runCol);

        // A line under what is wrong, an error's over a warning's
        for (const mark of wrong ? [...wrong].reverse() : []) {
            const x0 = Math.max(gutterPx + (mark.col - st.ox) * CODE_CW, gutterPx);
            const x1 = Math.min(
                gutterPx + (mark.col + mark.len - st.ox) * CODE_CW - 1,
                minimap.x - 2,
            );
            if (x1 < x0) continue;
            drawWave(x0, x1, py + LINE_H - 1, markColor(mark));
            const under = { x: x0, y: py, w: x1 - x0 + 1, h: LINE_H };
            const there = wrong?.filter(({ col, len }) => col === mark.col && len === mark.len);
            if (tips && there) tipOfMarks(under, there);
        }
    }

    // ── Matching bracket highlight ──
    const matchBracket = getCachedBracketMatch();
    if (matchBracket) {
        const mr = matchBracket.y - st.oy;
        const mc = matchBracket.x - st.ox;
        if (mr >= 0 && mr < rows && mc >= 0 && mc < cols) {
            const mx2 = gutterPx + mc * CODE_CW;
            const my2 = editY + mr * LINE_H;
            gfx.rectfill(
                mx2,
                my2 + LINE_PAD,
                mx2 + CODE_CW - 2,
                my2 + LINE_PAD + CODE_CH - 2,
                BRACKETBG,
            );
            gfx.print(st.buf[matchBracket.y][matchBracket.x], mx2, my2 + LINE_PAD, FG);
        }
    }

    // ── Scrollbar ──
    if (st.buf.length > rows) {
        const trackX = scrollbar.x;
        const trackH = footY - editY;
        gfx.rectfill(trackX, editY, textRight, footY - 1, SCROLLBG);
        const thumbH = Math.max(8, (rows / st.buf.length) * trackH) | 0;
        const thumbY =
            (editY + (st.oy / Math.max(1, st.buf.length - rows)) * (trackH - thumbH)) | 0;
        gfx.rectfill(trackX, thumbY, textRight, thumbY + thumbH - 1, SCROLLFG);
    }

    // ── Minimap ──
    {
        const mmX = minimap.x;
        const mmH = footY - editY;
        const totalLines = st.buf.length;
        if (totalLines > 0) {
            // A pixel to a line, or less when they do not fit
            const scale = Math.min(1, mmH / totalLines);

            // Recompute cached line lengths only when buffer changes
            if (st._mmCacheVersion !== st._bufVersion) {
                st._mmCacheVersion = st._bufVersion;
                st._mmLineLens = new Array(totalLines);
                for (let i = 0; i < totalLines; i++) {
                    st._mmLineLens[i] = Math.min(st.buf[i].length, MINIMAP_W);
                }
            }

            const pixelRows = Math.min(mmH, totalLines);
            for (let py2 = 0; py2 < pixelRows; py2++) {
                const lineIdx = (py2 / scale) | 0;
                if (lineIdx >= totalLines) break;
                const lineLen = st._mmLineLens[lineIdx];
                if (lineLen > 0) {
                    const mmCol = lineIdx === st.cy ? CURFG : GUTFG;
                    gfx.rectfill(mmX, editY + py2, mmX + lineLen - 1, editY + py2, mmCol);
                }
            }

            // Draw visible region overlay
            const vrY = (editY + st.oy * scale) | 0;
            const vrH = Math.max(1, (rows * scale) | 0);
            gfx.rectfill(mmX - 1, vrY, mmX - 1, Math.min(vrY + vrH, footY - 1), SCROLLFG);

            // The problems, the errors last: they are not covered
            const all = [...marks.entries()].sort(
                ([, a], [, b]) =>
                    Number(a[0].msg.level === 'error') - Number(b[0].msg.level === 'error'),
            );
            for (const [line, [mark]] of all) {
                const y = Math.min((editY + line * scale) | 0, footY - 2);
                gfx.rectfill(mmX, y, mmX + MINIMAP_W - 1, y + 1, markColor(mark));
            }
        }
    }

    // ── Cursor ──
    if (st.curOn) {
        const scrX = gutterPx + (st.cx - st.ox) * CODE_CW;
        const scrY = editY + (st.cy - st.oy) * LINE_H;
        if (st.cx >= st.ox && st.cx <= st.ox + cols && st.cy >= st.oy && st.cy < st.oy + rows) {
            gfx.rectfill(scrX, scrY + LINE_PAD, scrX, scrY + LINE_PAD + CODE_CH - 2, CURFG);
        }
    }

    gfx.font(UI_FONT);

    // ── Status bar ──
    const pos = `Ln ${st.cy + 1}, Col ${st.cx + 1} · ${st.buf.length} lines`;
    drawFooterText(footer, pos, { drawIdle: drawCaretMark });

    // Over the code: the names under the line, the arguments of its call above it
    drawList();
    drawHint();
}

// ─── Selection drawing ───────────────────────────────────────────────────────

export function drawSelection(
    lineIdx: number,
    py: number,
    s: { a: { x: number; y: number }; b: { x: number; y: number } } | null,
) {
    if (!s) return;
    if (lineIdx < s.a.y || lineIdx > s.b.y) return;

    let sc;
    let ec;
    if (lineIdx === s.a.y && lineIdx === s.b.y) {
        sc = s.a.x;
        ec = s.b.x;
    } else if (lineIdx === s.a.y) {
        sc = s.a.x;
        ec = st.buf[lineIdx].length;
    } else if (lineIdx === s.b.y) {
        sc = 0;
        ec = s.b.x;
    } else {
        sc = 0;
        ec = st.buf[lineIdx].length;
    }

    const { text } = codeShell();
    const gutterPx = text.x;
    const textRight = text.x + text.w - 1;
    let x0 = gutterPx + (sc - st.ox) * CODE_CW;
    let x1 = gutterPx + (ec - st.ox) * CODE_CW - 1;
    x0 = clamp(x0, gutterPx, textRight);
    x1 = clamp(x1, gutterPx, textRight);
    if (x1 >= x0) {
        gfx.rectfill(x0, py, x1, py + LINE_H - 1, SELBG);
    }
}
