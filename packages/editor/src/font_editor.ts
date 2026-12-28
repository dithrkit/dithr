// ─── The FONT tab ────────────────────────────────────────────────────────────
//
// What the mouse and the keys do to the letter and the font chosen, and what
// the panes ask for. The tab is laid out by font_layout.ts, the panes are
// font_panes.ts, the canvas font_view.ts. The fonts, their history and their
// files are font_data.ts, and what can be done to a letter fonts.ts.

import { openFile } from './buffer.js';
import { dropButtons, stepButtons, twoButtons } from './buttons.js';
import { command } from './commands.js';
import { TAB_CODE, TAB_FONT } from './config.js';
import {
    chooseFont,
    chooseNext,
    chosenEntry,
    chosenFont,
    deleteFont,
    duplicateFont,
    editFont,
    fontBefore,
    makeMissing,
    redoFont,
    revertFont,
    saveFontToDisk,
    settleFont,
    strokeFont,
    switchBold,
    undoFont,
} from './font_data.js';
import { GRID_COLS, canvasRect, fontShell } from './font_layout.js';
import {
    NAME_FIELD,
    STYLE_NAMES,
    drawFontPane,
    drawFontsPane,
    drawGamePane,
    drawLetterPane,
    drawLettersPane,
    drawTryPane,
    endName,
    gameCode,
    gridChars,
} from './font_panes.js';
import type { FontAsk, FontsAsk, LetterAsk, LettersAsk } from './font_panes.js';
import { drawCanvas, fontBoard, lineAt, lineUnder, onEdge, pixelAt } from './font_view.js';
import type { FontBoard, LineName } from './font_view.js';
import {
    BOLD,
    CHARS,
    ITALIC,
    REGULAR,
    SIZE_MAX,
    allFitted,
    emptyLetter,
    fillFrom,
    fitted,
    flippedX,
    flippedY,
    isBlank,
    isWide,
    lettersOf,
    nudged,
    pastAscii,
    plainOf,
    resized,
    setPixel,
    shifted,
    shownWidth,
    slantFor,
    stoodOn,
    thickened,
    widest,
    withLetter,
    withoutChar,
    withWidth,
} from './fonts.js';
import type { Font, Letter, Style } from './fonts.js';
import { clamp, modKey, status } from './helpers.js';
import { drawFooterText, hintOver } from './hint.js';
import { ICONS } from './icons.js';
import type { Shell } from './layout.js';
import { setShut } from './fold.js';
import { drawFolded } from './fold_pane.js';
import { titleRight } from './pane_layout.js';
import { drawRail } from './rail.js';
import type { RailButton } from './rail.js';
import { askAdd } from './font_add.js';
import { askNewFont } from './font_new.js';
import { plotCircle, plotLine, plotRect } from './raster.js';
import { showTab } from './shell.js';
import { charText } from './stand_in.js';
import { st } from './state.js';
import { askChar, askSure } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';
import { isUnloaded } from './unloaded.js';
import { jumpMade } from './way_back.js';

// ─── The tools ───────────────────────────────────────────────────────────────

/** The tools, in the order of their numbers. */
const FONT_TOOLS: Omit<RailButton, 'on'>[] = [
    { id: 'pen', icon: ICONS.pen, name: 'Pen', key: 'B' },
    {
        id: 'eraser',
        icon: ICONS.eraser,
        name: 'Eraser',
        key: 'E',
        tip: 'The right button erases too',
    },
    { id: 'fill', icon: ICONS.fill, name: 'Fill', key: 'F' },
    { id: 'rect', icon: ICONS.rect, name: 'Rectangle', key: 'R' },
    { id: 'line', icon: ICONS.line, name: 'Line', key: 'L' },
    { id: 'circle', icon: ICONS.circle, name: 'Circle', key: 'O', tip: 'From its middle' },
];
const TOOL_ERASER = 1;
const TOOL_FILL = 2;
const TOOL_RECT = 3;
const TOOL_LINE = 4;

