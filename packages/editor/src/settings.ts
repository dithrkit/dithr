// ─── The editor's settings ───────────────────────────────────────────────────
//
// Settings live in three places, by whom they belong to:
//   - personal, for this project: .dithr/editor.json (save.ts: the last tab,
//     the dividers, the game panel's scale);
//   - personal, for every project: dithr/editor.json in the operating
//     system's user settings folder, through dev.settings (the UI scale, the
//     code font's size, the theme);
//   - shared with everyone working on the project: the editor section of
//     cart.json (the indent), which dithrkit export leaves out.
//
// Shortcuts (Cmd on macOS, Ctrl elsewhere):
//   Mod+= / Mod+-              Code font larger / smaller   Mod+0  Its default
//   Mod+Shift+= / Mod+Shift+-  UI scale up / down           Mod+Shift+0  Automatic

import { readText } from './fileio.js';
import { CODE_FONT, FONT_SIZES, useCodeFont, useIndent, TAB } from './config.js';
import { ensureVisible, modKey, status, statusError } from './helpers.js';
import { SYSTEM, themeFor, readThemeFiles, watchThemeFiles } from './theme_files.js';
import { themeInUse, useTheme } from './themes.js';

/** The code font's size until one is chosen. */
export const DEFAULT_CODE_FONT: DithrFontSize = 'sm';

/** Spaces in an indent until cart.json gives a number. */
export const DEFAULT_INDENT = 2;

/** The most spaces an indent can be. */
export const MAX_INDENT = 8;

/**
 * The UI scales that can be chosen: quarter steps below 2, whole numbers from
 * there to DTR_HOST_MAX_UI_SCALE. 0 is automatic.
 */
export const UI_SCALES = [1, 1.25, 1.5, 1.75, 2, 3, 4, 5, 6, 7, 8];

/** Slack when comparing scales: the one in use is a fraction of the window's size. */
const SCALE_SLACK = 0.0001;

/** The UI scale chosen: one of UI_SCALES, or 0 for automatic. */
let uiScale = 0;

/**
 * The theme chosen, as the settings file names it. One this version does not
 * know is kept, and Dark is used.
 */
let themeId = 'dark';

/** The personal settings file as read: keys this version does not know are kept. */
let userSettings: Record<string, unknown> = {};

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFontSize(value: unknown): value is DithrFontSize {
    return FONT_SIZES.includes(value as DithrFontSize);
}

function isUiScale(value: unknown): value is number {
    return value === 0 || UI_SCALES.includes(value as number);
}

function isIndent(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_INDENT;
}

/** The UI scale chosen: one of UI_SCALES, or 0 for automatic. */
export function uiScaleSetting(): number {
    return uiScale;
}

/** The theme chosen, as the settings file names it. */
export function themeSetting(): string {
    return themeId;
}

/** Whether a scale is one of UI_SCALES, give or take the slack. */
function isStep(scale: number): boolean {
    return UI_SCALES.some((step) => Math.abs(step - scale) < SCALE_SLACK);
}

/**
 * A UI scale as text: 2x, 1.5x, and 1.41x for the fraction a window shows at.
 * A fraction just short of a step keeps a third decimal place, 1.999x, so it
 * does not read as the step.
 */
export function scaleText(scale: number): string {
    const short = Math.round(scale * 100) / 100;
    if (isStep(short) && !isStep(scale)) return `${Math.round(scale * 1000) / 1000}x`;
    return `${short}x`;
}

/** The UI scales the window can show, smallest first: those up to top. */
export function scalesUpTo(top: number): number[] {
    return UI_SCALES.filter((scale) => scale <= top + SCALE_SLACK);
}

/** Spaces in an indent. */
export function indentSetting(): number {
    return TAB.length;
}

// ─── Personal settings, for every project ────────────────────────────────────

/** Read the personal settings and apply them. Called as the editor starts. */
export function loadUserSettings(): void {
    userSettings = {};
    const raw = typeof dev !== 'undefined' ? dev.settings() : undefined;
    if (raw !== undefined) {
        try {
            const parsed: unknown = JSON.parse(raw);
            if (isObject(parsed)) userSettings = parsed;
        } catch {
            // A file that cannot be read is replaced when a setting next changes
        }
    }
    useCodeFont(isFontSize(userSettings.codeFont) ? userSettings.codeFont : DEFAULT_CODE_FONT);
    uiScale = isUiScale(userSettings.uiScale) ? userSettings.uiScale : 0;
    if (uiScale !== 0) dev.uiScale(uiScale);
    themeId = typeof userSettings.theme === 'string' ? userSettings.theme : 'dark';
    // One of your own is read from its file first
    readThemeFiles();
    useTheme(themeFor(themeId).colours);
}

