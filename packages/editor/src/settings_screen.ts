// ─── The settings page ───────────────────────────────────────────────────────
//
// Opened with Mod+, or the SETTINGS button at the right of the top bar. It
// fills the window: a bar with its name, its two pages and the cross that
// closes it. EDITOR has a pane for each part of the editor with its settings,
// and at the foot the files they are kept in (see settings.ts). CART is the
// form for what cart.json says about the game (cart_page.ts). Every change is
// saved at once, so there is nothing to confirm: the bar says so, or says
// what went wrong.
//
// On EDITOR, Up and Down choose a setting and Left and Right change it. Esc
// or Mod+, closes the page. The controls are the kit's, pressed as they are
// drawn.

import { cartPageAsks, drawCartPage, openCartPage, settleCartPage } from './cart_page.js';
import { closeAskOpen } from './close_ask.js';
import { CODE_FONT, FONT_SIZES } from './config.js';
import { fileOpOpen } from './file_ops.js';
import { GAME_SCALES, SCALE_NAMES, setPopOut } from './game.js';
import { MOD_NAME, modKey, status, statusError } from './helpers.js';
import { setEditorNumber } from './json_edit.js';
import { tabBar } from './layout.js';
import { newColorsOpen } from './palette.js';
import { PREFS_FILE, conflictOpen, rewriteFile } from './save.js';
import {
    MAX_INDENT,
    indentSetting,
    largestFit,
    loadSharedSettings,
    scaleText,
    scalesUpTo,
    setCodeFont,
    setThemeSetting,
    setUiScale,
    themeSetting,
    uiScaleSetting,
} from './settings.js';
import { st } from './state.js';
import { tabAskOpen } from './tab_ask.js';
import { allThemes, ownThemes, themeFor, themeProblem, themesFolder } from './theme_files.js';
import { BUILT_IN } from './themes.js';
import * as kit from '../../sdk/uikit/index.js';

/** The file the shared settings are kept in. */
const CART_FILE = 'cart.json';

/** Whom a setting is for, which says where it is kept. */
type Owner = 'all' | 'project' | 'shared';

const OWNERS: Record<Owner, { label: string; where: () => string }> = {
    all: {
        label: 'You, in every project',
        where: () => dev.settingsPath() || 'Not kept: there is no settings folder',
    },
    project: { label: 'You, in this project', where: () => PREFS_FILE },
    shared: {
        label: 'Everyone on this project',
        where: () => `${CART_FILE}, in its "editor" section`,
    },
};

/** A setting: its name, whom it is for, its control, and a step through its values for the keys. */
interface Row {
    label: string;
    owner: Owner;
    draw: (id: string, rect: DithrRect, disabled: boolean) => void;
    step: (dir: number) => void;
}

/** The settings of a part of the editor. */
interface Group {
    title: string;
    rows: Row[];
}

/** The gap between the panes, and round them. */
const GAP = 4;
/** The space between two settings. */
const ROW_GAP = 5;
/** How tall a setting's row is: its control, and the space to the next. */
const ROW_H = kit.size.ctrl + ROW_GAP;
/** Where the controls of a row start, and where it says whom it is for, at the most (ownerX). */
const CONTROL_X = 92;
const OWNER_X = 560;
/** Where the paths at the foot start. */
const WHERE_X = 160;
/** The pages, and what the bar says on each while there is no message. */
export const PAGE_EDITOR = 0;
export const PAGE_CART = 1;
const PAGES = ['EDITOR', 'CART'];
const HINTS = [
    'Up/Down choose   Left/Right change   Saved as you change them',
    'Kept in cart.json, saved as you change them',
];
/** The indents offered, in spaces. */
const INDENTS = Array.from({ length: MAX_INDENT }, (_, idx) => idx + 1);

/** A setting that is one of a few values, shown side by side with the one in use lit. */
function oneOf<T>(
    label: string,
    owner: Owner,
    tip: string,
    values: () => T[],
    names: (value: T) => string,
    get: () => T,
    set: (value: T) => void,
    note: () => string = () => '',
): Row {
    return {
        label,
        owner,
        draw: (id, rect, disabled) => {
            const all = values();
            const options = all.map(names);
            const wide = kit.choiceW(options);
            const at = all.indexOf(get());
            const res = kit.choice(id, { ...rect, w: wide }, options, at, { tip, disabled });
            const left = rect.x + wide + 2 * kit.size.gap;
            kit.label({ ...rect, x: left, w: rect.x + rect.w - left }, note(), { kind: 'dim' });
            if (res.changed) set(all[res.value]);
        },
        step: (dir) => {
            const all = values();
            const next = all[all.indexOf(get()) + dir];
            if (next !== undefined) set(next);
        },
    };
}

