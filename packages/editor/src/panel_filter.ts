// ─── What the panel's pages list ─────────────────────────────────────────────
//
// Each page of the panel (panel.ts) has a funnel at the right of its head: a
// menu of what the page lists, by level and, on CONSOLE, by who said it. A
// line that is not ticked leaves its messages out of the list, and only out
// of the list: the counts, on the page's tab and on the status bar, and the
// steps of F8 are of all the problems there are. The funnel is lit while it
// leaves something out. Nothing of it is kept: the editor starts with every
// line ticked, so that no error is missed for a choice made days before.

import * as kit from '../../sdk/uikit/index.js';

/** The pages that have a funnel. */
export type FilterPage = 'problems' | 'console';

/** What a line of the menu leaves out: a level, or those who say things to the console. */
export type FilterKey = DevLevel | 'game' | 'build' | 'editor';

/** The lines of each page's menu, in their order; null is the rule between two groups. */
const LINES: Record<FilterPage, ({ key: FilterKey; label: string } | null)[]> = {
    problems: [
        { key: 'error', label: 'Errors' },
        { key: 'warning', label: 'Warnings' },
    ],
    console: [
        { key: 'error', label: 'Errors' },
        { key: 'warning', label: 'Warnings' },
        { key: 'info', label: 'Info' },
        null,
        // As the list tags them
        { key: 'game', label: 'Game and dev' },
        { key: 'build', label: 'Build and types' },
        { key: 'editor', label: 'Editor' },
    ],
};

/** What each page leaves out. */
const out: Record<FilterPage, Set<FilterKey>> = { problems: new Set(), console: new Set() };

/** How often a line was ticked or not: a list made from them is made again. */
let changes = 0;

/** The lines of a page's menu, with whether each is ticked; null is a rule. */
export function filterLines(page: FilterPage): ({ label: string; tick: boolean } | null)[] {
    return LINES[page].map((line) => line && { label: line.label, tick: !out[page].has(line.key) });
}

/** Tick line `at` of a page's menu, or take its tick away. */
export function pickFilter(page: FilterPage, at: number): void {
    const line = LINES[page][at];

    if (!line) return;
    if (!out[page].delete(line.key)) out[page].add(line.key);
    changes++;
}

/** Whether a page leaves something out. */
export function filtering(page: FilterPage): boolean {
    return out[page].size > 0;
}

/** A number that is another when what a page lists is. */
export function filterStamp(): number {
    return changes;
}

/** Whether a page lists a message. */
export function lists(page: FilterPage, msg: { level: DevLevel; source: DevSource }): boolean {
    const left = out[page];

    if (left.size === 0) return true;
    if (left.has(msg.level)) return false;
    // Only CONSOLE has the lines of who said it
    return !left.has(sourceKey(msg.source));
}

/** The line of CONSOLE's menu that lists what a source says. */
function sourceKey(source: DevSource): FilterKey {
    if (source === 'game' || source === 'dev') return 'game';
    return source === 'editor' ? 'editor' : 'build';
}

/** Have a page list everything again. */
export function listAll(page: FilterPage): void {
    if (out[page].size === 0) return;
    out[page].clear();
    changes++;
}

/** How tall a list is for its empty state to have its second line and its button in it. */
const OUT_H = 5 * kit.size.line;

/**
 * Say in `rect` that a page lists none of the `count` things there are, for
 * its funnel leaves them all out, with a button that lists all again. In a
 * list too low for those it says the first line only.
 */
export function drawLeftOut(
    page: FilterPage,
    rect: DithrRect,
    count: number,
    what: string,
    disabled: boolean,
): void {
    if (rect.h < kit.size.line) return;
    if (rect.h < OUT_H) {
        kit.emptyState(`${page}Out`, rect, 'None of these');
        return;
    }
    const all = count === 1 ? `the 1 ${what} there is` : `all ${count} ${what}s`;
    const shown = kit.emptyState(`${page}Out`, rect, 'None of these', {
        detail: `The funnel leaves out ${all}`,
        button: 'LIST ALL',
        disabled,
    });
    if (shown.pressed) listAll(page);
}
