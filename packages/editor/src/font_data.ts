// ─── The project's fonts ─────────────────────────────────────────────────────
//
// The fonts are the files that cart.json lists in `fonts`. This module has
// them as they are, the one chosen and the letter of it, every change made to
// it, the history of those changes, and the files. The engine, and the game
// that plays, get a font anew with each change.
//
// Only the font chosen can have changes that are not saved: it is saved before
// another is shown. The history is one for them all, and going back to a
// change of another font shows that one.

import { fitName } from './fit_name.js';
import { cartBroken } from './cart_files.js';
import { closeFile } from './buffer.js';
import { fileThere, isFileAt, normalPath, readText, removeText, writeText } from './fileio.js';
import {
    BOLD,
    boldAgain,
    FONT_NAME_MAX,
    REGULAR,
    fontNameError,
    fontOf,
    fontText,
    keptBytes,
    newFont,
    readFont,
    withBold,
    withoutBold,
} from './fonts.js';
import type { Font, Letter, Style } from './fonts.js';
import { status, statusError } from './helpers.js';
import { setFonts } from './json_edit.js';
import { pushAsset } from './live.js';
import { files } from './project.js';
import { assetSaved, checkFiles, hasConflict, rewriteFile } from './save.js';
import { st } from './state.js';
import { clearUnloaded, isUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** One of the project's fonts. */
export interface FontEntry {
    /** Its file, as cart.json lists it. */
    path: string;
    /** Null when the file is not there, or is not a font. */
    font: Font | null;
    /** What is wrong with the file, when it is there and is not one. */
    wrong: string;
    /** The engine has it: not when another font has its name. */
    live: boolean;
}

let entries: FontEntry[] = [];

/** The project's fonts, in the order of cart.json. */
export function fontList(): readonly FontEntry[] {
    return entries;
}

function entryAt(path: string): FontEntry | undefined {
    return entries.find((entry) => entry.path === path);
}

/** The font chosen as the project has it, one that did not load too; null when there is none. */
export function chosenEntry(): FontEntry | null {
    return entryAt(st.fontPath) ?? null;
}

/** The font chosen, to show and to change; null when there is none, or it did not load. */
export function chosenFont(): Font | null {
    const entry = chosenEntry();
    return entry && !isUnloaded(entry.path) ? entry.font : null;
}

/** Whether the project file at a path is one of the fonts. */
export function isFontFile(path: string): boolean {
    return entries.some((entry) => isFileAt(entry.path, path));
}

/** The names of the fonts other than the one at a path. */
function otherNames(path: string): string[] {
    return entries.flatMap((entry) => (entry.path !== path && entry.font ? [entry.font.name] : []));
}

/** What is wrong with a name for the font chosen, or '' if nothing is. */
export function nameWrong(name: string): string {
    return fontNameError(name, otherNames(st.fontPath));
}

/** The most fonts a cart has. */
export function fontsMax(): number {
    return sys.limit('maxFonts');
}

// ─── The engine ──────────────────────────────────────────────────────────────

/** Give the engine a font as it is now. */
function give(entry: FontEntry): void {
    entry.live = entry.font !== null && dev.setFont(entry.path, fontText(entry.font));
}

/** Give the engine those it would not take before: the name that was in their way may be gone. */
function giveOthers(): void {
    for (const entry of entries) if (!entry.live && entry.font) give(entry);
}

/** Give the engine a font as it is now, and the game that plays. */
function putFont(entry: FontEntry): void {
    give(entry);
    giveOthers();
    pushAsset('font');
}

/** Give the engine the fonts that cart.json lists, as their files are, and the changes to the one chosen. */
function loadEngine(): void {
    const failed = dev.loadFonts(entries.map(({ path }) => path));
    const chosen = chosenEntry();

    for (const entry of entries) entry.live = entry.font !== null && !failed.includes(entry.path);
    if (chosen?.font && st.fontDirty) give(chosen);
    giveOthers();
}

// ─── Changes, and their history ──────────────────────────────────────────────

/** A font as it was before a change, and the letter that was shown. */
export interface FontStep {
    path: string;
    font: Font;
    char: string;
    style: Style;
    bytes: number; // about what it takes to keep
}

/** How many steps can be taken back. */
const STEPS_MAX = 100;

/**
 * ... and about how much they take together, of the editor's 64 MB: with thousands of letters in a
 * font there are fewer steps. The newest is kept even if it alone is over.
 */
const STEPS_MAX_BYTES = 12 * 1024 * 1024;

/** The font as it was before the change that goes on: a drag, or a name being typed. */
let before: FontStep | null = null;

/** The font chosen as a step has it. */
function stepOf(font: Font): FontStep {
    return { path: st.fontPath, font, char: st.fontChar, style: st.fontStyle, bytes: 0 };
}

/** The font that the change that goes on began with, or the one chosen. */
export function fontBefore(): Font | null {
    return before && before.path === st.fontPath ? before.font : chosenFont();
}

/** Make the font chosen another, here and in the game that plays. */
function setFont(font: Font): void {
    const entry = chosenEntry();

    if (!entry || entry.font === font) return;
    entry.font = font;
    st.fontDirty = true;
    putFont(entry);
}

/** End the change that goes on: it is one step back, if it changed anything. */
export function settleFont(): void {
    const step = before;
    const now = step && entryAt(step.path)?.font;

    before = null;
    if (!step || !now || now === step.font || fontText(now) === fontText(step.font)) return;
    st.fontUndoStack.push({ ...step, bytes: keptBytes(step.font, now) });
    let bytes = st.fontUndoStack.reduce((sum, kept) => sum + kept.bytes, 0);
    while (
        st.fontUndoStack.length > STEPS_MAX ||
        (bytes > STEPS_MAX_BYTES && st.fontUndoStack.length > 1)
    ) {
        bytes -= st.fontUndoStack.shift()!.bytes;
    }
    st.fontRedoStack = [];
}

/** Give the change that goes on up: the font is as it was before it. */
export function revertFont(): void {
    const step = before;

    before = null;
    if (step && step.path === st.fontPath) setFont(step.font);
}

/** Change the font chosen as part of what goes on, which settleFont ends. Null changes nothing. */
export function strokeFont(change: (font: Font) => Font | null): void {
    const font = chosenFont();
    const next = font && change(font);

    if (!font || !next || next === font) return;
    if (!before) before = stepOf(font);
    setFont(next);
}

/** Change the font chosen as a step of its own. */
export function editFont(change: (font: Font) => Font | null): void {
    settleFont();
    strokeFont(change);
    settleFont();
}

/** Take the last change back, or make it again, on the font it was made to. */
function stepHistory(from: FontStep[], to: FontStep[], done: string): void {
    const step = from[from.length - 1];
    const entry = step && entryAt(step.path);

    if (!step || !entry?.font) {
        status(`Nothing to ${done.toLowerCase()}`);
        return;
    }
    const elsewhere = step.path !== st.fontPath;
    if (elsewhere && !chooseFont(step.path)) return;
    from.pop();
    to.push({ ...step, font: entry.font });
    st.fontChar = step.char;
    st.fontStyle = step.style;
    setFont(step.font);
    status(elsewhere ? `${done} in ${step.font.name}` : done);
}

export function undoFont(): void {
    settleFont();
    stepHistory(st.fontUndoStack, st.fontRedoStack, 'Undo');
}

export function redoFont(): void {
    settleFont();
    stepHistory(st.fontRedoStack, st.fontUndoStack, 'Redo');
}

/** The bold letters each font had when they were put off: DRAWN gives them back. */
const boldWas = new Map<string, NonNullable<Font['bold']>>();

/** Forget the changes made to the font at a path: its file was read again, or is gone. */
function forget(path: string): void {
    boldWas.delete(path);
    if (before?.path === path) before = null;
    st.fontUndoStack = st.fontUndoStack.filter((step) => step.path !== path);
    st.fontRedoStack = st.fontRedoStack.filter((step) => step.path !== path);
}

// ─── The one chosen ──────────────────────────────────────────────────────────

/** Save the font chosen before another is, if it has edits; false if that failed. */
function putAway(): boolean {
    settleFont();
    if (!st.fontDirty) return true;
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    if (!st.fontDirty) return true;
    return !hasConflict(st.fontPath) && saveFontToDisk(true);
}

/** Show the font at a path; false when the one shown could not be saved first. */
export function chooseFont(path: string): boolean {
    if (path === st.fontPath) return true;
    if (!entryAt(path) || !putAway()) return false;
    st.fontPath = path;
    return true;
}

/** Show the font before the one chosen, or after it. */
export function chooseNext(step: number): void {
    const next = entries[entries.findIndex(({ path }) => path === st.fontPath) + step];
    if (next) chooseFont(next.path);
}

// ─── The files ───────────────────────────────────────────────────────────────

/** Write the font chosen to its file, or to another path. `quiet` says nothing when it went well. */
export function saveFontToDisk(quiet = false, path = st.fontPath): boolean {
    const font = chosenEntry()?.font;

    if (!font || refuseSave(path)) return false;
    const ok = writeText(path, fontText(font));
    if (path === st.fontPath) st.fontDirty = !ok;
    assetSaved(path, ok);
    if (!quiet && ok) status(`Font ${font.name} saved`);
    return ok;
}

/** The font in the text of a file. One with nothing in it has none, and nothing wrong either. */
function fontIn(text: string | undefined): { font: Font | null; wrong: string } {
    return text?.trim() ? readFont(text) : { font: null, wrong: '' };
}

/** Read the font in a file: one that has something else in it is not saved over. */
function readEntry(path: string): FontEntry {
    const { font, wrong } = fontIn(readText(path));

    if (wrong === '') clearUnloaded(path);
    else markUnloaded(path);
    return { path, font, wrong, live: false };
}

/**
 * Bring the fonts in step with the list in cart.json: at the start, and when
 * that file changes. While it has an error in it they stay as they are.
 */
export function listFonts(): void {
    if (cartBroken() || readText('cart.json') === undefined) return;
    const paths = [...new Set(files.fonts)].slice(0, fontsMax());
    if (paths.join('\n') === entries.map(({ path }) => path).join('\n')) return;

    // The one chosen is not listed any more: its edits go to its file, which stays. With that
    // changed on disk as well the person is asked first, and the list waits for the answer
    if (st.fontDirty && !paths.includes(st.fontPath)) {
        if (hasConflict(st.fontPath)) return;
        saveFontToDisk(true);
    }
    for (const { path } of entries) if (!paths.includes(path)) forget(path);
    entries = paths.map((path) => {
        const known = entryAt(path);
        if (known) return known;
        const entry = readEntry(path);
        if (isUnloaded(path))
            statusError(`Could not load ${path}: the editor will not save over it`);
        return entry;
    });
    if (!chosenEntry()) {
        st.fontPath = entries[0]?.path ?? '';
        st.fontDirty = false;
    }
    loadEngine();
    pushAsset('font');
}

/**
 * Read a font again from its file, which has changed: `text` is what is in it,
 * or undefined when it is gone. False when it is not a font.
 */
export function reloadFont(path: string, text: string | undefined): boolean {
    const entry = entries.find((item) => isFileAt(item.path, path));
    if (!entry) return false;
    const { font, wrong } = fontIn(text);

    entry.wrong = wrong;
    // The edits of before were to what was in it then
    forget(entry.path);
    if (entry.path === st.fontPath) st.fontDirty = false;
    // With an error in it the game keeps the font it had, so that a mistake does not stop it
    if (wrong !== '') return false;
    entry.font = font;
    if (font) putFont(entry);
    // The game that plays keeps one that is gone. Two that had each other's names are read together
    if (!font || !entry.live) loadEngine();
    if (font) pushAsset('font');
    return true;
}

/** What is wrong with a font that was read, for the status bar, or ''. */
export function fontClash(path: string): string {
    const entry = entries.find((item) => isFileAt(item.path, path));
    if (!entry?.font || entry.live) return '';
    return fontNameError(entry.font.name, otherNames(entry.path));
}

/** The files that were moved have other paths now: the fonts in them go with their edits. */
export function moveFonts(moved: (path: string) => string): void {
    const follow = (step: FontStep): FontStep => ({ ...step, path: moved(step.path) });

    for (const entry of entries) entry.path = moved(entry.path);
    st.fontPath = moved(st.fontPath);
    st.fontUndoStack = st.fontUndoStack.map(follow);
    st.fontRedoStack = st.fontRedoStack.map(follow);
    if (before) before = follow(before);
    const bolds = [...boldWas];
    boldWas.clear();
    for (const [path, bold] of bolds) boldWas.set(moved(path), bold);
    loadEngine();
}

// ─── New ones, and ones that go ──────────────────────────────────────────────

/** The folder that new fonts are made in. */
const FOLDER = 'fonts';

/** A file name that nothing has, from a font's name. */
function freshPath(name: string): string {
    const base = name.replace(/[^A-Za-z0-9_-]/g, '_');
    let path = `${FOLDER}/${base}.json`;

    for (let count = 2; fileThere(path) || isFontFile(path); count++) {
        path = `${FOLDER}/${base}_${count}.json`;
    }
    return path;
}

/** Set what cart.json lists as the fonts; false if it cannot be written. */
function setList(paths: string[]): boolean {
    if (!rewriteFile('cart.json', (text) => setFonts(text, paths))) return false;
    files.fonts = paths;
    return true;
}

/** Add a font to the project and show it; says what stopped it, or ''. */
function addFont(font: Font): string {
    if (entries.length >= fontsMax()) return `A cart has at most ${fontsMax()} fonts`;
    if (!putAway()) return 'The font shown could not be saved first';
    const path = freshPath(font.name);
    const was = files.fonts;

    if (!setList([...was, path])) return 'cart.json cannot be written: save it first';
    if (!writeText(path, fontText(font))) {
        setList(was);
        return `${path} could not be written`;
    }
    clearUnloaded(path);
    listFonts();
    st.fontPath = path;
    status(`Made ${font.name} in ${path}`);
    return '';
}

/** One of dithr's own fonts. */
export interface BuiltIn {
    size: DithrFontSize;
    family: DithrFontFamily;
}

/**
 * Make a font, with nothing drawn or as a copy of one of dithr's own, and show
 * it; says what stopped it, or ''.
 */
export function makeFont(text: string, from: BuiltIn | null = null): string {
    const name = text.trim();
    const wrong = fontNameError(name, otherNames(''));

    if (wrong) return wrong;
    const file = from && dev.builtInFont(from.size, from.family);
    const stopped = addFont(file ? fontOf(name, file) : newFont(name));
    if (stopped === '') {
        st.fontChar = 'A';
        st.fontStyle = REGULAR;
    }
    return stopped;
}

/** Make the file of the font shown, which is not there or has nothing in it, with nothing drawn. */
export function makeMissing(): void {
    const entry = chosenEntry();
    if (!entry || entry.font || isUnloaded(entry.path)) return;
    const stem = normalPath(entry.path)
        .split('/')
        .pop()!
        .replace(/\.json$/, '');
    const taken = otherNames(entry.path);
    let name = fitName(stem, FONT_NAME_MAX) || 'font';

    for (let count = 2; fontNameError(name, taken) !== ''; count++) name = `font ${count}`;
    entry.font = newFont(name);
    st.fontDirty = true;
    putFont(entry);
    saveFontToDisk();
}

/** Make a second font of the one shown, and show it. */
export function duplicateFont(): void {
    const font = chosenFont();
    if (!font) return;
    const taken = otherNames('');
    const end = (count: number): string => (count === 1 ? ' copy' : ` copy ${count}`);
    let count = 1;
    const named = (): string => fitName(font.name, FONT_NAME_MAX - end(count).length) + end(count);

    while (taken.includes(named())) count++;
    const wrong = addFont({ ...font, name: named() });
    if (wrong) status(wrong, 4);
}

/** Take the font shown out of the project, with its file, and show the one that takes its place. */
export function deleteFont(): void {
    // cart.json may have been edited since the host last looked
    checkFiles(true);
    const entry = chosenEntry();
    if (!entry || hasConflict('cart.json') || hasConflict(entry.path)) return;
    const { path } = entry;
    const at = entries.indexOf(entry);

    // It is taken from cart.json first: a font that is listed has its file
    if (!setList(files.fonts.filter((listed) => listed !== path))) {
        status('cart.json cannot be written: save it first', 4);
        return;
    }
    const there = removeText(path);
    const open = st.openFiles.findIndex((file) => normalPath(file.path) === normalPath(path));
    if (open >= 0) closeFile(open);
    clearUnloaded(path);
    forget(path);
    st.fontDirty = false;
    listFonts();
    st.fontPath = (entries[at] ?? entries[at - 1])?.path ?? '';
    const name = entry.font?.name ?? path;
    status(there && name !== path ? `Deleted ${name} and ${path}` : `Deleted ${name}`);
}

// ─── Bold ────────────────────────────────────────────────────────────────────

/** Give the font chosen bold letters, or take them away. They start as the regular ones, thicker. */
export function switchBold(on: boolean): void {
    const path = st.fontPath;

    editFont((font) => {
        if (on === (font.bold !== null)) return null;
        if (font.bold) boldWas.set(path, font.bold);
        if (!on) return withoutBold(font);
        const was = boldWas.get(path);
        // Those of another height are of no use
        const fits = was && [...was.values()].every(({ rows }) => rows.length === font.height);
        return fits ? boldAgain(font, was) : withBold(font);
    });
    if (!on && st.fontStyle === BOLD) st.fontStyle = REGULAR;
}

/** The letter copied, and the row it stood on. */
export interface LetterClip {
    letter: Letter;
    baseline: number;
}
