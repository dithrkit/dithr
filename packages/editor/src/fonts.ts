// ─── A font of the cart's own ────────────────────────────────────────────────
//
// What a font is, its file, and what can be done to its letters, with nothing
// of the editor's: tests/js/test_fonts.js runs it alone. A font and its letters
// are never changed in place: every change gives a new one, so that the history
// can keep them as they are (font_data.ts).

import { fitName } from './fit_name.js';

/** The characters every font has, and the tab shows: the printable ones of ASCII, from the space on. */
export const CHARS = Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at));

/**
 * Whether a key of a file's letters is one character past ASCII. The engine draws those too, and
 * the tab shows those that a font has or is to have, after the ASCII ones.
 */
export function isWide(char: string): boolean {
    const code = char.codePointAt(0) ?? 0;
    // Half of a surrogate pair is no character
    return [...char].length === 1 && code >= 0xa0 && (code < 0xd800 || code > 0xdfff);
}

/** The engine's limits: a letter's width and a font's height, and the pixels after a letter. */
export const SIZE_MAX = 32;
export const GAP_MAX = 16;

/** A font's name is at most this many bytes. */
export const FONT_NAME_MAX = 31;

/** The names of dithr's own fonts and sizes, which a cart's font can't have. */
const TAKEN = ['xs', 'sm', 'md', 'lg', 'xl', 'mavee', 'mavee mono'];

/** A letter: its width, and the pixels of each row, with the leftmost in bit 31. */
export interface Letter {
    readonly width: number;
    readonly rows: readonly number[];
}

/** The letters of a weight that are drawn, by character. */
export type Letters = ReadonlyMap<string, Letter>;

export interface Font {
    readonly name: string;
    readonly height: number;
    /** Empty pixels after each letter. */
    readonly gap: number;
    /** The row that letters stand on, counted from the top. */
    readonly baseline: number;
    /** The width of every letter, or 0 when each has its own. */
    readonly mono: number;
    /** The rows the guides of the editor are over. */
    readonly lines: { readonly capitals: number; readonly small: number };
    /** The slant: rows above `right` lean right, those from `left` on lean left. Null for none. */
    readonly italic: { readonly right: number; readonly left: number } | null;
    readonly letters: Letters;
    readonly bold: Letters | null;
    /** Characters past ASCII that were added to it, drawn or not, in the order of their codes. */
    readonly more: string;
    /** What else its file has, kept as it is: its other fields, and letters the engine leaves out. */
    readonly rest: {
        readonly fields: Readonly<Record<string, unknown>>;
        readonly letters: readonly (readonly [string, unknown])[];
        readonly bold: readonly (readonly [string, unknown])[];
    };
}

/** The styles that the tab shows a font in, as gfx.font names them. */
export const STYLES = ['regular', 'bold', 'italic'] as const;
export type Style = 0 | 1 | 2;
export const REGULAR = 0;
export const BOLD = 1;
export const ITALIC = 2;

// ─── A new font ──────────────────────────────────────────────────────────────

/** Where the guides of a font start out: the capitals reach most of the way down, the small ones half. */
function linesFor(baseline: number): Font['lines'] {
    const capitals = Math.min(Math.floor(baseline / 8), baseline - 1);
    return { capitals, small: Math.min(capitals + Math.ceil(baseline / 4), baseline - 1) };
}

/** The baseline the engine gives a font that names none: a sixth of its height is below it. */
function baselineFor(height: number): number {
    return Math.max(height - Math.floor((height + 3) / 6), 1);
}

/** Where the slant of a font starts out: the top third leans right, what is below the middle left. */
export function slantFor(font: Font): { right: number; left: number } {
    const tall = font.baseline - font.lines.capitals;
    const right = font.lines.capitals + Math.max(1, Math.round(tall / 4));
    const left = Math.max(right, Math.round(font.baseline - tall / 3));
    // The line of the capitals can be as low as the foot
    return { right: Math.min(right, font.height), left: Math.min(left, font.height) };
}

