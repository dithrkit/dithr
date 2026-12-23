// ─── The status bar ──────────────────────────────────────────────────────────
//
// A tab's status bar has three places, the same on every tab. At its left,
// bright: where you are. After it, dim: what the pointer can do where it is,
// which a tab's update names as a hint, or the tab's keys when the pointer is on
// nothing with one. A status message stands there in its place while it is up,
// an error in red after the error mark. At its right: a file that could not be
// saved, with TRY AGAIN, for as long as that is so; the counts and PANEL after
// it belong to `panel.ts`.
//
// A hint is a few items, two spaces between them: `Click: choose  Tab: whole
// sheet`. The bar shows as many whole items as fit, with dots between.

import { st } from './state.js';
import { CW, FOOTBG, FOOTFG, textMid } from './config.js';
import { inRect } from './layout.js';
import { askAgain, failedText } from './save_fail.js';
import { questionOpen } from './settings_screen.js';
import * as kit from '../../sdk/uikit/index.js';

/** The hint named this frame, or '' when the pointer is on nothing that has one. */
let hintText = '';

/** The hint is of something that lies over the tabs' areas: they do not name another. */
let kept = false;

/** Between an error's mark and its text. */
const MARK_GAP = 4;

/** The hint as the status bar last showed it. */
export function currentHint(): string {
    return hintText;
}

/** Forget the hint: call at the start of each frame's update. */
export function clearHint(): void {
    hintText = '';
    kept = false;
}

/**
 * Name the hint of what the pointer is on. The last one named in a frame is
 * shown, unless one was named with `keep`: a divider, which lies over the
 * areas on either side of it and is asked first.
 */
export function hint(what: string, keep = false): void {
    if (kept) return;
    hintText = what;
    kept = keep;
}

/** Name the hint of an area if the pointer is over it. Name an area inside another after it. */
export function hintOver(area: DithrRect, what: string): void {
    if (area.w > 0 && area.h > 0 && inRect(area, mouse.x(), mouse.y())) hint(what);
}

/** What the status bar showed last: where you are, from `x`, and what came after it. */
const shown = { where: '', x: 0, middle: '' };

/** What the status bar showed last, for the tests: `middle` is `idle` when the tab drew it. */
export function shownFooter(): { where: string; x: number; middle: string } {
    return { ...shown };
}

/** The items of a hint: `Click: choose`, `Tab: whole sheet`. */
export function hintItems(text: string): string[] {
    return text.split(/\s{2,}/).filter((item) => item !== '');
}

/** As many whole items as fit in `width` pixels, with dots between: never part of one. */
export function fitItems(items: readonly string[], width: number): string {
    let line = '';
    for (const item of items) {
        const next = line ? `${line} · ${item}` : item;
        if (kit.textW(next) > width) break;
        line = next;
    }
    return line;
}

/** What a tab's status bar shows besides where you are. */
export interface FooterOpts {
    /** The color of where you are. */
    col?: number;
    /** A hint said while the pointer is on nothing with one: the keys of the tab. */
    idle?: string;
    /** Draws the middle, given its box, while the pointer is on nothing with a hint. */
    drawIdle?: (box: DithrRect) => void;
}

/**
 * Draw a tab's status bar: `text`, where you are, then the status message, the
 * hint of what the pointer is on, or the tab's own line, and at the right end
 * what could not be saved.
 */
export function drawFooterText(footer: DithrRect, text: string, opts: FooterOpts = {}): void {
    const textY = textMid(footer.y, footer.h);
    const where = kit.cutText(text, footer.w - 2 * CW);

    kit.fill(footer, FOOTBG);
    kit.print(where, footer.x + CW, textY, opts.col ?? kit.theme.text);
    const end = !st.msg && failedText() ? drawFailed(footer) - CW : footer.x + footer.w - CW;
    const left = footer.x + (where ? kit.textW(where) + 3 * CW : CW);
    const box = { x: left, y: footer.y, w: Math.max(0, end - left), h: footer.h };
    let middle: string;

    if (st.msg && st.msgError) {
        // An error, in red after its mark
        const markY = footer.y + ((footer.h - kit.MARK_W) >> 1);
        const textX = left + kit.MARK_W + MARK_GAP;
        middle = kit.cutText(st.msg, box.w - kit.MARK_W - MARK_GAP);
        kit.drawRuns(kit.ERROR_MARK, left, markY, kit.theme.error);
        kit.print(middle, textX, textY, kit.theme.error);
    } else if (st.msg) {
        middle = kit.cutText(st.msg, box.w);
        kit.print(middle, left, textY, kit.theme.text);
    } else if (hintText || !opts.drawIdle) {
        middle = fitItems(hintItems(hintText || (opts.idle ?? '')), box.w);
        kit.print(middle, left, textY, FOOTFG);
    } else {
        opts.drawIdle(box);
        middle = 'idle';
    }
    shown.where = where;
    shown.x = footer.x + CW;
    shown.middle = middle;
}

/** Draw what could not be saved, and why, with TRY AGAIN after it; returns where it starts. */
function drawFailed(footer: DithrRect): number {
    const wide = kit.buttonW('TRY AGAIN');
    const text = kit.cutText(failedText(), footer.w - wide - 4 * CW);
    const box = {
        x: footer.x + footer.w - wide - CW,
        y: footer.y + ((footer.h - kit.size.ctrl) >> 1),
        w: wide,
        h: kit.size.ctrl,
    };
    const left = box.x - kit.textW(text) - CW;

    kit.fill(
        { x: left - CW, y: footer.y, w: footer.x + footer.w - left + CW, h: footer.h },
        FOOTBG,
    );
    kit.print(text, left, textMid(footer.y, footer.h), kit.theme.error);
    const again = kit.button('saveAgain', box, 'TRY AGAIN', {
        tip: 'Save it again',
        disabled: questionOpen(),
    });
    if (again.pressed) askAgain();
    return left - CW;
}
