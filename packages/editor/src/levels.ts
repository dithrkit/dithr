// ─── Levels and their files ──────────────────────────────────────────────────
//
// A project's maps are the files its cart.json lists in `maps`, one level each.
// The engine names a level by the `name` in its file, or map_<n> for the n-th
// file without one. The map editor works on one level at a time, so it has to
// know which file that level is saved to: a level is only ever written to its
// own file, and a new level gets a new one.

import { fileThere, normalPath, readText } from './fileio.js';
import { files } from './project.js';
import { setMaps, setStartMap } from './json_edit.js';
import { checkFiles, rewriteFile } from './save.js';
import { isUnloaded } from './unloaded.js';

/** The most map files a cart can list, if the engine does not say (its maxMaps limit). */
const DEFAULT_MAX_LEVELS = 32;

/** The most levels a cart can have: the engine's limit. */
export function maxLevels(): number {
    const limit = typeof sys !== 'undefined' ? sys.limit('maxMaps') : 0;
    return limit > 0 ? limit : DEFAULT_MAX_LEVELS;
}

/** The most bytes of a level's name the engine keeps: its name field is 64 bytes with the NUL. */
const ENGINE_NAME_BYTES = 63;

/**
 * A level's name as the engine holds it. The engine copies the name's UTF-8
 * bytes into a field that takes 63, cutting wherever that falls, even inside a
 * multi-byte character; the half character it leaves reads back as one U+FFFD
 * per byte. Levels are found by the name map.current() gives, so the
 * files are listed by it too.
 */
export function engineLevelName(name: string): string {
    let out = '';
    let used = 0;
    for (const ch of name) {
        const code = ch.codePointAt(0) ?? 0;
        // A lone surrogate is written as three bytes, as the engine's string conversion does
        const bytes = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        if (used + bytes > ENGINE_NAME_BYTES) {
            out += '\ufffd'.repeat(ENGINE_NAME_BYTES - used);
            break;
        }
        out += ch;
        used += bytes;
    }
    return out;
}

/** Level name to the project file it is saved to. */
const levelFiles = new Map<string, string>();

/** The level's name that each listed file gives, where one was loaded from it. */
let fileNames: (string | undefined)[] = [];

let indexed = false;

/** Forget what is known of the level files, as when cart.json is read again. */
export function resetLevelFiles(): void {
    levelFiles.clear();
    fileNames = [];
    indexed = false;
}

/** Read the names of the levels in the files cart.json lists. */
function indexLevels(): void {
    if (indexed) return;
    indexed = true;
    const gone: number[] = [];
    files.maps.forEach((path, idx) => {
        // One that did not load has no level of the name it gives: another may have it
        const given = isUnloaded(path) ? undefined : dev.mapName(path);
        if (given === undefined) {
            gone.push(idx);
            return;
        }
        // A file that is not a map has no level
        if (given === null) return;
        // First file wins, as map.load picks the first level of a name
        const key = engineLevelName(given) || `map_${idx}`;
        fileNames[idx] = key;
        if (!levelFiles.has(key)) levelFiles.set(key, path);
    });
    // One deleted, or broken, since it was loaded: its level is still that file's, not a new one's.
    // Asked last: cart.json may list others now, and a level that a file holds is that file's
    for (const idx of gone) {
        const level = map.list()[idx];
        if (!level || levelFiles.has(level)) continue;
        levelFiles.set(level, files.maps[idx]);
        fileNames[idx] = level;
    }
}

/**
 * The file a level is saved to. A level no file holds yet is saved to the
 * project's first map file if no level has one, else it gets a file of its
 * own, which cart.json then lists: null when that cannot be done.
 */
export function levelFile(name: string): string | null {
    indexLevels();
    const known = levelFiles.get(name);
    if (known !== undefined) return known;
    if (levelFiles.size === 0) {
        levelFiles.set(name, files.map);
        return files.map;
    }
    return addLevelFile(name);
}

/** Note that a level is saved in a file. */
export function setLevelFile(name: string, path: string): void {
    indexLevels();
    levelFiles.set(name, path);
}

/** The file of the level on screen; null with none. */
export function currentLevelFile(): string | null {
    const name = map.current();
    return name ? levelFile(name) : null;
}

/** As currentLevelFile, but of a level that no file holds yet: null, and it is given none. */
export function heldLevelFile(): string | null {
    indexLevels();
    return levelFiles.get(map.current()) ?? (levelFiles.size === 0 ? files.map : null);
}

/**
 * The names a new level cannot have: those of the levels, and those that the
 * files that did not load will give theirs once they are mended, as far as
 * can be told.
 */
export function takenNames(): string[] {
    indexLevels();
    const levels = map.list();
    const waiting = files.maps.flatMap((path, idx) =>
        levels[idx] === undefined && fileThere(path) ? [`map_${idx}`] : [],
    );
    return [...levels.filter(Boolean), ...levelFiles.keys(), ...waiting];
}

