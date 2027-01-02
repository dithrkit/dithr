// ─── The files a cart is made of ─────────────────────────────────────────────
//
// cart.json names some of a project's files: the palette, the sprite sheet and
// its flags, the sounds, the music, the maps, the fonts, the scenes, the
// cartridge's art, the web export's page. The code starts at a file found by
// its name, and so do the project's tools. This knows which file is what, and
// what stops working without it: for the questions the FILES pane asks
// (file_ops.ts), and for PROBLEMS, which lists each of them that is not there
// (problems.ts).

import { strangeKeys } from './cart_format.js';
import { MAX_LONG, MAX_SHORT, MIN_SIDE, SCREEN, intOf, sizeAllowed } from './cart_form.js';
import { fileExists, isFileAt, listFolder, normalPath, readText, writeStamp } from './fileio.js';
import { projectFiles } from './files_pane.js';
import { Step, placeIn } from './json_edit.js';
import { cartIn, projectFilesFrom } from './project.js';

/** A file the cart or its tools use by its path. */
export interface CartFile {
    /** Where it is, as normalPath gives it. */
    path: string;
    /** What it is: 'the sprite sheet'. */
    what: string;
    /** What is so without it: 'the game has no sprites'. */
    loss: string;
    /** Where cart.json names it, or would; null for one that is found by its name alone. */
    at: Step[] | null;
    /** Whether cart.json does name it: the editor has a path of its own for one it does not. */
    named: boolean;
}

/** What the project's tools find by its name. */
const TOOL_FILES = [
    {
        path: 'package.json',
        what: "the list of the project's tools",
        loss: 'npm start and the dithrkit commands do not work',
    },
    { path: 'tsconfig.json', what: "the type check's settings", loss: 'the type check fails' },
];

/** The file that the code in `code` is built from, as dithrkit finds it; '' for one not built. */
function entryOf(code: unknown): string {
    const built = code === undefined ? 'dist/main.js' : code;
    if (typeof built !== 'string' || !built.startsWith('dist/')) return '';
    const name = built.slice(built.lastIndexOf('/') + 1).replace(/\.js$/, '');
    return name ? `src/${name}.ts` : '';
}

/** The files a cart.json makes the cart's own; those the editor has by default too. */
export function cartFilesIn(text: string): CartFile[] {
    let cart: any;

    try {
        cart = JSON.parse(text);
    } catch {
        return [];
    }
    const files = projectFilesFrom(text);
    const list: CartFile[] = [];
    const add = (path: unknown, what: string, loss: string, at: Step[]): void => {
        let named: any = cart;
        for (const step of at) named = named?.[step];
        if (typeof path !== 'string' || path === '') return;
        list.push({ path: normalPath(path), what, loss, at, named: named === path });
    };

    add(files.palette, 'the palette', 'the game has the standard colors', ['display', 'palette']);
    add(files.sheet, 'the sprite sheet', 'the game has no sprites', ['sprites', 'sheet']);
    add(files.flags, 'the sprite flags', 'no sprite has a flag', ['sprites', 'flags']);
    add(files.sfx, 'the sounds', 'the game has no sounds', ['audio', 'sfx']);
    add(files.music, 'the music', 'the game has no music', ['audio', 'music']);
    if (Array.isArray(cart?.maps) && cart.maps.length > 0) {
        cart.maps.forEach((path: unknown, at: number) => {
            add(path, 'a map', 'the game does not have that map', ['maps', at]);
        });
    } else {
        add(files.map, 'a map', 'the game does not have that map', ['maps', 0]);
    }
    if (Array.isArray(cart?.fonts)) {
        cart.fonts.forEach((path: unknown, at: number) => {
            add(path, 'a font', 'the game does not have that font', ['fonts', at]);
        });
    }
    if (Array.isArray(cart?.scenes)) {
        cart.scenes.forEach((path: unknown, at: number) => {
            add(path, 'a scene', 'the game does not have that scene', ['scenes', at]);
        });
    }
    add(cart?.label, "the cartridge's art", 'dithrkit export --png fails', ['label']);
    add(cart?.web?.shell, "the web export's page", 'the web export fails', ['web', 'shell']);
    add(cart?.web?.icon, "the web export's icon", 'the web export fails', ['web', 'icon']);

    const entry = entryOf(cart?.code);
    if (entry) {
        list.push({
            path: entry,
            what: 'where the code starts',
            loss: 'the game is not built',
            at: null,
            named: true,
        });
    }
    for (const tool of TOOL_FILES) list.push({ ...tool, at: null, named: false });
    return list;
}

