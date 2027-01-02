// ─── The project's maps ──────────────────────────────────────────────────────
//
// What the MAPS pane does to a whole map: show another, make, rename,
// duplicate and delete. Each map is a file of its own that cart.json lists
// (levels.ts), so that all of these but showing one write files, at once, and
// are not undone with Ctrl+Z. In the engine's code a map is a level.

import { closeFile } from './buffer.js';
import { readText, removeText, writeError, writeWith } from './fileio.js';
import { status } from './helpers.js';
import {
    currentLevelFile,
    dropLevelFile,
    engineLevelName,
    heldLevelFile,
    mapList,
    maxLevels,
    releaseLevelFile,
    reserveLevelFile,
    resetLevelFiles,
    setStart,
    startOfShown,
    startRow,
    takenNames,
} from './levels.js';
import { pushAsset } from './live.js';
import { clearMapHistory, saveMapToDisk, settleMap } from './map_editor.js';
import { files } from './project.js';
import { assetSaved, checkFiles, hasConflict, wasDeleted } from './save.js';
import { st } from './state.js';
import { clearUnloaded, refuseSave } from './unloaded.js';

/** The longest name a map has, in characters. */
export const MAP_NAME_MAX = 63;

/** The most tiles a map is across, and down. */
export function mapSizeMax(): number {
    return sys.limit('maxMapSize');
}

/** The size a new map has until another is given. */
export const NEW_MAP_SIZE = 64;

/** Whether the project has room for another map. */
export function mapRoom(): boolean {
    return Math.max(map.list().length, files.maps.length) < maxLevels();
}

/** How many maps the project has that are loaded: a file that is not a map leaves a gap. */
export function mapsLoaded(): number {
    return map.list().filter(Boolean).length;
}

/** Where the map shown is among the project's. */
export function shownSlot(): number {
    return map.list().indexOf(map.current());
}

/** The map a pop-up asks about: its name, and the file it is in, null for none yet. */
export interface MapAsked {
    name: string;
    path: string | null;
}

/** The map shown, for a pop-up to ask about. */
export function askAboutShown(): MapAsked {
    return { name: map.current(), path: heldLevelFile() };
}

/**
 * Why nothing is done to the map a pop-up asked about, or ''. Files that change on disk while it is
 * open may put another map in its place, and nobody was asked about that one.
 */
export function askedProblem({ name, path }: MapAsked): string {
    const same = map.current() === name && heldLevelFile() === path;
    return same ? '' : `Files changed on disk, and ${name} with them: nothing is done to it`;
}

/** The name of a map that does not have one of `taken`: `stem`, or `stem_2` and so on. */
function freeName(stem: string): string {
    const taken = takenNames();
    let name = stem;
    for (let count = 2; taken.includes(name); count++) {
        const end = `_${count}`;
        name = stem.slice(0, MAP_NAME_MAX - end.length) + end;
    }
    return name;
}

/** A name for a new map. */
export function newMapName(): string {
    const taken = takenNames();
    let count = map.list().length;
    while (taken.includes(`map_${count}`)) count++;
    return `map_${count}`;
}

/** What is wrong with a map's name, or '' if nothing is; `own` is the name it has now. */
function nameError(name: string, own = ''): string {
    if (name === '') return 'Give it a name';
    if (engineLevelName(name) !== name) return 'That name is too long';
    if (name !== own && takenNames().includes(name)) return `There is a map ${name}`;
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
    settleMap();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    if (map.width() === 0) return true;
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
    const name = map.list()[slot];
    if (!name || name === map.current() || !putAway()) return;
    if (!map.load(name)) return;
    showFresh();
}

/** With no map shown, as when the first one's file is broken, show one that is loaded; false if none is. */
export function showLoaded(): boolean {
    const name = map.list().find(Boolean);
    if (!name || !map.load(name)) return false;
    showFresh();
    return true;
}

/** Whether a map file gives its map no name: the engine then names it by its slot. */
function isNameless(path: string): boolean {
    return dev.mapName(path) === '';
}

/**
 * Add a map to the project, a copy of the one in slot `from` or an empty one, and
 * show it. Its file is listed in cart.json first: if that fails there is no
 * new map. Says what stopped it, or ''.
 */
