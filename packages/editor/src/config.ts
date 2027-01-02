// ─── The editor's constants ──────────────────────────────────────────────────
//
// Sizes, colours, the tabs' names and the code editor's tables. Text is
// measured in the editor's font (useFont below), never with fixed glyph sizes.
// The keys are declared by the controls they belong to, and F1 lists them
// (help.ts).

import { theme } from '../../sdk/uikit/theme.js';

// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Sizes only. Panel positions come from ui.layout; see layout.ts.

/** The size of the built-in font the editor draws its interface in. */
export const UI_FONT: DithrFontSize = 'sm';

/** The sizes of the built-in font, smallest first. */
export const FONT_SIZES: DithrFontSize[] = ['xs', 'sm', 'md', 'lg', 'xl'];

// Set by useFont from the font in use: the sizes below are its measures.
// The xs values are only until the editor starts.
export let CW = 5; // char advance
export let CH = 8; // line advance: a line of text and the space below it
export const TAB_H = 20; // the top bar's height in pixels
export const STATUS_H = 18; // the status bar's height in pixels
export const PANEL_H = 112; // the panel's height in pixels when it is open, until it is dragged
export const WIDE_W = 1200; // a screen this wide has room for more than the middle of a tab to grow
export const FILES_W = 150; // the FILES pane of the code tab
export const FILES_WIDE_W = 190; // ... and on a wide screen
export const SEARCH_W = 220; // the SEARCH pane in its place
export const SIDE_SHUT_W = 14; // the strip that column is when folded away
export const API_W = 190; // the API HELP column of the code tab
export const API_WIDE_W = 270; // ... and on a wide screen
export const PANE_GAP = 2; // between two panes, where the back shows
export const MIN_PANEL_H = 54; // ... and the least it is dragged to: its title and three lines
export const MIN_TAB_H = 120; // the panel leaves a tab at least this tall
export const STATUS_END_W = 64; // the right end of the status bar with no counts: the PANEL button
export let FILE_TAB_H = 14; // file tab bar height in pixels
// The foot of a tab: the status bar, and the panel above it when it is open (useFoot)
export let FOOT_H = STATUS_H;
export let CAP_TOP = 0; // rows above a capital letter in a line of text
export let CAP_H = 5; // a capital letter's height, which icons beside text match

// The code editor's text has a size of its own, a personal setting (useCodeFont)
export let CODE_FONT: DithrFontSize = 'sm';
export let CODE_CW = 5; // char advance in the code
export let CODE_CH = 8; // line advance in the code
export let LINE_H = 10; // code editor line height
export const LINE_PAD = 2; // vertical text offset within LINE_H

/** Where each size's capitals sit in its cells: [rows above, height]. */
const FONT_CAPS: Record<DithrFontSize, [number, number]> = {
    xs: [0, 5],
    sm: [1, 6],
    md: [2, 9],
    lg: [2, 10],
    xl: [3, 13],
};

/** The advance and line advance of a size of the built-in font, which is then in use. */
function measure(size: DithrFontSize): [number, number] {
    gfx.font(size);
    // xs's glyphs fill their cells, so lines need two pixels between them;
    // the larger sizes' cells hold most of that space already
    return [
        gfx.textWidth('00') - gfx.textWidth('0'),
        gfx.textHeight('A') + (size === 'xs' ? 2 : 1),
    ];
}

/**
 * Draw the interface's text at a size, and measure everything that holds
 * text in it. Called as the editor starts, before anything is laid out.
 */
export function useFont(size: DithrFontSize): void {
    [CW, CH] = measure(size);
    FILE_TAB_H = CH * 2 - 2;
    [CAP_TOP, CAP_H] = FONT_CAPS[size];
}

/** Make room at the foot of every tab for a panel `panelH` pixels tall; 0 for none. */
export function useFoot(panelH: number): void {
    FOOT_H = STATUS_H + panelH;
}

/**
 * Draw the code editor's text at a size, and measure its lines. The
 * interface's font stays in use: the code editor chooses CODE_FONT to draw.
 */
export function useCodeFont(size: DithrFontSize): void {
    CODE_FONT = size;
    [CODE_CW, CODE_CH] = measure(size);
    LINE_H = CODE_CH + 2;
    gfx.font(UI_FONT);
}

/** The y to print a line at so its capitals are centred in a row at y, h tall. */
export function textMid(y: number, h: number): number {
    return y + Math.floor((h - CAP_H) / 2) - CAP_TOP;
}

