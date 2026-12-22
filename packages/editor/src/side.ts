// ─── The code tab's left column ──────────────────────────────────────────────
//
// One column, two panes: FILES (files_pane.ts) and SEARCH (search_pane.ts),
// as tabs at its head. An arrow at the head's right folds the column away to
// a strip, and Mod+B does the same; the arrow on the strip brings it back.

import { TAB_CODE } from './config.js';
import { isShut, setShut } from './fold.js';
import { FOLD_ICON, drawFolded } from './fold_pane.js';
import { MOD_NAME } from './helpers.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** What Mod+B does, for the list of keys. */
const FOLD_DOES = 'Hide FILES and SEARCH, or show them';

/** The panes of the column, as `st.sideTab` numbers them. */
export const SIDE_FILES = 0;
export const SIDE_SEARCH = 1;

/** The SEARCH pane's field for what to find: it has the keys when its tab is pressed. */
export const SEARCH_FIELD = 'search:text';

/** Show a pane of the column, folded away or not. */
export function showSide(tab: number): void {
    st.sideTab = tab;
    setShut(TAB_CODE, 'left', false);
}

/** Fold the column away, or bring it back (Mod+B). The keys of a control in it are the code's. */
export function foldSide(): void {
    setShut(TAB_CODE, 'left', !isShut(TAB_CODE, 'left'));
}

/**
 * Draw the column's head in `rect`: the two tabs, the menu of the pane
 * shown if it has one, and the fold arrow. Gives the rect for the pane's
 * own things and the menu line picked; `left` says that a press showed the
 * other pane or folded the column, and the pane has nothing more to draw.
 */
export function sideHead(
    rect: DithrRect,
    disabled: boolean,
    menu?: kit.MenuItem[],
): { body: DithrRect; picked: number | null; left: boolean } {
    const head = kit.pane('files:pane', rect, '', {
        tabs: ['FILES', 'SEARCH'],
        tab: st.sideTab,
        menu,
        disabled,
        after: [
            {
                id: 'fold',
                icon: FOLD_ICON,
                name: 'Hide',
                key: `${MOD_NAME}+B`,
                does: FOLD_DOES,
                disabled,
            },
        ],
    });
    let left = false;

    if (!disabled && head.tabPressed !== null) {
        left = head.tab !== st.sideTab;
        st.sideTab = head.tab;
        // A press on SEARCH is a wish to type what to find, shown before or not
        if (head.tab === SIDE_SEARCH) kit.setFocus(SEARCH_FIELD, true);
        else if (left) kit.setFocus(null);
    }
    if (head.pressed === 'fold') {
        foldSide();
        left = true;
    }
    return { body: head.body, picked: head.picked, left };
}

/** Draw the strip the column is when folded away, in `rect`. */
export function drawSideShut(rect: DithrRect, disabled: boolean): void {
    drawFolded(
        rect,
        { tab: TAB_CODE, side: 'left' },
        { name: 'Files and search', key: `${MOD_NAME}+B`, does: FOLD_DOES, disabled },
    );
}
