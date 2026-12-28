// ─── The panes of the FONT tab ───────────────────────────────────────────────
//
// FONTS, FONT, LETTERS, LETTER, TRY IT and IN YOUR GAME: what they show, and
// the presses on them. What a press asks for is given back, for font_editor.ts
// to do once everything is drawn.

import { TAB_FONT, UI_FONT } from './config.js';
import { chosenEntry, chosenFont, fontList, fontsMax, nameWrong } from './font_data.js';
import type { FontEntry } from './font_data.js';
import { GRID_COLS, GRID_ROWS, hasFoot, letterGrid } from './font_layout.js';
import { missingLetters } from './font_used.js';
import { drawLetter } from './font_view.js';
import {
    BOLD,
    CHARS,
    FONT_NAME_MAX,
    GAP_MAX,
    ITALIC,
    REGULAR,
    SIZE_MAX,
    STYLES,
    isWide,
    lettersOf,
    pastAscii,
    plainOf,
    showsCapital,
} from './fonts.js';
import type { Font, Style } from './fonts.js';
import { MOD_NAME } from './helpers.js';
import { charText, codeName, isReadable, standInOf } from './stand_in.js';
import { columnPane, foldW } from './fold_pane.js';
import type { Column } from './fold_pane.js';
import { paneRow, titleRight } from './pane_layout.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';
import { isUnloaded } from './unloaded.js';

/** The styles as the switches of the tab name them. */
export const STYLE_NAMES = ['REGULAR', 'BOLD', 'ITALIC'];

// ─── FONTS ───────────────────────────────────────────────────────────────────

/** What a press on FONTS asks for. */
export interface FontsAsk {
    choose?: string;
    /** The one chosen was pressed twice: name it. */
    opened?: boolean;
    picked?: 'new' | 'rename' | 'duplicate' | 'delete';
}

/** What is wrong with a font of the list, in a word, or ''. */
function wrongWith(entry: FontEntry): string {
    if (isUnloaded(entry.path)) return 'error';
    if (!entry.font) return 'not there';
    return entry.live ? '' : 'name taken';
}

/** Draw FONTS: the project's fonts, and what is done to a whole one. */
export function drawFontsPane(rect: DithrRect, disabled: boolean): FontsAsk {
    const ask: FontsAsk = {};
    const fonts = fontList();
    const isFull = fonts.length >= fontsMax();
    const none = chosenFont() === null;
    const opts: kit.PaneOpts = {
        disabled,
        menu: [
            { label: 'Rename', key: 'F2', does: 'Name the font', disabled: none },
            {
                label: 'Duplicate',
                key: `${MOD_NAME}+D`,
                does: 'Duplicate the font',
                disabled: none || isFull,
            },
            'line',
            { label: 'Delete…', disabled: chosenEntry() === null },
        ],
    };
    // With no font to show the pane is alone, and does not fold
    const pane = none
        ? kit.pane('fontFonts', rect, 'FONTS', opts)
        : columnPane('fontFonts', rect, 'FONTS', { tab: TAB_FONT, side: 'left' }, opts);
    // + NEW is under the list, as in every pane that lists what the project has
    const high = kit.size.ctrl;
    const foot = paneRow(pane.body, pane.body.y + pane.body.h - high);
    const body = { ...pane.body, h: pane.body.h - high - kit.size.gap };
    const add = kit.button('fontFonts:new', { ...foot, w: kit.buttonW('+ NEW') }, '+ NEW', {
        name: 'New font',
        tip: isFull
            ? `A cart has at most ${fontsMax()} fonts`
            : "With no letters yet, or a copy of one of dithr's",
        disabled: disabled || isFull,
    });
    if (add.pressed) ask.picked = 'new';
    if (pane.picked === 0) ask.picked = 'rename';
    if (pane.picked === 1) ask.picked = 'duplicate';
    if (pane.picked === 3) ask.picked = 'delete';

    const at = fonts.findIndex(({ path }) => path === st.fontPath);
    const list = kit.list(
        'fontList',
        body,
        fonts.length,
        at,
        (row, box, state) => {
            const entry = fonts[row];
            const wrong = wrongWith(entry);
            const side = wrong || `${entry.font?.height} px`;
            const sideW = kit.textW(side);
            const name = { x: box.x + 3, y: box.y, w: box.w - sideW - 12, h: box.h };
            const quiet = state.chosen ? kit.theme.onText : kit.theme.textDim;
            // One that is not a font goes by its file
            const text = entry.font?.name ?? entry.path;
            kit.label(name, text, state.chosen ? { col: kit.theme.onText } : {});
            kit.label({ ...box, w: box.w - 4 }, side, {
                align: 'right',
                col: wrong && !state.chosen ? kit.theme.error : quiet,
            });
        },
        { disabled },
    );
    if (list.changed) ask.choose = fonts[list.chosen].path;
    if (list.opened) ask.opened = true;
    // The arrows are the tab's, not the list's
    if (kit.focus() === 'fontList') kit.setFocus(null);
    return ask;
}

