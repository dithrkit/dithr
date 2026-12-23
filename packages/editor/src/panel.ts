// ─── The panel ───────────────────────────────────────────────────────────────
//
// A drawer above the status bar, the same on every tab: the tab shown makes
// room for it. It opens and shuts with the PANEL button at the right end of
// the status bar, or Mod+J, and by USES beside a thing, which asks for its
// last page. It has five pages: PROBLEMS (problems.ts), the CONSOLE
// (console_panel.ts), PERFORMANCE (perf_page.ts), LIMITS (limits_page.ts) and
// USES (uses_page.ts). At the right of its head are pictures only: on the
// first two lists the funnel, a menu of what the page lists (panel_filter.ts);
// what the page shown offers besides; and the cross.
// Beside the PANEL button the status bar counts the problems; a press there
// opens the panel on them. After the button is a dot while the game has
// thrown an error, or logged one, since it started: the CONSOLE page counts
// those on its tab, and a press on the dot opens it.
// The panel's top edge drags (dividers.ts). Whether it is open, its page and
// its height are settings of the project's, kept in .dithr/editor.json.

import { st } from './state.js';
import { BG, STATUS_END_W } from './config.js';
import { clearConsole, drawConsoleList, gameErrors } from './console_panel.js';
import { panelDividerLit } from './dividers.js';
import { MOD_NAME, modKey } from './helpers.js';
import { fillRect, panelRect, statusEnd } from './layout.js';
import { FilterPage, filterLines, filtering, pickFilter } from './panel_filter.js';
import { drawPerformance, measurePerf, perfMeasuring, resetPerf } from './perf_page.js';
import { drawProblemList, goToPlace, problemCounts } from './problems.js';
import { questionOpen } from './settings_screen.js';
import * as kit from '../../sdk/uikit/index.js';
import { PAGE_USES, drawUses } from './uses_page.js';
import { PAGE_LIMITS, drawLimits } from './limits_page.js';

/** The pictures of the PANEL button: it opens upwards, and shuts downwards. */
export const UP_ICON: kit.Icon = [
    [5, 4, 2],
    [4, 5, 4],
    [3, 6, 6],
    [2, 7, 8],
];
export const DOWN_ICON: kit.Icon = [
    [2, 4, 8],
    [3, 5, 6],
    [4, 6, 4],
    [5, 7, 2],
];
const CROSS_ICON: kit.Icon = [
    [3, 3, 1],
    [8, 3, 1],
    [4, 4, 1],
    [7, 4, 1],
    [5, 5, 2],
    [5, 6, 2],
    [4, 7, 1],
    [7, 7, 1],
    [3, 8, 1],
    [8, 8, 1],
];

/** A funnel: what a page lists. */
const FUNNEL_ICON: kit.Icon = [
    [2, 2, 8],
    [3, 3, 1],
    [8, 3, 1],
    [4, 4, 1],
    [7, 4, 1],
    [5, 5, 2],
    [5, 6, 2],
    [5, 7, 2],
    [5, 8, 2],
];
/** A bin: the console is cleared. */
const BIN_ICON: kit.Icon = [
    [5, 2, 2],
    [2, 3, 8],
    [3, 5, 1],
    [5, 5, 2],
    [8, 5, 1],
    [3, 6, 1],
    [5, 6, 2],
    [8, 6, 1],
    [3, 7, 1],
    [5, 7, 2],
    [8, 7, 1],
    [3, 8, 1],
    [8, 8, 1],
    [3, 9, 6],
];

/** A round dot, as on a recorder: the game's frames are measured. */
const MEASURE_ICON: kit.Icon = [
    [4, 3, 4],
    [3, 4, 6],
    [3, 5, 6],
    [3, 6, 6],
    [3, 7, 6],
    [4, 8, 4],
];
/** Back to the start: the numbers are counted from now. */
const RESET_ICON: kit.Icon = [
    [2, 3, 1],
    [8, 3, 1],
    [2, 4, 1],
    [6, 4, 3],
    [2, 5, 1],
    [4, 5, 5],
    [2, 6, 1],
    [4, 6, 5],
    [2, 7, 1],
    [6, 7, 3],
    [2, 8, 1],
    [8, 8, 1],
];

/** The panel's pages. */
export const PAGE_PROBLEMS = 0;
export const PAGE_CONSOLE = 1;
export const PAGE_PERFORMANCE = 2;

/** The grab mark in the middle of the panel's top edge: how wide it is. */
const GRAB_W = 24;

/** Between the status bar's counts and their edges, and between the two counts. */
const COUNT_PAD = 5;

/** The room after the PANEL button for the dot that says the game threw an error, while it has. */
const DOT_W = kit.MARK_W + 4;

/** The width of the counts on the status bar. */
function countsWidth(): number {
    const { errors, warnings } = problemCounts();
    const marks = 2 * (kit.MARK_W + 2);
    return 3 * COUNT_PAD + marks + kit.textW(String(errors)) + kit.textW(String(warnings));
}

