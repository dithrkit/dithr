// ─── The width of the side columns ───────────────────────────────────────────
//
// Most tabs have a column of panes at each side of what is worked on. Each
// starts at a width that suits what it holds, and its inner edge can be dragged
// (dividers.ts) between the least and the most that help it. Where an edge was
// left is kept for each column with the editor's settings, as st.paneW.
//
// What is between the columns keeps MIDDLE_W, so a window made smaller takes
// back what was added to them, from both alike, and gives it again when there
// is room. A narrow screen (fold.ts) has them at the widths they start at.
//
// The tabs' layouts say what their columns are with defineColumns.

import { SIDE_SHUT_W } from './config.js';
import { isNarrow, isShut } from './fold.js';
import type { Side } from './fold.js';
import { clamp } from './helpers.js';
import { st } from './state.js';

/** The least that is left between the columns: the tool rail, what is worked on, and the gaps. */
const MIDDLE_W = 380;

/** A column of a tab. */
export interface ColumnSpec {
    /** The name its width is kept under. Two columns with one name have one width. */
    id: () => string;
    /** The width it starts at. */
    start: () => number;
    /** The least and the most that it is dragged to. */
    min: () => number;
    max: number;
}

interface TabColumns {
    left: ColumnSpec;
    right: ColumnSpec;
    /** Where a column is; no width while it does not show. */
    rect: (side: Side) => DithrRect;
}

const columns: Partial<Record<number, TabColumns>> = {};

/** Say what a tab's side columns are. Call it once, as the tab's layout loads. */
export function defineColumns(tab: number, specs: TabColumns): void {
    columns[tab] = specs;
}

/** What is added to the width a column starts at, as it was dragged: negative for a narrower one. */
function wanted(spec: ColumnSpec): number {
    const want = st.paneW[spec.id()];
    return want > 0 ? clamp(want, spec.min(), spec.max) - spec.start() : 0;
}

/** What both columns of a tab can have together over the widths they start at. */
function spare(tab: number, { left, right }: TabColumns): number {
    const leftW = isShut(tab, 'left') ? SIDE_SHUT_W : left.start();
    const rightW = isShut(tab, 'right') ? SIDE_SHUT_W : right.start();
    return Math.max(0, sys.width() - leftW - rightW - MIDDLE_W);
}

/** What each column of a tab has over the width it starts at, on this screen. */
function added(tab: number, specs: TabColumns): Record<Side, number> {
    if (isNarrow()) return { left: 0, right: 0 };
    const left = isShut(tab, 'left') ? 0 : wanted(specs.left);
    const right = isShut(tab, 'right') ? 0 : wanted(specs.right);
    const over = left + right - spare(tab, specs);
    if (over <= 0) return { left, right };
    // Each wider one gives back its share of what does not fit
    const wider = Math.max(left, 0) + Math.max(right, 0);
    const less = (more: number) =>
        more > 0 ? Math.max(0, more - Math.ceil((over * more) / wider)) : more;
    return { left: less(left), right: less(right) };
}

/** A column's width on this screen, while it is open. */
export function columnW(tab: number, side: Side): number {
    const specs = columns[tab];
    return specs ? specs[side].start() + added(tab, specs)[side] : 0;
}

/** Whether a column has another width than it starts at. */
export function isDragged(tab: number, side: Side): boolean {
    const specs = columns[tab];
    return specs !== undefined && added(tab, specs)[side] !== 0;
}

/** The columns' widths, for the key a tab's layout is cached under. */
export function widthKey(tab: number): string {
    return `${columnW(tab, 'left')}:${columnW(tab, 'right')}`;
}

/** Where a column whose edge can be dragged is, or null. */
export function dragColumn(tab: number, side: Side): DithrRect | null {
    const specs = columns[tab];
    if (!specs || isNarrow() || isShut(tab, side)) return null;
    const rect = specs.rect(side);
    return rect && rect.w > 0 && rect.h > 0 ? rect : null;
}

/** Give a column a width: the nearest to it that it can have, beside what the other one has. */
export function setColumnW(tab: number, side: Side, width: number): void {
    const specs = columns[tab];
    if (!specs) return;
    const spec = specs[side];
    const other = added(tab, specs)[side === 'left' ? 'right' : 'left'];
    const most = spec.start() + Math.max(0, spare(tab, specs) - other);
    const least = spec.min();
    st.paneW[spec.id()] = clamp(
        Math.round(width),
        least,
        Math.max(least, Math.min(spec.max, most)),
    );
}

/** Put a column back at the width it starts at. */
export function resetColumnW(tab: number, side: Side): void {
    const id = columns[tab]?.[side].id();
    if (id !== undefined) delete st.paneW[id];
}
