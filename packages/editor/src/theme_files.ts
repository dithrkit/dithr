// ─── Your own themes ─────────────────────────────────────────────────────────
//
// A theme of your own is a file in the themes folder, beside the personal
// settings file (dev.themeFiles):
//
//     { "name": "Dusk", "from": "dark", "colors": { "back": "#101820" } }
//
// It starts from a built-in theme and changes the roles it names. The THEME
// setting lists each file by its name, and a change to the file changes the
// editor at once: the folder is looked at about once a second. A theme whose
// text is hard to read, or whose file has a mistake, is still used: the
// setting says what is wrong with it.

import { faintText, faintestText } from './contrast.js';
import { BUILT_IN, DARK, LIGHT, NamedTheme, ThemeColours } from './themes.js';
import { ROLES, Role } from '../../sdk/uikit/index.js';

/** A theme from a file: its name and colours, and the first thing wrong with it, or ''. */
export interface OwnTheme extends NamedTheme {
    problem: string;
}

/** The theme that is Light or Dark as the system is. A file's id ends in .json, so none is this. */
export const SYSTEM = 'system';

/** The longest name a theme is shown with. */
const NAME_MAX = 32;

/** The largest theme file that is read: dev.themeFile reads no more. */
const FILE_MAX = 64 * 1024;

/** How many frames between two looks at the themes folder. */
const LOOK_FRAMES = 60;

/** The themes of the folder, by name. */
let own: OwnTheme[] = [];
/** The folder, or undefined while there is nowhere to keep it. */
let folder: string | undefined;
/** What the folder held at the last look: each file, when it changed and its size. */
let lastSeen = '';
/** Frames until the next look. */
let wait = 0;
/** The colours each file gave when it was last read as JSON: kept while it is not. */
const lastGood = new Map<string, ThemeColours>();

/** Whether a value is an object of keys, not null or an array. */
function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A colour as a file gives it, `#rrggbb`, as 0xrrggbb; null for any other text. */
function parseColour(value: unknown): number | null {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) return null;
    return parseInt(value.slice(1), 16);
}

/** The ids of the built-in themes, as a file's "from" names them. */
function builtInIds(): string {
    const ids = BUILT_IN.map((one) => one.id);
    return `${ids.slice(0, -1).join(', ')} or ${ids[ids.length - 1]}`;
}

/**
 * Read a theme file. A mistake does not stop it: what can be read of it is
 * used, or the colours it last gave (`last`) when it is not JSON at all, and
 * the first mistake is its problem. With none, the problem is its faintest
 * text, if any is too faint.
 */
export function parseThemeFile(file: string, text: string, last?: ThemeColours): OwnTheme {
    const base = file.replace(/\.json$/i, '');
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return { id: file, name: base, colours: last ?? DARK, problem: `${file}: ${why}` };
    }
    if (!isObject(parsed)) {
        return { id: file, name: base, colours: last ?? DARK, problem: `${file}: not a theme` };
    }
    const problems: string[] = [];
    const name =
        typeof parsed.name === 'string' && parsed.name.trim() !== ''
            ? parsed.name.trim().slice(0, NAME_MAX)
            : base;
    let from = BUILT_IN[0];
    if (parsed.from !== undefined) {
        const found = BUILT_IN.find((one) => one.id === parsed.from);
        if (found) from = found;
        else problems.push(`"from" is not ${builtInIds()}`);
    }
    const colours: ThemeColours = { ...from.colours };
    const given = parsed.colors ?? {};
    if (!isObject(given)) {
        problems.push('"colors" is not a list of roles and colors');
    } else {
        for (const [role, value] of Object.entries(given)) {
            const rgb = parseColour(value);
            if (!(ROLES as readonly string[]).includes(role)) {
                problems.push(`"${role}" is not a role`);
            } else if (rgb === null) {
                problems.push(`${role} is ${JSON.stringify(value)}, not a color like "#aab3c5"`);
            } else {
                colours[role as Role] = rgb;
            }
        }
    }
    if (problems.length > 0) return { id: file, name, colours, problem: `${file}: ${problems[0]}` };
    const faint = faintestText(colours);
    return { id: file, name, colours, problem: faint ? `${name}: ${faintText(faint)}` : '' };
}

/** Read the themes folder again; true when what it holds changed since the last look. */
export function readThemeFiles(): boolean {
    const listed = typeof dev !== 'undefined' ? dev.themeFiles() : undefined;
    const files = (listed?.files ?? []).slice().sort((a, b) => (a.file < b.file ? -1 : 1));
    const seen = [
        listed?.path ?? '',
        ...files.map(({ file, modified, size }) => `${file}|${modified}|${size}`),
    ].join('\n');

    folder = listed?.path;
    if (seen === lastSeen) return false;
    lastSeen = seen;
    own = files.map(({ file, size }) => {
        const text = size <= FILE_MAX ? dev.themeFile(file) : undefined;
        const theme =
            text === undefined
                ? {
                      id: file,
                      name: file.replace(/\.json$/i, ''),
                      colours: lastGood.get(file) ?? DARK,
                      problem:
                          size > FILE_MAX
                              ? `${file} is larger than 64 KiB`
                              : `${file} could not be read`,
                  }
                : parseThemeFile(file, text, lastGood.get(file));
        // Colours of its own, not those kept from before: it was read
        if (theme.colours !== DARK && theme.colours !== lastGood.get(file)) {
            lastGood.set(file, theme.colours);
        }
        return theme;
    });
    // Whatever their case: the engine compares letters by their codes
    own.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    return true;
}

/** Look at the themes folder when it is time; true when what it holds changed. */
export function watchThemeFiles(): boolean {
    if (wait > 0) {
        wait--;
        return false;
    }
    wait = LOOK_FRAMES;
    return readThemeFiles();
}

/** The themes of the themes folder, by name. */
export function ownThemes(): OwnTheme[] {
    return own;
}

/** The themes folder, or undefined while there is nowhere to keep it. */
export function themesFolder(): string | undefined {
    return folder;
}

/** The theme that follows the system: Dark too when the system does not say. */
function systemTheme(): NamedTheme {
    const light = typeof dev !== 'undefined' && dev.systemTheme() === 'light';
    return { id: SYSTEM, name: 'Match the system', colours: light ? LIGHT : DARK };
}

/** Every theme that can be chosen: the system's, the built-in ones, then yours. */
export function allThemes(): NamedTheme[] {
    return [systemTheme(), ...BUILT_IN, ...own];
}

/** A theme by its id; Dark when there is none. */
export function themeFor(id: string): NamedTheme {
    return allThemes().find((one) => one.id === id) ?? BUILT_IN[0];
}

/** What is wrong with the theme of an id, or '': one of yours that is gone is Dark until it is back. */
export function themeProblem(id: string): string {
    if (/\.json$/i.test(id) && !own.some((one) => one.id === id)) {
        return `${id} is not in the themes folder. Dark is used`;
    }
    return own.find((one) => one.id === id)?.problem ?? '';
}
