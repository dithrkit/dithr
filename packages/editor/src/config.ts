// ─── dithr editor ─────────────────────────────────────────────────────────────
//
// A minimal text editor built on the dithr fantasy console engine.
// Text is measured in the editor's font (useFont below), never with fixed
// glyph sizes.
//
// Shortcuts (Cmd on macOS, Ctrl elsewhere):
//   Mod+O   Keys to the files       Mod+S   Save file
//   Mod+Z   Undo                    Mod+Y / Mod+Shift+Z   Redo
//   Mod+X   Cut (selection/line)    Mod+C   Copy (selection/line)
//   Mod+V   Paste                   Mod+A   Select all
//   Mod+D   Duplicate line          Mod+Shift+D  Duplicate selection
//   Mod+Shift+K  Delete line        Mod+/   Toggle line comment
//   Mod+F   Find                    Mod+H   Find & replace
//   Mod+G   Go to line
//   Mod+Left/Right  Word navigation
//   Mod+Shift+Up/Down  Move line    Mod+Shift+Enter  Insert line above
//   Mod+Backspace  Delete word left Mod+Delete  Delete word right
//   Tab   Indent selection   Shift+Tab  Dedent selection   Esc  Clear sel
//   Mod+Tab / Mod+Shift+Tab  Cycle open files
//   Mod+W   Close current file tab
//   Home  Smart home (toggle col 0 / first non-blank)
//   Mod+= / Mod+-  Code text size     Mod+0  Its default
//   Mod+Shift+= / Mod+Shift+-  UI scale   Mod+Shift+0  Automatic (settings.ts)
//   Mod+,   Settings screen (settings_screen.ts)
//   Double-click  Select word        Triple-click  Select line
//
// Features:  Bracket matching & rainbow colorization, indent guides,
//   minimap, scrollbar, modified line indicators, smooth scrolling,
//   persistent find highlights, smart auto-indent after {, tab rendering
//
// ──────────────────────────────────────────────────────────────────────────────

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
export const FILES_W = 150; // the FILES pane of the code tab
export const SEARCH_W = 220; // the SEARCH pane in its place
export const SIDE_SHUT_W = 14; // the strip that column is when folded away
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

export const GUTTER = 5; // chars for line numbers
export const MINIMAP_W = 10; // minimap width in pixels
export const SCROLLBAR_W = 2; // scrollbar width in pixels
export const DIVIDER_GRAB = 4; // pixels across a divider that the mouse can grab

export let TAB = '  '; // soft tab: the shared indent setting's spaces (useIndent)

/** Indent code by a number of spaces: a setting shared in cart.json. */
export function useIndent(spaces: number): void {
    TAB = ' '.repeat(spaces);
}
export const SCROLL_MARGIN = 4; // lines of context kept above/below cursor

// ─── Editor palette ──────────────────────────────────────────────────────────
//
// The interface layer's fixed 16 colours (the engine's overlay palette).
// Colour 0 is see-through: the project content on the layer below shows.

export const UI_NONE = 0;
export const UI_BLACK = 1;
export const UI_PANEL = 2; // #111111
export const UI_SHADE = 3; // #222222
export const UI_RAISED = 4; // #333333
export const UI_DARK_BLUE = 5;
export const UI_DARK_PURPLE = 6;
export const UI_DARK_GREEN = 7;
export const UI_DARK_GREY = 8;
export const UI_LIGHT_GREY = 9;
export const UI_WHITE = 10;
export const UI_RED = 11;
export const UI_ORANGE = 12;
export const UI_YELLOW = 13;
export const UI_GREEN = 14;
export const UI_BLUE = 15;
export const UI_PINK = 16;
/** The first of the colours that dev.uiColors gives the interface layer. */
export const UI_OWN = 17;

// ─── Interface colours ───────────────────────────────────────────────────────

export const BG = UI_BLACK;
export const FG = UI_WHITE;
export const GUTBG = UI_DARK_BLUE;
export const GUTFG = UI_LIGHT_GREY;
export const HEADBG = UI_DARK_BLUE;
export const HEADFG = UI_WHITE;
export const FOOTBG = UI_DARK_BLUE;
export const FOOTFG = UI_LIGHT_GREY;
export const CURFG = UI_WHITE; // cursor colour
export const LINEBG = UI_SHADE; // subtle current-line highlight
export const SELBG = UI_DARK_PURPLE; // selection
export const KWCOL = UI_BLUE; // keywords
export const STRCOL = UI_GREEN; // strings
export const COMCOL = UI_DARK_GREY; // comments
export const NUMCOL = UI_ORANGE; // numbers
export const DIRTCOL = UI_RED; // unsaved indicator
export const TRAILBG = UI_DARK_GREY; // trailing whitespace
export const MATCHBG = UI_ORANGE; // find match highlight
export const BRACKETBG = UI_RAISED; // matching bracket highlight
export const GUIDECOL = UI_SHADE; // indent guide
export const SCROLLBG = UI_SHADE; // scrollbar track
export const SCROLLFG = UI_LIGHT_GREY; // scrollbar thumb
export const ADDCOL = UI_GREEN; // added line indicator
export const MODCOL = UI_BLUE; // modified line indicator
export const TABBG = UI_DARK_BLUE; // tab bar background
export const FILETABBG = UI_DARK_BLUE; // file sub-header background (same family as main tab)
export const TABFG = UI_WHITE; // active tab text
export const TABINACT = UI_DARK_GREY; // inactive tab text
export const TABHOV = UI_SHADE; // tab hover background
export const GRIDC = UI_SHADE; // sprite/map grid lines
export const PANELBG = UI_PANEL; // panel background (distinct from header/footer)
export const SEPC = UI_RAISED; // separator / panel grid lines

// ─── Tab names ───────────────────────────────────────────────────────────────

export const TAB_CODE = 0;
export const TAB_SPRITES = 1;
export const TAB_MAP = 2;
export const TAB_SFX = 3;
export const TAB_MUSIC = 4;
export const TAB_GAME = 5;

/** The largest zoom of the map view; the smallest is 1. */
export const MAP_ZOOM_MAX = 4;

/** A tile's size on screen, in editor pixels, that the map view opens at or just below. */
export const MAP_OPEN_TILE = 24;

/** How many recently used tiles and stamps the map tab keeps. */
export const MAP_RECENT_MAX = 12;

/** How many open folders of the FILES pane are read back from the editor's settings. */
export const FILES_OPEN_MAX = 256;
export const TAB_NAMES = ['CODE', 'SPRITES', 'MAP', 'SFX', 'MUSIC', 'GAME'];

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
export const BRACKET_COLORS = [UI_RED, UI_ORANGE, UI_BLUE, UI_GREEN, UI_YELLOW, UI_PINK]; // rainbow brackets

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
