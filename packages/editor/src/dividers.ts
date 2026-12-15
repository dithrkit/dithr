// ─── Dividers ────────────────────────────────────────────────────────────────
//
// Three dividers can be dragged: the one between the tabs and the right column,
// the one between the game and console panels, and the top edge of the sheet
// strip in the sprite and map tabs (sheet_strip.ts). Each keeps the panels on
// both sides at their smallest size or more (MIN_* in config.ts). A double
// click puts a divider back where it starts; the strip's zoom goes back with
// it. Where they were left is a setting of the project's, kept in
// .dithr/editor.json.
//
// A divider takes the mouse before the tabs do, and while it is dragged the
// tabs see no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { hint } from './hint.js';
import { DIVIDER_GRAB, GAME_H, SIDE_W, TAB_MAP, TAB_SPRITES, UI_LIGHT_GREY } from './config.js';
import { gameHeight, sideShell, sideWidth } from './layout.js';
import { stripHeight, stripRect } from './sheet_strip.js';

/** Where a drag started: the divider's position then. */
let dragFrom = 0;
/** The divider the pointer is over, to draw it lit: 'side', 'game', 'strip' or ''. */
let lit = '';

/** Does the tab that shows have the sheet strip? */
function hasStrip(): boolean {
    const tab = st.activeTab === TAB_SPRITES || st.activeTab === TAB_MAP;
    // The sheet view is the strip alone: there is nothing to divide it from
    return tab && !st.settingsOpen && !st.sheetView;
}

/** The rect of each divider that the mouse can grab; the strip's is empty where it does not show. */
function grabRects(): { side: DithrRect; game: DithrRect; strip: DithrRect } {
    const { head, below } = sideShell();
    const half = Math.floor(DIVIDER_GRAB / 2);
    const strip = stripRect();
    return {
        strip: hasStrip()
            ? ui.rect(strip.x, strip.y - half, strip.w, DIVIDER_GRAB)
            : ui.rect(0, 0, 0, 0),
        // Inside the right column, clear of the code tab's scrollbar on its left
        side: ui.rect(head.x, 0, DIVIDER_GRAB, sys.height()),
        game: ui.rect(below.x + DIVIDER_GRAB, below.y - half, below.w - DIVIDER_GRAB, DIVIDER_GRAB),
    };
}

/**
 * Drag the dividers. Call each frame before the tabs take the mouse; true
 * while a divider is held, when nothing else should.
 */
export function updateDividers(): boolean {
    const rects = grabRects();
    const side = ui.press('dividerSide', rects.side);
    const game = ui.press('dividerGame', rects.game);
    const strip = ui.press('dividerStrip', rects.strip);

    st.dividerHeld = '';
    lit = side.hover ? 'side' : game.hover ? 'game' : strip.hover ? 'strip' : '';
    if (side.pressed) dragFrom = sideWidth(st.sideW);
    if (game.pressed) dragFrom = gameHeight(st.gameH);
    if (strip.pressed) dragFrom = stripHeight();
    // A double click puts it back where it starts
    if (side.held) st.sideW = side.clicks >= 2 ? SIDE_W : sideWidth(dragFrom - side.dragX);
    if (game.held) st.gameH = game.clicks >= 2 ? GAME_H : gameHeight(dragFrom + game.dragY);
    if (strip.held && strip.clicks >= 2) {
        st.stripH = 0;
        st.stripZoom = 0;
    } else if (strip.held) {
        // 0 would be the height it starts at
        st.stripH = stripHeight(Math.max(1, dragFrom - strip.dragY));
    }
    if (side.held || side.pressed) st.dividerHeld = 'side';
    else if (game.held || game.pressed) st.dividerHeld = 'game';
    else if (strip.held || strip.pressed) st.dividerHeld = 'strip';
    if (st.dividerHeld) lit = st.dividerHeld;
    if (lit) hint('Drag: resize  Double click: reset', true);
    return st.dividerHeld !== '';
}

/** Light the divider under the pointer, or being dragged. */
export function drawDividers(): void {
    const { head, below } = sideShell();
    if (lit === 'side') gfx.line(head.x, 0, head.x, sys.height() - 1, UI_LIGHT_GREY);
    else if (lit === 'game')
        gfx.line(below.x, below.y, below.x + below.w - 1, below.y, UI_LIGHT_GREY);
    else if (lit === 'strip' && hasStrip()) {
        const strip = stripRect();
        gfx.line(strip.x, strip.y, strip.x + strip.w - 1, strip.y, UI_LIGHT_GREY);
    }
}
