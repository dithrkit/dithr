// ─── New, rename, duplicate and delete in the FILES pane ─────────────────────
//
// What the pane's + NEW button and its three-dots menu do. A new file and a
// new name are asked for in a pop-up: the name alone, in the folder it is in
// or is to be in. Delete always asks. The cart's own files (cart.json, the
// files it names for the sheet, the maps, the sounds and the music, and the
// files the build starts from) keep their names and are not deleted here:
// the other tabs and the tools read and write them by name.

import { st } from './state.js';
import { closeFile, fileDirty, keptName, openFile } from './buffer.js';
import { copyFile, fileExists, moveFile, normalPath, removeText, writeText } from './fileio.js';
import { status } from './helpers.js';
import { files } from './project.js';
import * as kit from './uikit/index.js';

/** What is being asked: a name for a new file or for one there is, or whether to delete one. */
type FileOp =
    | { kind: 'new' | 'rename'; dir: string; path: string; text: string; error: string }
    | { kind: 'delete'; path: string }
    | { kind: 'confirm'; text: string; go: string; run: () => void };

let op: FileOp | null = null;

/** How wide the pop-up for a name is, and how tall what is in it. */
const POP_W = 280;
const POP_H = 84;
/** The field for the name. */
const NAME_ID = 'fileOp:name';
/** The longest name that may be typed. */
const MAX_NAME = 64;

/** Whether the pane is asking for a name or about a delete: the keys are the question's. */
export function fileOpOpen(): boolean {
    return op !== null;
}

/** Drop the question, as when its tab is left. */
export function cancelFileOp(): void {
    op = null;
}

/** The folder a path is in, with no slash at its end; '' for the project's own. */
function dirOf(path: string): string {
    const cut = path.lastIndexOf('/');
    return cut < 0 ? '' : path.slice(0, cut);
}

function nameOf(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
}

function join(dir: string, name: string): string {
    return dir ? `${dir}/${name}` : name;
}

/** The files the build and its tools start from, by name. */
const BUILD_FILES = ['cart.json', 'src/main.ts', 'package.json', 'tsconfig.json'];

/** A path as one name, however it is spelled: a disk may not tell `A` from `a`. */
function sameName(path: string): string {
    return normalPath(path).toLowerCase();
}

/** Whether a file is one of the cart's own, which keeps its name and is not deleted here. */
export function fixedFile(path: string): boolean {
    const name = sameName(path);
    const own = [
        ...BUILD_FILES,
        files.palette,
        files.sheet,
        files.flags,
        files.sfx,
        files.music,
        ...files.maps,
    ];
    return own.some((file) => sameName(file) === name);
}

/** Ask for the name of a new file in a folder. */
export function askNewFile(dir: string): void {
    op = { kind: 'new', dir, path: '', text: '', error: '' };
}

/** Ask for another name for a file. */
export function askRename(path: string): void {
    if (fixedFile(path)) return;
    op = { kind: 'rename', dir: dirOf(path), path, text: nameOf(path), error: '' };
}

/**
 * Ask before something of the code tab's that changes much at once: `run`
 * is called if the answer is `go`, the label of the button that does it.
 */
export function askFirst(text: string, go: string, run: () => void): void {
    op = { kind: 'confirm', text, go, run };
}

/** Ask whether to delete a file. */
export function askDelete(path: string): void {
    if (fixedFile(path)) return;
    op = { kind: 'delete', path };
}

/** Where a file is among the open ones, or -1. */
function openAt(path: string): number {
    return st.openFiles.findIndex((file) => file.path === path);
}