export const GUTTER = 6; // chars for line numbers, with a mark before them
export const MINIMAP_W = 10; // minimap width in pixels
export const SCROLLBAR_W = 2; // scrollbar width in pixels
export const DIVIDER_GRAB = 4; // pixels across a divider that the mouse can grab

export let TAB = '  '; // soft tab: the shared indent setting's spaces (useIndent)

/** Indent code by a number of spaces: a setting shared in cart.json. */
export function useIndent(spaces: number): void {
    TAB = ' '.repeat(spaces);
}
export const SCROLL_MARGIN = 4; // lines of context kept above/below cursor

// ─── Interface colours ───────────────────────────────────────────────────────
//
// The editor draws by role (uikit's theme), never by a fixed colour: a theme
// changes every role at once. Colour 0 of the interface layer is see-through:
// the project content on the layer below shows.

export const UI_NONE = 0;

/**
 * The few things that look the same in every theme, in the interface layer's
 * fixed colours: the keys of a keyboard, a number on one of the project's
 * colours, and the black a game is shown on.
 */
export const FIXED_BLACK = 1;
export const FIXED_GREY = 9;
export const FIXED_WHITE = 10;

export const BG = theme.back;
export const FG = theme.text;
export const GUTBG = theme.bar;
export const GUTFG = theme.textDim;
export const FOOTBG = theme.bar;
export const FOOTFG = theme.textDim;
export const CURFG = theme.text; // cursor colour
export const LINEBG = theme.raised; // subtle current-line highlight
export const SELBG = theme.on; // selection
export const KWCOL = theme.codeKeyword; // keywords
export const STRCOL = theme.codeString; // strings
export const COMCOL = theme.codeComment; // comments
export const NUMCOL = theme.codeNumber; // numbers
export const TRAILBG = theme.held; // trailing whitespace
export const MATCHBG = theme.focus; // find match highlight
export const BRACKETBG = theme.over; // matching bracket highlight
export const GUIDECOL = theme.raised; // indent guide
export const SCROLLBG = theme.raised; // scrollbar track
export const SCROLLFG = theme.textDim; // scrollbar thumb
export const ADDCOL = theme.ok; // added line indicator
export const MODCOL = theme.mark1; // modified line indicator
export const FILETABBG = theme.bar; // the bar of the open files
export const GRIDC = theme.raised; // sprite/map grid lines
export const PANELBG = theme.panel; // panel background (distinct from header/footer)
export const SEPC = theme.edge; // separator / panel grid lines

// ─── Tab names ───────────────────────────────────────────────────────────────

export const TAB_CODE = 0;
export const TAB_FONT = 1;
export const TAB_SPRITES = 2;
export const TAB_MAP = 3;
export const TAB_SCENE = 4;
export const TAB_SFX = 5;
export const TAB_MUSIC = 6;
export const TAB_GAME = 7;

/** The largest zoom of the map view. */
export const MAP_ZOOM_MAX = 4;

/** The smallest zoom of the map view, where a tile is still a pixel or more: an eighth. */
export const MAP_ZOOM_LEAST = 1 / 8;

/** A tile's size on screen, in editor pixels, that the map view opens at or just below. */
export const MAP_OPEN_TILE = 24;

/** How many recently used tiles and stamps the map tab keeps. */
export const MAP_RECENT_MAX = 12;

/** How many open folders of the FILES pane are read back from the editor's settings. */
export const FILES_OPEN_MAX = 256;
export const TAB_NAMES = ['CODE', 'FONT', 'SPRITES', 'MAP', '3D', 'SFX', 'MUSIC', 'GAME'];

// ─── Bracket / auto-close tables ─────────────────────────────────────────────

export const AUTO_CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
export const BRACKET_PAIRS: Record<string, string> = {
    '(': ')',
    ')': '(',
    '[': ']',
    ']': '[',
    '{': '}',
    '}': '{',
};
// rainbow brackets
export const BRACKET_COLORS = [
    theme.error,
    theme.mark2,
    theme.mark1,
    theme.mark5,
    theme.mark6,
    theme.mark4,
];

// ─── JS keywords for syntax highlighting ─────────────────────────────────────

export const KEYWORDS = new Set([
    'break',
    'case',
    'catch',
    'class',
    'const',
    'continue',
    'debugger',
    'default',
    'delete',
    'do',
    'else',
    'export',
    'extends',
    'false',
    'finally',
    'for',
    'function',
    'if',
    'import',
    'in',
    'instanceof',
    'let',
    'new',
    'null',
    'of',
    'return',
    'super',
    'switch',
    'this',
    'throw',
    'true',
    'try',
    'typeof',
    'undefined',
    'var',
    'void',
    'while',
    'with',
    'yield',
]);
