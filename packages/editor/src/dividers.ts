// ─── The divider ─────────────────────────────────────────────────────────────
//
// The top edge of the panel (panel.ts) can be dragged, on every tab. It keeps
// what is on both sides at its smallest size or more. A double click puts it
// back where it starts. Where it was left is a setting of the project's, kept
// in .dithr/editor.json.
//
// It takes the mouse before the tabs do, and while it is dragged the tabs see
// no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { tourOpen } from './help_tour.js';
import { hint } from './hint.js';
import { DIVIDER_GRAB } from './config.js';
import { panelHeightFor, panelRect } from './layout.js';
import { questionOpen } from './settings_screen.js';
import { size } from './uikit/index.js';

/** Where a drag started: the panel's height then. */
let dragFrom = 0;
/** The pointer is over the panel's top edge, or drags it: the panel draws it lit. */
let panelLit = false;

/** The rect of the panel's top edge that the mouse can grab; empty while it cannot be dragged. */
function panelGrab(): DithrRect {
    const half = Math.floor(DIVIDER_GRAB / 2);
    // A question, the settings or the help's tour have the editor
    if (!st.panelOpen || st.settingsOpen || questionOpen() || tourOpen())
        return ui.rect(0, 0, 0, 0);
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
 * Drag the panel's top edge. Call each frame before the tabs take the mouse;
 * true while it is held, when nothing else should.
 */
export function updateDividers(): boolean {
    const panel = ui.press('dividerPanel', panelGrab());

    if (panel.pressed) dragFrom = panelHeightFor(st.panelH);
    if (panel.held && panel.clicks >= 2) {
        st.panelH = 0;
    } else if (panel.held) {
        // Up makes it taller. 0 would be the height it starts at
        st.panelH = panelHeightFor(Math.max(1, dragFrom - panel.dragY));
    }
    st.dividerHeld = panel.held || panel.pressed;
    panelLit = panel.hover || st.dividerHeld;
    if (panelLit) hint('Drag: resize  Double click: reset', true);
    return st.dividerHeld;
}
