// ─── uikit: panes and what is laid out in them ───────────────────────────────
//
// The pane is the box that every part of a tab lies in: a title, its buttons
// at the right of the title, and the rect for what goes inside. A form row
// is a label with the rect of its control, so that the labels of a form line
// up. The empty state is the line a pane shows when it has nothing to show.

import { ButtonOpts, Icon, button, buttonW } from './button.js';
import { label } from './label.js';
import { MenuItem, menuButton } from './menu.js';
import { charW, cutText, fill, print, textW, wrapText } from './text.js';
import { size, theme } from './theme.js';

/** A button in a pane's title. Its press is `<pane id>:<id>`. */
export interface PaneButton extends ButtonOpts {
    id: string;
    /** Its text; leave it out for a button that is a picture. */
    label?: string;
}

/** What a pane takes. */
export interface PaneOpts {
    /** The buttons at the right of its title, from left to right. */
    buttons?: PaneButton[];
    /** The lines of its three-dots menu, for what is done less often. */
    menu?: MenuItem[];
}

/** What a pane gives back. */
export interface PaneResult {
    /** The rect for what goes inside. */
    body: DithrRect;
    /** The id of the title button pressed this frame, or null. */
    pressed: string | null;
    /** The line of its menu picked this frame, or null. */
    picked: number | null;
}

/** Three dots: the button of a pane's menu. */
const DOTS: Icon = [
    [1, 5, 2],
    [1, 6, 2],
    [5, 5, 2],
    [5, 6, 2],
    [9, 5, 2],
    [9, 6, 2],
];

/**
 * A pane: the `panel` colour, its title, and its buttons. The press of its
 * menu's button is `<id>:more`, and of line `n` of that menu
 * `<id>:more:menu:<n>`.
 */
export function pane(id: string, rect: DithrRect, title: string, opts: PaneOpts = {}): PaneResult {
    const top = rect.y + ((size.title - size.ctrl) >> 1);
    let right = rect.x + rect.w - 2;
    let pressed: string | null = null;
    let picked: number | null = null;

    fill(rect, theme.panel);
    if (opts.menu) {
        right -= size.ctrl;
        const more = { x: right, y: top, w: size.ctrl, h: size.ctrl };
        picked = menuButton(`${id}:more`, more, '', opts.menu, { icon: DOTS, name: 'More' }).picked;
        right -= size.gap;
    }
    for (const item of [...(opts.buttons ?? [])].reverse()) {
        const text = item.label ?? '';
        const wide = buttonW(text, item);
        right -= wide;
        const box = { x: right, y: top, w: wide, h: size.ctrl };
        if (button(`${id}:${item.id}`, box, text, item).pressed) pressed = item.id;
        right -= size.gap;
    }
    label(
        { x: rect.x + size.inner, y: rect.y, w: right - rect.x - size.inner, h: size.title },
        title,
        { kind: 'heading' },
    );
    return {
        body: {
            x: rect.x + size.inner,
            y: rect.y + size.title,
            w: rect.w - 2 * size.inner,
            h: rect.h - size.title - size.inner,
        },
        pressed,
        picked,
    };
}

/** A heading over a group of form rows. */
export function heading(rect: DithrRect, text: string): void {
    label(rect, text, { kind: 'heading' });
}

/**
 * A row of a form: draws its label at the left of `rect` and gives the rect
 * that is left for its control. Every row of a form has the same label
 * width, `size.label` unless `labelW` gives another.
 */
export function formRow(rect: DithrRect, text: string, labelW = size.label): DithrRect {
    label({ x: rect.x, y: rect.y, w: labelW - size.gap, h: rect.h }, text, { kind: 'dim' });
    return { x: rect.x + labelW, y: rect.y, w: rect.w - labelW, h: rect.h };
}

/** What an empty state takes; the options of a button are those of its button. */
export interface EmptyOpts extends ButtonOpts {
    /** A dim line or two under the first: why, or what to do here. */
    detail?: string;
    /** The label of its one button: the one that fixes it. */
    button?: string;
    /** `error` for what went wrong, `good` for nothing left to fix. */
    tone?: 'plain' | 'error' | 'good';
}

/**
 * The line a pane shows when it has nothing to show, in the middle of
 * `rect`: what is so, and at most one button. The press of its button is
 * `id`.
 */
export function emptyState(
    id: string,
    rect: DithrRect,
    text: string,
    opts: EmptyOpts = {},
): { pressed: boolean } {
    const chars = Math.max(1, Math.floor((rect.w - 2 * size.inner) / charW()));
    const detail = opts.detail ? wrapText(opts.detail, chars) : [];
    const tick = opts.tone === 'good' ? 10 : 0;
    const shown = cutText(text, chars * charW() - tick);
    const col =
        opts.tone === 'error' ? theme.error : opts.tone === 'good' ? theme.good : theme.text;
    const tall =
        size.line +
        Math.min(2, detail.length) * size.line +
        (opts.button ? size.gap + size.ctrl : 0);
    let top = rect.y + ((rect.h - tall) >> 1);
    let left = rect.x + ((rect.w - textW(shown) - tick) >> 1);
    let pressed = false;

    if (tick) {
        gfx.line(left, top + 4, left + 2, top + 6, col);
        gfx.line(left + 2, top + 6, left + 6, top + 2, col);
        left += tick;
    }
    print(shown, left, top, col);
    top += size.line;
    // Two lines of detail at most: the rest is cut
    detail.slice(0, 2).forEach((line, row) => {
        const cut =
            row === 1 && detail.length > 2 ? `${line.slice(0, chars - 1).trimEnd()}…` : line;
        print(cut, rect.x + ((rect.w - textW(cut)) >> 1), top, theme.textDim);
        top += size.line;
    });
    if (opts.button) {
        const wide = buttonW(opts.button, opts);
        const box = {
            x: rect.x + ((rect.w - wide) >> 1),
            y: top + size.gap,
            w: wide,
            h: size.ctrl,
        };
        pressed = button(id, box, opts.button, opts).pressed;
    }
    return { pressed };
}
