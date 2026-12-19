// ─── The project's maps ──────────────────────────────────────────────────────
//
// What the MAPS pane does to a whole map: show another, make, rename,
// duplicate and delete. Each map is a file of its own that cart.json lists
// (levels.ts), so that all of these but showing one write files, at once, and
// are not undone with Ctrl+Z. The engine calls a map a level.

import { closeFile } from './buffer.js';
import { readText, removeText, writeText } from './fileio.js';
import { status } from './helpers.js';
import {
    currentLevelFile,
    dropLevelFile,
    engineLevelName,
    maxLevels,
    releaseLevelFile,
    reserveLevelFile,
    resetLevelFiles,
} from './levels.js';
import { pushAsset } from './live.js';
import { clearMapHistory, saveMapToDisk, settleMap } from './map_editor.js';
import { files } from './project.js';
import { checkFiles, hasConflict, wasDeleted } from './save.js';
import { st } from './state.js';
import { clearUnloaded, refuseSave } from './unloaded.js';

/** The longest name a map has, in characters. */
export const MAP_NAME_MAX = 63;

/** The most tiles a map is across, and down. */
export const MAP_SIZE_MAX = 4096;

/** The size a new map has until another is given. */
export const NEW_MAP_SIZE = 64;

/** Whether the project has room for another map. */
export function mapRoom(): boolean {
    return Math.max(map.levels().length, files.maps.length) < maxLevels();
}

/** How many maps the project has that are loaded: a file that is not a map leaves a gap. */
export function mapsLoaded(): number {
    return map.levels().filter(Boolean).length;
}

/** Where the map shown is among the project's. */
export function shownSlot(): number {
    return map.levels().indexOf(map.currentLevel());
}

/** The name of a map that does not have one of `taken`: `stem`, or `stem_2` and so on. */
function freeName(stem: string): string {
    const taken = map.levels();
    let name = stem;
    for (let count = 2; taken.includes(name); count++) {
        const end = `_${count}`;
        name = stem.slice(0, MAP_NAME_MAX - end.length) + end;
    }
    return name;
}

/** A name for a new map. */
export function newMapName(): string {
    return freeName(`map_${map.levels().length}`);
}

/** What is wrong with a map's name, or '' if nothing is; `own` is the name it has now. */
function nameError(name: string, own = ''): string {
    if (name === '') return 'Give it a name';
    if (engineLevelName(name) !== name) return 'That name is too long';
    if (name !== own && map.levels().includes(name)) return `There is a map ${name}`;
    return '';
}

/** Another map is on screen: its history, its selection and its layers are its own. */
function showFresh(): void {
    clearMapHistory();
    st.mapDirty = false;
    st.mapLayer = 0;
    st.mapLayerVis = [];
    st.mapCamX = 0;
    st.mapCamY = 0;
    st.mapSelAnchor = null;
    st.mapRectAnchor = null;
    st.mapObjDrag = null;
}

/** Write the map shown to its file before another is, if it has edits; false if that failed. */
function putAway(): boolean {
    if (map.width() === 0) return true;
    settleMap();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    const file = currentLevelFile();
    if (file !== null && hasConflict(file)) return false;
    // With no edits a file is made only for a map that never had one
    if (!st.mapDirty && (file === null || readText(file) !== undefined || wasDeleted(file))) {
        return true;
    }
    return saveMapToDisk(true);
}

/** Show the map in a slot. */
export function showMap(slot: number): void {
    const name = map.levels()[slot];
    if (!name || name === map.currentLevel() || !putAway()) return;
    if (!map.load(name)) return;
    showFresh();
}

/** With no map shown, as when the first one's file is broken, show one that is loaded; false if none is. */
export function showLoaded(): boolean {
    const name = map.levels().find(Boolean);
    if (!name || !map.load(name)) return false;
    showFresh();
    return true;
}

/** Whether a map file gives its map no name: the engine then names it by its slot. */
function isNameless(path: string): boolean {
    try {
        const name = JSON.parse(readText(path) ?? '')?.name;
        return typeof name !== 'string' || name === '';
    } catch {
        return false;
    }
}

