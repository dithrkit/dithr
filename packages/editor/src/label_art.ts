// ─── The cartridge's art, from the game ──────────────────────────────────────
//
// SET LABEL on the GAME tab takes the picture the game shows for the cartridge
// that `dithrkit export --png` draws. It is saved in the project, as the file
// cart.json names as its `label`, or as label.png, which cart.json then names.
// A picture that is there already may be someone's work: it is asked about.

import {
    fileThere,
    listFolder,
    makeFoldersFor,
    normalPath,
    readText,
    removeText,
    sameName,
    writeError,
    writeWith,
} from './fileio.js';
import { status, statusError } from './helpers.js';
import { setLabel } from './json_edit.js';
import { rewriteFile } from './save.js';
import { askSure, tabAskOpen } from './tab_ask.js';

/** Where the art goes in a project whose cart.json does not say. */
const DEFAULT_LABEL = 'label.png';

/** The question of takeLabel is open, or was. */
let asking = false;

/**
 * Whether the question is open: the game stands still then, in its own window
 * too, so that REPLACE takes the picture that was on it.
 */
export function labelAsked(): boolean {
    asking = asking && tabAskOpen();
    return asking;
}

/** Whether an exported project can hold a picture there (pictureFile in the SDK's cart-files.js). */
export function canHold(path: string): boolean {
    const names = path.toLowerCase().split('/');
    return (
        /[^/]\.png$/.test(path.toLowerCase()) &&
        !names.some((name) => name.startsWith('.')) &&
        names[0] !== 'node_modules' &&
        names[0] !== 'build'
    );
}

/** What cart.json has as its `label`, or '' when that is no text. */
function namedLabel(): string {
    try {
        const { label } = JSON.parse(readText('cart.json') ?? '');
        return typeof label === 'string' ? label : '';
    } catch {
        return '';
    }
}

/** A path as the disk spells it, as far as it is there: the export wants it spelled so. */
export function asOnDisk(path: string): string {
    const found: string[] = [];

    for (const name of path.split('/')) {
        const { files, dirs } = listFolder(found.join('/'));
        const all = [...files, ...dirs];
        const same = all.find((other) => sameName(other) === sameName(name));
        found.push(all.includes(name) ? name : (same ?? name));
    }
    return found.join('/');
}

/** Save the game's picture as the art, and have cart.json name it. */
function keepLabel(path: string): void {
    const isNew = !fileThere(path);

    // Before the picture is taken, so that it is taken once
    makeFoldersFor(path);
    if (!writeWith(path, () => dev.savePicture(path))) {
        statusError(`Could not save ${path}: ${writeError()}`);
        return;
    }
    if (namedLabel() !== path && !rewriteFile('cart.json', (text) => setLabel(text, path))) {
        // It has said why; a picture that nothing names is not left behind
        if (isNew) removeText(path);
        return;
    }
    status(`${path} is now the art of the cartridge`);
}

/** SET LABEL: make the picture the game shows the cartridge's art. */
export function takeLabel(): void {
    const named = normalPath(namedLabel());
    const path = asOnDisk(canHold(named) ? named : DEFAULT_LABEL);

    if (!fileThere(path)) {
        keepLabel(path);
        return;
    }
    askSure(
        `Replace ${path}, the art of the cartridge, with the game's picture?`,
        () => keepLabel(path),
        'REPLACE',
    );
    asking = true;
}