/** Those of the project's that are at a path, or in the folder there. */
export function cartFilesAt(path: string, dir: boolean): CartFile[] {
    const depth = normalPath(path).split('/').length;
    return cartFilesIn(readText('cart.json') ?? '').filter((file) => {
        if (!dir) return isFileAt(file.path, path);
        const names = file.path.split('/');
        return names.length > depth && isFileAt(names.slice(0, depth).join('/'), path);
    });
}

/** Whether cart.json is there and cannot be read: what it names is not known then. */
export function cartBroken(): boolean {
    const text = readText('cart.json');
    return text !== undefined && cartIn(text) === null;
}

// ─── The ones that are not there ─────────────────────────────────────────────

let missing: DevMessage[] = [];
let stale = true;
/** The editor's writes when it was last looked. */
let lookedAt = -1;
let looks = 0;

/** A project file may have changed: look again before the list is next asked for. */
export function cartFilesChanged(): void {
    stale = true;
}

/** Whether a project file is there, by the list of its folder: it may be large, and is not read. */
function isThere(path: string, folders: Map<string, string[]>): boolean {
    const cut = path.lastIndexOf('/');
    const dir = cut < 0 ? '' : path.slice(0, cut);
    const names = folders.get(dir) ?? listFolder(dir).files;

    folders.set(dir, names);
    // A disk that does not tell the case of a letter has it by another spelling
    return names.includes(path.slice(cut + 1)) || fileExists(path);
}

/** Whether the code was written as it runs, with nothing to build it from: dithrkit takes that too. */
function isPlainCode(text: string): boolean {
    const code = JSON.parse(text).code ?? 'dist/main.js';
    return (
        fileExists(code) &&
        !fileExists('tsconfig.json') &&
        !projectFiles().some((path) => path.endsWith('.ts'))
    );
}

/** The problem of a start map that is not one of the maps, if it is not. */
function lostStart(text: string): DevMessage[] {
    const { maps, startMap } = projectFilesFrom(text);

    if (startMap === '' || maps.includes(startMap)) return [];
    return [
        {
            source: 'dev',
            level: 'warning',
            text: `startMap, ${startMap}, is not in maps: the game starts on the first map`,
            file: 'cart.json',
            ...placeIn(text, ['startMap']),
        },
    ];
}

/** The problem of a screen the game does not get, if cart.json asks for one. */
function wrongScreen(text: string): DevMessage[] {
    let display: any;

    try {
        display = JSON.parse(text)?.display;
    } catch {
        return [];
    }
    const width = intOf(display?.width, SCREEN.width);
    const height = intOf(display?.height, SCREEN.height);
    const long = Math.max(width, height);
    const short = Math.min(width, height);

    if (sizeAllowed(width, height)) return [];
    const side = (short < MIN_SIDE ? short : long) === width ? 'width' : 'height';
    return [
        {
            source: 'dev',
            level: 'error',
            text:
                `The game's screen can't be ${width}x${height}: it can be ${MIN_SIDE}x${MIN_SIDE} ` +
                `to ${MAX_LONG}x${MAX_SHORT}, either way up. ` +
                `The game plays at ${SCREEN.width}x${SCREEN.height}`,
            file: 'cart.json',
            ...placeIn(text, ['display', side]),
        },
    ];
}

/** A warning for each key of cart.json that dithr doesn't know or no longer reads. */
function strangeOnes(text: string): DevMessage[] {
    return strangeKeys(text).map(({ path, text: said }): DevMessage => ({
        source: 'dev',
        level: 'warning',
        text: said,
        file: 'cart.json',
        ...placeIn(text, path),
    }));
}

function look(): DevMessage[] {
    const text = readText('cart.json');
    if (text === undefined) return [];
    const folders = new Map<string, string[]>();

    const absent = cartFilesIn(text)
        .filter((file) => file.named && !isThere(file.path, folders))
        .filter((file) => file.at !== null || !isPlainCode(text))
        .map((file): DevMessage => {
            const { line, col } = placeIn(text, file.at ?? ['code']);
            const what = file.what[0].toUpperCase() + file.what.slice(1);
            return {
                source: 'dev',
                level: 'error',
                text: `${what}, ${file.path}, is not there: ${file.loss}`,
                file: 'cart.json',
                line,
                col,
            };
        });
    return [...absent, ...lostStart(text), ...wrongScreen(text), ...strangeOnes(text)];
}

/** A problem for each file that cart.json names and the project does not have, and for the rest of it that is wrong. */
export function missingFiles(): { list: readonly DevMessage[]; stamp: number } {
    if (stale || lookedAt !== writeStamp()) {
        stale = false;
        lookedAt = writeStamp();
        const found = look();
        // The same ones stay the same messages: the one last gone to is known by it
        if (JSON.stringify(found) !== JSON.stringify(missing)) {
            missing = found;
            looks++;
        }
    }
    return { list: missing, stamp: looks };
}
