// ─── The project's 3D scenes ─────────────────────────────────────────────────
//
// What the SCENES pane does to a whole scene: show another, and make one. Each
// is a file of its own that cart.json lists in `scenes`, and a scene is in the
// engine in the slot its file is listed at, so that is how the two are told
// together: by the slot, not by the name as a map is. The engine has the scene
// that is edited, and writes it (dev.saveScene).

import { closeFile } from './buffer.js';
import { fileThere, normalPath, readText, removeText, writeText, writeWith } from './fileio.js';
import { numberedName } from './fit_name.js';
import { status } from './helpers.js';
import { setScenes } from './json_edit.js';
import { jsonText } from './json_text.js';
import { pushAsset } from './live.js';
import { files } from './project.js';
import { assetSaved, checkFiles, hasConflict, rewriteFile } from './save.js';
import { clearSceneHistory, settleScene } from './scene_history.js';
import { st } from './state.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';

/** The longest name a scene has, in bytes of UTF-8: the engine's limit. */
export const SCENE_NAME_MAX = 63;

/** The most cells a part of a scene is wide, high and deep. */
export const SCENE_SIZE_MAX = [64, 32, 64] as const;

/** The size a new scene has until another is given: wide, high and deep. */
export const NEW_SCENE_SIZE = [16, 8, 16] as const;

/** The name of the part that a new scene has. */
const FIRST_PART = 'ground';

/** The most scenes a cart has. */
function mostScenes(): number {
    return sys.limit('maxScenes');
}

/** Where the scene shown is among the project's; -1 when none is loaded there. */
export function sceneSlot(): number {
    return dev.sceneSlot();
}

/** Whether there is a scene to work on. */
export function sceneShown(): boolean {
    return sceneSlot() >= 0;
}

/** The file of the scene shown, or '' with none. */
export function sceneFile(): string {
    return files.scenes[sceneSlot()] ?? '';
}

/** The names of the project's scenes; null for a file that did not load. */
export function sceneNames(): (string | null)[] {
    const names = dev.sceneSlots();
    return files.scenes.map((_, slot) => names[slot] ?? null);
}

/** The name of the scene shown, or ''. */
export function sceneName(): string {
    return sceneNames()[sceneSlot()] ?? '';
}

/** Whether the project has room for another scene. */
export function sceneRoom(): boolean {
    return files.scenes.length < mostScenes();
}

/**
 * Save the scene shown to its file, or a copy to `path`. It is not written over
 * a file that did not load. False if it was not written.
 */
export function saveSceneToDisk(quiet = false, path?: string): boolean {
    const own = sceneFile();
    const target = path ?? own;
    if (target === '' || refuseSave(target)) return false;
    const ok = writeWith(target, () => dev.saveScene(target));
    assetSaved(target, ok);
    if (!quiet && ok) status('Scene saved');
    if (target === own) st.sceneDirty = !ok;
    return ok;
}

/** Another scene is on screen: its history and its parts are its own. */
function showFresh(): void {
    clearSceneHistory();
    st.sceneDirty = false;
    st.scenePart = 0;
    st.sceneLevel = 0;
    st.sceneCut = false;
}

/** Write the scene shown to its file before another is, if it has edits; false if that failed. */
function putAway(): boolean {
    settleScene();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    if (!st.sceneDirty) return true;
    return !hasConflict(sceneFile()) && saveSceneToDisk(true);
}

/** Show the scene in a slot; false if it did not load, or the one shown could not be put away. */
export function showScene(slot: number): boolean {
    if (slot === sceneSlot()) return true;
    if (sceneNames()[slot] === null || !putAway()) return false;
    dev.sceneSlot(slot);
    showFresh();
    return true;
}

/** With none shown, as when the first one's file is broken, show one that is loaded; false if none is. */
export function showLoadedScene(): boolean {
    const slot = sceneNames().findIndex((name) => name !== null);
    if (slot < 0) return false;
    dev.sceneSlot(slot);
    showFresh();
    return true;
}