function addMap(name: string, w: number, h: number, from: number | null): string {
    const wasShown = map.current();
    if (!mapRoom()) return `A cart has at most ${maxLevels()} maps`;
    if (!putAway()) return 'The map shown could not be saved first';
    const was = mapList();
    const path = reserveLevelFile(name);
    if (path === null) return 'cart.json cannot be written: save it first';

    let made = map.create(w, h, name);
    let wrong = 'There is no room for it: the maps are too large';
    // It is in the slot its file is listed at, where a change on disk is loaded. The engine
    // makes a map in the slot after the last, which is another when a listed file was not there
    const at = map.list().length - 1;
    const slot = at > 0 ? files.maps.indexOf(path) : at;
    if (made && (from !== null || slot !== at)) {
        // The engine reads a whole map, or one into a slot, from a file only
        const wrote = writeWith(path, () => dev.saveMap(path, from ?? at, name));
        if (!wrote) wrong = `${path} could not be written: ${writeError()}`;
        if (slot !== at) dev.removeMap(at);
        made = wrote && dev.loadMap(path, slot);
        if (!made && slot === at) dev.removeMap(at);
        if (!made && wrote) removeText(path);
    }
    if (!made) {
        releaseLevelFile(name, was);
        map.load(wasShown);
        return wrong;
    }
    map.load(name);
    showFresh();
    // One that could not be saved is said to be so for as long as that is the case
    if (saveMapToDisk(true)) status(`Made ${name} in ${path}`);
    pushAsset('map');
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
    const slot = shownSlot();
    if (slot < 0) return;
    const stem = map.current().slice(0, MAP_NAME_MAX - 5);
    const wrong = addMap(freeName(`${stem}_copy`), 1, 1, slot);
    if (wrong) status(wrong, 4);
}

/**
 * Give the map shown, which was asked about, another name; says what stopped it, or ''. Its file keeps
 * its own name. The engine takes a map's name from its file, so the map is
 * written now, with the edits it has.
 */
export function renameMap(asked: MapAsked, text: string): string {
    const name = text.trim();
    const was = asked.name;
    const wrong = askedProblem(asked) || nameError(name, was);

    if (wrong || name === was) return wrong;
    settleMap();
    // An edit on disk since the host last looked is asked about, not written over
    checkFiles(true);
    const other = askedProblem(asked);
    if (other) return other;
    const path = currentLevelFile();
    const slot = shownSlot();
    if (path === null || slot < 0 || hasConflict(path) || refuseSave(path)) {
        return 'Its file cannot be written now';
    }
    if (!writeWith(path, () => dev.saveMap(path, slot, name)) || !dev.loadMap(path, slot)) {
        return 'Its file could not be written';
    }
    resetLevelFiles();
    st.mapDirty = false;
    assetSaved(path, true);
    pushAsset('map');
    status(`${was} is now ${name}`);
    return '';
}

/** The name of the map the game starts on, or its file's when it is not loaded. */
function startName(): string {
    return map.list()[startRow()] ?? (files.startMap || files.maps[0]);
}

/**
 * Have the game start on the map shown, or with `on` false on the first one
 * again. Says what stopped it, or ''.
 */
export function startOn(on: boolean): string {
    if (on === startOfShown().on) return '';
    const wrong = setStart(on);
    if (wrong === '') status(`The game starts on ${startName()}`);
    return wrong;
}

/** Delete the map shown, which was asked about, with its file, and show the one that takes its place. */
export function deleteMap(asked: MapAsked): void {
    // cart.json may have been edited since the host last looked
    checkFiles(true);
    const other = askedProblem(asked);
    if (other) {
        status(other, 4);
        return;
    }
    const { name } = asked;
    const slot = shownSlot();
    const path = currentLevelFile();

    if (mapsLoaded() < 2 || slot < 0 || path === null) return;
    if (hasConflict('cart.json') || hasConflict(path)) return;
    const wasStart = startOfShown().on;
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
    const left = map.list();
    const next = left[slot] ?? left.slice(0, slot).filter(Boolean).pop() ?? left.find(Boolean);
    if (next) map.load(next);
    clearUnloaded(path);
    const at = st.openFiles.findIndex((file) => file.path === path);
    if (at >= 0) closeFile(at);
    showFresh();
    pushAsset('map');
    if (wasStart) status(`Deleted ${name}: the game starts on ${startName()} now`, 4);
    else status(`Deleted ${name} and ${path}`);
}