/** The switches of the rail. */
function railSwitches(): RailButton[] {
    return [
        {
            id: 'filled',
            icon: ICONS.filled,
            name: 'Filled shapes',
            key: 'G',
            tip: 'Rectangles and circles',
            on: st.fontFilled,
        },
        {
            id: 'mirrorX',
            icon: ICONS.mirrorX,
            name: 'Mirror left to right',
            key: 'Shift+X',
            on: st.fontMirrorX,
        },
        {
            id: 'mirrorY',
            icon: ICONS.mirrorY,
            name: 'Mirror top to bottom',
            key: 'Shift+Y',
            tip: 'From the top of the capitals to the baseline',
            on: st.fontMirrorY,
        },
    ];
}

/** Do what a button of the rail does. */
function pressRail(id: string): void {
    if (id === 'filled') st.fontFilled = !st.fontFilled;
    else if (id === 'mirrorX') st.fontMirrorX = !st.fontMirrorX;
    else if (id === 'mirrorY') st.fontMirrorY = !st.fontMirrorY;
    else st.fontTool = FONT_TOOLS.findIndex((tool) => tool.id === id);
}

// ─── The letter chosen ───────────────────────────────────────────────────────

/** The width set for a letter that is not drawn yet: it has no place in the font to be kept. */
let begun: { key: string; width: number } | null = null;

function begunKey(): string {
    return `${st.fontPath}\n${st.fontStyle}\n${st.fontChar}`;
}

/** The letter chosen, as a font has it: an empty one when it is not drawn. */
function letterIn(font: Font): Letter {
    const letter = lettersOf(font, st.fontStyle).get(st.fontChar);
    if (letter) return letter;
    const own = begun?.key === begunKey() ? begun.width : 0;
    return emptyLetter(own || shownWidth(font, st.fontStyle, st.fontChar), font.height);
}

/** How many columns of the letter show: as many as can be drawn in. */
function colsOf(font: Font): number {
    return font.mono || letterIn(font).width;
}

/**
 * A font with the letter chosen changed. One left with nothing drawn is not a
 * letter of it any more, but for a space; with `keep` it stays one.
 */
function changed(font: Font, change: (letter: Letter) => Letter | null, keep = false): Font | null {
    const was = letterIn(font);
    const next = change(was);
    if (!next || next === was) return null;
    const stays = keep || st.fontChar === ' ' || !isBlank(next);
    return withLetter(font, st.fontStyle, st.fontChar, stays ? next : null);
}

/** Change the letter chosen, as a step of its own. */
function editLetter(change: (letter: Letter) => Letter | null): void {
    if (st.fontStyle !== ITALIC) editFont((font) => changed(font, change));
}

/** A font with the width of the letter chosen, or in a mono font of them all, another. */
function widened(font: Font, width: number): Font | null {
    const next = clamp(width, 1, SIZE_MAX);

    if (font.mono > 0) return next === font.mono ? null : { ...font, mono: next };
    if (!lettersOf(font, st.fontStyle).has(st.fontChar) && st.fontChar !== ' ') {
        begun = { key: begunKey(), width: next };
        return null;
    }
    return changed(font, (letter) => withWidth(letter, next), true);
}

/** Move the letter by a pixel. */
function nudge(dx: number, dy: number): void {
    const font = chosenFont();
    if (!font || st.fontStyle === ITALIC) return;
    const letter = letterIn(font);

    if (isBlank(letter)) return;
    const next = nudged(letter, dx, dy, colsOf(font));
    if (next) editLetter(() => next);
    else status('It is at the edge');
}

function copyLetter(): void {
    const font = chosenFont();
    const letter = font && lettersOf(font, st.fontStyle).get(st.fontChar);

    if (!font || !letter) {
        status('Nothing is drawn to copy');
        return;
    }
    st.fontClip = { letter, baseline: font.baseline };
    status(`Copied ${charText(st.fontChar)}`);
}

function pasteLetter(): void {
    const clip = st.fontClip;

    if (!clip) status('Nothing to paste');
    else editFont((font) => changed(font, () => stoodOn(clip.letter, clip.baseline, font)));
}

/** Ask which letter to start this one from. */
function askCopy(): void {
    const { fontPath, fontStyle, fontChar } = st;

    askChar(`COPY A LETTER TO ${charText(fontChar)}`, 'COPY', (char) => {
        const font = chosenFont();
        const from = font && lettersOf(font, fontStyle).get(char);
        if (!from || st.fontPath !== fontPath) return `${charText(char)} is not drawn`;
        editLetter(() => from);
        return '';
    });
}