/** Read a scene's file again, into the slot it is listed at; false if it did not load. */
export function reloadScene(path: string): boolean {
    const slot = files.scenes.findIndex((own) => normalPath(own) === normalPath(path));
    if (slot < 0 || !dev.loadScene(path, slot)) return false;
    if (slot === sceneSlot()) clearSceneHistory();
    return true;
}

/** Have the engine's scenes be those that are listed, each in the slot it is listed at. */
function loadSlots(): void {
    // Taken out first: one whose file does not load would be shown as another file's
    for (let slot = dev.sceneSlots().length - 1; slot >= 0; slot--) dev.removeScene(slot);
    files.scenes.forEach((path, slot) => {
        if (dev.loadScene(path, slot)) clearUnloaded(path);
        else if (fileThere(path)) markUnloaded(path);
    });
}

/**
 * At the start: the engine has a slot for each entry of `scenes`, also for one that is empty or
 * listed twice, which the editor leaves out of its list.
 */
export function alignScenes(): void {
    if (dev.sceneSlots().length !== files.scenes.length) loadSlots();
}

/**
 * cart.json lists other scenes now, or in another order: have the engine's be
 * those. `shown` is the file of the one shown before, which is shown still if it is
 * listed still. Its edits must be in a file by now: it is read again.
 */
export function scenesListed(shown: string): void {
    loadSlots();
    showFresh();
    const at = files.scenes.indexOf(shown);
    if (at >= 0) dev.sceneSlot(at);
    if (!sceneShown()) showLoadedScene();
    pushAsset('scene');
}

/** The name of a new scene until another is given. */
export function newSceneName(): string {
    const taken = sceneNames();
    let count = files.scenes.length;
    while (taken.includes(`scene_${count}`)) count++;
    return `scene_${count}`;
}

/** How many bytes a text is in UTF-8. */
function bytesOf(text: string): number {
    return encodeURIComponent(text).replace(/%../g, 'x').length;
}

/** A file for a scene of this name that is not there: beside the other scenes, or in scenes/. */
function freshPath(name: string): string {
    const base = name.replace(/[^A-Za-z0-9_-]/g, '_') || 'scene';
    const last = files.scenes[files.scenes.length - 1];
    const folder = last === undefined ? 'scenes/' : last.slice(0, last.lastIndexOf('/') + 1);
    const taken = ['cart.json', files.map, files.sfx, files.music, ...files.maps, ...files.scenes];
    let path = `${folder}${base}.json`;
    for (let n = 2; taken.includes(path) || fileThere(path); n++) {
        path = `${folder}${base}_${n}.json`;
    }
    return path;
}

/**
 * Make an empty scene of a size, list its file in cart.json and show it. Says
 * what stopped it, or ''.
 */
export function newScene(text: string, size: readonly number[]): string {
    const name = text.trim();
    return (
        nameError(name) ||
        addScene(name, (path) =>
            writeText(path, jsonText({ name, parts: [{ name: FIRST_PART, size: [...size] }] })),
        )
    );
}

/** Why a scene cannot have a name, or ''. */
function nameError(name: string): string {
    if (name === '') return 'Give it a name';
    if (bytesOf(name) > SCENE_NAME_MAX) return 'That name is too long';
    return sceneNames().includes(name) ? `There is a scene ${name}` : '';
}

/**
 * Add a scene to the project, whose file `write` makes, and show it. Says what
 * stopped it, or ''.
 */
function addScene(name: string, write: (path: string) => boolean): string {
    if (!sceneRoom()) return `A cart has at most ${mostScenes()} scenes`;
    if (sceneShown() && !putAway()) return 'The scene shown could not be saved first';
    const path = freshPath(name);
    const slot = files.scenes.length;
    if (!write(path)) return `${path} could not be written`;
    if (!dev.loadScene(path, slot)) {
        removeText(path);
        return 'There is no room for a scene of that size';
    }
    const list = [...files.scenes, path];
    if (!rewriteFile('cart.json', (cart) => setScenes(cart, list))) {
        dev.removeScene(slot);
        removeText(path);
        return 'cart.json cannot be written: save it first';
    }
    files.scenes = list;
    dev.sceneSlot(slot);
    showFresh();
    pushAsset('scene');
    status(`Made ${name} in ${path}`);
    return '';
}