/** A file name no map of the project has, from a level's name. */
function freshPath(name: string): string {
    const base = name.replace(/[^A-Za-z0-9_-]/g, '_') || 'level';
    // The files of the project's other assets and cart.json are not a level's, even if absent
    const taken = [
        'cart.json',
        files.palette,
        files.sheet,
        files.flags,
        files.sfx,
        files.music,
        ...files.maps,
        ...levelFiles.values(),
    ].map((path) => path.toLowerCase());
    let path = `${base}.json`;
    for (let n = 2; taken.includes(path.toLowerCase()) || fileThere(path); n++) {
        path = `${base}_${n}.json`;
    }
    return path;
}

/** Whether cart.json lists no map: the one in `files` is then the one it has by default. */
function listsNone(): boolean {
    try {
        const { maps } = JSON.parse(readText('cart.json') ?? '');
        return !Array.isArray(maps) || maps.length === 0;
    } catch {
        return false;
    }
}

/** Put a level's file in cart.json as one of `list`; null if cart.json cannot be written. */
function listLevelFile(name: string, path: string, list: string[]): string | null {
    if (!rewriteFile('cart.json', (text) => setMaps(text, list))) return null;
    files.maps = list;
    [files.map] = list;
    levelFiles.set(name, path);
    return path;
}

/** Give a level a new file, and list it in cart.json; null if that is not possible. */
function addLevelFile(name: string): string | null {
    if (files.maps.length >= maxLevels()) return null;
    const path = freshPath(name);
    // A level is in the slot its file is listed at. A default map.json that did not load has
    // none, as cart.json does not list it: the new one is the first
    const first = map.list().length === 0 && listsNone();
    return listLevelFile(name, path, first ? [path, ...files.maps] : [...files.maps, path]);
}

/** What cart.json says of the maps, to go back to when a level cannot be made after all. */
export interface MapList {
    text: string | undefined;
    maps: string[];
}

/** What cart.json says of the maps now. */
export function mapList(): MapList {
    return { text: readText('cart.json'), maps: files.maps };
}

/** Put cart.json back as it was, as the level could not be made. */
export function releaseLevelFile(name: string, was: MapList): void {
    if (rewriteFile('cart.json', () => was.text ?? null)) {
        files.maps = was.maps;
        [files.map] = was.maps;
    }
    levelFiles.delete(name);
}

/** The file of the level on screen, as cart.json lists it; null when it lists none for it. */
function listedFile(): string | null {
    indexLevels();
    const own = levelFiles.get(map.current());
    if (own === undefined) return null;
    return files.maps.find((path) => normalPath(path) === normalPath(own)) ?? null;
}

/** The file of the map the game starts on: the first, unless cart.json gives another. */
function startFile(): string {
    return files.maps.includes(files.startMap) ? files.startMap : files.maps[0];
}

/**
 * Where the map the game starts on is among the engine's; -1 when it is not.
 * They are in the order of cart.json until it is edited: they are not loaded
 * again then, so a slot is trusted only if it has the name its file gives.
 */
export function startRow(): number {
    indexLevels();
    const levels = map.list();
    const at = files.maps.indexOf(startFile());
    const name = fileNames[at];
    if (levels[at] === undefined || levels[at] === name) return at;
    return name ? levels.indexOf(name) : -1;
}

/** Whether the game starts on the level on screen, and whether that is the first map. */
export function startOfShown(): { on: boolean; first: boolean } {
    const path = listedFile();
    return { on: path === startFile(), first: path === files.maps[0] };
}

/**
 * Make the level on screen the one the game starts on, or with `on` false the
 * first map. Says what stopped it, with nothing changed, or ''.
 */
export function setStart(on: boolean): string {
    // Where the files are listed may have changed on disk
    checkFiles(true);
    const own = listedFile();
    if (own === null) return 'cart.json does not list it';
    // The first is where a game starts when nothing is said
    const path = on && own !== files.maps[0] ? own : '';
    if (!rewriteFile('cart.json', (text) => setStartMap(text, path))) {
        return 'cart.json could not be written';
    }
    files.startMap = path;
    return '';
}

/**
 * Take a deleted level's file out of cart.json, and as the map the game starts
 * on; false, with nothing changed, if that fails.
 */
export function dropLevelFile(path: string): boolean {
    const list = files.maps.filter((listed) => listed !== path);
    if (list.length === files.maps.length || list.length === 0) return false;
    const start = files.startMap === path ? '' : files.startMap;
    const edit = (text: string): string | null => {
        const now = setMaps(text, list);
        return now !== null && start !== files.startMap ? setStartMap(now, start) : now;
    };
    if (!rewriteFile('cart.json', edit)) return false;
    files.maps = list;
    [files.map] = list;
    files.startMap = start;
    resetLevelFiles();
    return true;
}

/**
 * Give a new level a file, and list it in cart.json; null if that is not
 * possible. The first level of a project takes the map file it has, or has by
 * default, when that is not there or has nothing in it: listed beside another,
 * it would be missing.
 */
export function reserveLevelFile(name: string): string | null {
    indexLevels();
    const held = readText(files.map);
    const free = held === undefined ? !fileThere(files.map) : held.trim() === '';
    if (levelFiles.size > 0 || !free) return addLevelFile(name);
    return listLevelFile(
        name,
        files.map,
        files.maps.includes(files.map) ? files.maps : [files.map, ...files.maps],
    );
}