// ─── The font chosen ─────────────────────────────────────────────────────────

/** Choose another letter when the font does not have the one chosen, as after a step back. */
function findChar(font: Font): void {
    const chars = gridChars(font);
    if (chars.includes(st.fontChar)) return;
    const plain = plainOf(st.fontChar);
    st.fontChar = chars.includes(plain) ? plain : 'A';
}

/** Choose a letter. */
function chooseChar(char: string): void {
    const font = chosenFont();
    if (char === st.fontChar || !font || !gridChars(font).includes(char)) return;
    settleFont();
    st.fontChar = char;
}

/** Go through the letters as they are set in LETTERS. */
function stepChar(by: number): void {
    const font = chosenFont();
    if (!font) return;
    const chars = gridChars(font);
    const to = chars.indexOf(st.fontChar) + by;
    // The one place with no letter is after the last of ASCII
    const char = chars[to] ?? chars[to + Math.sign(by)];
    if (char !== undefined) chooseChar(char);
}

function chooseStyle(style: number): void {
    if (style === st.fontStyle) return;
    settleFont();
    st.fontStyle = style as Style;
}

function askGo(): void {
    askChar('GO TO A LETTER', 'GO', (char) => {
        const font = chosenFont();
        if (!font || !gridChars(font).includes(char))
            return 'It is not in the font: + ADD… adds it';
        jumpMade();
        chooseChar(char);
        return '';
    });
}

/** Give the name the keys, or say that FONT has no room for it. */
function rename(): void {
    const font = chosenFont();
    if (!font) return;
    setShut(TAB_FONT, 'left', false);
    if (fontShell(true).fontPane.h > 0) kit.setFocus(NAME_FIELD, true);
    else status('No room for FONT: make the panel smaller to name it');
}

/** Ask, and then take the font out of the project. */
function askDeleteFont(): void {
    const entry = chosenEntry();
    if (!entry) return;
    const { path, font } = entry;
    const name = font ? font.name : path;

    askSure(
        `Delete ${font ? `the font ${name} and its file, ${path}` : path}? Code that uses it stops with an error. It cannot be brought back.`,
        () => {
            if (st.fontPath === path) deleteFont();
        },
    );
}

/** What FONT or LETTER changed last: going on with it is the same step back. */
let asked = '';

/** Go on with a change, or begin another: one made just before is then a step. */
function askOn(what: string): void {
    if (what !== asked) settleFont();
    asked = what;
}

/** Do what FONT asks. A button held, and a name being typed, are one step back. */
function doFont(ask: FontAsk): void {
    const { name, mono, height, baseline, gap } = ask;

    if (name !== undefined) {
        askOn('name');
        strokeFont((font) => ({ ...font, name }));
    }
    if (height !== undefined) {
        askOn('height');
        // From what it was before: rows that are cut are back when it is higher again
        strokeFont(() => {
            const from = fontBefore();
            return from && resized(from, height);
        });
    }
    if (baseline !== undefined) {
        askOn('baseline');
        strokeFont((font) => ({ ...font, baseline }));
    }
    if (gap !== undefined) {
        askOn('gap');
        strokeFont((font) => ({ ...font, gap }));
    }
    if (mono !== undefined) editFont((font) => ({ ...font, mono: mono ? widest(font) : 0 }));
    if (ask.bold !== undefined) switchBold(ask.bold);
    if (ask.italic !== undefined) switchItalic(ask.italic);
}

function switchItalic(on: boolean): void {
    editFont((font) => ({ ...font, italic: on ? slantFor(font) : null }));
    if (!on && st.fontStyle === ITALIC) st.fontStyle = REGULAR;
}

/** Do what LETTER asks. */
function doLetter(ask: LetterAsk): void {
    const { width } = ask;

    if (width !== undefined) {
        askOn('width');
        strokeFont(() => {
            const from = fontBefore();
            return from && widened(from, width);
        });
    }
    if (ask.move) nudge(...ask.move);
    if (ask.flip) flip(ask.flip);
    if (ask.does === 'fit') editLetter(fitted);
    if (ask.does === 'copy') askCopy();
    if (ask.does === 'clear') clearLetter();
    if (ask.does === 'plain') {
        editFont((font) => {
            const plain = lettersOf(font, st.fontStyle).get(plainOf(st.fontChar));
            return plain ? changed(font, () => plain, true) : null;
        });
    }
    if (ask.does === 'regular') {
        editFont((font) => {
            const regular = font.letters.get(st.fontChar);
            return regular ? changed(font, () => thickened(regular), true) : null;
        });
    }
}