/**
 * Size the right end of the status bar for the counts it shows. Call each
 * frame before the tabs are laid out.
 */
export function syncPanel(): void {
    st.statusEndW = STATUS_END_W + (gameErrors() > 0 ? DOT_W : 0) + countsWidth();
}

/** Open the panel on PROBLEMS. */
export function showProblems(): void {
    st.panelOpen = true;
    st.panelPage = PAGE_PROBLEMS;
}

/** Open the panel on CONSOLE. */
export function showConsole(): void {
    st.panelOpen = true;
    st.panelPage = PAGE_CONSOLE;
}

/** Open the panel on PERFORMANCE. */
export function showPerformance(): void {
    st.panelOpen = true;
    st.panelPage = PAGE_PERFORMANCE;
}

/** Whether the panel is open on PERFORMANCE. */
export function performanceShown(): boolean {
    return st.panelOpen && st.panelPage === PAGE_PERFORMANCE;
}

/** Whether the panel is open on CONSOLE. */
export function consoleShown(): boolean {
    return st.panelOpen && st.panelPage === PAGE_CONSOLE;
}

/** Mod+J opens and shuts the panel. True when it took this frame's keys. */
export function updatePanelKeys(): boolean {
    if (!modKey() || !key.btnp(key.J)) return false;
    st.panelOpen = !st.panelOpen;
    return true;
}

/** Draw the panel, when it is open, and take its presses. */
export function drawPanel(): void {
    const rect = panelRect();
    const head = { x: rect.x, y: rect.y, w: rect.w, h: kit.size.title };
    const body = { x: rect.x, y: rect.y + head.h, w: rect.w, h: rect.h - head.h };
    const top = head.y + ((head.h - kit.size.ctrl) >> 1);
    // A question has the editor: the panel is only drawn
    const disabled = questionOpen();

    if (rect.h < head.h) return;
    kit.fill(head, kit.theme.panel);
    // Its top edge, against a tab that is as dark: it is lit while it can be dragged
    const lit = panelDividerLit();
    const grabX = head.x + ((head.w - GRAB_W) >> 1);
    gfx.line(head.x, head.y, head.x + head.w - 1, head.y, lit ? kit.theme.textDim : kit.theme.edge);
    // The mark that says so
    gfx.rectfill(
        grabX,
        head.y,
        grabX + GRAB_W - 1,
        head.y + 1,
        lit ? kit.theme.focus : kit.theme.held,
    );

    // Its pages, then at the right what the page shown offers, and the cross
    const pages: kit.Tab[] = [
        { label: 'PROBLEMS', counts: problemCounts() },
        { label: 'CONSOLE', counts: { errors: gameErrors() } },
        { label: 'PERFORMANCE' },
        { label: 'LIMITS' },
        { label: 'USES' },
    ];
    const page = kit.tabs(
        'panelPage',
        { x: head.x, y: head.y + 2, w: kit.tabsW(pages), h: head.h - 2 },
        pages,
        st.panelPage,
        { bar: true, disabled },
    );
    if (page.changed) st.panelPage = page.value;
    const onConsole = st.panelPage === PAGE_CONSOLE;
    const onPerf = st.panelPage === PAGE_PERFORMANCE;
    const onUses = st.panelPage === PAGE_USES;
    const onLimits = st.panelPage === PAGE_LIMITS;

    const shutRect = {
        x: head.x + head.w - kit.size.gap - kit.size.ctrl,
        y: top,
        w: kit.size.ctrl,
        h: kit.size.ctrl,
    };
    // The button before the cross, and the one before that
    const firstRect = { ...shutRect, x: shutRect.x - kit.size.gap - kit.size.ctrl };
    const secondRect = { ...firstRect, x: firstRect.x - kit.size.gap - kit.size.ctrl };
    const clear = onConsole
        ? kit.button('consoleClear', firstRect, '', {
              icon: BIN_ICON,
              name: 'Clear the console',
              tip: 'Clear what the game and the editor said. Build results stay.',
              disabled,
          })
        : { pressed: false };
    if (onPerf) {
        const measuring = perfMeasuring();
        const reset = kit.button('perfReset', firstRect, '', {
            icon: RESET_ICON,
            name: 'Reset the numbers',
            tip: 'Count the averages and the worst from now',
            disabled: disabled || !measuring,
        });
        const measure = kit.button('perfMeasure', secondRect, '', {
            icon: MEASURE_ICON,
            name: measuring ? 'Stop measuring' : 'Start measuring',
            tip: measuring
                ? 'The numbers stay as they are'
                : "Count what the game's frames take, from now",
            on: measuring,
            disabled,
        });
        if (reset.pressed) resetPerf();
        else if (measure.pressed) measurePerf(!measuring);
    } else if (!onUses && !onLimits) {
        const filterPage: FilterPage = onConsole ? 'console' : 'problems';
        const filter = kit.menuButton(
            `panelFilter:${filterPage}`,
            onConsole ? secondRect : firstRect,
            '',
            filterLines(filterPage).map((line) => line ?? 'line'),
            {
                icon: FUNNEL_ICON,
                name: 'Choose what is listed',
                tip: filtering(filterPage) ? 'Some of the list is left out' : '',
                on: filtering(filterPage),
                disabled,
            },
        );
        if (filter.picked !== null) pickFilter(filterPage, filter.picked);
    }
    const shut = kit.button('panelShut', shutRect, '', {
        icon: CROSS_ICON,
        name: 'Close the panel',
        key: `${MOD_NAME}+J`,
        does: 'Open or close the panel',
        disabled,
    });
    if (clear.pressed) clearConsole();
    if (shut.pressed) st.panelOpen = false;

    if (body.h <= 0) {
        fillRect(body, BG);
    } else if (onConsole) {
        const followed = drawConsoleList(body, disabled);
        if (followed) goToPlace(followed);
    } else if (onPerf) {
        drawPerformance(body, disabled);
    } else if (onUses) {
        drawUses(body, disabled);
    } else if (onLimits) {
        drawLimits(body);
    } else {
        drawProblemList(body, disabled);
    }
}

