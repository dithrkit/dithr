// ─── Dividers ────────────────────────────────────────────────────────────────
//
// One divider can be dragged: the top edge of the sheet strip in the sprite
// and map tabs (sheet_strip.ts). It keeps the panels on both sides at their
// smallest size or more. A double click puts it back where it starts; the
// strip's zoom goes back with it. Where it was left is a setting of the
// project's, kept in .dithr/editor.json.
//
// The divider takes the mouse before the tabs do, and while it is dragged the
// tabs see no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { hint } from './hint.js';
import { DIVIDER_GRAB, TAB_MAP, TAB_SPRITES, UI_LIGHT_GREY } from './config.js';
import { stripHeight, stripRect } from './sheet_strip.js';

/** Where a drag started: the divider's position then. */
let dragFrom = 0;
/** The pointer is over the divider, or drags it: it is drawn lit. */
let lit = false;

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

/**
 * Drag the divider. Call each frame before the tabs take the mouse; true
 * while it is held, when nothing else should.
 */
export function updateDividers(): boolean {
    const strip = ui.press('dividerStrip', grabRect());

    if (strip.pressed) dragFrom = stripHeight();
    // A double click puts it back where it starts
    if (strip.held && strip.clicks >= 2) {
        st.stripH = 0;
        st.stripZoom = 0;
    } else if (strip.held) {
        // 0 would be the height it starts at
        st.stripH = stripHeight(Math.max(1, dragFrom - strip.dragY));
    }
    st.dividerHeld = strip.held || strip.pressed ? 'strip' : '';
    lit = strip.hover || st.dividerHeld !== '';
    if (lit) hint('Drag: resize  Double click: reset', true);
    return st.dividerHeld !== '';
}

/** Light the divider under the pointer, or being dragged. */
export function drawDividers(): void {
    if (!lit || !hasStrip()) return;
    const strip = stripRect();
    gfx.line(strip.x, strip.y, strip.x + strip.w - 1, strip.y, UI_LIGHT_GREY);
}
