// ─── The dividers ────────────────────────────────────────────────────────────
//
// The top edge of the panel (panel.ts) can be dragged, on every tab, and so can
// the inner edges of the columns at a tab's sides (pane_width.ts), on a screen
// with room for both. A drag keeps what is on both sides of an edge at its
// smallest size or more. A double click puts an edge back where it starts.
// Where they were left is a setting of the project's, kept in
// .dithr/editor.json.
//
// They take the mouse before the tabs do, and while one is dragged the tabs see
// no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { tourOpen } from './help_tour.js';
import { hint } from './hint.js';
import { DIVIDER_GRAB, PANE_GAP, TAB_CODE } from './config.js';
import type { Side } from './fold.js';
import { panelHeightFor, panelRect } from './layout.js';
import { askPointer } from './pointer.js';
import { GAP } from './pane_layout.js';
import { columnW, dragColumn, resetColumnW, setColumnW } from './pane_width.js';
import { questionOpen } from './settings_screen.js';
import * as kit from '../../sdk/uikit/index.js';
import { size } from '../../sdk/uikit/index.js';

const SIDES: Side[] = ['left', 'right'];

/** The mark in the middle of a column's edge, which says that it drags. */
const MARK_H = 20;
const MARK_W = 2;

/** Where a drag started: the panel's height then, or the column's width. */
let dragFrom = 0;
/** The pointer is over the panel's top edge, or drags it: the panel draws it lit. */
let panelLit = false;
/** The column whose edge is under the pointer, or dragged. */
let sideLit: Side | null = null;

/** Something over the tab has the editor: a question, the settings or the help's tour. */
function covered(): boolean {
    return st.settingsOpen || questionOpen() || tourOpen();
}

/** The rect of the panel's top edge that the mouse can grab; empty while it cannot be dragged. */
function panelGrab(): DithrRect {
    const half = Math.floor(DIVIDER_GRAB / 2);
    if (!st.panelOpen || covered()) return ui.rect(0, 0, 0, 0);
    const panel = panelRect();
    // A window too short for the panel shows none: there is no edge to grab
    if (panel.h < size.title) return ui.rect(0, 0, 0, 0);
    return ui.rect(panel.x, panel.y - half, panel.w, DIVIDER_GRAB);
}

/** The gap between a column and what is worked on, or null while its edge cannot be dragged. */
function sideGap(side: Side): DithrRect | null {
    if (covered() || st.helpOverlay || st.sheetView || kit.overlayOpen()) return null;
    const column = dragColumn(st.activeTab, side);
    if (!column) return null;
    const w = st.activeTab === TAB_CODE ? PANE_GAP : GAP;
    return { x: side === 'left' ? column.x + column.w : column.x - w, y: column.y, w, h: column.h };
}

/** Whether the panel's top edge is under the pointer, or dragged. */
export function panelDividerLit(): boolean {
    return panelLit && st.panelOpen;
}

/** Drag the edge of a column; true while it is held. */
function updateSide(side: Side): boolean {
    const gap = sideGap(side);
    const x = Math.floor(((gap?.x ?? 0) * 2 + (gap?.w ?? 0) - DIVIDER_GRAB) / 2);
    const grab = gap ? ui.rect(x, gap.y, DIVIDER_GRAB, gap.h) : ui.rect(0, 0, 0, 0);
    const edge = ui.press(`divider:${side}`, grab);
    const tab = st.activeTab;

    if (!gap) return false;
    if (edge.pressed) dragFrom = columnW(tab, side);
    if (edge.held && edge.clicks >= 2) {
        resetColumnW(tab, side);
    } else if (edge.held && edge.dragX !== 0) {
        setColumnW(tab, side, dragFrom + (side === 'left' ? edge.dragX : -edge.dragX));
    }
    const held = edge.held || edge.pressed;
    if (edge.hover || held) sideLit = side;
    return held;
}

/**
 * Drag the panel's top edge, or a column's. Call each frame before the tabs
 * take the mouse; true while one is held, when nothing else should.
 */
export function updateDividers(): boolean {
    const panel = ui.press('dividerPanel', panelGrab());
    let held = panel.held || panel.pressed;

    if (panel.pressed) dragFrom = panelHeightFor(st.panelH);
    if (panel.held && panel.clicks >= 2) {
        st.panelH = 0;
    } else if (panel.held) {
        // Up makes it taller. 0 would be the height it starts at
        st.panelH = panelHeightFor(Math.max(1, dragFrom - panel.dragY));
    }
    panelLit = panel.hover || held;
    sideLit = null;
    for (const side of SIDES) held = updateSide(side) || held;
    st.dividerHeld = held;
    // What is dragged keeps its arrows when the mouse gets ahead of it. Under a menu
    // or a pop-up an edge has none
    if (panel.held || panel.pressed) askPointer('resizeY');
    else if (held) askPointer('resizeX');
    else if (!kit.overlayOpen() && panelLit) askPointer('resizeY');
    else if (sideLit) askPointer('resizeX');
    if (panelLit || sideLit) hint('Drag: resize  Double-click: reset', true);
    return held;
}

/** Draw the marks on the columns' edges, and the edge under the pointer lit. Call after the tab is drawn. */
export function drawDividers(): void {
    for (const side of SIDES) {
        const gap = sideGap(side);
        if (!gap) continue;
        const lit = sideLit === side;
        const x = gap.x + ((gap.w - MARK_W) >> 1);
        if (lit) kit.fill({ x, y: gap.y, w: MARK_W, h: gap.h }, kit.theme.textDim);
        kit.fill(
            { x, y: gap.y + ((gap.h - MARK_H) >> 1), w: MARK_W, h: MARK_H },
            lit ? kit.theme.focus : kit.theme.held,
        );
    }
}
