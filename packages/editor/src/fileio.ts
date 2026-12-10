// ─── Project files ───────────────────────────────────────────────────────────
//
// The engine throws when a path leaves the project (a `..`, a drive, a leading
// slash). A path in a project's cart.json or a name in a browsed folder can be
// any text, so the editor reads and writes through these, which turn that
// into "no such file" and "could not write" instead of an exception.

/** The text of a project file, or undefined if it is not there or the path is not allowed. */
export function readText(path: string): string | undefined {
    try {
        return sys.readFile(path);
    } catch {
        return undefined;
    }
}

/** Write a project file; false if it could not be written or the path is not allowed. */
export function writeText(path: string, text: string): boolean {
    try {
        return sys.writeFile(path, text);
    } catch {
        return false;
    }
}

/** Remove a project file; false if there was none or the path is not allowed. */
export function removeText(path: string): boolean {
    try {
        return sys.deleteFile(path);
    } catch {
        return false;
    }
}

/** The names of the files in a project folder; none if it cannot be listed. */
export function listNames(dir: string): string[] {
    try {
        return sys.listFiles(dir) ?? [];
    } catch {
        return [];
    }
}

/** The names of the folders in a project folder; none if it cannot be listed. */
export function listFolders(dir: string): string[] {
    try {
        return sys.listDirs(dir) ?? [];
    } catch {
        return [];
    }
}