// ─── FONT ────────────────────────────────────────────────────────────────────

/** The field of the font's name: F2 and a double press in FONTS give it the keys. */
export const NAME_FIELD = 'fontName';

/** A name being typed, and the one before it: the font has it while it is one that a font can have. */
let typed: { text: string; from: string } | null = null;

/** The typing has ended: the name to go back to if what was typed cannot be a font's, or null. */
export function endName(): string | null {
    const was = typed;

    typed = null;
    return was && nameWrong(was.text.trim()) !== '' ? was.from : null;
}

/** What a press on FONT, or the typing in it, asks for. */
export interface FontAsk {
    name?: string;
    mono?: boolean;
    height?: number;
    baseline?: number;
    gap?: number;
    bold?: boolean;
    italic?: boolean;
}

const LABEL_W = 56;

/** Draw FONT: what goes for every letter of it. */
export function drawFontPane(rect: DithrRect, font: Font, disabled: boolean): FontAsk {
    const { body } = kit.pane('fontFont', rect, 'FONT');
    const ask: FontAsk = {};
    let top = body.y;
    const row = (text: string): DithrRect => {
        const at = kit.formRow(paneRow(body, top), text, LABEL_W);
        top += kit.size.ctrl + kit.size.gap;
        return at;
    };

    const wrong = typed ? nameWrong(typed.text.trim()) : '';
    const name = kit.textField(NAME_FIELD, row('Name'), typed?.text ?? font.name, {
        max: FONT_NAME_MAX,
        invalid: wrong !== '',
        name: 'Name of the font',
        tip: wrong || 'What your code calls it',
        key: 'F2',
        does: 'Name the font',
        disabled,
    });
    if (name.changed) {
        typed = { text: name.text, from: typed?.from ?? font.name };
        const next = name.text.trim();
        if (nameWrong(next) === '') ask.name = next;
    }
    if (!name.focused) ask.name = endName() ?? ask.name;

    const widths = kit.choice('fontWidths', row('Widths'), ['VARIABLE', 'MONO'], font.mono && 1, {
        name: 'Widths',
        tips: ['Every letter has its own width', 'Every letter is as wide as the others'],
        disabled,
    });
    if (widths.changed) ask.mono = widths.value === 1;
    const number = (
        id: 'height' | 'baseline' | 'gap',
        text: string,
        limits: [number, number],
        tip: string,
    ) => {
        const unit = id === 'baseline' ? undefined : 'px';
        const box = { ...row(text), w: kit.stepperW(2, unit) };
        const next = kit.stepper(`font:${id}`, box, font[id], {
            min: limits[0],
            max: limits[1],
            big: 4,
            unit,
            name: text,
            tip,
            disabled,
        });
        if (next.changed) ask[id] = next.value;
    };
    number('height', 'Height', [1, SIZE_MAX], 'The rows of every letter. Lines are this far apart');
    number('baseline', 'Baseline', [1, font.height], 'The row that letters stand on');
    number('gap', 'Gap', [0, GAP_MAX], 'Empty pixels after each letter');

    const bold = kit.choice('fontBold', row('Bold'), ['NONE', 'DRAWN'], font.bold ? 1 : 0, {
        name: 'Bold',
        tips: ['', 'Letters of their own, which start as the regular ones a pixel thicker'],
        disabled,
    });
    if (bold.changed) ask.bold = bold.value === 1;
    const italic = kit.choice('fontItalic', row('Italic'), ['NONE', 'SLANT'], font.italic ? 1 : 0, {
        name: 'Italic',
        tips: ['', 'The letters you have, leaning. ITALIC over the canvas shows them'],
        disabled,
    });
    if (italic.changed) ask.italic = italic.value === 1;
    return ask;
}

