// ─── Levels and their files ──────────────────────────────────────────────────
//
// A project's maps are the files its cart.json lists in `maps`, one level each.
// The engine names a level by the `name` in its file, or map_<n> for the n-th
// file without one. The map editor works on one level at a time, so it has to
// know which file that level is saved to: a level is only ever written to its
// own file, and a new level gets a new one.

import { readText } from './fileio.js';
import { files } from './project.js';
import { setMaps } from './json_edit.js';
import { rewriteFile } from './save.js';

/** The most map files a cart can list (CONSOLE_MAP_SLOTS in the engine). */
export const MAX_LEVELS = 32;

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
    files.maps.forEach((path, idx) => {
        const text = readText(path);
        if (text === undefined) return;
        try {
            const data = JSON.parse(text);
            const name = typeof data?.name === 'string' && data.name !== '' ? data.name : '';
            // First file wins, as map.load picks the first level of a name
            const key = name || `map_${idx}`;
            if (!levelFiles.has(key)) levelFiles.set(key, path);
        } catch {
            // A file that is not a map has no level
        }
    });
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

/** The file of the level on screen. */
export function currentLevelFile(): string | null {
    return levelFile(map.currentLevel());
}

/** A file name no map of the project has, from a level's name. */
function freshPath(name: string): string {
    const base = name.replace(/[^A-Za-z0-9_-]/g, '_') || 'level';
    let path = `${base}.json`;
    for (let n = 2; files.maps.includes(path) || readText(path) !== undefined; n++) {
        path = `${base}_${n}.json`;
    }
    return path;
}

/** Give a level a new file, and list it in cart.json; null if that is not possible. */
function addLevelFile(name: string): string | null {
    if (files.maps.length >= MAX_LEVELS) return null;
    const path = freshPath(name);
    const list = [...files.maps, path];
    if (!rewriteFile('cart.json', (text) => setMaps(text, list))) return null;
    files.maps = list;
    levelFiles.set(name, path);
    return path;
}

/** Whether a new level can be added: there is room, and cart.json can be written. */
export function reserveLevelFile(name: string): string | null {
    indexLevels();
    return addLevelFile(name);
}
