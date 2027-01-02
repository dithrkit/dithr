// The project the editor edits. dithr-dev runs the editor with --editor, so
// sys.readFile and sys.writeFile work in the project's folder, and the engine
// has already loaded the project's palette, sprite sheet, maps and sounds.
// The editor saves back to the files the project's cart.json names.

import { normalPath, readText } from './fileio.js';

/** Project files the editor loads and saves, relative to the project folder. */
export interface ProjectFiles {
    palette: string;
    sheet: string;
    flags: string;
    map: string;
    sfx: string;
    music: string;
    /** Every map file cart.json lists, in order; the first is `map`. */
    maps: string[];
    /** The one of them that cart.json has the game start on, or '' when it does not say. */
    startMap: string;
    /** The 3D scene files cart.json lists, in order. */
    scenes: string[];
    /** The font files cart.json lists, in order. */
    fonts: string[];
    /** The names of the sprites' flags, in the order of their numbers; '' for one with none. */
    flagNames: string[];
}

/** The longest name a flag may be given, in characters. */
export const FLAG_NAME_MAX = 31;

// Used when cart.json names no file of that kind
const DEFAULT_FILES: ProjectFiles = {
    palette: 'palette.hex',
    sheet: 'sprites.hex',
    flags: 'flags.hex',
    map: 'map.json',
    sfx: 'sfx.json',
    music: 'music.json',
    maps: ['map.json'],
    startMap: '',
    scenes: [],
    fonts: [],
    flagNames: [],
};

/** The project's files; read from cart.json by loadProjectFiles(). */
export const files: ProjectFiles = {
    ...DEFAULT_FILES,
    maps: [...DEFAULT_FILES.maps],
    scenes: [],
    fonts: [],
    flagNames: [],
};

function stringOr(value: unknown, fallback: string): string {
    return typeof value === 'string' && value !== '' ? value : fallback;
}

/** The paths in a list of cart.json's; none when it is not a list. */
function pathsIn(list: unknown): string[] {
    return Array.isArray(list)
        ? list.filter((path: unknown): path is string => typeof path === 'string' && path !== '')
        : [];
}

/**
 * The paths of the scenes a cart.json lists. One that is listed twice counts once: the editor
 * would have it in two places, each with edits that the other does not know.
 */
function scenesIn(list: unknown): string[] {
    const paths = pathsIn(list);
    const names = paths.map(normalPath);
    return paths.filter((_, at) => names.indexOf(names[at]) === at);
}

/** What a cart.json text holds; null when it is not the object it should be. */
export function cartIn(cartJson: string | null | undefined): any {
    try {
        const cart = JSON.parse(cartJson ?? '');
        return typeof cart === 'object' && !Array.isArray(cart) ? cart : null;
    } catch {
        return null;
    }
}

/** Work out the project's files from a cart.json text. */
export function projectFilesFrom(cartJson: string | null): ProjectFiles {
    const cart = cartIn(cartJson);
    const listed = pathsIn(cart?.maps);
    const named = Array.isArray(cart?.sprites?.flagNames) ? cart.sprites.flagNames : [];
    return {
        palette: stringOr(cart?.display?.palette, DEFAULT_FILES.palette),
        sheet: stringOr(cart?.sprites?.sheet, DEFAULT_FILES.sheet),
        flags: stringOr(cart?.sprites?.flags, DEFAULT_FILES.flags),
        map: stringOr(Array.isArray(cart?.maps) ? cart.maps[0] : undefined, DEFAULT_FILES.map),
        maps: listed.length > 0 ? listed : [...DEFAULT_FILES.maps],
        startMap: stringOr(cart?.startMap, ''),
        scenes: scenesIn(cart?.scenes),
        fonts: pathsIn(cart?.fonts),
        sfx: stringOr(cart?.audio?.sfx, DEFAULT_FILES.sfx),
        music: stringOr(cart?.audio?.music, DEFAULT_FILES.music),
        // A name is shown on one line
        flagNames: named.map((name: unknown) =>
            typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '',
        ),
    };
}

/** The names that the text of a cart.json gives the sprites' flags. */
export function flagNamesIn(cartJson: string): string[] {
    return projectFilesFrom(cartJson).flagNames;
}

/**
 * Read the project's cart.json into `files`. While it is gone or has an error
 * in it they stay as they were: an asset saved to its file by default meanwhile
 * would be missing from its own.
 */
export function loadProjectFiles(): void {
    const text = readText('cart.json');
    if (cartIn(text)) Object.assign(files, projectFilesFrom(text ?? null));
}

/** Whether the sprite sheet is a .hex file, which holds colour numbers; a PNG holds colours. */
export function sheetIsHex(): boolean {
    return files.sheet.toLowerCase().endsWith('.hex');
}
