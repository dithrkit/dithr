// ─── The settings screen ─────────────────────────────────────────────────────
//
// Opened with Mod+, or the SETTINGS button at the right of the top bar. It lists
// the editor's settings by where they are kept (see settings.ts), with the file
// each group is saved in. Up and Down choose a setting, Left and Right change
// it, and Esc or Mod+, closes the screen; a click on a setting's < or > changes
// it too. Every change is saved at once.

import { fileOpOpen } from './file_ops.js';
import { mapAskOpen } from './map_ask.js';
import { CH, CODE_FONT, CW, FG, FONT_SIZES, PANELBG, TABHOV, UI_LIGHT_GREY } from './config.js';
import { GAME_SCALES, setPopOut } from './game.js';
import { modKey, status } from './helpers.js';
import { setEditorNumber } from './json_edit.js';
import { dialog, fillRect } from './layout.js';
import { closeAskOpen } from './close_ask.js';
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
    setUiScale,
    uiScaleSetting,
} from './settings.js';
import { st } from './state.js';

/** The file the shared settings are kept in. */
const CART_FILE = 'cart.json';

/** A setting on the screen: its name, its value as shown, and a step through its values. */
interface Row {
    label: string;
    value: () => string;
    step: (dir: number) => void;
}

/** A group of settings, and where they are kept. */
interface Group {
    title: string;
    where: () => string;
    rows: Row[];
}

/** The value dir steps from at in values, kept within them; undefined when it would leave them. */
function stepIn<T>(values: T[], at: T, dir: number): T | undefined {
    return values[values.indexOf(at) + dir];
}

/** The UI scales to choose from: automatic, then up to the largest the window shows. */
function uiScales(): number[] {
    return [0, ...scalesUpTo(Math.max(uiScaleSetting(), largestFit()))];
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
        title: 'For you, in every project',
        where: () =>
            (typeof dev !== 'undefined' && dev.settingsPath()) || 'Not kept: no settings folder',
        rows: [
            {
                label: 'UI scale',
                value: () => {
                    const now = dev.uiScale();
                    const chosen = uiScaleSetting();
                    if (chosen === 0) return `Automatic (${scaleText(now)})`;
                    return chosen === now
                        ? scaleText(chosen)
                        : `${scaleText(chosen)} (shows ${scaleText(now)})`;
                },
                step: (dir) => {
                    const next = stepIn(uiScales(), uiScaleSetting(), dir);
                    if (next !== undefined) setUiScale(next);
                },
            },
            {
                label: 'Code text size',
                value: () => CODE_FONT,
                step: (dir) => {
                    const next = stepIn(FONT_SIZES, CODE_FONT, dir);
                    if (next !== undefined) setCodeFont(next);
                },
            },
        ],
    },
    {
        title: 'For you, in this project',
        where: () => PREFS_FILE,
        rows: [
            {
                label: 'Game scale',
                value: () => (st.gameScale === 0 ? 'Fit' : `${st.gameScale}x`),
                step: (dir) => {
                    const next = stepIn(GAME_SCALES, st.gameScale, dir);
                    if (next !== undefined) st.gameScale = next;
                },
            },
            {
                label: 'Game shown in',
                value: () => (dev.popOut() ? 'Its own window' : 'The GAME tab'),
                step: (dir) => {
                    const next = stepIn([false, true], dev.popOut(), dir);
                    if (next !== undefined) setPopOut(next);
                },
            },
        ],
    },
    {
        title: 'Shared with everyone on the project',
        where: () => `${CART_FILE}, in its "editor" section`,
        rows: [
            {
                label: 'Indent',
                value: () => {
                    const spaces = indentSetting();
                    return `${spaces} ${spaces === 1 ? 'space' : 'spaces'}`;
                },
                step: (dir) => {
                    const next = indentSetting() + dir;
                    if (next >= 1 && next <= MAX_INDENT) setIndent(next);
                },
            },
        ],
    },
];

const ROWS: Row[] = GROUPS.flatMap((group) => group.rows);

/** A press with nothing happening to it. */
const IDLE = { hover: false, pressed: false };

