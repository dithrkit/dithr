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

/**
 * Make the folders a file is to be in, as when they were deleted while the
 * editor still had what was in them; false if there were none to make.
 */
export function makeFoldersFor(path: string): boolean {
    const names = normalPath(path).split('/');
    let made = false;

    for (let count = 1; count < names.length; count++) {
        if (makeFolder(names.slice(0, count).join('/'))) made = true;
    }
    return made;
}

/** Why the last write that failed did. */
let whyNot = '';

/** Why the last write that failed did, in a few words. */
export function writeError(): string {
    return whyNot;
}

/**
 * Write a project file with `write`, which says whether it could, making the
 * folders it is to be in if need be. False if it could not be written.
 */
export function writeWith(path: string, write: () => boolean): boolean {
    const tried = (): boolean => {
        try {
            if (write()) return true;
        } catch {
            whyNot = 'that path is not allowed';
            return false;
        }
        whyNot = typeof dev === 'undefined' ? '' : dev.saveError();
        return false;
    };

    countWrite(path);
    return tried() || (makeFoldersFor(path) && tried());
}

/** Write a project file; false if it could not be written or the path is not allowed. */
export function writeText(path: string, text: string): boolean {
    return writeWith(path, () => sys.writeFile(path, text));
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

/**
 * Whether the project has a file at a path, whatever it holds. It is read to
 * find out: sys.listFiles lists everything below a folder, which for a file
 * in the project's own folder is the whole project.
 */
export function fileExists(path: string): boolean {
    return readText(path) !== undefined;
}

/** The files and the folders in one project folder, and nothing below it; none if it cannot be listed. */
export function listFolder(dir: string): { files: string[]; dirs: string[] } {
    try {
        return dev.listFolder(dir) ?? { files: [], dirs: [] };
    } catch {
        return { files: [], dirs: [] };
    }
}

/** Whether a project file is there, one that cannot be read too. */
export function fileThere(path: string): boolean {
    if (fileExists(path)) return true;
    const own = normalPath(path);
    const at = own.lastIndexOf('/');
    const called = sameName(own.slice(at + 1));
    return listFolder(own.slice(0, Math.max(at, 0))).files.some(
        (name) => sameName(name) === called,
    );
}

/** A path as one name, however it is spelled: a disk may not tell `A` from `a`. */
export function sameName(path: string): string {
    return normalPath(path).toLowerCase();
}

/** Whether a path is spelled as the disk has it, letter for letter. */
function asOnDisk(path: string): boolean {
    let dir = '';

    for (const name of normalPath(path).split('/')) {
        const { files, dirs } = listFolder(dir);
        if (!files.includes(name) && !dirs.includes(name)) return false;
        dir = dir ? `${dir}/${name}` : name;
    }
    return true;
}

/**
 * Whether the path something is named by is the project file or folder at
 * `path`: the same letters, or letters that differ only in their case on a
 * disk that does not tell them apart.
 */
export function isFileAt(named: string, path: string): boolean {
    if (normalPath(named) === normalPath(path)) return true;
    if (sameName(named) !== sameName(path) || asOnDisk(named)) return false;
    const { files, dirs } = listFolder(named);
    return fileExists(named) || files.length + dirs.length > 0;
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

/** Make a folder in one that is there; false if it could not be, or something has that name. */
export function makeFolder(path: string): boolean {
    countWrite(path);
    try {
        return dev.makeFolder(path);
    } catch {
        return false;
    }
}

/** Put a project folder somewhere else, with all in it; false if it could not be. */
export function moveFolder(from: string, to: string): boolean {
    countWrite(to);
    try {
        return dev.moveFolder(from, to);
    } catch {
        return false;
    }
}

/** Delete a project folder and all that is in it; false if something of it is left. */
export function deleteFolder(path: string): boolean {
    countWrite(path);
    try {
        return dev.deleteFolder(path);
    } catch {
        return false;
    }
}

/** How deep a folder is read for what is in it: a project's go nowhere near it. */
const FOLDER_DEPTH = 32;

/** Every file in a project folder and in those in it, hidden ones too, by path. */
export function filesUnder(dir: string, depth = 0): string[] {
    const { files, dirs } = listFolder(dir);
    const deeper = depth < FOLDER_DEPTH ? dirs : [];
    return [
        ...files.map((name) => `${dir}/${name}`),
        ...deeper.flatMap((name) => filesUnder(`${dir}/${name}`, depth + 1)),
    ];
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