function flip(way: 'x' | 'y'): void {
    const font = chosenFont();
    if (!font) return;
    const cols = colsOf(font);
    editLetter((letter) => (way === 'x' ? flippedX(letter, cols) : flippedY(letter)));
}

function clearLetter(): void {
    const char = st.fontChar;
    if (st.fontStyle === ITALIC) return;
    editFont((font) =>
        lettersOf(font, st.fontStyle).has(char) ? withLetter(font, st.fontStyle, char, null) : null,
    );
}

/** Take the letter chosen, one past ASCII, out of the font: the one beside it is chosen then. */
function removeChar(): void {
    const font = chosenFont();
    const char = st.fontChar;
    if (!font || !isWide(char)) return;
    const chars = pastAscii(font);
    const at = chars.indexOf(char);
    editFont((now) => withoutChar(now, char));
    st.fontChar = chars[at + 1] ?? chars[at - 1] ?? CHARS[CHARS.length - 1];
}

/** Do what LETTERS asks. */
function doLetters(ask: LettersAsk): void {
    if (ask.choose !== undefined) chooseChar(ask.choose);
    if (ask.picked === 'go') askGo();
    if (ask.picked === 'add') askAdd();
    if (ask.picked === 'remove') removeChar();
    if (ask.picked === 'fit') editFont(allFitted);
    if (ask.picked === 'up' || ask.picked === 'down') {
        const by = ask.picked === 'up' ? -1 : 1;
        const font = chosenFont();
        if (font && shifted(font, by)) editFont((now) => shifted(now, by));
        else
            status(
                `A letter is at the ${by < 0 ? 'top' : 'foot'}: give the font more height first`,
            );
    }
}

/** Do what FONTS asks. */
function doFonts(ask: FontsAsk): void {
    if (ask.choose !== undefined) chooseFont(ask.choose);
    if (ask.opened || ask.picked === 'rename') rename();
    if (ask.picked === 'new') askNewFont();
    if (ask.picked === 'duplicate') duplicateFont();
    if (ask.picked === 'delete') askDeleteFont();
}

// ─── The keys ────────────────────────────────────────────────────────────────

/** The keys with Ctrl held. */
function chordKeys(shift: boolean): void {
    if (key.btnp(key.S) && !shift) saveFontToDisk();
    else if (key.btnp(key.Z)) (shift ? redoFont : undoFont)();
    else if (key.btnp(key.Y)) redoFont();
    else if (key.btnp(key.C)) copyLetter();
    else if (key.btnp(key.V)) pasteLetter();
    else if (key.btnp(key.D)) duplicateFont();
    else if (key.btnr(key.UP)) chooseNext(-1);
    else if (key.btnr(key.DOWN)) chooseNext(1);
}

/** The keys without Ctrl. */
function plainKeys(shift: boolean): void {
    const codes = key as unknown as Record<string, number>;

    for (const [code, dx, dy] of [
        [key.LEFT, -1, 0],
        [key.RIGHT, 1, 0],
        [key.UP, 0, -1],
        [key.DOWN, 0, 1],
    ]) {
        if (!key.btnr(code)) continue;
        if (shift) nudge(dx, dy);
        else stepChar(dx + dy * GRID_COLS);
    }
    if (key.btnp(key.TAB)) {
        chooseStyle((st.fontStyle + (shift ? STYLE_NAMES.length - 1 : 1)) % STYLE_NAMES.length);
    }
    if (key.btnp(key.F2)) rename();
    if (shift) {
        if (key.btnp(key.H)) flip('x');
        if (key.btnp(key.V)) flip('y');
        if (key.btnp(key.X)) pressRail('mirrorX');
        if (key.btnp(key.Y)) pressRail('mirrorY');
        return;
    }
    const font = chosenFont();
    const by = Number(key.btnr(key.RBRACKET)) - Number(key.btnr(key.LBRACKET));
    if (font && by !== 0 && st.fontStyle !== ITALIC) {
        doLetter({ width: clamp(colsOf(font) + by, 1, SIZE_MAX) });
    }
    if (key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) clearLetter();
    if (key.btnp(key.N)) askGo();
    if (key.btnp(key.G)) pressRail('filled');
    const tool = FONT_TOOLS.find((item) => key.btnp(codes[item.key]));
    if (tool) pressRail(tool.id);
}

