// ─── Deleting a colour ───────────────────────────────────────────────────────
//
// The pop-up that asks which colour takes the place of one deleted from the
// palette. It has the palette in it: a press on a colour, or an arrow key,
// chooses that one. DELETE or Enter deletes the colour.

import { beginContent, endContent } from './layout.js';
import { askWith } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

const POP_W = 300;
/** The sizes a swatch may have, and the room there is for them all. */
const CELL_SIZES = [24, 18, 12, 9];
const GRID_W = 288;
const GRID_H = 72;
/** The colour chosen, beside its number. */
const SAMPLE_W = 20;

interface Removal {
    index: number;
    replacement: number;
    run: (index: number, replacement: number) => void;
}

let removal: Removal | null = null;

/** What the pop-up asks, or null. For tests. */
export function shownRemoval(): { index: number; replacement: number } | null {
    return removal && { index: removal.index, replacement: removal.replacement };
}

/** Ask which colour replaces `index`, the one before it to start with; `run` then removes it. */
export function askRemoval(index: number, run: Removal['run']): void {
    removal = { index, replacement: index - 1, run };
    askWith(drawRemoval, () => {
        removal = null;
    });
}

/** Which colour numbers change when colour idx of size is removed. */
function renumberNote(idx: number, size: number): string {
    const last = size - 1;
    if (idx >= last) return 'No other color changes number.';
    if (idx + 1 === last) return `Color ${last} becomes ${last - 1}.`;
    return `Colors ${idx + 1}-${last} become ${idx}-${last - 1}.`;
}

/** The grid for so many colours: the largest swatches that all fit. */
function gridFor(count: number): { cell: number; cols: number; rows: number } {
    const fits = (cell: number) => Math.ceil(count / Math.floor(GRID_W / cell)) * cell <= GRID_H;
    const cell = CELL_SIZES.find(fits) ?? CELL_SIZES[CELL_SIZES.length - 1];
    const cols = Math.floor(GRID_W / cell);
    return { cell, cols, rows: Math.ceil(count / cols) };
}

/** How far an arrow key pressed this frame goes through the colours. */
function arrowStep(cols: number): number {
    if (key.btnr(key.LEFT)) return -1;
    if (key.btnr(key.RIGHT)) return 1;
    if (key.btnr(key.UP)) return -cols;
    if (key.btnr(key.DOWN)) return cols;
    return 0;
}

/** The palette, with the colour chosen outlined and the one removed struck out. */
function drawGrid(ask: Removal, left: number, top: number, fresh: boolean): void {
    const count = dev.paletteSize();
    const { cell, cols, rows } = gridFor(count);
    const rect = { x: left, y: top, w: cols * cell, h: rows * cell };
    const place = (col: number): DithrRect => ({
        x: left + (col % cols) * cell,
        y: top + Math.floor(col / cols) * cell,
        w: cell - 1,
        h: cell - 1,
    });

    beginContent(rect);
    for (let col = 0; col < count; col++) {
        const at = place(col);
        gfx.rectfill(at.x, at.y, at.x + at.w - 1, at.y + at.h - 1, col);
    }
    endContent();
    // The pop-up between the swatches and after the last one
    for (let col = 0; col < cols * rows; col++) {
        const at = place(col);
        if (col >= count) {
            kit.fill({ ...at, w: cell, h: cell }, kit.theme.panel);
            continue;
        }
        kit.fill({ x: at.x + at.w, y: at.y, w: 1, h: cell }, kit.theme.panel);
        kit.fill({ x: at.x, y: at.y + at.h, w: cell, h: 1 }, kit.theme.panel);
    }

    const gone = place(ask.index);
    kit.fill(gone, kit.theme.panel);
    kit.edge(gone, kit.theme.held);
    gfx.line(gone.x, gone.y + gone.h - 1, gone.x + gone.w - 1, gone.y, kit.theme.held);

    const step = fresh ? 0 : arrowStep(cols);
    if (step !== 0) {
        let next = ask.replacement + step;
        // Past the one removed
        if (next === ask.index) next += step;
        if (next >= 0 && next < count) ask.replacement = next;
    }
    const res = kit.control('colourGone:grid', rect);
    const under = ui.cell(rect, cell, { cols, count });
    if (res.pressed && under && under.index !== ask.index) ask.replacement = under.index;

    const chosen = place(ask.replacement);
    kit.edge({ x: chosen.x - 1, y: chosen.y - 1, w: cell + 1, h: cell + 1 }, kit.theme.focus);
    kit.edge(chosen, kit.theme.back);
}

/** Draw the pop-up; true once it is answered. */
function drawRemoval(): boolean {
    const ask = removal;
    const size = dev.paletteSize();
    // The palette changed on disk under the question
    if (!ask || ask.index >= size || ask.replacement >= size) return true;
    const fresh = kit.appeared('colourGone:keys');
    const gridH = gridFor(size).rows * gridFor(size).cell;
    const high = kit.size.title + 18 + gridH + 8 + 2 * kit.size.line + 6;
    let done = !fresh && key.btnp(key.ENTER);
    let quit = false;

    const res = kit.popup(
        'colourGone',
        `DELETE COLOR ${ask.index}`,
        POP_W,
        high + kit.size.ctrl + kit.size.inner + 1,
        (body) => {
            const line = { x: body.x, y: body.y, w: body.w, h: kit.size.ctrl };
            drawGrid(ask, body.x, body.y + 18, fresh);
            const text = `Its pixels become color ${ask.replacement}`;
            const sample = { ...line, x: line.x + kit.textW(text) + 6, w: SAMPLE_W };
            kit.label(line, text);
            beginContent(sample, ask.replacement);
            endContent();

            const notes = body.y + 18 + gridH + 8;
            kit.label({ ...line, y: notes, h: kit.size.line }, renumberNote(ask.index, size));
            kit.label(
                { ...line, y: notes + kit.size.line, h: kit.size.line },
                'Code that uses color numbers is not changed.',
                { kind: 'dim' },
            );
            const foot = kit.popupFoot('colourGone', body, 'DELETE', { kind: 'danger' });
            done ||= foot.done;
            quit = foot.quit;
        },
    );
    if (res.closed || quit) return true;
    if (!done) return false;
    ask.run(ask.index, ask.replacement);
    return true;
}