/** The arrow of a drop-down. */
const DOWN_ICON: kit.Icon = [
    [3, 5, 7],
    [4, 6, 5],
    [5, 7, 3],
    [6, 8, 1],
];

/** Open the themes folder, for a theme of your own. */
function showThemes(): void {
    if (dev.showThemes()) status('Opened the themes folder');
    else statusError('Could not open the themes folder');
}

/**
 * THEME: a drop-down of the built-in themes, yours and a line that opens
 * their folder, and after it what is wrong with the theme in use.
 */
function themeRow(): Row {
    const chosen = (): string => themeFor(themeSetting()).id;
    return {
        label: 'Theme',
        owner: 'all',
        draw: (id, rect, disabled) => {
            const mine = ownThemes();
            const lines: [kit.MenuItem, (() => void) | null][] = [
                ...[...BUILT_IN, ...mine].map((theme): [kit.MenuItem, () => void] => [
                    {
                        label: theme.name,
                        tick: theme.id === chosen(),
                        warning: themeProblem(theme.id) !== '',
                    },
                    () => setThemeSetting(theme.id),
                ]),
                ['line', null],
                [
                    { label: 'Open the themes folder', disabled: themesFolder() === undefined },
                    showThemes,
                ],
            ];
            // Yours below a line of their own
            if (mine.length > 0) lines.splice(BUILT_IN.length, 0, ['line', null]);
            const opts = { icon: DOWN_ICON, iconAfter: true, disabled };
            // Room for the longest name: the button does not move what is after it
            const wide = Math.max(
                ...allThemes().map((theme) => kit.buttonW(theme.name.toUpperCase(), opts)),
            );
            const res = kit.menuButton(
                id,
                { ...rect, w: wide },
                themeFor(themeSetting()).name.toUpperCase(),
                lines.map(([item]) => item),
                { ...opts, tip: 'The colors of the editor. Your game keeps its own' },
            );
            if (res.picked !== null) lines[res.picked][1]?.();

            // What is wrong with the theme in use, in full in its tip when it is cut
            const problem = themeProblem(themeSetting());
            if (problem === '') return;
            const markX = rect.x + wide + 2 * kit.size.gap;
            const markY = rect.y + ((rect.h - kit.MARK_W) >> 1);
            kit.drawRuns(kit.WARNING_MARK, markX, markY, kit.theme.warning);
            const left = markX + kit.MARK_W + kit.size.gap;
            kit.label({ ...rect, x: left, w: rect.x + rect.w - left }, problem, {
                kind: 'warning',
            });
        },
        step: (dir) => {
            const all = allThemes();
            const next = all[all.findIndex((theme) => theme.id === chosen()) + dir];
            if (next !== undefined) setThemeSetting(next.id);
        },
    };
}

/** Indent the project's code by a number of spaces, kept in cart.json for everyone. */
export function setIndent(spaces: number): boolean {
    if (!rewriteFile(CART_FILE, (text) => setEditorNumber(text, 'indent', spaces))) return false;
    loadSharedSettings();
    status(`Indent: ${spaces} ${spaces === 1 ? 'space' : 'spaces'}, in cart.json`);
    return true;
}