// ─── The mouse on the canvas ─────────────────────────────────────────────────

/** Whether the keys are a control's: the press that ends that draws nothing. */
let busy = false;

/** The left and the right button on the canvas. */
const buttons = twoButtons();

/** What a press on the canvas is doing, from where it began; null for none. */
type Drag =
    | { kind: 'draw'; lit: boolean; from: Point; last: Point | null }
    /** The canvas stays as it was while the edge moves: the letter would move under the pointer. */
    | { kind: 'edge'; board: FontBoard }
    | { kind: 'line'; name: LineName };
let drag: Drag | null = null;

interface Point {
    x: number;
    y: number;
}

/** Where the letter is on the canvas. */
function boardOf(shell: Shell, font: Font): FontBoard {
    if (drag?.kind === 'edge') return drag.board;
    return fontBoard(canvasRect(shell.canvasPane), colsOf(font), font.height);
}

/** Whether the canvas has something to draw on: bold letters and a slant may be still to make. */
function hasCanvas(font: Font): boolean {
    if (st.fontStyle === BOLD) return font.bold !== null;
    return st.fontStyle !== ITALIC || font.italic !== null;
}

/** Light a pixel of a letter, or not, and those mirrored from it. */
function plotIn(font: Font, letter: Letter, x: number, y: number, lit: boolean): Letter {
    const cols = colsOf(font);
    const acrossX = cols - 1 - x;
    const acrossY = font.lines.capitals + font.baseline - 1 - y;
    let next = letter;
    const plot = (px: number, py: number): void => {
        if (px >= 0 && px < cols) next = setPixel(next, px, py, lit);
    };

    plot(x, y);
    if (st.fontMirrorX) plot(acrossX, y);
    if (st.fontMirrorY) plot(x, acrossY);
    if (st.fontMirrorX && st.fontMirrorY) plot(acrossX, acrossY);
    return next;
}

/** Draw what a press that goes on draws: from the pixel before, or a shape from the first. */
function drawStroke(stroke: Drag & { kind: 'draw' }, now: Point): void {
    const { lit, from, last } = stroke;
    const tool = st.fontTool;

    if (last && last.x === now.x && last.y === now.y) return;
    stroke.last = now;
    if (tool === TOOL_FILL) {
        if (last) return;
        strokeFont((font) =>
            changed(font, (letter) => fillFrom(letter, now.x, now.y, lit, colsOf(font))),
        );
        return;
    }
    const isShape = tool >= TOOL_RECT;
    const draw = (base: Font): Font | null =>
        changed(base, (letter) => {
            let next = letter;
            const plot = (x: number, y: number): void => {
                next = plotIn(base, next, x, y, lit);
            };
            if (tool === TOOL_RECT) plotRect(from.x, from.y, now.x, now.y, st.fontFilled, plot);
            else if (tool === TOOL_LINE) plotLine(from.x, from.y, now.x, now.y, plot);
            else if (isShape) {
                const radius = Math.round(Math.hypot(now.x - from.x, now.y - from.y));
                plotCircle(from.x, from.y, radius, st.fontFilled, plot);
            } else plotLine((last ?? now).x, (last ?? now).y, now.x, now.y, plot);
            return next;
        });

    strokeFont((font) => {
        if (!isShape) return draw(font);
        // A shape is drawn anew, over the letter as it was
        const base = fontBefore();
        return base && (draw(base) ?? base);
    });
}