/**
 * Add a map to the project, holding `data` with another name, or empty, and
 * show it. Its file is listed in cart.json first: if that fails there is no
 * new map. Says what stopped it, or ''.
 */
function addMap(name: string, w: number, h: number, data: any): string {
    const wasShown = map.currentLevel();
    if (!mapRoom()) return `A cart has at most ${maxLevels()} maps`;
    if (!putAway()) return 'The map shown could not be saved first';
    const path = reserveLevelFile(name);
    if (path === null) return 'cart.json cannot be written: save it first';

    let made = map.create(w, h, name);
    if (made && data) {
        // The engine reads a whole map from a file only
        made =
            writeText(path, JSON.stringify({ ...data, name })) &&
            dev.loadMap(path, map.levels().length - 1);
        if (!made) dev.removeMap(map.levels().length - 1);
    }
    if (!made) {
        releaseLevelFile(name, path);
        if (data) removeText(path);
        map.load(wasShown);
        return 'There is no room for it: the maps are too large';
    }
    map.load(name);
    showFresh();
    saveMapToDisk(true);
    pushAsset('map');
    status(`Made ${name} in ${path}`);
    return '';
}

/** Make an empty map and show it; says what stopped it, or ''. */
export function newMap(text: string, w: number, h: number): string {
    const name = text.trim();
    return nameError(name) || addMap(name, w, h, null);
}

/** Make a second map of the one shown, and show it. */
export function duplicateMap(): void {
    settleMap();
    const data = map.data();
    if (!data) return;
    const stem = engineLevelName(data.name).slice(0, MAP_NAME_MAX - 5);
    const wrong = addMap(freeName(`${stem}_copy`), 1, 1, data);
    if (wrong) status(wrong, 4);
}

/**
 * Give the map shown another name; says what stopped it, or ''. Its file keeps
 * its own name. The engine takes a map's name from its file, so the map is
 * written now, with the edits it has.
 */
export function renameMap(text: string): string {
    const name = text.trim();
    const was = map.currentLevel();
    const wrong = nameError(name, was);

    if (wrong || name === was) return wrong;
    settleMap();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    const path = currentLevelFile();
    const slot = shownSlot();
    const data = map.data();
    if (path === null || !data || hasConflict(path) || refuseSave(path)) {
        return 'Its file cannot be written now';
    }
    if (!writeText(path, JSON.stringify({ ...data, name })) || !dev.loadMap(path, slot)) {
        return 'Its file could not be written';
    }
    resetLevelFiles();
    st.mapDirty = false;
    pushAsset('map');
    status(`${was} is now ${name}`);
    return '';
}

/** Delete the map shown, with its file, and show the one that takes its place. */
export function deleteMap(): void {
    // cart.json may have been edited since the host last looked
    checkFiles(true);
    const name = map.currentLevel();
    const slot = shownSlot();
    const path = currentLevelFile();

    if (mapsLoaded() < 2 || slot < 0 || path === null) return;
    if (hasConflict('cart.json') || hasConflict(path)) return;
    // It is taken from cart.json first: a map that is listed has its file
    if (!dropLevelFile(path)) {
        status('cart.json cannot be written: save it first', 4);
        return;
    }
    dev.removeMap(slot);
    removeText(path);
    // A map with no name in its file is called by its slot, which has changed: its name must
    // be the one its file is found by. None of these has edits: only the map shown can
    for (let at = slot; at < files.maps.length; at++) {
        if (isNameless(files.maps[at])) dev.loadMap(files.maps[at], at);
    }
    // Shown by its name, as everywhere: of two maps of one name, the first is the one edited
    const left = map.levels();
    const next = left[slot] ?? left.slice(0, slot).filter(Boolean).pop() ?? left.find(Boolean);
    if (next) map.load(next);
    clearUnloaded(path);
    const at = st.openFiles.findIndex((file) => file.path === path);
    if (at >= 0) closeFile(at);
    showFresh();
    pushAsset('map');
    status(`Deleted ${name} and ${path}`);
}