// ─── LETTERS ─────────────────────────────────────────────────────────────────

/** What a press on LETTERS asks for. */
export interface LettersAsk {
    choose?: string;
    picked?: 'go' | 'add' | 'remove' | 'fit' | 'up' | 'down';
}

/** What gridChars gave for each font. */
const gridOf = new WeakMap<Font, readonly (string | undefined)[]>();

/** The characters of LETTERS by their places: those past ASCII begin a row of their own. */
export function gridChars(font: Font): readonly (string | undefined)[] {
    let chars = gridOf.get(font);
    if (!chars) {
        const left = new Array<undefined>(GRID_COLS * GRID_ROWS - CHARS.length).fill(undefined);
        chars = [...CHARS, ...left, ...pastAscii(font)];
        gridOf.set(font, chars);
    }
    return chars;
}

/** The scroll of LETTERS, and the letter that it was last brought to. */
const GRID_SCROLL = 'fontGrid:scroll';
let broughtTo = '';

/**
 * Draw which character a place is for, while its letter is not drawn: the shape that the editor's
 * text has for it, or its code.
 */
export function drawStandIn(cell: DithrRect, char: string, col: number): void {
    if (!isWide(char)) {
        kit.label(cell, char === ' ' ? 'sp' : char, { align: 'center', cut: false, col });
        return;
    }
    const shape = standInOf(char);
    if (shape) {
        const x = cell.x + ((cell.w - shape.width + 1) >> 1);
        const y = cell.y + ((cell.h - shape.rows.length) >> 1);
        drawLetter(shape, shape.width, x, y, 1, col, cell);
        return;
    }
    const code = char.codePointAt(0)!.toString(16).toUpperCase();
    gfx.font('xs');
    const x = cell.x + ((cell.w - gfx.textWidth(code)) >> 1);
    gfx.print(code, x, cell.y + (cell.h >> 1) - 3, col);
    gfx.font(UI_FONT);
}