const GROUPS: Group[] = [
    {
        title: 'CODE',
        rows: [
            oneOf(
                'Text size',
                'all',
                `${MOD_NAME}+= and ${MOD_NAME}+- change it on any tab`,
                () => FONT_SIZES,
                (size) => size.toUpperCase(),
                () => CODE_FONT,
                setCodeFont,
            ),
            oneOf(
                'Indent',
                'shared',
                'What Tab puts in the code',
                () => INDENTS,
                String,
                indentSetting,
                setIndent,
                () => 'spaces',
            ),
        ],
    },
    {
        title: 'GAME',
        rows: [
            oneOf(
                'Scale',
                'project',
                "FIT is the largest whole scale that fits. The others are that many pixels for each of the game's",
                () => GAME_SCALES,
                (scale) => SCALE_NAMES[GAME_SCALES.indexOf(scale)],
                () => st.gameScale,
                (scale) => {
                    st.gameScale = scale;
                },
            ),
            oneOf(
                'Shown in',
                'project',
                'Where the game plays',
                () => [false, true],
                (out) => (out ? 'ITS OWN WINDOW' : 'THE GAME TAB'),
                () => dev.popOut(),
                setPopOut,
            ),
        ],
    },
    {
        title: 'WINDOW',
        rows: [
            themeRow(),
            oneOf(
                'UI scale',
                'all',
                `AUTO is the largest that fits the window. ${MOD_NAME}+Shift+= and ${MOD_NAME}+Shift+- change it on any tab`,
                // Up to the largest the window shows
                () => [0, ...scalesUpTo(Math.max(uiScaleSetting(), largestFit()))],
                (scale) => (scale === 0 ? 'AUTO' : scaleText(scale).toUpperCase()),
                uiScaleSetting,
                setUiScale,
                // What it comes to, when the choice does not say
                () => {
                    const now = dev.uiScale();
                    return uiScaleSetting() === now ? '' : `now ${scaleText(now).toUpperCase()}`;
                },
            ),
        ],
    },
];

const ROWS: Row[] = GROUPS.flatMap((group) => group.rows);

/** Open or close the settings page. */
export function toggleSettings(): void {
    // A text being typed on the cart's page is written, not dropped
    if (st.settingsOpen) settleCartPage();
    st.settingsOpen = !st.settingsOpen;
    // Neither a control of the tab under it nor one of its own keeps the keys
    kit.setFocus(null);
    if (!st.settingsOpen) return;
    openCartPage();
    st.helpOverlay = false;
    // What its bar says is about the settings
    st.msg = '';
    // The sprite canvas hides the pointer while it is over it; the page is clicked
    mouse.show();
}

/** Whether a question (a file changed on disk, a sheet's new colours) is open over everything. */
export function questionOpen(): boolean {
    return conflictOpen() || newColorsOpen() || closeAskOpen() || fileOpOpen() || tabAskOpen();
}

/**
 * Take the keyboard for the settings page: Mod+, opens and closes it, and
 * while it is open it takes every key. True when it took this frame's keys.
 */
export function updateSettingsScreen(): boolean {
    if (modKey() && key.btnp(key.COMMA)) {
        toggleSettings();
        return true;
    }
    if (!st.settingsOpen) {
        // The game may have closed the page, with a text half typed on it
        settleCartPage();
        return false;
    }
    if (st.settingsPage === PAGE_CART) {
        // Esc in a field of the form puts its text back: the field takes it
        if (key.btnp(key.ESCAPE) && !kit.typing() && !cartPageAsks()) toggleSettings();
        return true;
    }
    if (key.btnp(key.ESCAPE)) toggleSettings();
    else if (key.btnr(key.UP)) st.settingsRow = Math.max(0, st.settingsRow - 1);
    else if (key.btnr(key.DOWN)) st.settingsRow = Math.min(ROWS.length - 1, st.settingsRow + 1);
    else if (key.btnr(key.LEFT)) ROWS[st.settingsRow].step(-1);
    else if (key.btnr(key.RIGHT)) ROWS[st.settingsRow].step(1);
    return true;
}

/** Show one of the pages. */
export function showSettingsPage(page: number): void {
    if (page === st.settingsPage) return;
    st.msg = '';
    // After that: the bar says what was written of a text that was being typed
    settleCartPage();
    kit.setFocus(null);
    st.settingsPage = page;
}

/** The bar of the page: its name, its pages, what became of the last change, and the cross. */
function drawBar(bar: DithrRect, disabled: boolean): void {
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    const cross = {
        x: bar.x + bar.w - kit.size.gap - kit.size.ctrl,
        y: top,
        w: kit.size.ctrl,
        h: kit.size.ctrl,
    };
    const pagesX = bar.x + kit.size.inner + kit.textW('SETTINGS') + kit.size.group;
    const left = pagesX + kit.tabsW(PAGES) + kit.size.group;
    const hint = HINTS[st.settingsPage];

    kit.fill(bar, kit.theme.bar);
    kit.label({ x: bar.x + kit.size.inner, y: bar.y, w: bar.w, h: bar.h }, 'SETTINGS');
    const page = kit.tabs(
        'settings:page',
        { x: pagesX, y: bar.y, w: left - pagesX, h: bar.h },
        PAGES,
        st.settingsPage,
        { bar: true, disabled },
    );
    if (page.changed) showSettingsPage(page.value);
    kit.label({ x: left, y: bar.y, w: cross.x - kit.size.group - left, h: bar.h }, st.msg || hint, {
        kind: st.msg ? 'plain' : 'dim',
        align: 'right',
        col: st.msg && st.msgError ? kit.theme.error : undefined,
    });
    const shut = kit.button('settings:close', cross, '', {
        icon: kit.CROSS_ICON,
        name: 'Close',
        key: 'Esc',
        disabled,
    });
    if (shut.pressed) toggleSettings();
}

