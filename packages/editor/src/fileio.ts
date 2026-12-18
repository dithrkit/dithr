// ─── Project files ───────────────────────────────────────────────────────────
//
// The engine throws when a path leaves the project (a `..`, a drive, a leading
// slash). A path in a project's cart.json or a name in a browsed folder can be
// any text, so the editor reads and writes through these, which turn that
// into "no such file" and "could not write" instead of an exception.

/** A project path as the host gives it: '/' between names, no "./". */
export function normalPath(path: string): string {
    return path
        .replace(/\\/g, '/')
        .split('/')
        .filter((name) => name !== '' && name !== '.')
        .join('/');
}

/** The text of a project file, or undefined if it is not there or the path is not allowed. */
export function readText(path: string): string | undefined {
    try {
        return sys.readFile(path);
    } catch {
        return undefined;
    }
}

/**
 * How many times the editor has written or removed a file: the host does not
 * report those. Not its own files under a dot name (`.dithr/`), which it
 * writes often and no list of the project's files shows.
 */
let writes = 0;

function countWrite(path: string): void {
    if (
        !normalPath(path)
            .split('/')
            .some((name) => name.startsWith('.'))
    )
        writes += 1;
}

/** A number that changes when the editor writes or removes a project file. */
export function writeStamp(): number {
    return writes;
}

/** Write a project file; false if it could not be written or the path is not allowed. */
export function writeText(path: string, text: string): boolean {
    countWrite(path);
    try {
        return sys.writeFile(path, text);
    } catch {
        return false;
    }
}

/** Remove a project file; false if there was none or the path is not allowed. */
export function removeText(path: string): boolean {
    countWrite(path);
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

/**
 * Whether the project has a file at a path, whatever it holds. It is read to
 * find out: sys.listFiles lists everything below a folder, which for a file
 * in the project's own folder is the whole project.
 */
export function fileExists(path: string): boolean {
    return readText(path) !== undefined;
}

/** The names of the folders in a project folder; none if it cannot be listed. */
export function listFolders(dir: string): string[] {
    try {
        return sys.listDirs(dir) ?? [];
    } catch {
        return [];
    }
}

/** The files and the folders in one project folder, and nothing below it; none if it cannot be listed. */
export function listFolder(dir: string): { files: string[]; dirs: string[] } {
    try {
        return dev.listFolder(dir) ?? { files: [], dirs: [] };
    } catch {
        return { files: [], dirs: [] };
    }
}

/** Give a project file another name; false if it could not be, or a file has that name. */
export function moveFile(from: string, to: string): boolean {
    countWrite(to);
    try {
        return dev.moveFile(from, to);
    } catch {
        return false;
    }
}

/** Make a second file of a project file; false if it could not be, or a file has that name. */
export function copyFile(from: string, to: string): boolean {
    countWrite(to);
    try {
        return dev.copyFile(from, to);
    } catch {
        return false;
    }
}