/** Draw LETTERS: every character a font has or is to have, those that are not drawn in grey. */
export function drawLettersPane(
    rect: DithrRect,
    font: Font,
    style: Style,
    disabled: boolean,
): LettersAsk {
    const ask: LettersAsk = {};
    const letters = lettersOf(font, style);
    const column: Column = { tab: TAB_FONT, side: 'right' };
    const chars = gridChars(font);
    const pane = columnPane('fontLetters', rect, 'LETTERS', column, {
        disabled,
        menu: [
            { label: 'Go to a letter…', key: 'N', does: 'Go to a letter' },
            { label: 'Take the letter out', disabled: !isWide(st.fontChar) },
            'line',
            { label: 'Fit the width of every letter', disabled: font.mono > 0 },
            { label: 'Move every letter up' },
            { label: 'Move every letter down' },
        ],
    });
    const picks: Record<number, LettersAsk['picked']> = {
        0: 'go',
        1: 'remove',
        3: 'fit',
        4: 'up',
        5: 'down',
    };
    if (pane.picked !== null) ask.picked = picks[pane.picked];
    const all = CHARS.length + pastAscii(font).length;
    kit.label(
        { x: rect.x, y: rect.y, w: rect.w - 2 * kit.size.ctrl - foldW(column), h: kit.size.title },
        `${letters.size} of ${all} drawn`,
        { kind: 'dim', align: 'right' },
    );

    const rows = Math.ceil(chars.length / GRID_COLS);
    const { cellW, cellH, ...grid } = letterGrid(rect, rows);
    const foot = { ...grid, y: rect.y + rect.h - kit.size.inner - kit.size.ctrl, h: kit.size.ctrl };
    const addW = kit.buttonW('+ ADD…');
    if (hasFoot(rect)) {
        const add = kit.button('fontLetters:add', { ...foot, w: addW }, '+ ADD…', {
            name: 'Add letters',
            tip: 'Letters past ASCII, such as é or Ж',
            disabled,
        });
        if (add.pressed) ask.picked = 'add';
        const missing = missingLetters(font).length;
        if (missing > 0) {
            const x = foot.x + addW + kit.size.group;
            kit.label({ ...foot, x, w: foot.x + foot.w - x }, `Your game uses ${missing} more`, {
                col: kit.theme.warning,
            });
        }
    }

    // The letter chosen is brought into view when it is another
    const at = chars.indexOf(st.fontChar);
    const top = Math.floor(at / GRID_COLS) * cellH;
    const key = `${st.fontPath} ${st.fontChar} ${rows}`;
    if (key !== broughtTo && at >= 0) {
        const pos = kit.scrollPos(GRID_SCROLL);
        if (top < pos) kit.scrollTo(GRID_SCROLL, top);
        else if (top + cellH > pos + grid.h) kit.scrollTo(GRID_SCROLL, top + cellH - grid.h);
        broughtTo = key;
    }
    const wide = { ...grid, w: grid.w + (rows > GRID_ROWS ? kit.size.bar : 0) };
    const { pos } = kit.scrollArea(GRID_SCROLL, wide, rows * cellH, () => {});
    const res = kit.control('fontGrid', grid, { name: 'Letters', disabled });
    const col = Math.floor(res.x / cellW);
    const under = chars[Math.floor((res.y + pos) / cellH) * GRID_COLS + col];
    // Not past its edges, as a choice there would scroll the next row under the pointer
    const inside = col >= 0 && col < GRID_COLS && res.y >= 0 && res.y < grid.h;
    const over = (res.hover || res.held) && inside ? under : undefined;
    if (res.held && over !== undefined && over !== st.fontChar) ask.choose = over;

    kit.clipPush({ ...grid, h: Math.min(grid.h, rect.y + rect.h - grid.y) });
    const first = Math.floor(pos / cellH) * GRID_COLS;
    const shown = (Math.ceil(grid.h / cellH) + 1) * GRID_COLS;
    chars.slice(first, first + shown).forEach((char, nth) => {
        if (char === undefined) return;
        const cell = {
            x: grid.x + (nth % GRID_COLS) * cellW,
            y: grid.y + Math.floor((first + nth) / GRID_COLS) * cellH - pos,
            w: cellW - 1,
            h: cellH - 1,
        };
        const letter = letters.get(char);
        const isChosen = char === st.fontChar;
        if (isChosen) kit.fill(cell, kit.theme.on);
        else if (char === over) kit.fill(cell, kit.theme.over);
        if (char === ' ' || !letter) {
            const drawn = letter ? kit.theme.textDim : kit.theme.textOff;
            drawStandIn(cell, char, isChosen ? kit.theme.onText : drawn);
            return;
        }
        const cols = font.mono || letter.width;
        // The letters' lines go through the middle of the cells, as tall as capitals are
        const middle = (font.lines.capitals + font.baseline) >> 1;
        const x = cell.x + ((cell.w - cols + 1) >> 1);
        const y = cell.y + (cell.h >> 1) - middle;
        drawLetter(letter, cols, x, y, 1, isChosen ? kit.theme.onText : kit.theme.text, cell);
    });
    const line = grid.y + GRID_ROWS * cellH - pos - 1;
    if (rows > GRID_ROWS) {
        kit.fill({ x: grid.x, y: line, w: grid.w, h: 1 }, kit.theme.raised);
    }
    kit.clipPop();
    return ask;
}

// ─── LETTER ──────────────────────────────────────────────────────────────────

/** What a press on LETTER asks for. */
export interface LetterAsk {
    width?: number;
    move?: [number, number];
    flip?: 'x' | 'y';
    does?: 'fit' | 'copy' | 'clear' | 'regular' | 'plain';
}

/** What a game shows for the letter. */
function shownNote(font: Font, style: Style, char: string): string {
    const letters = lettersOf(font, style);
    const isDrawn = (one: string): boolean => letters.has(one);

    if (style === ITALIC) return 'Italic is the regular letters, leaning';
    if (isDrawn(char)) return font.mono > 0 ? 'The width is that of every letter' : '';
    if (char === ' ') return 'Empty, a third as wide as it is high';
    if (showsCapital(letters, char, [...font.letters.keys()].some(isWide))) {
        return 'Not drawn: a game shows its capital';
    }
    return 'Not drawn: a game shows a box with an X';
}

