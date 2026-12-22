// ─── New, rename, move, duplicate and delete in the FILES pane ───────────────
//
// What the pane's + NEW button, its three-dots menu and a row dragged onto a
// folder do, to a file or to a folder with all that is in it. A name and the
// folder to move to are asked for in a pop-up; delete always asks.
//
// The cart's own files (cart_files.ts) are no different, but for what goes
// with them: cart.json is given the new path of one it names, and the pop-up
// says so first; the question before a delete says what stops working. Only
// cart.json itself stays where it is, by the name it has.

import { st } from './state.js';
import { closeFile, fileDirty, keptName, openFile } from './buffer.js';
import { CartFile, cartBroken, cartFilesAt, cartFilesIn } from './cart_files.js';
import {
    copyFile,
    deleteFolder,
    fileExists,
    filesUnder,
    listFolder,
    makeFolder,
    moveFile,
    moveFolder,
    normalPath,
    readText,
    removeText,
    sameName,
    writeText,
} from './fileio.js';
import { HIDDEN, MAX_DEPTH, pickRow, projectFiles, projectFolders } from './files_pane.js';
import { status, statusError } from './helpers.js';
import { setPath, setStartMap } from './json_edit.js';
import { resetLevelFiles } from './levels.js';
import { moveFonts } from './font_data.js';
import { files, loadProjectFiles } from './project.js';
import {
    assetDirty,
    checkFiles,
    codeSaved,
    conflictOpen,
    rewriteFile,
    whenDeleted,
} from './save.js';
import * as kit from '../../sdk/uikit/index.js';
import { clearUnloaded, isUnloaded, markUnloaded } from './unloaded.js';

/** A name asked for: of a new file or folder, or another for one there is. */
interface NameOp {
    kind: 'file' | 'folder' | 'rename';
    /** The folder it is in, or is to be in. */
    dir: string;
    /** What is renamed, and whether that is a folder. */
    path: string;
    isDir: boolean;
    text: string;
    error: string;
    /** What else comes of it, said under the name. */
    note: string;
}

/** A folder asked for, to move something to. */
interface MoveOp {
    kind: 'move';
    path: string;
    isDir: boolean;
    /** Where it can go: folders by path, '' first for the project's own. */
    folders: string[];
    at: number;
    error: string;
    note: string;
}

/** What is being asked. */
type FileOp =
    | NameOp
    | MoveOp
    | { kind: 'delete'; path: string; isDir: boolean; text: string }
    | { kind: 'confirm'; text: string; go: string; run: () => void };

let op: FileOp | null = null;

/** How wide the pop-ups are, how tall with no note, and how tall the list of folders is. */
const POP_W = 280;
const POP_H = 84;
const FOLDERS_H = 120;
/** How many characters of a note fit on a line. */
const NOTE_CHARS = 44;
/** The field for the name, and the list of folders. */
const NAME_ID = 'fileOp:name';
const FOLDERS_ID = 'fileOp:folders';
/** The longest name that may be typed. */
const MAX_NAME = 64;
/** How many of the cart's own files a question names one by one. */
const MAX_NAMED = 3;

/** Whether the pane is asking for a name or about a delete: the keys are the question's. */
export function fileOpOpen(): boolean {
    return op !== null;
}

/** What the question that is open says, beside what it asks for. For tests. */
export function fileOpText(): string {
    if (!op) return '';
    return op.kind === 'delete' || op.kind === 'confirm' ? op.text : op.note;
}

/** The file or the folder the question is about, or an empty text. For tests. */
export function fileOpPath(): string {
    return op !== null && 'path' in op ? op.path : '';
}

/** Drop the question, as when its tab is left. */
export function cancelFileOp(): void {
    op = null;
}

/** The folder a path is in, with no slash at its end; '' for the project's own. */
export function dirOf(path: string): string {
    const cut = path.lastIndexOf('/');
    return cut < 0 ? '' : path.slice(0, cut);
}

function nameOf(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}

function join(dir: string, name: string): string {
    return dir ? `${dir}/${name}` : name;
}

/** Where a file's name ends and its extension starts, dot and all; '' for one with none. */
function extOf(path: string): string {
    const name = nameOf(path);
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot) : '';
}

/** A count of things, as text: '1 file', '3 files'. */
function many(count: number, thing: string): string {
    return `${count} ${thing}${count === 1 ? '' : 's'}`;
}

/** A folder as a pop-up shows it. */
function folderLabel(dir: string): string {
    return dir ? `${dir}/` : "The project's own";
}