function saveUserSettings(): void {
    userSettings.codeFont = CODE_FONT;
    userSettings.uiScale = uiScale;
    if (typeof dev === 'undefined') return;
    if (!dev.settings(`${JSON.stringify(userSettings, null, 4)}\n`)) {
        statusError('Could not save the editor settings');
    }
}

/** Choose the code font's size, and keep it for every project. */
export function setCodeFont(size: DithrFontSize): void {
    useCodeFont(size);
    // The cursor stays in view in the lines that now fit
    ensureVisible();
    saveUserSettings();
    status(`Code font: ${size}`);
}

/** Choose the UI scale (0 = automatic), and keep it for every project. */
export function setUiScale(scale: number): void {
    uiScale = scale;
    // It applies from the next frame
    dev.uiScale(scale);
    saveUserSettings();
    status(scale === 0 ? 'UI scale: automatic' : `UI scale: ${scaleText(scale)}`);
}

/** Choose the theme, and keep it for every project. */
export function setThemeSetting(id: string): void {
    const chosen = themeFor(id);

    themeId = chosen.id;
    userSettings.theme = themeId;
    useTheme(chosen.colours);
    saveUserSettings();
    status(`Theme: ${chosen.name}`);
}

/**
 * Follow the themes folder and the system: a theme file saved, or the system
 * turned light or dark, changes the editor at once. Each frame.
 */
export function followTheme(): void {
    const changed = watchThemeFiles();
    if (!changed && themeId !== SYSTEM) return;
    const { colours } = themeFor(themeId);
    if (changed || colours !== themeInUse()) useTheme(colours);
}

/**
 * The largest UI scale at which the window holds the editor's smallest
 * screen, 640×480. It is a fraction: 1.66 for a window of 1536×800.
 */
export function largestFit(): number {
    const now = dev.uiScale();
    // A scale that is not a step is the fraction automatic chose: no more is offered
    if (!isStep(now)) return Math.max(1, now);
    // The screen is the window divided by the scale, rounded down: the window
    // can be up to now - 1 pixels wider and taller than the screen times now
    const winW = (sys.width() + 1) * now - 1;
    const winH = (sys.height() + 1) * now - 1;
    return Math.max(1, Math.min(winW / 640, winH / 480));
}

// ─── Settings shared with the project ────────────────────────────────────────

/** Read the editor section of cart.json and apply it. */
export function loadSharedSettings(): void {
    let editor: Record<string, unknown> = {};
    const raw = readText('cart.json');
    if (raw !== undefined) {
        try {
            const cart: unknown = JSON.parse(raw);
            if (isObject(cart) && isObject(cart.editor)) editor = cart.editor;
        } catch {
            // cart.json mid-edit: the settings stay as they are
            return;
        }
    }
    useIndent(isIndent(editor.indent) ? editor.indent : DEFAULT_INDENT);
}

// ─── Shortcuts ───────────────────────────────────────────────────────────────

/** Handle the settings' shortcuts; true when one was pressed. */
export function updateSettingsKeys(): boolean {
    if (!modKey()) return false;
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const step = key.btnp(key.EQUALS) ? 1 : key.btnp(key.MINUS) ? -1 : 0;
    const reset = key.btnp(key.NUM0);
    if (step === 0 && !reset) return false;
    if (shift) {
        // From automatic, a step starts at the scale automatic chose; a step
        // up stops at the largest scale the window can show
        const from = uiScale === 0 ? dev.uiScale() : uiScale;
        const choices = scalesUpTo(Math.max(from, largestFit()));
        const next =
            step > 0
                ? choices.find((scale) => scale > from + SCALE_SLACK)
                : (choices.filter((scale) => scale < from - SCALE_SLACK).pop() ?? choices[0]);
        if (reset) setUiScale(0);
        else if (next === undefined)
            status(`UI scale: ${scaleText(from)} is the largest that fits`);
        else setUiScale(next);
    } else {
        const at = FONT_SIZES.indexOf(CODE_FONT);
        const next = reset ? DEFAULT_CODE_FONT : FONT_SIZES[at + step];
        if (next === undefined)
            status(`Code font: ${CODE_FONT} is the ${step > 0 ? 'largest' : 'smallest'}`);
        else setCodeFont(next);
    }
    return true;
}