/** Begin what a press does where it went down. */
function beginDrag(board: FontBoard, font: Font, right: boolean): void {
    const x = mouse.x();
    const y = mouse.y();

    // A press can come in the frame that ends the one before: each is a step of its own
    settleFont();
    if (!right) {
        const name = lineUnder(board, font, st.fontStyle, x, y);
        if (name) {
            drag = { kind: 'line', name };
            return;
        }
        if (st.fontStyle !== ITALIC && onEdge(board, colsOf(font), x)) {
            drag = { kind: 'edge', board };
            return;
        }
    }
    const at = pixelAt(board, x, y);
    if (at.x < 0 || at.x >= colsOf(font) || at.y < 0 || at.y >= font.height) return;
    if (st.fontStyle === ITALIC) {
        status('Italic is the regular letters, leaning: draw them in REGULAR', 4);
        return;
    }
    drag = { kind: 'draw', lit: !right && st.fontTool !== TOOL_ERASER, from: at, last: null };
}

/** A font with one of its lines at another row. */
function lineMoved(font: Font, name: LineName, row: number): Font {
    const at = (least: number, most: number): number => clamp(row, least, most);
    const { height, lines, italic } = font;

    if (name === 'baseline') return { ...font, baseline: at(1, height) };
    if (name === 'capitals' || name === 'small') {
        return { ...font, lines: { ...lines, [name]: at(0, height) } };
    }
    if (!italic) return font;
    return name === 'right'
        ? { ...font, italic: { ...italic, right: at(0, italic.left) } }
        : { ...font, italic: { ...italic, left: at(italic.right, height) } };
}

/** Go on with the press: the pointer may have moved. */
function goOnDrag(board: FontBoard): void {
    const line = lineAt(board, mouse.x(), mouse.y());

    if (!drag) return;
    if (drag.kind === 'draw') drawStroke(drag, pixelAt(board, mouse.x(), mouse.y()));
    else if (drag.kind === 'edge') {
        // From the letter as it was: what is cut off is back when it is wider again
        strokeFont((font) => {
            const base = fontBefore();
            return base && (widened(base, line.col) ?? (base === font ? null : base));
        });
    } else {
        const { name } = drag;
        strokeFont((font) => {
            const next = lineMoved(font, name, line.row);
            return rowOf(next, name) === rowOf(font, name) ? null : next;
        });
    }
}

/** The row that one of a font's lines is at. */
function rowOf(font: Font, name: LineName): number {
    if (name === 'baseline') return font.baseline;
    if (name === 'capitals' || name === 'small') return font.lines[name];
    return font.italic?.[name] ?? 0;
}

/** The presses on the canvas. */
function canvasPresses(shell: Shell, font: Font): void {
    const area = canvasRect(shell.canvasPane);
    const board = boardOf(shell, font);

    if (busy) {
        dropButtons(buttons);
        drag = null;
    }
    // A menu or a pop-up may lie over the canvas: a press on it is not the canvas's to take
    if (kit.overlayOpen()) return;
    const left = ui.press('fontCanvas', area);
    const right = ui.press('fontCanvas', area, mouse.RIGHT);
    if (busy) return;
    const press = stepButtons(buttons, left, right, false);
    if (press.pressed) beginDrag(board, font, buttons.hold?.right ?? false);
    if (press.held) goOnDrag(board);
    else drag = null;
}

// ─── Update ──────────────────────────────────────────────────────────────────

/** End the typing of a name, which FONT does itself while it is drawn. */
function leaveName(): void {
    const name = endName();

    if (name !== null) strokeFont((font) => ({ ...font, name }));
}

/** Leaving the tab ends what is being drawn. */
export function leaveFonts(): void {
    dropButtons(buttons);
    drag = null;
    leaveName();
    settleFont();
}

export function updateFontEditor(): void {
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const font = chosenFont();
    if (font) findChar(font);
    const shell = fontShell(font !== null);

    // Before another font can be chosen: the name is this one's. With no font there is no FONT
    if (!font || shell.fontPane.h === 0) leaveName();
    busy = kit.typing() || kit.overlayOpen();
    // Once neither the mouse nor the keys are changing the font, the change is one step back
    if (!drag && !mouse.btn(mouse.LEFT) && !kit.typing()) settleFont();

    if (command('undo')) undoFont();
    if (command('redo')) redoFont();

    hintOver(shell.fontsPane, 'Click: choose  Double-click: name');
    if (font) hintOver(shell.lettersPane, 'Click or arrows: choose  N: go to one');
    if (font && hasCanvas(font)) {
        hintOver(
            canvasRect(shell.canvasPane),
            st.fontStyle === ITALIC
                ? 'Drag a label: where the slant changes'
                : `${buttonsText()}  Drag the green edge: the width  Drag a label: its line`,
        );
    }
    if (!busy) {
        if (key.btnp(key.ESCAPE)) {
            // The press that goes on is given up, with what it drew
            dropButtons(buttons);
            drag = null;
            revertFont();
        } else if (!buttons.hold) {
            // While a press draws, the keys wait
            const alt = key.btn(key.LALT) || key.btn(key.RALT);
            if (modKey()) chordKeys(shift);
            else if (!alt && font) plainKeys(shift);
        }
    }
    const now = chosenFont();
    if (now && hasCanvas(now)) canvasPresses(shell, now);
    else drag = null;
}