/** Draw LETTER: the letter's width, and what can be done to the whole of it. */
export function drawLetterPane(
    rect: DithrRect,
    font: Font,
    style: Style,
    cols: number,
    disabled: boolean,
): LetterAsk {
    const char = st.fontChar;
    const ask: LetterAsk = {};
    const title = char === ' ' ? 'space' : isReadable(char) ? char : '';
    const { body } = kit.pane('fontLetter', rect, `LETTER ${title}`);
    const isDrawn = lettersOf(font, style).has(char);
    // Italic has no letters of its own to change
    const off = disabled || style === ITALIC;
    let top = body.y;
    let x = 0;
    const row = (text: string): void => {
        ({ x } = kit.formRow(paneRow(body, top), text, 46));
        top += kit.size.ctrl + kit.size.gap;
    };
    const press = (id: string, text: string, opts: kit.ButtonOpts): boolean => {
        const at = {
            ...paneRow(body, top - kit.size.ctrl - kit.size.gap),
            x,
            w: kit.buttonW(text),
        };
        x += at.w + 2;
        return kit.button(`fontLetter:${id}`, at, text, opts).pressed;
    };

    kit.label(
        { ...body, y: rect.y, h: kit.size.title },
        isWide(char) ? codeName(char) : `code ${char.charCodeAt(0)}`,
        {
            kind: 'dim',
            align: 'right',
        },
    );
    row('Width');
    const wide = kit.stepperW(2, 'px');
    const width = kit.stepper('fontWidth', { ...paneRow(body, body.y), x, w: wide }, cols, {
        min: 1,
        max: SIZE_MAX,
        unit: 'px',
        name: font.mono > 0 ? 'Width of every letter' : 'Width of the letter',
        key: '[ and ]',
        does: 'The letter narrower · wider',
        tip: 'Or drag the green edge on the canvas',
        disabled: off,
    });
    if (width.changed) ask.width = width.value;
    x += wide + kit.size.group;
    const cannotFit = off || !isDrawn || char === ' ' || font.mono > 0;
    if (
        press('fit', 'FIT', {
            name: 'Fit the width',
            tip: 'As wide as what is drawn',
            disabled: cannotFit,
        })
    ) {
        ask.does = 'fit';
    }

    const none = off || !isDrawn;
    row('Move');
    for (const [text, name, move] of [
        ['<', 'Left', [-1, 0]],
        ['>', 'Right', [1, 0]],
        ['^', 'Up', [0, -1]],
        ['v', 'Down', [0, 1]],
    ] as [string, string, [number, number]][]) {
        const opts = {
            name: `Move it ${name.toLowerCase()}`,
            key: `Shift+${name}`,
            // One line of the list of keys is for the four
            does: '',
            disabled: none,
        };
        if (press(`move${name}`, text, opts)) ask.move = move;
    }
    x += kit.size.group;
    kit.label({ ...paneRow(body, top - kit.size.ctrl - kit.size.gap), x }, 'Flip', { kind: 'dim' });
    x += kit.textW('Flip ') + 2;
    if (press('flipX', 'H', { name: 'Flip left to right', key: 'Shift+H', disabled: none })) {
        ask.flip = 'x';
    }
    if (press('flipY', 'V', { name: 'Flip top to bottom', key: 'Shift+V', disabled: none })) {
        ask.flip = 'y';
    }

    row('Start');
    const copyTip = 'Draw it from another letter';
    if (press('copy', 'COPY FROM…', { name: 'Copy a letter here', tip: copyTip, disabled: off })) {
        ask.does = 'copy';
    }
    const plain = plainOf(char);
    if (plain !== '' && lettersOf(font, style).has(plain)) {
        const from = charText(plain);
        const opts = { name: `Start from ${from}`, tip: 'Then draw the accent', disabled: off };
        if (press('plain', `FROM ${from}`, opts)) ask.does = 'plain';
    }
    if (style === BOLD) {
        const opts = {
            name: 'Start from the regular letter',
            tip: 'A pixel thicker',
            disabled: off || !font.letters.has(char),
        };
        if (press('regular', 'FROM REGULAR', opts)) ask.does = 'regular';
    }
    if (press('clear', 'CLEAR', { name: 'Clear the letter', key: 'Delete', disabled: none })) {
        ask.does = 'clear';
    }
    kit.label({ ...body, y: top, h: kit.size.line }, shownNote(font, style, char), { kind: 'dim' });
    return ask;
}

