// ─── uikit: the scroll area ──────────────────────────────────────────────────
//
// Anything taller than its room: what does not fit is cut, the wheel moves
// it, and a bar at its right shows where you are and can be dragged. The kit
// keeps how far each area has been scrolled, by its id. Built on the
// engine's ui.scroll.

import { blocked, clipPop, clipPush, inArea, visible } from './core.js';
import { fill } from './text.js';
import { size, theme } from './theme.js';

/** How far each scroll area has been scrolled, in pixels. */
const places = new Map<string, number>();

/** How far a scroll area, or a list, has been scrolled. */
export function scrollPos(id: string): number {
    return places.get(id) ?? 0;
}

/** Scroll an area, or a list, to a place. It is kept within what the area holds. */
export function scrollTo(id: string, pos: number): void {
    places.set(id, Math.max(0, Math.floor(pos)));
}

/** Where the thumb of a bar is, for a bar that is only drawn. */
function thumbOf(
    bar: DithrRect,
    shows: number,
    content: number,
    pos: number,
    most: number,
): DithrRect {
    const tall = Math.max(8, Math.floor((bar.h * shows) / content));
    return { x: bar.x, y: bar.y + Math.round(((bar.h - tall) * pos) / most), w: bar.w, h: tall };
}

/**
 * The wheel and the bar of an area: `view` is what shows of `content`
 * pixels, `bar` where the bar is drawn. Gives the place it is scrolled to,
 * and keeps it.
 */
export function scrollBar(
    id: string,
    view: DithrRect,
    bar: DithrRect,
    content: number,
    step: number,
): number {
    const most = Math.max(0, content - view.h);
    let pos = Math.min(scrollPos(id), most);

    if (most > 0) {
        let thumb: DithrRect;
        if (blocked()) {
            // Under a pop-up it only shows where it is
            thumb = thumbOf(bar, view.h, content, pos, most);
        } else {
            // A bar that an area around this one cuts takes no press: the engine
            // would give it one where it does not show
            const seen = visible(bar);
            const whole = seen.w === bar.w && seen.h === bar.h;
            const opts: DithrUiScrollOpts = { size: view.h, content, step, minThumb: 8 };
            if (whole) opts.bar = bar;
            const res = ui.scroll(id, visible(view), pos, opts);
            pos = res.pos;
            thumb = res.thumb ?? thumbOf(bar, view.h, content, pos, most);
        }
        fill(bar, theme.raised);
        fill(thumb, theme.held === theme.raised ? theme.textDim : theme.held);
    }
    places.set(id, pos);
    return pos;
}

/**
 * A scroll area. `draw` is given the rect of everything it holds,
 * `contentH` tall, moved up by how far the area is scrolled: draw from its
 * top-left corner. What it asks the wheel for itself, as a list in it does,
 * it gets before the area.
 */
export function scrollArea(
    id: string,
    rect: DithrRect,
    contentH: number,
    draw: (inner: DithrRect) => void,
): { pos: number } {
    const barW = contentH > rect.h ? size.bar : 0;
    const view = { x: rect.x, y: rect.y, w: rect.w - barW, h: rect.h };
    const bar = { x: view.x + view.w, y: rect.y, w: barW, h: rect.h };
    const pos = Math.min(scrollPos(id), Math.max(0, contentH - rect.h));

    // A control that the focus goes to is brought into view
    const was = inArea({
        id,
        show: (part) => {
            const below = part.y + part.h - view.y - view.h;
            let by = 0;
            if (part.y < view.y || part.h > view.h) by = part.y - view.y;
            else if (below > 0) by = below;
            if (by !== 0) scrollTo(id, pos + by);
            // An area around this one brings it into its own view
            was?.show({ ...part, y: part.y - by });
        },
    });
    clipPush(view);
    draw({ x: view.x, y: view.y - pos, w: view.w, h: contentH });
    clipPop();
    inArea(was);
    return { pos: scrollBar(id, view, bar, contentH, 3 * size.line) };
}
