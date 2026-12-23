// ─── Panes of a tab ──────────────────────────────────────────────────────────
//
// What the tabs laid out in panes share: the gap between two, a pane as a
// node of a layout, and where things go in its title and in its rows.

import { SIDE_SHUT_W } from './config.js';
import { isShut } from './fold.js';
import type { Side } from './fold.js';
import * as kit from '../../sdk/uikit/index.js';

/** Between two panes, and around them all. */
export const GAP = 4;

/** A pane as a node: its title, then what is inside it, within its margins. */
export function paneNode(id: string, inside: DithrUiNode[], rest: DithrUiNode): DithrUiNode {
    return {
        id,
        dir: 'col',
        pad: [kit.size.title, kit.size.inner, kit.size.inner, kit.size.inner],
        children: inside,
        ...rest,
    };
}

/**
 * A column of panes at a side of a tab: `column`, or the strip that it is
 * when folded away, `leftShut` or `rightShut`. The panes of one that is
 * folded have no size, as the strip of one that is open has none. The column
 * is `leftCol` or `rightCol`, or has the name of the one pane it is.
 */
export function sideNodes(tab: number, side: Side, column: DithrUiNode): DithrUiNode[] {
    const shut = isShut(tab, side);
    return [
        { id: `${side}Shut`, w: SIDE_SHUT_W, hidden: !shut },
        { id: `${side}Col`, ...column, hidden: shut },
    ];
}

/** A row of controls in a pane, as tall as a control. */
export function paneRow(body: DithrRect, top: number): DithrRect {
    return { x: body.x, y: top, w: body.w, h: kit.size.ctrl };
}

/** Where something as wide as `wide` goes at the right of a pane's title, left of `after` pixels. */
export function titleRight(pane: DithrRect, wide: number, after = 0): DithrRect {
    return {
        x: pane.x + pane.w - 2 - after - wide,
        y: pane.y + ((kit.size.title - kit.size.ctrl) >> 1),
        w: wide,
        h: kit.size.ctrl,
    };
}