/** Whether a file keeps its name and its place, and is not deleted here: cart.json. */
export function fixedFile(path: string): boolean {
    return sameName(path) === 'cart.json';
}

/** Whether `path` is the folder `dir` or in it. */
function within(path: string, dir: string): boolean {
    return path === dir || path.startsWith(`${dir}/`);
}

/** What else another name or place for a file or folder brings about, or ''. */
function moveNote(path: string, isDir: boolean): string {
    const own = cartFilesAt(path, isDir);
    const named = own.filter((file) => file.at !== null);
    const found = own.filter((file) => file.at === null);
    const notes: string[] = [];

    if (named.length > 0 && !isDir) {
        notes.push(`It is ${named[0].what}: cart.json will have its new path.`);
    } else if (named.length > 0) {
        const paths = named.length === 1 ? 'its new path' : 'their new paths';
        notes.push(`cart.json names ${many(named.length, 'file')} in it, and will have ${paths}.`);
    }
    for (const file of found) {
        const which = isDir ? `${nameOf(file.path)} in it` : 'It';
        notes.push(`${which} is ${file.what}: from another path, ${file.loss}.`);
    }
    return notes.join(' ');
}

/** Ask for the name of a new file in a folder. */
export function askNewFile(dir: string): void {
    op = { kind: 'file', dir, path: '', isDir: false, text: '', error: '', note: '' };
}

/** Ask for the name of a new folder in a folder. */
export function askNewFolder(dir: string): void {
    op = { kind: 'folder', dir, path: '', isDir: true, text: '', error: '', note: '' };
}

/** Ask for another name for a file or a folder. */
export function askRename(path: string, isDir = false): void {
    if (fixedFile(path)) return;
    op = {
        kind: 'rename',
        dir: dirOf(path),
        path,
        isDir,
        text: nameOf(path),
        error: '',
        note: moveNote(path, isDir),
    };
}

/** Ask which folder to move a file or a folder to. */
export function askMove(path: string, isDir = false): void {
    if (fixedFile(path)) return;
    // Not into itself
    const folders = ['', ...projectFolders().filter((dir) => !isDir || !within(dir, path))];
    op = {
        kind: 'move',
        path,
        isDir,
        folders,
        at: Math.max(0, folders.indexOf(dirOf(path))),
        error: '',
        note: moveNote(path, isDir),
    };
}

/**
 * Ask before something of the code tab's that changes much at once: `run`
 * is called if the answer is `go`, the label of the button that does it.
 */
export function askFirst(text: string, go: string, run: () => void): void {
    op = { kind: 'confirm', text, go, run };
}

/** Whether a file has edits that are not saved, in the code or on its own tab. */
function hasEdits(path: string): boolean {
    const at = openAt(path);
    return (at >= 0 && fileDirty(at)) || assetDirty(path);
}

/** Ask whether to delete a file, or a folder and all that is in it. */
export function askDelete(path: string, isDir = false): void {
    if (fixedFile(path)) return;
    const inside = isDir ? filesUnder(path) : [path];
    const edited = inside.filter(hasEdits).length;
    const own = cartFilesAt(path, isDir).filter((file) => inside.some(sameAs(file.path)));
    const parts: string[] = [];

    if (!isDir) parts.push(`Delete ${path}?`);
    else if (inside.length === 0) parts.push(`Delete the folder ${path}? No file is in it.`);
    else parts.push(`Delete the folder ${path} and the ${many(inside.length, 'file')} in it?`);
    for (const file of own.slice(0, MAX_NAMED)) {
        const which = isDir ? `${nameOf(file.path)} in it` : 'It';
        parts.push(`${which} is ${file.what}: without it, ${file.loss}.`);
    }
    if (own.length > MAX_NAMED) {
        parts.push(`The cart uses ${own.length - MAX_NAMED} more of them.`);
    }
    if (own.some((file) => file.what === 'a map')) {
        parts.push('The MAP tab takes a map out of the cart.');
    }
    if (own.some((file) => file.what === 'a font')) {
        parts.push('The FONT tab takes a font out of the cart.');
    }
    if (cartBroken()) parts.push('cart.json has an error in it: the cart may use this.');
    if (inside.length > 0) parts.push('It cannot be brought back.');
    if (edited > 0 && !isDir) parts.push('Its edits that are not saved go with it.');
    else if (edited > 0) parts.push(`Edits to ${edited} of them are not saved, and go too.`);
    op = { kind: 'delete', path, isDir, text: parts.join(' ') };
}

