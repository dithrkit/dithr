// ─── The code tab's left column ──────────────────────────────────────────────
//
// One column, two panes: FILES (files_pane.ts) and SEARCH (search_pane.ts),
// as tabs at its head. An arrow at the head's right folds the column away to
// a strip, and Mod+B does the same; the arrow on the strip brings it back.

import { st } from './state.js';
import { MOD_NAME } from './helpers.js';
import * as kit from './uikit/index.js';

/** What Mod+B does, for the list of keys. */
const FOLD_DOES = 'Hide FILES and SEARCH, or show them';

/** The panes of the column, as `st.sideTab` numbers them. */
export const SIDE_FILES = 0;
export const SIDE_SEARCH = 1;

/** The SEARCH pane's field for what to find: it has the keys when its tab is pressed. */
export const SEARCH_FIELD = 'search:text';

/** The arrow that folds the column away, and the one that brings it back. */
export const FOLD_ICON: kit.Icon = [
    [7, 3, 1],
    [6, 4, 2],
    [5, 5, 3],
    [4, 6, 4],
    [5, 7, 3],
    [6, 8, 2],
    [7, 9, 1],
];
export const UNFOLD_ICON: kit.Icon = [
    [4, 3, 1],
    [4, 4, 2],
    [4, 5, 3],
    [4, 6, 4],
    [4, 7, 3],
    [4, 8, 2],
    [4, 9, 1],
];

/** Show a pane of the column, folded away or not. */
export function showSide(tab: number): void {
    st.sideTab = tab;
    st.sideShut = false;
}

/** Fold the column away, or bring it back (Mod+B). The keys of a control in it are the code's. */
export function foldSide(): void {
    st.sideShut = !st.sideShut;
    if (st.sideShut) kit.setFocus(null);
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
    const box = {
        x: rect.x,
        y: rect.y + ((kit.size.title - kit.size.ctrl) >> 1),
        w: rect.w,
        h: kit.size.ctrl,
    };

    kit.fill(rect, kit.theme.panel);
    if (
        kit.button('files:pane:unfold', box, '', {
            icon: UNFOLD_ICON,
            name: 'Files and search',
            key: `${MOD_NAME}+B`,
            does: FOLD_DOES,
            disabled,
        }).pressed
    ) {
        foldSide();
    }
}