/** A font with nothing drawn. */
export function newFont(name: string): Font {
    return {
        name,
        height: 10,
        gap: 1,
        baseline: 8,
        mono: 0,
        lines: { capitals: 1, small: 3 },
        italic: null,
        letters: new Map(),
        bold: null,
        more: '',
        rest: { fields: {}, letters: [], bold: [] },
    };
}

/** What is wrong with a font's name, or '' if nothing is; `others` are those of the other fonts. */
export function fontNameError(name: string, others: readonly string[]): string {
    if (name === '') return 'Give it a name';
    if (fitName(name, FONT_NAME_MAX) !== name) return 'That name is too long';
    if (TAKEN.includes(name)) return `${name} is a name of dithr's own`;
    if (others.includes(name)) return `There is a font ${name}`;
    return '';
}

// ─── Its file ────────────────────────────────────────────────────────────────

/** What is wrong with a font's file, thrown while it is read. */
class Wrong extends Error {}

/** A whole number of a file's between two others; `fallback` when it has none. */
function whole(
    value: unknown,
    least: number,
    most: number,
    what: string,
    fallback?: number,
): number {
    if ((value === undefined || value === null) && fallback !== undefined) return fallback;
    if (Number.isInteger(value) && (value as number) >= least && (value as number) <= most) {
        return value as number;
    }
    throw new Wrong(`${what} is not a whole number from ${least} to ${most}`);
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The rows of a letter's text. */
function readRows(text: unknown, height: number, what: string): number[] {
    const words = typeof text === 'string' ? text.split(' ').filter((word) => word !== '') : [];

    if (words.length !== height) {
        throw new Wrong(`${what} has ${words.length} rows, and the font's height is ${height}`);
    }
    return words.map((word) => {
        if (/^([0-9a-f]{2}){1,4}$/i.test(word)) return parseInt(word.padEnd(8, '0'), 16);
        throw new Wrong(`${what} has a row that is not 2, 4, 6 or 8 hex digits: ${word}`);
    });
}

/** The pixels a letter of a width has room for, in a row. */
function widthMask(width: number): number {
    return (-1 << (32 - width)) >>> 0;
}

/** The columns that the rows of a letter reach over, from its left edge: 0 for none. */
function reach(rows: readonly number[]): number {
    const all = rows.reduce((sum, row) => sum | row, 0);
    // The lowest lit bit is the pixel furthest to the right
    return all === 0 ? 0 : Math.clz32(all & -all) + 1;
}

/** A letter of a file's. In a mono font its own width is not needed. */
function readLetter(value: unknown, height: number, mono: number, what: string): Letter {
    const entry = isObject(value) ? value : {};
    const rows = readRows(entry.rows, height, what);

    if (mono > 0) {
        const own = Number.isInteger(entry.width) ? (entry.width as number) : mono;
        const kept = own >= 1 && own <= SIZE_MAX ? own : mono;
        return { width: Math.max(kept, reach(rows)), rows };
    }
    const width = whole(
        entry.width,
        1,
        SIZE_MAX,
        `The width of ${what[0].toLowerCase()}${what.slice(1)}`,
    );
    if (reach(rows) > width) throw new Wrong(`${what} has pixels past its width, ${width}`);
    return { width, rows };
}

/** The letters of a file's `letters` or `bold`, and what is there that the engine leaves out. */
function readLetters(
    value: unknown,
    field: string,
    height: number,
    mono: number,
): { known: Letters; rest: [string, unknown][] } {
    const known = new Map<string, Letter>();
    const rest: [string, unknown][] = [];

    if (!isObject(value)) throw new Wrong(`It has no "${field}"`);
    for (const [char, entry] of Object.entries(value)) {
        const what = field === 'bold' ? `The bold ${char}` : `The letter ${char}`;
        if (CHARS.includes(char)) known.set(char, readLetter(entry, height, mono, what));
        else if (!readWide(known, char, entry, height, mono)) rest.push([char, entry]);
    }
    return { known, rest };
}

/** Read a letter past ASCII; false for one with a mistake, which doesn't stop the font. */
function readWide(
    known: Map<string, Letter>,
    char: string,
    entry: unknown,
    height: number,
    mono: number,
): boolean {
    if (!isWide(char)) return false;
    try {
        known.set(char, readLetter(entry, height, mono, `The letter ${char}`));
        return true;
    } catch (err) {
        if (err instanceof Wrong) return false;
        throw err;
    }
}

/** The guides of a file's, or where they start out. The engine has no use for them. */
function readLines(value: unknown, baseline: number, height: number): Font['lines'] {
    const first = linesFor(baseline);
    const given = isObject(value) ? value : {};
    const line = (name: 'capitals' | 'small'): number => {
        const row = given[name];
        const isRow = Number.isInteger(row) && (row as number) >= 0 && (row as number) <= height;
        return isRow ? (row as number) : first[name];
    };
    return { capitals: line('capitals'), small: line('small') };
}

/** The slant of a file's. */
function readItalic(value: unknown, height: number): Font['italic'] {
    if (value === undefined || value === null) return null;
    if (!isObject(value)) throw new Wrong('"italic" is not an object');
    const right = whole(value.right, 0, height, '"right" of "italic"');
    return { right, left: whole(value.left, right, height, '"left" of "italic"') };
}

/** The fields of a file that are read into a font. */
const FIELDS = [
    'name',
    'height',
    'gap',
    'baseline',
    'width',
    'lines',
    'italic',
    'letters',
    'bold',
    'more',
];

function fontFrom(text: string): Font {
    let file: unknown;

    try {
        file = JSON.parse(text);
    } catch (err) {
        throw new Wrong(`It is not JSON: ${(err as Error).message}`);
    }
    if (!isObject(file)) throw new Wrong('It is not a JSON object');
    const { name } = file;
    if (typeof name !== 'string' || name === '') throw new Wrong('It has no "name"');
    if (fitName(name, FONT_NAME_MAX) !== name) {
        throw new Wrong(`Its name is longer than ${FONT_NAME_MAX} bytes`);
    }
    const height = whole(file.height, 1, SIZE_MAX, '"height"');
    const gap = whole(file.gap, 0, GAP_MAX, '"gap"', 1);
    const baseline = whole(file.baseline, 1, height, '"baseline"', baselineFor(height));
    const mono = whole(file.width, 1, SIZE_MAX, '"width"', 0);
    const italic = readItalic(file.italic, height);
    const letters = readLetters(file.letters, 'letters', height, mono);
    const hasBold = file.bold !== undefined && file.bold !== null;
    const bold = hasBold ? readLetters(file.bold, 'bold', height, mono) : null;

    return {
        name,
        height,
        gap,
        baseline,
        mono,
        lines: readLines(file.lines, baseline, height),
        italic,
        letters: letters.known,
        bold: bold?.known ?? null,
        more: typeof file.more === 'string' ? inOrder([...file.more].filter(isWide)).join('') : '',
        rest: {
            fields: Object.fromEntries(
                Object.entries(file).filter(([field]) => !FIELDS.includes(field)),
            ),
            letters: letters.rest,
            bold: bold?.rest ?? [],
        },
    };
}

/** Read a font's file, or say what is wrong with it: the engine would not load it. */
export function readFont(text: string): { font: Font; wrong: '' } | { font: null; wrong: string } {
    try {
        return { font: fontFrom(text), wrong: '' };
    } catch (err) {
        if (err instanceof Wrong) return { font: null, wrong: err.message };
        throw err;
    }
}

/** The first row of a letter with a pixel in it, and the row after the last. */
function extent(letter: Letter | undefined): [number, number] | null {
    if (!letter || isBlank(letter)) return null;
    const lit = letter.rows.map((row) => row !== 0);
    return [lit.indexOf(true), lit.lastIndexOf(true) + 1];
}

/** A font from one of dithr's own, `file` as the engine gives it. Its lines are where its letters are. */
export function fontOf(name: string, file: object): Font {
    const font = fontFrom(JSON.stringify({ ...file, name }));
    const [capitals, baseline] = extent(font.letters.get('H')) ?? [0, font.baseline];
    const [small] = extent(font.letters.get('x')) ?? [capitals];
    return { ...font, baseline, lines: { capitals, small } };
}

/** A letter's rows as its file has them: two digits for every 8 pixels of its width. */
function rowsText({ width, rows }: Letter): string {
    const digits = Math.ceil(width / 8) * 2;
    return rows.map((row) => row.toString(16).padStart(8, '0').slice(0, digits)).join(' ');
}

/** The lines of a file for the letters of a weight: one for each, in the order of the code points. */
function lettersText(letters: Letters, rest: Font['rest']['letters']): string {
    const wide = [...letters.keys()].filter(isWide);
    wide.sort((one, two) => one.codePointAt(0)! - two.codePointAt(0)!);
    const lines = [...CHARS.filter((char) => letters.has(char)), ...wide].map((char) => {
        const letter = letters.get(char)!;
        return `${JSON.stringify(char)}: { "width": ${letter.width}, "rows": "${rowsText(letter)}" }`;
    });
    for (const [char, entry] of rest) {
        // One with a mistake, drawn since: of two, the engine would load the last
        if (letters.has(char)) continue;
        lines.push(`${JSON.stringify(char)}: ${JSON.stringify(entry)}`);
    }
    if (lines.length === 0) return '{}';
    return `{\n${lines.map((line) => `        ${line}`).join(',\n')}\n    }`;
}

/** A font as its file has it. */
export function fontText(font: Font): string {
    const { lines, italic } = font;
    const fields: [string, string][] = [
        ['name', JSON.stringify(font.name)],
        ['height', String(font.height)],
        ['gap', String(font.gap)],
        ['baseline', String(font.baseline)],
    ];
    if (font.mono > 0) fields.push(['width', String(font.mono)]);
    fields.push(['lines', `{ "capitals": ${lines.capitals}, "small": ${lines.small} }`]);
    if (italic) fields.push(['italic', `{ "right": ${italic.right}, "left": ${italic.left} }`]);
    const toDraw = pastAscii(font).filter((char) => !font.letters.has(char));
    if (toDraw.length > 0) fields.push(['more', JSON.stringify(toDraw.join(''))]);
    for (const [field, value] of Object.entries(font.rest.fields)) {
        fields.push([field, JSON.stringify(value)]);
    }
    fields.push(['letters', lettersText(font.letters, font.rest.letters)]);
    if (font.bold) fields.push(['bold', lettersText(font.bold, font.rest.bold)]);
    return `{\n${fields.map(([field, value]) => `    ${JSON.stringify(field)}: ${value}`).join(',\n')}\n}\n`;
}

/** Characters in the order of their code points, each once. */
export function inOrder(chars: readonly string[]): string[] {
    return [...new Set(chars)].sort((one, two) => one.codePointAt(0)! - two.codePointAt(0)!);
}

/** What pastAscii gave for each font. */
const pastOf = new WeakMap<Font, readonly string[]>();

/** The characters past ASCII that a font has, in either weight, and those added to it to be drawn. */
export function pastAscii(font: Font): readonly string[] {
    const known = pastOf.get(font);
    if (known) return known;
    const drawn = [...font.letters.keys(), ...(font.bold?.keys() ?? [])].filter(isWide);
    const chars = inOrder([...font.more, ...drawn]);
    pastOf.set(font, chars);
    return chars;
}

/** How much of a text lettersIn takes apart at a time: all of a long one would fill the memory. */
const PIECE = 4096;

/**
 * The characters past ASCII in a text that a font can have letters for, in the order of their
 * codes: no spaces or unseen marks.
 */
export function lettersIn(text: string): string[] {
    const found = new Set<string>();
    let at = 0;
    while (at < text.length) {
        let end = Math.min(at + PIECE, text.length);
        // Not between a letter and its accent, nor in the middle of a character
        while (end < text.length && /[\p{M}\udc00-\udfff]/u.test(text[end])) end++;
        const piece = text.slice(at, end);
        at = end;
        if (!/[^\0-\x7f]/.test(piece)) continue;
        for (const char of piece.normalize('NFC')) {
            if (found.has(char) || !isWide(char)) continue;
            if (/^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u.test(char)) found.add(char);
        }
    }
    return inOrder([...found]);
}

/** Letters as a text that lettersIn gives them back from: an accent alone is not put on another. */
export function textOf(letters: readonly string[]): string {
    return letters.map((char) => (/^\p{M}$/u.test(char) ? ` ${char}` : char)).join('');
}

/** A font that is to have more characters past ASCII: they are there to be drawn. */
export function withMore(font: Font, chars: string): Font {
    return { ...font, more: inOrder([...font.more, ...[...chars].filter(isWide)]).join('') };
}

/** A font without a character past ASCII: not drawn in it, nor waiting to be. */
export function withoutChar(font: Font, char: string): Font {
    const less = (letters: Letters): Letters =>
        new Map([...letters].filter(([key]) => key !== char));
    return {
        ...font,
        letters: less(font.letters),
        bold: font.bold && less(font.bold),
        more: [...font.more].filter((one) => one !== char).join(''),
    };
}

/** The letter that an accented one is drawn from, as `e` for `é`, or '' for one with no other in it. */
export function plainOf(char: string): string {
    const [plain] = char.normalize('NFD');
    return plain === char ? '' : plain;
}

/** Small letters that are not what their capital gives in lower case, and use it all the same. */
const ODD_SMALL = 'µßıſς';

/** The capital that the engine draws for a small letter that a font lacks, or '' for none. */
export function capitalOf(char: string): string {
    // The usual capital of this one is two letters
    const capital = char === 'ß' ? 'ẞ' : char.toUpperCase();
    if (capital === char || [...capital].length > 1) return '';
    return capital.toLowerCase() === char || ODD_SMALL.includes(char) ? capital : '';
}

/**
 * Whether a font that has these characters shows a small letter as its capital. An ASCII one, as
 * the I for a Turkish ı, stands for a letter past ASCII only in a font with others of those.
 */
export function showsCapital(
    has: { has(char: string): boolean },
    char: string,
    more: boolean,
): boolean {
    const capital = capitalOf(char);
    return has.has(capital) && (more || isWide(capital) || !isWide(char));
}

// ─── A letter ────────────────────────────────────────────────────────────────

/** A letter with no pixels. */
export function emptyLetter(width: number, height: number): Letter {
    return { width, rows: new Array(height).fill(0) };
}

/** Whether a letter has no pixel. */
export function isBlank(letter: Letter): boolean {
    return letter.rows.every((row) => row === 0);
}

export function hasPixel(letter: Letter, x: number, y: number): boolean {
    return x >= 0 && x < SIZE_MAX && (((letter.rows[y] ?? 0) << x) & 0x80000000) !== 0;
}

/** A letter with one pixel lit, or not; the same one when it is so already, or is outside it. */
export function setPixel(letter: Letter, x: number, y: number, lit: boolean): Letter {
    if (x < 0 || x >= SIZE_MAX || y < 0 || y >= letter.rows.length) return letter;
    if (hasPixel(letter, x, y) === lit) return letter;
    const rows = [...letter.rows];
    const bit = 0x80000000 >>> x;
    rows[y] = (lit ? rows[y] | bit : rows[y] & ~bit) >>> 0;
    // In a mono font a pixel may lie past the width the letter would have by itself
    return { width: Math.max(letter.width, lit ? x + 1 : 0), rows };
}

/** A letter at another width: pixels that have no room are gone. */
export function withWidth(letter: Letter, width: number): Letter {
    const mask = widthMask(width);
    return { width, rows: letter.rows.map((row) => (row & mask) >>> 0) };
}

/** Fill the pixels that hang together with the one at a place, up to `width` columns. */
export function fillFrom(
    letter: Letter,
    x: number,
    y: number,
    lit: boolean,
    width: number,
): Letter {
    const todo = [[x, y]];
    let next = letter;

    if (hasPixel(letter, x, y) === lit) return letter;
    while (todo.length > 0) {
        const [col, row] = todo.pop()!;
        if (col < 0 || col >= width || row < 0 || row >= letter.rows.length) continue;
        if (hasPixel(next, col, row) === lit) continue;
        next = setPixel(next, col, row, lit);
        todo.push([col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]);
    }
    return next;
}

/** The pixels of a letter moved; null when one would be outside `width` columns or its rows. */
export function nudged(letter: Letter, dx: number, dy: number, width: number): Letter | null {
    const { rows } = letter;
    const height = rows.length;
    const mask = widthMask(width);
    const moved: number[] = new Array(height).fill(0);

    for (let row = 0; row < height; row++) {
        const bits = (rows[row] & mask) >>> 0;
        if (bits === 0) continue;
        const shifted = (dx >= 0 ? bits >>> dx : bits << -dx) >>> 0;
        const back = (dx >= 0 ? shifted << dx : shifted >>> -dx) >>> 0;
        const to = row + dy;
        if (back !== bits || (shifted & ~mask) !== 0 || to < 0 || to >= height) return null;
        moved[to] = shifted;
    }
    return { width: Math.max(letter.width, reach(moved)), rows: moved };
}

/** A letter turned left to right in `width` columns. */
export function flippedX(letter: Letter, width: number): Letter {
    let next = emptyLetter(letter.width, letter.rows.length);
    letter.rows.forEach((_, y) => {
        for (let x = 0; x < width; x++) {
            if (hasPixel(letter, x, y)) next = setPixel(next, width - 1 - x, y, true);
        }
    });
    return next;
}

/** A letter turned upside down where it is: between its highest pixel and its lowest. */
export function flippedY(letter: Letter): Letter {
    const lit = letter.rows.flatMap((row, at) => (row === 0 ? [] : [at]));
    if (lit.length === 0) return letter;
    const ends = lit[0] + lit[lit.length - 1];
    return { ...letter, rows: letter.rows.map((_, at) => letter.rows[ends - at] ?? 0) };
}

/** A letter as wide as its pixels are, with none empty at its left; the same one when it has none. */
export function fitted(letter: Letter): Letter {
    if (isBlank(letter)) return letter;
    const left = Math.min(...letter.rows.map((row) => Math.clz32(row)));
    const rows = letter.rows.map((row) => (row << left) >>> 0);
    const width = reach(rows);
    return width === letter.width && left === 0 ? letter : { width, rows };
}

/** A letter with its strokes a pixel wider, to draw a bold one from. */
export function thickened(letter: Letter): Letter {
    const width = Math.min(letter.width + (isBlank(letter) ? 0 : 1), SIZE_MAX);
    const mask = widthMask(width);
    return { width, rows: letter.rows.map((row) => ((row | (row >>> 1)) & mask) >>> 0) };
}

/** A letter with another number of rows: they are added, or cut, at the foot. */
function withHeight(letter: Letter, height: number): Letter {
    const rows = Array.from({ length: height }, (_, at) => letter.rows[at] ?? 0);
    return { ...letter, rows };
}

/** A letter of another font, whose letters stand on row `baseline`, for this one. */
export function stoodOn(letter: Letter, baseline: number, font: Font): Letter {
    const down = font.baseline - baseline;
    const rows = Array.from({ length: font.height }, (_, at) => letter.rows[at - down] ?? 0);
    return { ...letter, rows };
}

/** How far a row is moved in italic. */
export function slantOf(font: Font, row: number): number {
    if (!font.italic) return 0;
    return row < font.italic.right ? 1 : row >= font.italic.left ? -1 : 0;
}

// ─── A whole font ────────────────────────────────────────────────────────────

/** The letters of a style: those of italic are the regular ones. */
export function lettersOf(font: Font, style: Style): Letters {
    return style === BOLD ? (font.bold ?? new Map()) : font.letters;
}

/** A font with one letter drawn another way, or with null not drawn. */
export function withLetter(font: Font, style: Style, char: string, letter: Letter | null): Font {
    const letters = new Map(lettersOf(font, style));
    if (letter) letters.set(char, letter);
    else letters.delete(char);
    // One past ASCII is still a character of the font, to be drawn again
    const from = !letter && isWide(char) ? withMore(font, char) : font;
    return style === BOLD ? { ...from, bold: letters } : { ...from, letters };
}

/**
 * About how many bytes keeping a font takes beside the one it was changed into. They share the
 * letters that are the same in both, but each has lists of its own of all it has.
 */
export function keptBytes(font: Font, changed: Font): number {
    let bytes = 0;
    for (const style of [REGULAR, BOLD] as const) {
        const now = lettersOf(changed, style);
        for (const [char, letter] of lettersOf(font, style)) {
            bytes += 160;
            if (now.get(char) !== letter) bytes += 200 + letter.rows.length * 40;
        }
    }
    return bytes;
}

/** Whether a character is as wide as it is high: those of Chinese, Japanese and Korean. */
function isSquare(char: string): boolean {
    return /^[\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff01-\uff60\u{20000}-\u{3ffff}]$/u.test(
        char,
    );
}

/** The width a character has that is not drawn yet, as it is begun. */
export function firstWidth(font: Font, char: string): number {
    if (font.mono > 0) return font.mono;
    if (isSquare(char)) return font.height;
    const part = char === ' ' ? font.height / 3 : font.height / 2;
    return Math.min(SIZE_MAX, Math.max(1, char === ' ' ? Math.floor(part) : Math.ceil(part)));
}

/** How many columns of a character show. */
export function shownWidth(font: Font, style: Style, char: string): number {
    if (font.mono > 0) return font.mono;
    // One with an accent begins as wide as the plain one
    const like = font.letters.get(char) ?? font.letters.get(plainOf(char));
    const regular = like?.width ?? firstWidth(font, char);
    return lettersOf(font, style).get(char)?.width ?? regular;
}

/** A font with every letter, regular and bold, changed. */
function eachLetter(font: Font, change: (letter: Letter) => Letter): Font {
    const all = (letters: Letters): Letters =>
        new Map([...letters].map(([char, letter]) => [char, change(letter)]));
    return { ...font, letters: all(font.letters), bold: font.bold && all(font.bold) };
}

/** A font with another number of rows, added or cut at the foot. What is marked stays on them. */
export function resized(font: Font, height: number): Font {
    const { lines, italic } = font;
    return {
        ...eachLetter(font, (letter) => withHeight(letter, height)),
        height,
        baseline: Math.min(font.baseline, height),
        lines: {
            capitals: Math.min(lines.capitals, height),
            small: Math.min(lines.small, height),
        },
        italic: italic && {
            right: Math.min(italic.right, height),
            left: Math.min(italic.left, height),
        },
    };
}

/** Whether a letter of the font has a pixel in a row. */
function usesRow(font: Font, row: number): boolean {
    return [...font.letters.values(), ...(font.bold?.values() ?? [])].some(
        (letter) => letter.rows[row] !== 0,
    );
}

/** A font with every letter a row up or down, and the guides with them; null when one has no room. */
export function shifted(font: Font, dy: -1 | 1): Font | null {
    if (usesRow(font, dy < 0 ? 0 : font.height - 1)) return null;
    const move = (row: number, least = 0): number =>
        Math.max(least, Math.min(font.height, row + dy));
    return {
        ...eachLetter(font, (letter) => ({
            ...letter,
            rows: letter.rows.map((_, at) => letter.rows[at - dy] ?? 0),
        })),
        baseline: move(font.baseline, 1),
        lines: { capitals: move(font.lines.capitals), small: move(font.lines.small) },
        italic: font.italic && { right: move(font.italic.right), left: move(font.italic.left) },
    };
}

/** A font with every letter as wide as its pixels are. */
export function allFitted(font: Font): Font {
    return eachLetter(font, fitted);
}

/** A font with its bold letters put off. One past ASCII that only they had is there to be drawn. */
export function withoutBold(font: Font): Font {
    return { ...withMore(font, pastAscii(font).join('')), bold: null };
}

/** A font with the bold letters it had before, but for those taken out of it since. */
export function boldAgain(font: Font, bold: Letters): Font {
    const has = new Set(pastAscii(font));
    return { ...font, bold: new Map([...bold].filter(([char]) => !isWide(char) || has.has(char))) };
}

/** A font with bold letters, each made from the regular one. */
export function withBold(font: Font): Font {
    const bold = new Map([...font.letters].map(([char, letter]) => [char, thickened(letter)]));
    return { ...font, bold };
}

/** The width that a font is given when it becomes mono: that of its widest letter. */
export function widest(font: Font): number {
    const widths = [...font.letters.values(), ...(font.bold?.values() ?? [])].map(
        (letter) => letter.width,
    );
    return Math.max(...(widths.length > 0 ? widths : [firstWidth(font, 'n')]));
}