/** A test for paths that are this one, however it is spelled. */
function sameAs(path: string): (other: string) => boolean {
    const name = sameName(path);
    return (other) => sameName(other) === name;
}

/** Where a file is among the open ones, or -1. */
function openAt(path: string): number {
    return st.openFiles.findIndex((file) => normalPath(file.path) === normalPath(path));
}

/** Make a second file of a file, named after it, and show it. */
export function duplicateFile(path: string): void {
    const ext = extOf(path);
    const name = nameOf(path);
    const stem = name.slice(0, name.length - ext.length);

    for (let count = 1; count < 100; count++) {
        const copy = join(dirOf(path), `${stem}-copy${count > 1 ? count : ''}${ext}`);
        if (fileExists(copy)) continue;
        if (!copyFile(path, copy)) break;
        openFile(copy);
        status(`Made ${copy}, as ${path} is on disk`);
        return;
    }
    statusError(`Could not make a copy of ${path}`);
}

/** Names that are devices on Windows, whatever follows their first dot. */
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;
/** Characters no disk takes in a name, or that only some do. */
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[<>:"|?*\u0000-\u001f]/;

/** What is wrong with a name typed, or '' if nothing is. */
function nameError(name: string): string {
    if (name === '') return 'Give it a name';
    if (name.includes('/') || name.includes('\\')) return 'A name has no slash in it';
    if (name.startsWith('.')) return 'A name does not start with a dot';
    if (name.endsWith('.')) return 'A name does not end with a dot';
    if (BAD_CHARS.test(name) || DEVICE.test(name)) return 'That name cannot be used';
    return '';
}

/** Whether something has a path: a file, a folder, or a tab with no file behind it. */
function isTaken(path: string): boolean {
    const name = nameOf(path).toLowerCase();
    const { files, dirs } = listFolder(dirOf(path));
    return [...files, ...dirs].some((other) => other.toLowerCase() === name) || openAt(path) >= 0;
}

/** What is wrong with a folder's path, beyond its name, or ''; `deeper` folders are in it. */
function folderError(path: string, deeper = 0): string {
    if (path.split('/').some((name) => HIDDEN.has(name.toLowerCase()))) {
        return 'That is a name of a folder the tools fill';
    }
    return path.split('/').length + deeper >= MAX_DEPTH ? 'Folders go no deeper than that' : '';
}

/** How many folders deep the folders in a folder go. */
function depthBelow(path: string): number {
    const own = path.split('/').length;
    return projectFolders()
        .filter((dir) => within(dir, path))
        .reduce((most, dir) => Math.max(most, dir.split('/').length - own), 0);
}

/** The copies of unsaved edits kept in .dithr from the last time the editor closed, by path. */
function keptCopies(): Set<string> {
    return new Set(listFolder('.dithr').files.map((name) => `.dithr/${name}`));
}

/**
 * Another file whose kept edits are in the copy that one at `path` would have
 * (`a/b.ts` and `a-b.ts` have the same), or undefined. Not one of `leaving`.
 */
function keptOwner(path: string, copies: Set<string>, leaving: string[] = []): string | undefined {
    const kept = keptName(path);
    if (!copies.has(kept)) return undefined;
    return projectFiles().find(
        (file) => file !== path && keptName(file) === kept && !leaving.includes(file),
    );
}

/** What is said when a new path would take the kept edits of another file. */
function keptError(owner: string): string {
    return `${nameOf(owner)} has edits to save first`;
}

/** Put a file or a folder elsewhere on disk. */
function moveOnDisk(from: string, to: string, isDir: boolean): boolean {
    const move = isDir ? moveFolder : moveFile;

    if (sameName(from) !== sameName(to)) return move(from, to);
    // Only the case of a letter differs: to a disk that does not tell, it is the same one.
    // By way of a third name, which a disk does tell from both
    const between = `${from}.renaming`;
    if (!move(from, between)) return false;
    if (move(between, to)) return true;
    move(between, from);
    return false;
}

/** Why something cannot have another path, or '' when it can. */
function relocateError(path: string, isDir: boolean, to: string, own: CartFile[]): string {
    const recase = sameName(to) === sameName(path);
    const name = nameOf(to);

    if (fixedFile(path)) return 'cart.json stays where it is';
    // What it names is not known, nor can its paths be changed
    if (cartBroken()) return 'cart.json has an error in it: fix that first';
    if (isDir && !recase && within(sameName(to), sameName(path)))
        return 'A folder cannot go into itself';
    if (isDir) {
        const wrong = folderError(to, depthBelow(path));
        if (wrong) return wrong;
    }
    if (fixedFile(to) || (!recase && isTaken(to))) return `${name} is there already`;
    // The editor and the engine tell what is in one of these by how its name ends
    const asset = own.find((file) => file.at !== null);
    // (the engine takes .json alone, not .JSON)
    const ext = extOf(path);
    if (!isDir && asset && extOf(to) !== ext && extOf(to) !== ext.toLowerCase()) {
        return `The name of ${asset.what} ends in ${ext}`;
    }
    // Two of the cart's files would be one
    if (asset) {
        const others = cartFilesIn(readText('cart.json') ?? '').filter(
            (file) => file.at !== null && !own.some((mine) => sameAs(mine.path)(file.path)),
        );
        const clash = others.find((file) =>
            own.some((mine) => sameAs(to + mine.path.slice(normalPath(path).length))(file.path)),
        );
        if (clash) return `${nameOf(clash.path)} is the name of ${clash.what}`;
        const cart = openAt('cart.json');
        if (cart >= 0 && fileDirty(cart)) return 'Save your edits to cart.json first';
    }
    return '';
}

/**
 * Give a file or a folder another path, and all that goes by the old one with
 * it: cart.json, the open files and the edits kept for them. Says what stopped
 * it, with everything as it was, or '' when it is done.
 */
function relocate(path: string, isDir: boolean, to: string): string {
    // A change on disk that is not answered yet is of a path that would be gone
    checkFiles(true);
    if (conflictOpen()) return 'A file changed on disk: answer that first';

    const own = cartFilesAt(path, isDir).filter((file) => file.named || fileExists(file.path));
    const named = own.filter((file) => file.at !== null);
    const wrong = relocateError(path, isDir, to, own);
    if (wrong) return wrong;

    const moved = (old: string): string => to + normalPath(old).slice(path.length);
    const isIn = (other: string): boolean =>
        isDir ? within(normalPath(other), path) : normalPath(other) === path;
    const copies = keptCopies();
    const inside = isDir ? filesUnder(path) : [path];
    const owner = inside
        .map((file) => keptOwner(moved(file), copies, inside))
        .find((file) => file !== undefined);
    if (owner) return keptError(owner);

    if (!moveOnDisk(path, to, isDir)) return 'That cannot be done: the disk refused it';
    if (named.length > 0) {
        // The start map is given by its file's path, as maps has it
        const start = normalPath(files.startMap);
        const startMoves =
            files.maps.includes(files.startMap) && named.some((file) => file.path === start);
        const edit = (text: string): string | null =>
            named.reduce<string | null>(
                (now, file) => now && setPath(now, file.at ?? [], moved(file.path)),
                startMoves ? setStartMap(text, moved(files.startMap)) : text,
            );
        if (!rewriteFile('cart.json', edit)) {
            if (moveOnDisk(to, path, isDir)) {
                return 'cart.json could not be written: nothing is changed';
            }
            statusError(`cart.json could not be written, and ${path} is now ${to}`);
            return 'cart.json could not be written';
        }
        // The list has the same fonts as before, some of them by another path
        const fontsWas = files.fonts;
        loadProjectFiles();
        resetLevelFiles();
        moveFonts((font) => files.fonts[fontsWas.indexOf(font)] ?? font);
    }
    // The kept edits go with their files: all by way of other names, as one may have the
    // name that another is to get
    const aside = (file: string): string => `${keptName(file)}.moving`;
    const withCopy = inside.filter((file) => copies.has(keptName(file)));
    for (const file of withCopy) {
        removeText(aside(file));
        moveFile(keptName(file), aside(file));
    }
    for (const file of inside) {
        // Those kept for a file of the new name that is gone are not this file's
        if (copies.has(keptName(moved(file)))) removeText(keptName(moved(file)));
    }
    for (const file of withCopy) moveFile(aside(file), keptName(moved(file)));
    for (const file of inside) {
        if (isUnloaded(file)) {
            clearUnloaded(file);
            markUnloaded(moved(file));
        }
    }
    for (const file of st.openFiles) {
        if (isIn(file.path)) file.path = moved(file.path);
    }
    if (st.fname && isIn(st.fname)) st.fname = moved(st.fname);
    if (isDir) {
        st.filesOpen = st.filesOpen.map((dir) => (within(dir, path) ? moved(dir) : dir)).sort();
    }
    // Its colours go by the end of its name
    st.invalidateCaches();
    // One that has the name of an asset there was no file for is that asset now
    for (const file of inside) {
        if (!own.some((mine) => sameAs(mine.path)(file))) codeSaved(moved(file));
    }
    pickRow(to);
    status(`${path} is now ${to}`);
    return '';
}

/** Put a file or a folder in another folder; says what stopped it, or ''. */
export function moveTo(path: string, isDir: boolean, dir: string): string {
    return dir === dirOf(path) ? '' : relocate(path, isDir, join(dir, nameOf(path)));
}

/** A row was let go on a folder: move it there, first asking about one of the cart's own. */
export function dropInto(path: string, isDir: boolean, dir: string): void {
    const go = (): void => {
        const wrong = moveTo(path, isDir, dir);
        if (wrong) status(wrong, 4);
    };
    const note = moveNote(path, isDir);

    if (!note) go();
    else
        askFirst(
            `Move ${path} to ${dir ? `${dir}/` : "the project's own folder"}? ${note}`,
            'MOVE',
            go,
        );
}

/** Make the file or the folder, or give it its name; says what stopped it, or '' when it is done. */
function confirmName(ask: NameOp): string {
    const name = ask.text.trim();
    const path = join(ask.dir, name);
    const wrong = nameError(name);

    if (wrong) return wrong;
    if (ask.kind === 'rename') {
        return path === ask.path ? '' : relocate(ask.path, ask.isDir, path);
    }
    if (isTaken(path)) return `${name} is there already`;
    if (ask.kind === 'folder') {
        const bad = folderError(path);
        if (bad) return bad;
        if (!makeFolder(path)) return 'That name cannot be used';
        pickRow(path);
        status(`Made the folder ${path}`);
        return '';
    }
    // The tabs make these, with something in them
    const asset = cartFilesAt(path, false).find((file) => file.at !== null && file.at[0] !== 'web');
    if (asset) return `${name} is ${asset.what}: its tab makes it`;
    const owner = keptOwner(path, keptCopies());
    if (owner) return keptError(owner);
    // Edits kept for a file of this name that is gone are not this file's
    removeText(keptName(path));
    if (!writeText(path, '')) return 'That name cannot be used';
    openFile(path);
    status(`Made ${path}`);
    return '';
}

/**
 * Answer the question for a name with a name, as typing it and Enter do; says
 * what stopped it, or '' when it is done. For tests: a test's keys type no capitals.
 */
export function renameTo(name: string): string {
    const ask = op;

    if (!ask || (ask.kind !== 'file' && ask.kind !== 'folder' && ask.kind !== 'rename')) {
        return 'No name is asked for';
    }
    ask.text = name;
    ask.error = confirmName(ask);
    if (ask.error === '') {
        op = null;
        kit.setFocus(null);
    }
    return ask.error;
}

/** Delete a file, or a folder and all in it, and close what is open of it, edits and all. */
function deleteNow(path: string, isDir: boolean): void {
    checkFiles(true);
    if (conflictOpen()) {
        status('Not deleted: a file changed on disk', 4);
        return;
    }
    const inside = isDir ? filesUnder(path) : [path];
    const gone = inside.map(whenDeleted);
    const done = isDir ? deleteFolder(path) : removeText(path);
    const copies = keptCopies();

    inside.forEach((file, idx) => {
        if (!done && fileExists(file)) return;
        const at = openAt(file);
        // ... and the edits kept for it, which closing an open file lets go
        if (at >= 0) closeFile(at);
        else if (copies.has(keptName(file)) && !keptOwner(file, copies)) removeText(keptName(file));
        gone[idx]();
    });
    if (done) status(`Deleted ${path}`);
    else statusError(isDir ? `Could not delete all of ${path}` : `Could not delete ${path}`);
}

/** The lines of a note, and how much taller they make a pop-up. */
function noteLines(note: string): { lines: string[]; h: number } {
    const lines = note ? kit.wrapText(note, NOTE_CHARS) : [];
    return { lines, h: lines.length > 0 ? lines.length * kit.size.line + 4 : 0 };
}

/** The pop-up for a name. */
function drawName(ask: NameOp): void {
    const titles = { file: 'NEW FILE', folder: 'NEW FOLDER', rename: 'RENAME' };
    const note = noteLines(ask.note);
    let done = false;
    let quit = false;

    // The name has the keys for as long as it is asked for: the pop-up has
    // nothing else to type into. A press on one of its buttons takes them,
    // and so does a menu it was opened from while it shuts: they are given
    // back before the field is drawn, so that it never sees itself without
    if (kit.focus() !== NAME_ID) kit.setFocus(NAME_ID, true);
    const res = kit.popup('fileOp', titles[ask.kind], POP_W, POP_H + note.h, (body) => {
        const high = kit.size.ctrl;
        const row = (at: number): DithrRect =>
            ui.rect(body.x, body.y + 2 + at * (high + 4), body.w, high);

        kit.label(kit.formRow(row(0), 'Folder'), folderLabel(ask.dir));
        const field = kit.textField(NAME_ID, kit.formRow(row(1), 'Name'), ask.text, {
            max: MAX_NAME,
            invalid: ask.error !== '',
            hint: ask.isDir ? 'name' : 'name.ts',
            keepKeys: true,
        });
        if (field.changed) ask.error = '';
        ask.text = field.text;
        drawNote(note.lines, body.x, row(2).y);
        const foot = kit.popupFoot('fileOp', body, ask.kind === 'rename' ? 'RENAME' : 'CREATE', {
            error: ask.error,
        });
        done = field.entered || foot.done;
        quit = field.cancelled || foot.quit;
    });
    if (res.closed || quit) {
        op = null;
        kit.setFocus(null);
        return;
    }
    if (done) renameTo(ask.text);
}

function drawNote(lines: string[], x: number, y: number): void {
    lines.forEach((line, at) => kit.print(line, x, y + at * kit.size.line, kit.theme.textDim));
}

/** The pop-up for the folder to move to. */
function drawMove(ask: MoveOp): void {
    const note = noteLines(ask.note);
    // Read before the list, which gives the keys back on Esc
    const esc = kit.focus() === FOLDERS_ID && key.btnp(key.ESCAPE);
    let done = false;
    let quit = false;

    if (kit.focus() !== FOLDERS_ID) kit.setFocus(FOLDERS_ID);
    const tall = kit.size.title + FOLDERS_H + note.h + kit.size.ctrl + 24;
    const res = kit.popup('fileOp', `MOVE ${nameOf(ask.path)} TO`, POP_W, tall, (body) => {
        const box = ui.rect(body.x, body.y + 2, body.w, FOLDERS_H);
        const list = kit.list(
            FOLDERS_ID,
            box,
            ask.folders.length,
            ask.at,
            (index, rowBox, state) => {
                const dir = ask.folders[index];
                const depth = dir ? dir.split('/').length : 0;
                const left = rowBox.x + 4 + depth * 8;
                const text = kit.cutText(
                    dir ? nameOf(dir) : "The project's own folder",
                    rowBox.x + rowBox.w - left,
                );
                const here = dir === dirOf(ask.path) && !state.chosen;
                const col = here ? kit.theme.textOff : kit.theme.text;
                kit.print(text, left, kit.textMid(rowBox.y, rowBox.h), col);
            },
            { name: 'Folders' },
        );
        if (list.changed) ask.error = '';
        ask.at = list.chosen;
        drawNote(note.lines, body.x, box.y + box.h + 4);
        // Not to the folder it is in
        const same = ask.folders[ask.at] === dirOf(ask.path);
        const foot = kit.popupFoot('fileOp', body, 'MOVE', { error: ask.error, disabled: same });
        done = (list.opened || foot.done) && !same;
        quit = foot.quit;
    });
    if (res.closed || quit || esc) {
        op = null;
        kit.setFocus(null);
        return;
    }
    if (!done) return;
    ask.error = moveTo(ask.path, ask.isDir, ask.folders[ask.at]);
    if (ask.error) return;
    op = null;
    kit.setFocus(null);
}

/** Draw the question that is open, over the tab, and take its answer. */
export function drawFileOp(): void {
    const ask = op;

    if (!ask) return;
    if (ask.kind === 'confirm') {
        const answer = kit.ask('fileAsk', ask.text, ['CANCEL', { label: ask.go, kind: 'accent' }]);
        if (answer === null) return;
        op = null;
        if (answer === 1) ask.run();
    } else if (ask.kind === 'delete') {
        const answer = kit.ask('fileDelete', ask.text, [
            'CANCEL',
            { label: 'DELETE', kind: 'danger' },
        ]);
        if (answer === null) return;
        op = null;
        if (answer === 1) deleteNow(ask.path, ask.isDir);
    } else if (ask.kind === 'move') {
        drawMove(ask);
    } else {
        drawName(ask);
    }
}
