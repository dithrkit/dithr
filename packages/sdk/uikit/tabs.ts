// ─── uikit: tabs ─────────────────────────────────────────────────────────────
//
// A row of labels with one chosen: the editor's tabs, the pages of a pane or
// of the panel, the files that are open. A tab can carry a dot for "not
// saved", a small picture for a state, counts of errors and warnings, and a
// cross that closes it.

import type { Changed, Icon } from './button.js';
import { type ControlOpts, control, asParts, ringAround, stop } from './core.js';
import { drawRuns, fill, print, textMid, textW } from './text.js';
import { size, theme } from './theme.js';

/** A tab. */
export interface Tab {
    label: string;
    /** It holds something not saved: a dot after its label. */
    dot?: boolean;
    /** A picture after its label, such as the game's state, and what its colour says. */
    mark?: Icon;
    markKind?: 'good' | 'error' | 'warning';
    /** Counts after its label; one that is 0 is not shown. */
    counts?: { errors?: number; warnings?: number };
    /** It has a cross that closes it. */
    closes?: boolean;
    /** Its tip and its key, in place of those given for all the tabs. */
    tip?: string;
    key?: string;
    /** It is set apart from the tab before it, by a gap with a line in it. */
    apart?: boolean;
}

/** What tabs take. */
export interface TabsOpts extends ControlOpts {
    /** They stand on a bar: one not chosen has no fill of its own. */
    bar?: boolean;
    /** The chosen one has a line along its top, where a row of buttons stands on the same bar. */
    line?: boolean;
}

/** What tabs give back. */
export interface TabsResult extends Changed<number> {
    /** The tab whose cross was pressed, or null. */
    closed: number | null;
}

/** Between a tab's edge and its label. */
const PAD = 6;

/** The mark of an error and of a warning, each MARK_W pixels square. */
export const ERROR_MARK = [
    [1, 0, 3],
    [0, 1, 5],
    [0, 2, 5],
    [0, 3, 5],
    [1, 4, 3],
];
export const WARNING_MARK = [
    [2, 0, 1],
    [2, 1, 1],
    [1, 2, 3],
    [1, 3, 3],
    [0, 4, 5],
];
/** The cross that closes a tab. */
const CROSS = [
    [0, 0, 1],
    [4, 0, 1],
    [1, 1, 1],
    [3, 1, 1],
    [2, 2, 1],
    [1, 3, 1],
    [3, 3, 1],
    [0, 4, 1],
    [4, 4, 1],
];

/** How wide a mark of 5 pixels is, and the cross with the room around it. */
export const MARK_W = 5;
const CLOSE_W = 11;

/** The gap before a tab that is set apart, and the height of the line along the top of the chosen one. */
const APART_W = 13;
const LINE_H = 2;

/** A tab given as its label alone, as a tab. */
function asTab(item: Tab | string): Tab {
    return typeof item === 'string' ? { label: item } : item;
}

/** The width of a count with its mark, or 0 for a count of none. */
function countW(count: number | undefined): number {
    return count ? size.gap + MARK_W + 2 + textW(String(count)) : 0;
}

/** The width a tab needs. */
export function tabW(item: Tab | string): number {
    const tab = asTab(item);
    return (
        2 * PAD +
        textW(tab.label) +
        (tab.dot ? size.gap + 3 : 0) +
        (tab.mark ? size.gap + size.icon : 0) +
        countW(tab.counts?.errors) +
        countW(tab.counts?.warnings) +
        (tab.closes ? CLOSE_W - 2 : 0)
    );
}

/** The gap before a tab: none, but for one that is set apart. */
export function tabGap(item: Tab | string): number {
    return asTab(item).apart ? APART_W : 0;
}

/** The width a row of tabs needs. */
export function tabsW(items: (Tab | string)[]): number {
    return items.reduce((sum, item) => sum + tabGap(item) + tabW(item), 0);
}

/**
 * A row of tabs with tab `index` chosen. The press of tab `n` is `<id>:<n>`
 * and of its cross `<id>:<n>:close`. The tabs start at the rect's left edge,
 * each as wide as it needs, and one that is set apart has its gap before it.
 */
export function tabs(
    id: string,
    rect: DithrRect,
    items: (Tab | string)[],
    index: number,
    opts: TabsOpts = {},
): TabsResult {
    const midY = textMid(rect.y, rect.h);
    const markY = rect.y + Math.floor((rect.h - MARK_W) / 2);
    let value = index;
    let closed: number | null = null;
    let left = rect.x;
    const whole = { x: rect.x, y: rect.y, w: tabsW(items), h: rect.h };
    const turn = stop(id, whole, opts);
    if (turn !== null && turn.dx !== 0) {
        value = Math.max(0, Math.min(items.length - 1, index + turn.dx));
        turn.dx = 0;
    }
    const was = asParts(true);

    items.forEach((item, at) => {
        const tab = asTab(item);
        if (tab.apart) {
            const mid = left + (APART_W >> 1);
            fill({ x: mid, y: rect.y + 4, w: 1, h: rect.h - 8 }, theme.textOff);
            left += APART_W;
        }
        const box = { x: left, y: rect.y, w: tabW(tab), h: rect.h };
        const tabOpts = { ...opts, tip: tab.tip ?? opts.tip, key: tab.key ?? opts.key };
        let cross: DithrUiPress | null = null;
        let pen = left + PAD;

        // The cross is asked about first: it lies on its tab
        if (tab.closes) {
            const hit = { x: box.x + box.w - CLOSE_W - 1, y: rect.y, w: CLOSE_W, h: rect.h };
            cross = control(`${id}:${at}:close`, hit, { ...opts, name: `Close ${tab.label}` });
            if (cross.pressed) closed = at;
        }
        const res = control(`${id}:${at}`, box, { ...tabOpts, name: opts.name ?? tab.label });
        const lit = (res.hover || res.held) && !opts.disabled;
        const on = at === index;
        if (res.pressed) value = at;

        if (on || lit || !opts.bar) fill(box, on ? theme.back : lit ? theme.over : theme.raised);
        if (on && opts.line) fill({ ...box, h: LINE_H }, theme.focus);
        print(
            tab.label,
            pen,
            midY,
            opts.disabled ? theme.textOff : on || lit ? theme.text : theme.textDim,
        );
        pen += textW(tab.label);
        if (tab.dot) {
            gfx.rectfill(pen + size.gap, markY + 1, pen + size.gap + 2, markY + 3, theme.focus);
            pen += size.gap + 3;
        }
        if (tab.mark) {
            const col =
                tab.markKind === 'error'
                    ? theme.error
                    : tab.markKind === 'warning'
                      ? theme.warning
                      : theme.ok;
            drawRuns(tab.mark, pen + size.gap, rect.y + ((rect.h - size.icon) >> 1), col);
            pen += size.gap + size.icon;
        }
        for (const [count, runs, col] of [
            [tab.counts?.errors, ERROR_MARK, theme.error],
            [tab.counts?.warnings, WARNING_MARK, theme.warning],
        ] as [number | undefined, number[][], number][]) {
            if (!count) continue;
            drawRuns(runs, pen + size.gap, markY, col);
            print(String(count), pen + size.gap + MARK_W + 2, midY, col);
            pen += countW(count);
        }
        if (cross !== null) {
            const col = cross.hover && !opts.disabled ? theme.text : theme.textDim;
            drawRuns(CROSS, box.x + box.w - CLOSE_W + 2, markY, col);
        }
        left += box.w;
    });
    asParts(was);
    ringAround(id, whole);
    return { changed: value !== index, value, closed };
}