/** The line a count's tip says: `2 errors`, `1 warning`. */
function countText(count: number, what: string): string {
    return `${count === 0 ? 'No' : count} ${what}${count === 1 ? '' : 's'}`;
}

/** Draw the counts of problems on the status bar; a press opens the panel on them, or shuts it. */
function drawCounts(rect: DithrRect, disabled: boolean): void {
    const { errors, warnings } = problemCounts();
    const res = kit.control('problemCounts', rect, {
        name: `${countText(errors, 'error')}, ${countText(warnings, 'warning').toLowerCase()}`,
        tip: 'Click to list them, or to shut the list. F8 or Alt+Down goes to the next one, Shift+F8 or Alt+Up to the one before.',
        disabled,
    });
    const markY = rect.y + ((rect.h - kit.MARK_W) >> 1);
    const midY = kit.textMid(rect.y, rect.h);
    let pen = rect.x + COUNT_PAD;

    if ((res.hover || res.held) && !disabled) kit.fill(rect, kit.theme.over);
    for (const [count, runs, col] of [
        [errors, kit.ERROR_MARK, kit.theme.error],
        [warnings, kit.WARNING_MARK, kit.theme.warning],
    ] as [number, number[][], number][]) {
        // A count of none is there, dim: the bar does not jump as a build fails
        const shown = count > 0 ? col : kit.theme.textDim;
        kit.drawRuns(runs, pen, markY, shown);
        kit.print(String(count), pen + kit.MARK_W + 2, midY, shown);
        pen += kit.MARK_W + 2 + kit.textW(String(count)) + COUNT_PAD;
    }
    if (!res.pressed) return;
    if (st.panelOpen && st.panelPage === PAGE_PROBLEMS) st.panelOpen = false;
    else showProblems();
}

/** Draw the right end of the status bar: the counts of problems, and the PANEL button. */
export function drawPanelButton(): void {
    const end = statusEnd();
    const disabled = questionOpen();
    const thrown = gameErrors();
    const dotW = thrown > 0 ? DOT_W : 0;
    const rect = {
        x: end.x + end.w - dotW - STATUS_END_W + 4,
        y: end.y + ((end.h - kit.size.ctrl) >> 1),
        w: STATUS_END_W - 8,
        h: kit.size.ctrl,
    };
    kit.fill(end, kit.theme.bar);
    drawCounts({ x: end.x, y: end.y, w: end.w - dotW - STATUS_END_W, h: end.h }, disabled);
    if (thrown > 0) {
        const dot = { x: rect.x + rect.w, y: end.y, w: end.x + end.w - rect.x - rect.w, h: end.h };
        const res = kit.control('gameErrors', dot, {
            name: thrown === 1 ? 'An error of the game' : `${thrown} errors of the game`,
            tip: 'Click to read the console',
            disabled,
        });
        if ((res.hover || res.held) && !disabled) kit.fill(dot, kit.theme.over);
        kit.drawRuns(
            kit.ERROR_MARK,
            dot.x + ((dot.w - kit.MARK_W) >> 1),
            dot.y + ((dot.h - kit.MARK_W) >> 1),
            kit.theme.error,
        );
        if (res.pressed) showConsole();
    }
    const pressed = kit.button('panel', rect, 'PANEL', {
        icon: st.panelOpen ? DOWN_ICON : UP_ICON,
        key: `${MOD_NAME}+J`,
        does: 'Open or close the panel',
        tip: st.panelOpen ? 'Close the panel' : 'Open the panel: problems and the console',
        on: st.panelOpen,
        disabled,
    }).pressed;
    if (pressed) st.panelOpen = !st.panelOpen;
}
