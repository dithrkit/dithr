// ─── The frames of an animation ──────────────────────────────────────────────
//
// An animation is the sprites from one to another, each a block of the size
// chosen, read along the sheet as a game reads them: to the right, then on
// the next row of blocks. This file is only the arithmetic; sprite_anim.ts
// draws the panes and plays it. The sprite chosen goes along the sheet the
// same way.

/** The most frames an animation has: past it the rest are left out. */
export const FRAMES_MAX = 256;

/** The sheet in sprites, and the size of a block in them. */
export interface SheetBlocks {
    cols: number;
    rows: number;
    w: number;
    h: number;
}

/** The sprite nearest to `index` that has a whole block from it on the sheet. */
export function fitBlock(index: number, sheet: SheetBlocks): number {
    if (sheet.cols <= 0) return 0;
    const col = Math.min(index % sheet.cols, Math.max(0, sheet.cols - sheet.w));
    const row = Math.min(Math.floor(index / sheet.cols), Math.max(0, sheet.rows - sheet.h));
    return row * sheet.cols + col;
}

/** The block after the one at `index`: along the row, or first of the next. The last stays. */
export function nextBlock(index: number, sheet: SheetBlocks): number {
    const col = (index % sheet.cols) + sheet.w;
    const row = Math.floor(index / sheet.cols);
    if (col + sheet.w <= sheet.cols) return row * sheet.cols + col;
    return row + 2 * sheet.h <= sheet.rows ? (row + sheet.h) * sheet.cols : index;
}

/** The block before the one at `index`: along the row, or last of the one above. */
export function prevBlock(index: number, sheet: SheetBlocks): number {
    const col = index % sheet.cols;
    const row = Math.floor(index / sheet.cols);
    if (col > 0) return row * sheet.cols + Math.max(0, col - sheet.w);
    if (row === 0) return index;
    const along = Math.max(1, Math.floor(sheet.cols / sheet.w));
    return Math.max(0, row - sheet.h) * sheet.cols + (along - 1) * sheet.w;
}

/** The block `rows` rows of blocks down the sheet, or up: where there is none it stays. */
export function rowsOn(index: number, rows: number, sheet: SheetBlocks): number {
    const row = Math.floor(index / sheet.cols) + rows * sheet.h;
    if (row < 0 || row + sheet.h > sheet.rows) return index;
    return row * sheet.cols + (index % sheet.cols);
}

/** The first sprite of every block from sprite `from` up to sprite `to`. */
export function frameList(from: number, to: number, sheet: SheetBlocks): number[] {
    const list: number[] = [];
    if (sheet.cols <= 0) return list;
    let index = from;

    while (list.length < FRAMES_MAX) {
        list.push(index);
        const next = nextBlock(index, sheet);
        if (next === index || next > to) break;
        index = next;
    }
    return list;
}

/** The sprite `count` frames on from `from`, or the last before the sheet ends. */
export function frameOn(from: number, count: number, sheet: SheetBlocks): number {
    const all = frameList(from, sheet.cols * sheet.rows - 1, sheet);
    return all[Math.min(count, all.length - 1)] ?? from;
}

/**
 * How many steps a round of `count` frames takes: one for each, or with
 * `back` there and back again. A round that is followed by another leaves
 * out the last step of the way back, which is the first of the next.
 */
export function roundSteps(count: number, back: boolean, loop: boolean): number {
    if (!back || count < 2) return Math.max(1, count);
    return loop ? 2 * count - 2 : 2 * count - 1;
}

/**
 * The frame that plays before frame `at` of `count`, which onion skin shows
 * under it, or -1 when there is none: the sprite is no frame, or the only
 * one, or the first of an animation that plays once. The first of one that
 * goes round has the last before it, or the second when it goes there and back.
 */
export function frameUnder(at: number, count: number, loop: boolean, back: boolean): number {
    if (at < 0 || at >= count || count < 2) return -1;
    if (at > 0) return at - 1;
    if (!loop) return -1;
    return back ? 1 : count - 1;
}

/** The frame that step `step` of a round shows. */
export function frameOfStep(step: number, count: number): number {
    return step < count ? step : Math.max(0, 2 * count - 2 - step);
}
