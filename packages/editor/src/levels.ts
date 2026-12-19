// ─── Levels and their files ──────────────────────────────────────────────────
//
// A project's maps are the files its cart.json lists in `maps`, one level each.
// The engine names a level by the `name` in its file, or map_<n> for the n-th
// file without one. The map editor works on one level at a time, so it has to
// know which file that level is saved to: a level is only ever written to its
// own file, and a new level gets a new one.

import { fileThere, readText } from './fileio.js';
import { files } from './project.js';
import { setMaps } from './json_edit.js';
import { rewriteFile } from './save.js';
import { isUnloaded } from './unloaded.js';

/** The most map files a cart can list, if the engine does not say (its max_maps limit). */
const DEFAULT_MAX_LEVELS = 32;

/** The most levels a cart can have: the engine's limit. */
export function maxLevels(): number {
    const limit = typeof sys !== 'undefined' ? sys.limit('max_maps') : 0;
    return limit > 0 ? limit : DEFAULT_MAX_LEVELS;
}

/** The most bytes of a level's name the engine keeps: its name field is 64 bytes with the NUL. */
const ENGINE_NAME_BYTES = 63;

/**
 * A level's name as the engine holds it. The engine copies the name's UTF-8
 * bytes into a field that takes 63, cutting wherever that falls, even inside a
 * multi-byte character; the half character it leaves reads back as one U+FFFD
 * per byte. Levels are found by the name map.currentLevel() gives, so the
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

let indexed = false;

/** Forget what is known of the level files, as when cart.json is read again. */
export function resetLevelFiles(): void {
    levelFiles.clear();
    indexed = false;
}

/** Read the names of the levels in the files cart.json lists. */
function indexLevels(): void {
    if (indexed) return;
    indexed = true;
    const gone: number[] = [];
    files.maps.forEach((path, idx) => {
        const text = readText(path);
        // One that did not load has no level of the name it gives: another may have it
        if (text === undefined || isUnloaded(path)) {
            gone.push(idx);
            return;
        }
        try {
            const data = JSON.parse(text);
            const name =
                typeof data?.name === 'string' && data.name !== ''
                    ? engineLevelName(data.name)
                    : '';
            // First file wins, as map.load picks the first level of a name
            const key = name || `map_${idx}`;
            if (!levelFiles.has(key)) levelFiles.set(key, path);
        } catch {
            // A file that is not a map has no level
        }
    });
    // One deleted, or broken, since it was loaded: its level is still that file's, not a new one's.
    // Asked last: cart.json may list others now, and a level that a file holds is that file's
    for (const idx of gone) {
        const level = map.levels()[idx];
        if (level && !levelFiles.has(level)) levelFiles.set(level, files.maps[idx]);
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
    const name = map.currentLevel();
    return name ? levelFile(name) : null;
}

/**
 * The names a new level cannot have: those of the levels, and those that the
 * files that did not load will give theirs once they are mended, as far as
 * can be told.
 */
export function takenNames(): string[] {
    indexLevels();
    const levels = map.levels();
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
    const first = map.levels().length === 0 && listsNone();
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

/** Take a deleted level's file out of cart.json; false, with nothing changed, if that fails. */
export function dropLevelFile(path: string): boolean {
    const list = files.maps.filter((listed) => listed !== path);
    if (list.length === files.maps.length || list.length === 0) return false;
    if (!rewriteFile('cart.json', (text) => setMaps(text, list))) return false;
    files.maps = list;
    [files.map] = list;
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