/** Make a second scene of the one shown, and show it. */
export function duplicateScene(): void {
    const own = sceneFile();
    const was = sceneName();
    if (was === '') return;
    const taken = sceneNames().filter((one) => one !== null);
    const name = numberedName(was, taken, SCENE_NAME_MAX, 2);
    const wrong = addScene(name, (path) => {
        // cart.json may have been found changed by now, and another scene be shown
        if (sceneFile() !== own) return false;
        // The engine writes the scene that it has, with the name that it has
        dev.nameScene(name);
        const wrote = writeWith(path, () => dev.saveScene(path));
        dev.nameScene(was);
        return wrote;
    });
    if (wrong) status(wrong, 4);
}

/** Why nothing is done to the scene of a file, once it was asked about. */
const NOT_SHOWN = 'The scene shown is another by now';

/**
 * Give the scene shown another name; says what stopped it, or ''. `own` is the file of the one that
 * was asked about: cart.json may have changed since. It is written at once, with the edits it has,
 * and its file keeps its own name.
 */
export function renameScene(own: string, text: string): string {
    const name = text.trim();
    const was = sceneName();
    if (sceneFile() !== own) return NOT_SHOWN;
    if (name === was) return '';
    const wrong = nameError(name);
    if (wrong) return wrong;
    settleScene();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    if (sceneFile() !== own) return NOT_SHOWN;
    if (hasConflict(own)) return 'Its file cannot be written now';
    dev.nameScene(name);
    if (!saveSceneToDisk(true)) {
        dev.nameScene(was);
        return 'Its file could not be written';
    }
    pushAsset('scene');
    status(`${was} is now ${name}: scene.load finds it by that`, 4);
    return '';
}

/** Whether a scene's file gives it no name: the engine then names it by its slot. */
function isNameless(path: string): boolean {
    try {
        const read = JSON.parse(readText(path) ?? '') as { name?: unknown } | null;
        return read?.name === undefined || read.name === '';
    } catch {
        return false;
    }
}

/**
 * Delete the scene shown, with its file, and show the one that takes its place; false if it is not.
 * `path` is the file that was asked about: cart.json may have changed since, and another be shown.
 */
export function deleteScene(path: string): boolean {
    // cart.json may have been edited since the host last looked
    checkFiles(true);
    if (sceneFile() !== path) {
        status(NOT_SHOWN, 4);
        return false;
    }
    const slot = sceneSlot();
    const name = sceneName();
    if (path === '' || hasConflict('cart.json') || hasConflict(path)) return false;
    // It is taken from cart.json first: a scene that is listed has its file
    const list = files.scenes.filter((_, at) => at !== slot);
    if (!rewriteFile('cart.json', (cart) => setScenes(cart, list))) {
        status('cart.json cannot be written: save it first', 4);
        return false;
    }
    files.scenes = list;
    dev.removeScene(slot);
    removeText(path);
    // One with no name in its file is called by its slot, which has changed. None of these has edits
    for (let at = slot; at < list.length; at++) {
        if (sceneNames()[at] !== null && isNameless(list[at])) dev.loadScene(list[at], at);
    }
    clearUnloaded(path);
    const at = st.openFiles.findIndex((file) => file.path === path);
    if (at >= 0) closeFile(at);
    showFresh();
    if (!sceneShown()) showLoadedScene();
    pushAsset('scene');
    const first = sceneNames()[0];
    const starts = slot === 0 && first ? `: the game starts in ${first} now` : ` and ${path}`;
    status(`Deleted ${name}${starts}`, 4);
    return true;
}

/** Whether there is anything in a scene's file to lose, for one that did not load. */
export function unloadedScenes(): string[] {
    const names = sceneNames();
    return files.scenes.filter((path, slot) => {
        if (names[slot] !== null) return false;
        const text = readText(path);
        return text === undefined ? fileThere(path) : text.trim() !== '';
    });
}