/** Open or close the settings screen. */
export function toggleSettings(): void {
    st.settingsOpen = !st.settingsOpen;
    if (!st.settingsOpen) return;
    st.helpOverlay = false;
    // The sprite canvas hides the pointer while it is over it; the screen is clicked
    mouse.show();
}

/** Whether a question (a file changed on disk, a sheet's new colours) is open over everything. */
export function questionOpen(): boolean {
    return conflictOpen() || newColorsOpen() || closeAskOpen() || fileOpOpen() || mapAskOpen();
}

/**
 * Take the keyboard for the settings screen: Mod+, opens and closes it, and
 * while it is open it takes every key. True when it took this frame's keys.
 */
export function updateSettingsScreen(): boolean {
    if (modKey() && key.btnp(key.COMMA)) {
        toggleSettings();
        return true;
    }
    if (!st.settingsOpen) return false;
    if (key.btnp(key.ESCAPE)) st.settingsOpen = false;
    else if (key.btnr(key.UP)) st.settingsRow = Math.max(0, st.settingsRow - 1);
    else if (key.btnr(key.DOWN)) st.settingsRow = Math.min(ROWS.length - 1, st.settingsRow + 1);
    else if (key.btnr(key.LEFT)) ROWS[st.settingsRow].step(-1);
    else if (key.btnr(key.RIGHT)) ROWS[st.settingsRow].step(1);
    return true;
}

/** A line of text, cut from the left to fit w pixels. */
function fit(text: string, w: number): string {
    const max = Math.floor(w / CW);
    return text.length <= max ? text : `...${text.slice(text.length - max + 3)}`;
}

/** Draw the settings screen over the tabs, and take its clicks. */
export function drawSettingsScreen(): void {
    const lineH = CH + 4;
    const lines = GROUPS.reduce((n, group) => n + 2 + group.rows.length, 0) + GROUPS.length - 1;
    const { box, title, body, hint } = dialog(CW * 64, CH + 6 + lines * lineH + CH + 14);
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    gfx.print('Settings', title.x, title.y, FG);

    const asking = questionOpen();
    const valueX = body.x + CW * 22;
    const valueW = CW * 24;
    let y = body.y;
    let index = 0;
    for (const group of GROUPS) {
        gfx.print(group.title, body.x, y + 2, FG);
        y += lineH;
        gfx.print(fit(group.where(), body.w), body.x, y + 2, UI_LIGHT_GREY);
        y += lineH;
        for (const row of group.rows) {
            const at = index++;
            const chosen = at === st.settingsRow;
            const rowRect = ui.rect(body.x, y, body.w, lineH);
            const less = ui.rect(valueX, y, CW * 2, lineH);
            const more = ui.rect(valueX + valueW - CW * 2, y, CW * 2, lineH);
            // An open question takes the clicks: the screen is only drawn
            const lessPress = asking ? IDLE : ui.press(`settingsLess${at}`, less);
            const morePress = asking ? IDLE : ui.press(`settingsMore${at}`, more);
            const rowPress = asking ? IDLE : ui.press(`settingsRow${at}`, rowRect);
            if (chosen) fillRect(rowRect, TABHOV);
            const textCol = chosen ? FG : UI_LIGHT_GREY;
            gfx.print(row.label, body.x + CW * 2, y + 2, textCol);
            gfx.print('<', less.x + Math.floor(CW / 2), y + 2, lessPress.hover ? FG : textCol);
            gfx.print('>', more.x + Math.floor(CW / 2), y + 2, morePress.hover ? FG : textCol);
            const value = row.value();
            const textX = valueX + Math.floor((valueW - gfx.textWidth(value)) / 2);
            gfx.print(value, textX, y + 2, textCol);
            if (lessPress.pressed || morePress.pressed || rowPress.pressed) st.settingsRow = at;
            if (lessPress.pressed) row.step(-1);
            else if (morePress.pressed) row.step(1);
            y += lineH;
        }
        y += lineH;
    }
    gfx.print('Up/Down choose   Left/Right change   Esc close', hint.x, hint.y, UI_LIGHT_GREY);
}