/** Where a row as wide as `wide` says whom its setting is for: sooner in one with no room after OWNER_X. */
function ownerX(wide: number): number {
    const labels = Object.values(OWNERS).map(({ label }) => kit.textW(label));
    return Math.min(OWNER_X, wide - Math.max(...labels));
}

/** A setting's row, `at` among them all. */
function drawRow(row: Row, at: number, rect: DithrRect, disabled: boolean): void {
    const ownX = ownerX(rect.w);
    const control = {
        x: rect.x + CONTROL_X,
        y: rect.y,
        w: ownX - CONTROL_X - kit.size.group,
        h: kit.size.ctrl,
    };
    const chosen = at === st.settingsRow;
    const owner = { x: rect.x + ownX, y: rect.y, w: rect.w - ownX, h: control.h };

    // The one the keys change is marked at the pane's edge
    if (chosen) {
        kit.fill({ x: rect.x - kit.size.inner, y: rect.y, w: 2, h: control.h }, kit.theme.focus);
    }
    kit.label({ x: rect.x, y: rect.y, w: CONTROL_X - kit.size.gap, h: control.h }, row.label, {
        kind: chosen ? 'plain' : 'dim',
    });
    kit.label(owner, OWNERS[row.owner].label, { kind: 'dim' });
    row.draw(`settings:${at}`, control, disabled);
    // A press anywhere on it chooses it: asked after its control, whose press it is first
    const id = `settings:row:${at}`;
    const whole = kit.control(id, { ...rect, h: control.h }, { disabled });
    const onIts = kit.hovered()?.startsWith(`settings:${at}:`) && mouse.btnp(mouse.LEFT);
    if (whole.pressed || (onIts && !disabled)) st.settingsRow = at;
}

/** Draw the settings page over the whole window, and take its presses. */
export function drawSettingsScreen(): void {
    const bar = tabBar();
    const disabled = questionOpen();
    const wide = sys.width() - 2 * GAP;
    let top = bar.y + bar.h + GAP;
    let at = 0;

    kit.fill({ x: 0, y: 0, w: sys.width(), h: sys.height() }, kit.theme.back);
    drawBar(bar, disabled);
    if (st.settingsPage === PAGE_CART) {
        const area = { x: GAP, y: top, w: wide, h: sys.height() - GAP - top };
        drawCartPage(area, disabled, toggleSettings);
        return;
    }
    for (const group of GROUPS) {
        const tall = kit.size.title + group.rows.length * ROW_H - ROW_GAP + kit.size.inner;
        const { body } = kit.pane(
            `settings:pane:${group.title}`,
            { x: GAP, y: top, w: wide, h: tall },
            group.title,
        );
        group.rows.forEach((row, idx) => {
            const rect = { x: body.x, y: body.y + idx * ROW_H, w: body.w, h: ROW_H };
            drawRow(row, at++, rect, disabled);
        });
        top += tall + GAP;
    }

    // Where they are kept, at the foot of the window, and your themes
    const owners = Object.values(OWNERS);
    const footH = kit.size.title + (owners.length + 1) * kit.size.line + kit.size.inner;
    const foot = kit.pane(
        'settings:pane:where',
        { x: GAP, y: sys.height() - GAP - footH, w: wide, h: footH },
        'WHERE THESE ARE KEPT',
    ).body;
    owners.forEach((owner, idx) => {
        const line = {
            x: foot.x,
            y: foot.y + idx * kit.size.line,
            w: foot.w,
            h: kit.size.line,
        };
        kit.label(kit.formRow(line, owner.label, WHERE_X), owner.where());
    });
    const themes = {
        x: foot.x,
        y: foot.y + owners.length * kit.size.line,
        w: foot.w,
        h: kit.size.line,
    };
    kit.label(
        kit.formRow(themes, 'Your themes', WHERE_X),
        themesFolder() ?? 'Not kept: there is no settings folder',
    );
}