// ─── Draw ────────────────────────────────────────────────────────────────────

/** What the two buttons do on the regular letters with the tool chosen, as a hint. */
function buttonsText(): string {
    return st.fontTool === TOOL_ERASER ? 'Click: erase' : 'Click: draw  Right-click: erase';
}

/** The status bar: the font, the letter, the pixel under the pointer. */
function drawFooter(footer: DithrRect, font: Font | null, aim: Point | null): void {
    if (!font) {
        drawFooterText(footer, 'No font');
        return;
    }
    const parts = [font.name, charText(st.fontChar)];
    // The italic letters are not drawn: they are the regular ones, leaning
    if (st.fontStyle === ITALIC) parts.push('italic, from the regular letters');
    if (aim) parts.push(`${aim.x},${aim.y}`);
    drawFooterText(footer, parts.join(' · '));
}

/** The pixel under the pointer, when it is on the letter. */
function aimed(board: FontBoard, font: Font): Point | null {
    const { rect } = board;
    const x = mouse.x();
    const y = mouse.y();
    if (x < rect.x || x >= rect.x + rect.w || y < rect.y || y >= rect.y + rect.h) return null;
    const at = pixelAt(board, x, y);
    return at.x >= 0 && at.x < colsOf(font) && at.y >= 0 && at.y < font.height ? at : null;
}

/** What to draw over: the regular letter under a bold one, and the plain one under one with an accent. */
function ghostOf(font: Font, style: Style): Letter | null {
    if (style === ITALIC) return null;
    const regular = style === BOLD ? font.letters.get(st.fontChar) : undefined;
    return regular ?? lettersOf(font, style).get(plainOf(st.fontChar)) ?? null;
}

/** Draw CANVAS; the pixel that the pointer is on, or null. */
function drawCanvasPane(shell: Shell, font: Font, covered: boolean): Point | null {
    const { canvasPane } = shell;
    const style = st.fontStyle;
    const free = !covered && !kit.blocked() && !kit.overlayOpen();

    kit.pane('fontCanvasPane', canvasPane, 'CANVAS');
    const cols = colsOf(font);
    const text = `${charText(st.fontChar)}  ${cols} wide`;
    kit.label(titleRight(canvasPane, kit.textW(text) + 4), text, { kind: 'dim' });
    const styleAt = {
        ...titleRight(canvasPane, 0),
        x: canvasPane.x + kit.size.inner + kit.textW('CANVAS') + kit.size.pad,
        w: kit.choiceW(STYLE_NAMES),
    };
    const picked = kit.choice('fontStyle', styleAt, STYLE_NAMES, style, {
        name: 'Style',
        key: 'Tab',
        does: 'Regular, bold, italic',
        tip: 'What the canvas, LETTERS and TRY IT show',
        disabled: covered,
    });

    const rect = canvasRect(canvasPane);
    if (!hasCanvas(font)) {
        const isBold = style === BOLD;
        const make = kit.emptyState(
            'fontMake',
            rect,
            isBold ? `${font.name} has no bold letters` : `${font.name} does not lean`,
            {
                detail: isBold
                    ? 'They start as the regular ones a pixel thicker, for you to draw on.'
                    : 'Italic is your regular letters: rows near the top move a pixel right, those at the foot left.',
                button: isBold ? 'MAKE THEM' : 'MAKE IT LEAN',
                disabled: covered,
            },
        );
        if (make.pressed) (isBold ? switchBold : switchItalic)(true);
        if (picked.changed) chooseStyle(picked.value);
        return null;
    }
    const board = boardOf(shell, font);
    const x = mouse.x();
    const y = mouse.y();
    const inside = free && kit.pointerIn(rect);
    let aim = inside ? aimed(board, font) : null;
    let lit: 'edge' | LineName | null = null;
    if (drag?.kind === 'edge') lit = 'edge';
    else if (drag?.kind === 'line') lit = drag.name;
    else if (inside && !drag) {
        lit = lineUnder(board, font, style, x, y);
        if (!lit && style !== ITALIC && onEdge(board, cols, x)) lit = 'edge';
    }
    if (lit || style === ITALIC) aim = null;
    const isDrawn = lettersOf(font, style).has(st.fontChar);
    kit.clipPush(rect);
    drawCanvas(board, {
        font,
        style,
        char: st.fontChar,
        letter: letterIn(font),
        cols,
        ghost: isDrawn ? null : ghostOf(font, style),
        aim,
        lit,
    });
    kit.clipPop();
    if (picked.changed) chooseStyle(picked.value);
    return aim;
}

