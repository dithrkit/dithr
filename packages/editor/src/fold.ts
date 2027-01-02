// ─── Panes that fold away ────────────────────────────────────────────────────
//
// Most tabs have a column of panes at each side of what is worked on. On a
// wide screen some of them fold away to a strip, and which are folded is kept
// with the editor's settings. Under NARROW_W there is room for one column: one
// side of each tab is folded by itself, and opening it folds the other. That
// is not kept, so a wide screen has its columns back as they were left.
//
// This is which columns are folded; fold_pane.ts draws the arrows that fold
// them and the strips they leave.

import {
    TAB_CODE,
    TAB_FONT,
    TAB_MAP,
    TAB_MUSIC,
    TAB_SCENE,
    TAB_SFX,
    TAB_SPRITES,
} from './config.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The side of a tab that a column is at. */
export type Side = 'left' | 'right';

/** A screen narrower than this has room for one side column. */
export const NARROW_W = 800;

/** The columns that fold on a wide screen too, and the setting that keeps it. */
type Kept = 'sideShut' | 'apiShut' | 'mapSideShut' | 'sceneSideShut' | 'musSongShut';
const KEPT: Record<number, Partial<Record<Side, Kept>>> = {
    [TAB_CODE]: { left: 'sideShut', right: 'apiShut' },
    [TAB_MAP]: { left: 'mapSideShut' },
    [TAB_SCENE]: { left: 'sceneSideShut' },
    [TAB_MUSIC]: { left: 'musSongShut' },
};

/** The column each tab has open on a narrow screen until another is opened: the one used the most. */
const FIRST: Record<number, Side> = {
    [TAB_CODE]: 'left',
    [TAB_FONT]: 'right',
    [TAB_SPRITES]: 'left',
    [TAB_MAP]: 'right',
    [TAB_SCENE]: 'right',
    [TAB_SFX]: 'right',
    [TAB_MUSIC]: 'right',
};

/** The column opened on each tab while the screen was narrow, or 'none' once it was folded. */
const opened: Partial<Record<number, Side | 'none'>> = {};

/** Whether the screen was narrow in the last frame. */
let wasNarrow = false;

/** A fold or an unfolding that was asked for while the tab was drawn. */
let asked: { tab: number; side: Side; shut: boolean } | null = null;

/** Whether the screen has room for only one side column. */
export function isNarrow(): boolean {
    return sys.width() < NARROW_W;
}

/** Whether a column is folded by the setting that keeps it. */
function keptShut(tab: number, side: Side): boolean {
    const name = KEPT[tab]?.[side];
    return name !== undefined && st[name];
}

/** The column a tab has open on a narrow screen. */
function openSide(tab: number): Side | 'none' {
    const side = opened[tab];
    if (side !== undefined) return side;
    // One that was folded by hand stays so
    const first = FIRST[tab];
    const other = first === 'left' ? 'right' : 'left';
    if (!keptShut(tab, first)) return first;
    return keptShut(tab, other) ? 'none' : other;
}

/** Whether a column can be folded on this screen. */
export function canFold(tab: number, side: Side): boolean {
    return isNarrow() || KEPT[tab]?.[side] !== undefined;
}

/** Whether a column is folded away. */
export function isShut(tab: number, side: Side): boolean {
    return isNarrow() ? openSide(tab) !== side : keptShut(tab, side);
}

/** Fold a column away, or open it. On a narrow screen the one it opens in place of folds. */
export function setShut(tab: number, side: Side, shut: boolean): void {
    if (shut === isShut(tab, side)) return;
    if (isNarrow()) {
        opened[tab] = shut ? 'none' : side;
    } else {
        const name = KEPT[tab]?.[side];
        if (name === undefined) return;
        st[name] = shut;
    }
    // A control in a column that is folded now cannot keep the keys
    if (shut || isNarrow()) kit.setFocus(null);
}

/** Fold a column, or open it, once the tab is drawn: its layout holds until then. */
export function askShut(tab: number, side: Side, shut: boolean): void {
    asked = { tab, side, shut };
}

/** Do what was asked for, and take the keys from a column that a new width folds. Call it first in a frame. */
export function updateFolds(): void {
    if (asked) setShut(asked.tab, asked.side, asked.shut);
    asked = null;
    // A pop-up over the tab keeps the keys
    if (isNarrow() !== wasNarrow && !kit.overlayOpen()) kit.setFocus(null);
    wasNarrow = isNarrow();
}

/** The columns that were folded the last time justOpened() was asked about them. */
const seenShut: Record<string, boolean> = {};

/** Whether a column has opened since this was last asked: it did not follow what was chosen while it was folded. */
export function justOpened(tab: number, side: Side): boolean {
    const id = `${tab}:${side}`;
    const was = seenShut[id];

    seenShut[id] = isShut(tab, side);
    return was && !seenShut[id];
}

/** Which columns of a tab are folded, for the key its layout is cached under. */
export function foldKey(tab: number): string {
    return `${isShut(tab, 'left')}:${isShut(tab, 'right')}`;
}
