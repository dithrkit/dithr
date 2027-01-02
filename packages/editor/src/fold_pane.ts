// ─── The arrows and strips of columns that fold ──────────────────────────────
//
// The upper pane of a column that can fold has an arrow at the right of its
// title, and a column folded away is a strip with an arrow that opens it.
// Which are folded is in fold.ts.

import {
    SIDE_SHUT_W,
    TAB_FONT,
    TAB_MAP,
    TAB_MUSIC,
    TAB_SCENE,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import { askShut, canFold, isShut } from './fold.js';
import type { Side } from './fold.js';
import * as kit from '../../sdk/uikit/index.js';

/** The arrow that folds a column at the left away, or opens one at the right; and the other. */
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

/** What the arrows say they open. The code tab's columns have their own. */
const NAMES: Record<number, Record<Side, string>> = {
    [TAB_FONT]: { left: 'Fonts', right: 'Letters' },
    [TAB_SPRITES]: { left: 'Palette', right: 'Sheet and sprite' },
    [TAB_MAP]: { left: 'Maps and layers', right: 'Sheet and tile' },
    [TAB_SCENE]: { left: 'Scenes and parts', right: 'Sheet and block' },
    [TAB_SFX]: { left: 'Sounds and keys', right: 'Brush and sound' },
    [TAB_MUSIC]: { left: 'Song', right: 'Sounds and pattern' },
};

/** A column of a tab, for what is drawn of it. */
export interface Column {
    tab: number;
    side: Side;
}

/** The width the arrow takes from the right of a title, on a screen where the column folds. */
export function foldW({ tab, side }: Column): number {
    return canFold(tab, side) ? kit.size.ctrl + kit.size.gap : 0;
}

/**
 * A pane at the head of a column: kit.pane, with the arrow that folds the
 * column away when it can be folded. Its press is `<id>:fold`.
 */
export function columnPane(
    id: string,
    rect: DithrRect,
    title: string,
    column: Column,
    opts: kit.PaneOpts = {},
): kit.PaneResult {
    const { tab, side } = column;
    if (!canFold(tab, side)) return kit.pane(id, rect, title, opts);
    const pane = kit.pane(id, rect, title, {
        ...opts,
        after: [
            {
                id: 'fold',
                icon: side === 'left' ? FOLD_ICON : UNFOLD_ICON,
                name: `Hide ${NAMES[tab][side].toLowerCase()}`,
                disabled: opts.disabled,
            },
        ],
    });
    if (pane.pressed === 'fold') askShut(tab, side, true);
    return pane;
}

/** What the arrow of a strip says, in place of the column's name, and its key. */
export interface StripOpts {
    name?: string;
    key?: string;
    does?: string;
    disabled: boolean;
}

/**
 * Draw the strip a column is when folded away, in `rect`; nothing for one
 * that is open. The press of its arrow is `unfold:left` or `unfold:right`.
 */
export function drawFolded(rect: DithrRect, { tab, side }: Column, opts: StripOpts): void {
    if (!isShut(tab, side)) return;
    const box = {
        x: rect.x,
        y: rect.y + ((kit.size.title - kit.size.ctrl) >> 1),
        w: SIDE_SHUT_W,
        h: kit.size.ctrl,
    };

    kit.fill(rect, kit.theme.panel);
    const arrow = kit.button(`unfold:${side}`, box, '', {
        icon: side === 'left' ? UNFOLD_ICON : FOLD_ICON,
        name: NAMES[tab]?.[side],
        ...opts,
    });
    if (arrow.pressed) askShut(tab, side, false);
}
