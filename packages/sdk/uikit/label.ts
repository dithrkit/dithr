// ─── uikit: the label ────────────────────────────────────────────────────────
//
// A line of text. It draws only. Text that does not fit its rect is cut with
// `…`, and the whole text is then its tip.

import { tipOver } from './core.js';
import { cutText, ink, print, textMid, textW } from './text.js';
import { caps, theme } from './theme.js';

/** What a label takes. */
export interface LabelOpts {
    /**
     * `dim` names the control beside it; `heading` stands over a group;
     * `error` and `warning` are messages; `link` is underlined, for text
     * that a press goes somewhere from.
     */
    kind?: 'plain' | 'dim' | 'heading' | 'error' | 'warning' | 'link';
    /** Where the text lies in its rect. Default `left`. */
    align?: 'left' | 'center' | 'right';
    /** Cut text that does not fit. Default true; false lets it run past the rect. */
    cut?: boolean;
    /** A colour in place of its kind's: a link in the colour of the message it is part of. */
    col?: number;
}

/** The colour of each kind of label. */
function labelColor(kind: LabelOpts['kind']): number {
    if (kind === 'dim') return theme.textDim;
    if (kind === 'heading') return theme.textDim;
    if (kind === 'error') return theme.error;
    if (kind === 'warning') return theme.warning;
    return theme.text;
}

/** Draw a label in a rect, its capitals centred in the rect's height. */
export function label(rect: DithrRect, text: string, opts: LabelOpts = {}): void {
    const shown = opts.cut === false ? text : cutText(text, rect.w);
    const spare = rect.w - textW(shown);
    const left =
        rect.x + (opts.align === 'right' ? spare : opts.align === 'center' ? spare >> 1 : 0);
    const top = textMid(rect.y, rect.h);
    const col = opts.col ?? labelColor(opts.kind);

    if (!shown) return;
    print(shown, left, top, col);
    if (opts.kind === 'link') {
        const sits = caps();
        const under = top + sits.top + sits.h + 1;
        gfx.line(left, under, left + textW(shown) - 2, under, ink(col));
    }
    if (shown !== text) tipOver(rect, text);
}