// ─── TRY IT, and IN YOUR GAME ────────────────────────────────────────────────

/** How large the text is shown. */
const SCALES = ['1X', '2X', '3X'];

/** What stands under the text: figures, as games have them. */
const FIGURES = 'HP 12/20   x3   $450   0:59.7   (A) OK?';

/** The longest text to try the font on, in characters. */
export const TRY_MAX = 200;

/** A style that a font has: the one shown, or regular. */
function styleFor(font: Font, style: Style): Style {
    if ((style === BOLD && !font.bold) || (style === ITALIC && !font.italic)) return REGULAR;
    return style;
}

/** Draw TRY IT: a line of text in the font, as a game draws it. */
export function drawTryPane(rect: DithrRect, font: Font, style: Style, disabled: boolean): void {
    const { body } = kit.pane('fontTry', rect, 'TRY IT');
    const scaleAt = titleRight(rect, kit.choiceW(SCALES));
    const fieldX = body.x + kit.textW('TRY IT') + kit.size.gap;
    const field = { ...scaleAt, x: fieldX, w: scaleAt.x - fieldX - kit.size.group };
    const text = kit.textField('fontTryText', field, st.fontTry, {
        max: TRY_MAX,
        hint: 'type something to see it in the font',
        name: 'Text to try',
        disabled,
    });
    st.fontTry = text.text;
    const scale = kit.choice('fontTryScale', scaleAt, SCALES, st.fontTryScale - 1, {
        name: 'Scale of the text',
        disabled,
    });
    st.fontTryScale = scale.value + 1;

    const room = { x: rect.x + 1, y: body.y, w: rect.w - 2, h: rect.y + rect.h - body.y - 1 };
    kit.fill(room, kit.theme.back);
    if (!chosenEntry()?.live) {
        kit.emptyState('fontTryNone', room, 'The game does not get this font', {
            detail: `${nameWrong(font.name)}. Give it another name: your code uses a font by it.`,
            tone: 'error',
        });
        return;
    }
    let top = room.y + 4;
    const line = (words: string, col: number, size: number): void => {
        if (top < room.y + room.h) gfx.print(words, room.x + 5, top, col, size);
        top += (font.height + 2) * size;
    };
    kit.clipPush(room);
    gfx.font(font.name, STYLES[styleFor(font, style)]);
    line(st.fontTry, kit.theme.text, st.fontTryScale);
    if (st.fontTryScale > 1) line(st.fontTry, kit.theme.mark6, 1);
    line(FIGURES, kit.theme.mark1, 1);
    gfx.font(UI_FONT);
    kit.clipPop();
}

/** The code that draws the text of TRY IT in the font. */
export function gameCode(font: Font, style: Style): string[] {
    const name = JSON.stringify(font.name);
    const used = styleFor(font, style);
    const look = used === REGULAR ? '' : `, "${STYLES[used]}"`;
    return [`gfx.font(${name}${look});`, `gfx.print(${JSON.stringify(st.fontTry)}, 8, 8);`];
}

/** Draw IN YOUR GAME: the code that uses the font. True when it is to be copied. */
export function drawGamePane(
    rect: DithrRect,
    font: Font,
    style: Style,
    disabled: boolean,
): boolean {
    const { body } = kit.pane('fontGame', rect, 'IN YOUR GAME');
    const lines = gameCode(font, style);
    const room = { ...body, h: lines.length * kit.size.line + 6 };

    kit.fill(room, kit.theme.back);
    lines.forEach((text, at) => {
        const y = room.y + 3 + at * kit.size.line;
        kit.label({ x: room.x + 4, y, w: room.w - 8, h: kit.size.line }, text);
    });
    const label = 'COPY THE CODE';
    const at = { x: body.x, y: room.y + room.h + 5, w: kit.buttonW(label), h: kit.size.ctrl };
    return kit.button('fontCopyCode', at, label, { tip: 'To paste it in your code', disabled })
        .pressed;
}