/** Make a second file of a file, named after it, and show it. */
export function duplicateFile(path: string): void {
    const name = nameOf(path);
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';

    for (let count = 1; count < 100; count++) {
        const copy = join(dirOf(path), `${stem}-copy${count > 1 ? count : ''}${ext}`);
        if (fileExists(copy)) continue;
        if (!copyFile(path, copy)) break;
        openFile(copy);
        status(`Made ${copy}, as ${path} is on disk`);
        return;
    }
    status(`Could not make a copy of ${path}`, 4);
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

/** Make the file, or give it its name; says what stopped it, or '' when it is done. */
function confirm(ask: FileOp & { kind: 'new' | 'rename' }): string {
    const name = ask.text.trim();
    const path = join(ask.dir, name);
    const wrong = nameError(name);

    // Only the case of a letter differs: to a disk that does not tell, it is the same file
    const recase =
        ask.kind === 'rename' && path !== ask.path && sameName(path) === sameName(ask.path);

    if (wrong) return wrong;
    if (ask.kind === 'rename' && path === ask.path) return '';
    if (fixedFile(path)) return `${name} is a name of the cart's own`;
    // A tab may have the name with no file behind it
    if (!recase && (fileExists(path) || openAt(path) >= 0)) return `${name} is there already`;
    if (ask.kind === 'new') {
        // Edits kept for a file of this name that is gone are not this file's
        removeText(keptName(path));
        if (!writeText(path, '')) return 'That name cannot be used';
        openFile(path);
        status(`Made ${path}`);
        return '';
    }
    if (recase) {
        // By way of a third name, which a disk does tell from both
        const between = `${ask.path}.renaming`;
        if (!moveFile(ask.path, between)) return 'That name cannot be used';
        if (!moveFile(between, path)) {
            moveFile(between, ask.path);
            return `${name} is there already`;
        }
    } else if (!moveFile(ask.path, path)) {
        return 'That name cannot be used';
    }
    // The edits kept for it from the last time the editor closed go with it
    removeText(keptName(path));
    moveFile(keptName(ask.path), keptName(path));
    const at = openAt(ask.path);
    if (at >= 0) st.openFiles[at].path = path;
    if (st.fname === ask.path) {
        st.fname = path;
        // Its colours go by the end of its name
        st.invalidateCaches();
    }
    status(`${ask.path} is now ${path}`);
    return '';
}

/**
 * Answer the question for a name with a name, as typing it and Enter do; says
 * what stopped it, or '' when it is done. For tests: a test's keys type no capitals.
 */
export function renameTo(name: string): string {
    const ask = op;

    if (!ask || ask.kind === 'delete' || ask.kind === 'confirm') return 'No name is asked for';
    ask.text = name;
    ask.error = confirm(ask);
    if (ask.error === '') {
        op = null;
        kit.setFocus(null);
    }
    return ask.error;
}

/** Delete the file, and close it if it is open, edits and all. */
function deleteNow(path: string): void {
    const at = openAt(path);

    if (!removeText(path)) {
        status(`Could not delete ${path}`, 4);
        return;
    }
    // ... and the edits kept for it, which closing an open file lets go
    if (at >= 0) closeFile(at);
    else removeText(keptName(path));
    status(`Deleted ${path}`);
}

/** Draw the question that is open, over the tab, and take its answer. */
export function drawFileOp(): void {
    const ask = op;
    let done = false;
    let quit = false;

    if (!ask) return;
    if (ask.kind === 'confirm') {
        const answer = kit.ask('fileAsk', ask.text, ['CANCEL', { label: ask.go, kind: 'accent' }]);
        if (answer === null) return;
        op = null;
        if (answer === 1) ask.run();
        return;
    }
    if (ask.kind === 'delete') {
        const at = openAt(ask.path);
        const edits = at >= 0 && fileDirty(at) ? ' Its edits that are not saved go with it.' : '';
        const answer = kit.ask(
            'fileDelete',
            `Delete ${ask.path}? It cannot be brought back.${edits}`,
            ['CANCEL', { label: 'DELETE', kind: 'danger' }],
        );
        if (answer === null) return;
        op = null;
        if (answer === 1) deleteNow(ask.path);
        return;
    }
    const go = ask.kind === 'new' ? 'CREATE' : 'RENAME';
    // The name has the keys for as long as it is asked for: the pop-up has
    // nothing else to type into. A press on one of its buttons takes them,
    // and so does a menu it was opened from while it shuts: they are given
    // back before the field is drawn, so that it never sees itself without
    if (kit.focus() !== NAME_ID) kit.setFocus(NAME_ID, true);
    const res = kit.popup(
        'fileOp',
        ask.kind === 'new' ? 'NEW FILE' : 'RENAME',
        POP_W,
        POP_H,
        (body) => {
            const high = kit.size.ctrl;
            const row = (at: number): DithrRect =>
                ui.rect(body.x, body.y + 2 + at * (high + 4), body.w, high);
            const goW = kit.buttonW(go);
            const noW = kit.buttonW('CANCEL');
            const foot = body.y + body.h - high;

            kit.label(kit.formRow(row(0), 'Folder'), ask.dir ? `${ask.dir}/` : "The project's own");
            const field = kit.textField(NAME_ID, kit.formRow(row(1), 'Name'), ask.text, {
                max: MAX_NAME,
                invalid: ask.error !== '',
                hint: 'name.ts',
                keepKeys: true,
            });
            if (field.changed) ask.error = '';
            ask.text = field.text;
            if (field.entered) done = true;
            if (field.cancelled) quit = true;
            if (ask.error) {
                kit.label(ui.rect(body.x, foot, body.w - goW - noW - 8, high), ask.error, {
                    kind: 'error',
                });
            }
            if (
                kit.button(
                    'fileOp:cancel',
                    ui.rect(body.x + body.w - goW - noW - 4, foot, noW, high),
                    'CANCEL',
                ).pressed
            ) {
                quit = true;
            }
            if (
                kit.button('fileOp:go', ui.rect(body.x + body.w - goW, foot, goW, high), go, {
                    kind: 'accent',
                }).pressed
            ) {
                done = true;
            }
        },
    );
    if (res.closed || quit) {
        op = null;
        kit.setFocus(null);
        return;
    }
    if (done) renameTo(ask.text);
}
