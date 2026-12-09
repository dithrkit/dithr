// ─── Dividers ────────────────────────────────────────────────────────────────
//
// Two dividers can be dragged: the one between the tabs and the right column,
// and the one between the game and console panels. Each keeps the panels on
// both sides at their smallest size or more (MIN_* in config.ts). A double
// click puts a divider back where it starts. Where they were left is a
// setting of the project's, kept in .dithr/editor.json.
//
// A divider takes the mouse before the tabs do, and while it is dragged the
// tabs see no mouse at all, so a drag over the sprite canvas paints nothing.

import { st } from './state.js';
import { DIVIDER_GRAB, GAME_H, SIDE_W, UI_LIGHT_GREY } from './config.js';
import { gameHeight, sideShell, sideWidth } from './layout.js';

/** Where a drag started: the divider's position then. */
let dragFrom = 0;
/** The divider the pointer is over, to draw it lit: 'side', 'game' or ''. */
let lit = '';

/** The rect of each divider that the mouse can grab. */
function grabRects(): { side: DithrRect; game: DithrRect } {
    const { head, below } = sideShell();
    const half = Math.floor(DIVIDER_GRAB / 2);
    return {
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

    st.dividerHeld = '';
    lit = side.hover ? 'side' : game.hover ? 'game' : '';
    if (side.pressed) dragFrom = sideWidth(st.sideW);
    if (game.pressed) dragFrom = gameHeight(st.gameH);
    // A double click puts it back where it starts
    if (side.held) st.sideW = side.clicks >= 2 ? SIDE_W : sideWidth(dragFrom - side.dragX);
    if (game.held) st.gameH = game.clicks >= 2 ? GAME_H : gameHeight(dragFrom + game.dragY);
    if (side.held || side.pressed) st.dividerHeld = 'side';
    else if (game.held || game.pressed) st.dividerHeld = 'game';
    if (st.dividerHeld) lit = st.dividerHeld;
    return st.dividerHeld !== '';
}

/** Light the divider under the pointer, or being dragged. */
export function drawDividers(): void {
    const { head, below } = sideShell();
    if (lit === 'side') gfx.line(head.x, 0, head.x, sys.height() - 1, UI_LIGHT_GREY);
    else if (lit === 'game')
        gfx.line(below.x, below.y, below.x + below.w - 1, below.y, UI_LIGHT_GREY);
}
