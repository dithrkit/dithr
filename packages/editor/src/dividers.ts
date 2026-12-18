// ─── Dividers ────────────────────────────────────────────────────────────────
//
// Two dividers can be dragged: the top edge of the sheet strip in the sprite
// and map tabs (sheet_strip.ts), and the top edge of the panel (panel.ts) on
// every tab. Each keeps what is on both sides at its smallest size or more. A
// double click puts it back where it starts; the strip's zoom goes back with
// it. Where each was left is a setting of the project's, kept in
// .dithr/editor.json.
//
// A divider takes the mouse before the tabs do, and while it is dragged the
// tabs see no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { hint } from './hint.js';
import { DIVIDER_GRAB, TAB_MAP, TAB_SPRITES, UI_LIGHT_GREY } from './config.js';
import { panelHeightFor, panelRect } from './layout.js';
import { questionOpen } from './settings_screen.js';
import { stripHeight, stripRect } from './sheet_strip.js';
import { size } from './uikit/index.js';

/** Where a drag started: the divider's position then. */
let dragFrom = 0;
/** The pointer is over the strip's divider, or drags it: it is drawn lit. */
let lit = false;
/** The same of the panel's top edge, which the panel draws. */
let panelLit = false;

/** Does the tab that shows have the sheet strip? */
function hasStrip(): boolean {
    const tab = st.activeTab === TAB_SPRITES || st.activeTab === TAB_MAP;
    // The sheet view is the strip alone: there is nothing to divide it from
    return tab && !st.settingsOpen && !st.sheetView;
}

/** The rect of the divider that the mouse can grab; empty where the strip does not show. */
function grabRect(): DithrRect {
    const half = Math.floor(DIVIDER_GRAB / 2);
    if (!hasStrip()) return ui.rect(0, 0, 0, 0);
    const strip = stripRect();
    return ui.rect(strip.x, strip.y - half, strip.w, DIVIDER_GRAB);
}

/** The rect of the panel's top edge that the mouse can grab; empty while it cannot be dragged. */
function panelGrab(): DithrRect {
    const half = Math.floor(DIVIDER_GRAB / 2);
    // A question or the settings have the editor
    if (!st.panelOpen || st.settingsOpen || questionOpen()) return ui.rect(0, 0, 0, 0);
    const panel = panelRect();
    // A window too short for the panel shows none: there is no edge to grab
    if (panel.h < size.title) return ui.rect(0, 0, 0, 0);
    return ui.rect(panel.x, panel.y - half, panel.w, DIVIDER_GRAB);
}

/** Whether the panel's top edge is under the pointer, or dragged. */
export function panelDividerLit(): boolean {
    return panelLit && st.panelOpen;
}

/**
 * Drag the dividers. Call each frame before the tabs take the mouse; true
 * while one is held, when nothing else should.
 */
export function updateDividers(): boolean {
    const strip = ui.press('dividerStrip', grabRect());
    const panel = ui.press('dividerPanel', panelGrab());

    if (strip.pressed) dragFrom = stripHeight();
    // A double click puts it back where it starts
    if (strip.held && strip.clicks >= 2) {
        st.stripH = 0;
        st.stripZoom = 0;
    } else if (strip.held) {
        // 0 would be the height it starts at
        st.stripH = stripHeight(Math.max(1, dragFrom - strip.dragY));
    }
    if (panel.pressed) dragFrom = panelHeightFor(st.panelH);
    if (panel.held && panel.clicks >= 2) {
        st.panelH = 0;
    } else if (panel.held) {
        // Up makes it taller. 0 would be the height it starts at
        st.panelH = panelHeightFor(Math.max(1, dragFrom - panel.dragY));
    }
    st.dividerHeld =
        strip.held || strip.pressed ? 'strip' : panel.held || panel.pressed ? 'panel' : '';
    lit = strip.hover || st.dividerHeld === 'strip';
    panelLit = panel.hover || st.dividerHeld === 'panel';
    if (lit || panelLit) hint('Drag: resize  Double click: reset', true);
    return st.dividerHeld !== '';
}

/** Light the divider under the pointer, or being dragged. */
export function drawDividers(): void {
    if (!lit || !hasStrip()) return;
    const strip = stripRect();
    gfx.line(strip.x, strip.y, strip.x + strip.w - 1, strip.y, UI_LIGHT_GREY);
}
