// ─── The hint line ───────────────────────────────────────────────────────────
//
// The right end of a tab's status bar says what the pointer can do where it
// is: which click chooses, which key or wheel does more. A tab's update names
// the hint of the area under the pointer; the status bar shows it, unless a
// status message is up, which is news and comes first.

import { st } from './state.js';
import { CW, FOOTBG, FOOTFG, GUTFG, textMid } from './config.js';
import { inRect } from './layout.js';

/** The hint named this frame, or '' when the pointer is on nothing that has one. */
let text = '';

/** The hint is of something that lies over the tabs' areas: they do not name another. */
let kept = false;

/** The hint as the status bar last showed it. */
export function currentHint(): string {
    return text;
}

/** Forget the hint: call at the start of each frame's update. */
export function clearHint(): void {
    text = '';
    kept = false;
}

/**
 * Name the hint of what the pointer is on. The last one named in a frame is
 * shown, unless one was named with `keep`: a divider, which lies over the
 * areas on either side of it and is asked first.
 */
export function hint(what: string, keep = false): void {
    if (kept) return;
    text = what;
    kept = keep;
}

/** Name the hint of an area if the pointer is over it. Name an area inside another after it. */
export function hintOver(area: DithrRect, what: string): void {
    if (area.w > 0 && area.h > 0 && inRect(area, mouse.x(), mouse.y())) hint(what);
}

/**
 * Draw the right end of a status bar: the status message in `color`, or the
 * hint when there is none. It lies over what the bar shows at its left when
 * the two do not fit.
 */
export function drawStatus(footer: DithrRect, color = FOOTFG): void {
    const shown = st.msg || text;
    if (!shown) return;
    const width = gfx.textWidth(shown);
    const left = Math.max(footer.x, footer.x + footer.w - width - CW);
    gfx.rectfill(
        Math.max(footer.x, left - CW),
        footer.y,
        footer.x + footer.w - 1,
        footer.y + footer.h - 1,
        FOOTBG,
    );
    gfx.print(shown, left, textMid(footer.y, footer.h), st.msg ? color : GUTFG);
}
