// ─── Project files that did not load ─────────────────────────────────────────
//
// A project file that is there but could not be read as what it should be (a
// map.json with a merge marker in it, a sprites.hex a row short) leaves
// the editor showing something else: an empty map, a blank sheet, the version
// it had before. Saving that over the file would lose what the file holds, so
// such a file is remembered here and not written until it loads, or is gone.

import { normalPath } from './fileio.js';
import { statusError } from './helpers.js';

const unloaded = new Set<string>();

/** Remember that the project file at a path is there but did not load. */
export function markUnloaded(path: string): void {
    unloaded.add(normalPath(path));
}

/** The file at a path loaded, or is gone: it can be saved to again. */
export function clearUnloaded(path: string): void {
    unloaded.delete(normalPath(path));
}

/** Whether the project file at a path is there but did not load. */
export function isUnloaded(path: string): boolean {
    return unloaded.has(normalPath(path));
}

/** The project files that are there but did not load. */
export function unloadedPaths(): string[] {
    return [...unloaded];
}

/** Whether a save to a path must be left out, saying so if it must. */
export function refuseSave(path: string): boolean {
    if (!isUnloaded(path)) return false;
    statusError(`${path} did not load: not saved over. Fix the file, or remove it`);
    return true;
}
