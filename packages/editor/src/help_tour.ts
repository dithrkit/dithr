// ─── The help ────────────────────────────────────────────────────────────────
//
// F1, or HELP on the top bar: a tour of the parts of the tab shown, one card
// after another (editui/tour.ts draws it, help_cards.ts has the cards). ALL
// KEYS on a card shows the list of the tab's keys in its place (help.ts).
//
// Each tab keeps the card it was left at while the editor is open; a tour
// walked to its end starts again from the first.

import { st } from './state.js';
import { closeSheetView } from './sheet_strip.js';
import { CW, FOOTBG, FOOTFG, TAB_H, TAB_NAMES, textMid } from './config.js';
import { tour } from './editui/tour.js';
import { updateHelp } from './help.js';
import { tourCards } from './help_cards.js';
import { modKey } from './helpers.js';
import { drawStatus } from './hint.js';
import { fillRect, screenRect, statusEnd } from './layout.js';
import * as kit from './uikit/index.js';

/**
 * The card each tab's tour is at, by its title and its place: a part can come and go, as the
 * panel is dragged, and then the card in its place is shown.
 */
const leftAt = TAB_NAMES.map(() => ({ title: '', index: 0 }));

/** Open the help on its tour, or shut it. */
export function toggleHelp(): void {
    st.helpOverlay = !st.helpOverlay;
    st.helpKeys = false;
    // The help is of the tab's parts, which the whole sheet hides
    closeSheetView();
    // The sprite canvas hides the pointer while it is over it
    mouse.show();
}

/** Whether the help is open, and shows the tour and not the list of keys. */
export function tourOpen(): boolean {
    return st.helpOverlay && !st.helpKeys;
}

/** The keys of the help: K for its other page, and those of the list. The tour reads its own. */
export function updateHelpScreen(): void {
    if (key.btnp(key.K) && !modKey()) st.helpKeys = !st.helpKeys;
    else if (st.helpKeys) updateHelp();
}

/** Draw the tour over the tab and the panel, with the status bar saying where it is. */
export function drawTour(): void {
    const tab = st.activeTab;
    const cards = tourCards(tab);
    const same = cards.findIndex((card) => card.title === leftAt[tab].title);
    const at = same >= 0 ? same : Math.min(leftAt[tab].index, cards.length - 1);
    const end = statusEnd();
    const foot = { x: 0, y: end.y, w: end.x, h: end.h };
    const where = `HELP · ${at + 1} of ${cards.length}: ${cards[at].title}`;
    const textY = textMid(foot.y, foot.h);

    fillRect(foot, FOOTBG);
    kit.print(where, foot.x + CW, textY, kit.theme.text);
    kit.print(
        'Left and Right step through the parts · Esc closes',
        foot.x + kit.textW(where) + 3 * CW,
        textY,
        FOOTFG,
    );
    // ... with room at its end for the number of the panel
    drawStatus({ ...foot, w: foot.w - 2 * kit.size.inner });

    const screen = screenRect();
    const over = { x: screen.x, y: screen.y + TAB_H, w: screen.w, h: end.y - screen.y - TAB_H };
    const result = tour('tour', over, cards, at);
    const index = result.done ? 0 : result.index;
    leftAt[tab] = { title: cards[index].title, index };
    if (result.list) st.helpKeys = true;
    if (result.closed || result.done) st.helpOverlay = false;
}
