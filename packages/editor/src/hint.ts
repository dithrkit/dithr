// ─── The hint line ───────────────────────────────────────────────────────────
//
// The right end of a tab's status bar says what the pointer can do where it
// is: which click chooses, which key or wheel does more. A tab's update names
// the hint of the area under the pointer; the status bar shows it, unless a
// status message is up, which is news and comes first. A file that could not be
// saved is said there too, with TRY AGAIN, for as long as that is so.

import { st } from './state.js';
import { CW, FOOTBG, FOOTFG, GUTFG, textMid } from './config.js';
import { inRect } from './layout.js';
import { askAgain, failedText } from './save_fail.js';
import { questionOpen } from './settings_screen.js';
import * as kit from './uikit/index.js';

/** The hint named this frame, or '' when the pointer is on nothing that has one. */
let hintText = '';

/** The fewest characters of what the buttons do that are shown. */
const MIN_BUTTONS = 12;

/** The hint is of something that lies over the tabs' areas: they do not name another. */
let kept = false;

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

/**
 * Draw the right end of a status bar: the status message in `color`, or the
 * hint when there is none. It lies over what the bar shows at its left when
 * the two do not fit.
 */
export function drawStatus(footer: DithrRect, color = FOOTFG): void {
    if (!st.msg && failedText()) {
        drawFailed(footer);
        return;
    }
    const shown = st.msg || hintText;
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

/**
 * Draw a tab's status bar: `text`, what the two mouse buttons do after it,
 * dim, and the status message or the hint at the right end. What the buttons
 * do is cut where that end begins.
 */
export function drawFooterText(footer: DithrRect, text: string, buttons: string): void {
    const textY = textMid(footer.y, footer.h);
    const left = footer.x + kit.textW(text) + 3 * CW;
    const retry = !st.msg && failedText() ? kit.buttonW('TRY AGAIN') + 2 * CW : 0;
    const shown = st.msg || failedText() || hintText;
    const end = footer.x + footer.w - (shown ? kit.textW(shown) + 2 * CW + retry : 0);

    kit.fill(footer, FOOTBG);
    kit.print(text, footer.x + CW, textY, kit.theme.text);
    // A word or two of it says nothing
    if (end - left >= Math.min(kit.textW(buttons), MIN_BUTTONS * CW)) {
        kit.print(kit.cutText(buttons, end - left), left, textY, FOOTFG);
    }
    drawStatus(footer);
}

/** Draw what could not be saved, and why, with TRY AGAIN after it. */
function drawFailed(footer: DithrRect): void {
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
}