/** Draw what is in place of the tab's panes when there is no font to show. */
function drawNone(rect: DithrRect, disabled: boolean): void {
    const entry = chosenEntry();

    kit.fill(rect, kit.theme.panel);
    if (!entry) {
        const none = kit.emptyState('fontNone', rect, 'This cart has no font of its own', {
            detail: 'Draw one letter by letter, or start from a copy of one of dithr\'s.\nYour code uses it by its name: gfx.font("title")',
            button: '+ NEW FONT',
            disabled,
        });
        if (none.pressed) askNewFont();
        return;
    }
    if (isUnloaded(entry.path)) {
        const bad = kit.emptyState('fontBad', rect, `${entry.path} has an error in it`, {
            detail: `${entry.wrong}.\nNothing is saved over it until it is a font again.`,
            tone: 'error',
            button: 'OPEN IT IN CODE',
            disabled,
        });
        if (!bad.pressed) return;
        openFile(entry.path);
        showTab(TAB_CODE);
        return;
    }
    const gone = kit.emptyState('fontGone', rect, `${entry.path} is not there`, {
        detail: 'cart.json lists it. Make it, with no letters yet, or delete it from the list.',
        tone: 'error',
        button: 'MAKE IT',
        disabled,
    });
    if (gone.pressed) makeMissing();
}

/**
 * Draw the FONT tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawFontEditor(covered: boolean): void {
    const font = chosenFont();
    if (font) findChar(font);
    const shell = fontShell(font !== null);
    const fonts = shell.fontsPane.h > 0 ? drawFontsPane(shell.fontsPane, covered) : {};

    if (!font) {
        drawNone(shell.nonePane, covered);
        drawFooter(shell.footer, null, null);
        doFonts(fonts);
        return;
    }
    const style = st.fontStyle;
    const aim = drawCanvasPane(shell, font, covered);
    const tools = FONT_TOOLS.map((item, at) => ({ ...item, on: at === st.fontTool }));
    const rail = drawRail('fontTools', shell.rail, tools, railSwitches(), covered);
    const { fontPane, lettersPane, letterPane, tryPane, gamePane } = shell;
    const about = fontPane.h > 0 ? drawFontPane(fontPane, font, covered) : {};
    const letters = lettersPane.h > 0 ? drawLettersPane(lettersPane, font, style, covered) : {};
    drawFolded(shell.leftShut, { tab: TAB_FONT, side: 'left' }, { disabled: covered });
    drawFolded(shell.rightShut, { tab: TAB_FONT, side: 'right' }, { disabled: covered });
    const letter =
        letterPane.h > 0 ? drawLetterPane(letterPane, font, style, colsOf(font), covered) : {};
    let copied = false;
    if (tryPane.h > 0) {
        drawTryPane(tryPane, font, style, covered);
        copied = drawGamePane(gamePane, font, style, covered);
    }
    drawFooter(shell.footer, font, aim);

    if (copied) {
        sys.clipboardSet(`${gameCode(font, style).join('\n')}\n`);
        status('Copied the code');
    }
    if (rail !== null) pressRail(rail);
    // Of the letter and the font shown: before another is chosen
    doLetter(letter);
    doFont(about);
    doLetters(letters);
    doFonts(fonts);
}
