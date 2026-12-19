// ─── What the API HELP column says of a place in the API ─────────────────────
//
// A page is for one function or value, for a whole part of the API, or for
// none yet. It is a list of blocks, one under the other. This knows nothing
// of the editor: api_pane.ts draws the blocks, and test_api_page.js runs this
// alone. The texts are those of the SDK's types (api_text.ts).

import { API_TEXT, API_TYPES, ApiEntry, ApiGroup, ApiWay } from './api_text.js';

/** A function or a value of the API; with `name` empty, a whole part of it. */
export interface ApiPlace {
    /** `gfx`, or `''` for the functions of a cart that the engine calls. */
    part: string;
    name: string;
}

/** Something on a page that a press goes to. */
export interface ApiLink {
    text: string;
    place: ApiPlace;
    /** It is the page shown, or the part that the page is in. */
    on: boolean;
}

/** A piece of a page. */
export type ApiBlock =
    | { kind: 'title' | 'heading' | 'text' | 'note' | 'field'; text: string }
    /** A call or a value as code, a line for each argument, and the line of the argument typed now. */
    | { kind: 'code'; lines: string[]; now: number }
    | { kind: 'rows' | 'chips'; links: ApiLink[] };

/** What the functions that the engine calls are called in the list of parts. */
const CALLBACKS = 'callbacks';

const START =
    'Put the caret on a function of the API in your code, and what it does is here. Or search, or choose a part of it below.';

const CALLBACKS_TEXT = 'Functions of your game that the engine calls, if it has them.';

const PARTS = Object.keys(API_TEXT);

/** The entry of a place, and the group it is in; null for a part, and for what the API has not. */
function entryAt({ part, name }: ApiPlace): { entry: ApiEntry; group: ApiGroup } | null {
    if (!name || !PARTS.includes(part)) return null;
    for (const group of API_TEXT[part].groups) {
        const entry = group.entries.find((one) => one.name === name);
        if (entry) return { entry, group };
    }
    return null;
}

/** Whether the API has something at a place. */
export function inApi(place: ApiPlace): boolean {
    return place.name ? entryAt(place) !== null : PARTS.includes(place.part);
}

/** A place as it is written in code: `gfx.spr`. */
export function placeText({ part, name }: ApiPlace): string {
    if (!part) return name || CALLBACKS;
    return name ? `${part}.${name}` : part;
}

/** Text as it is shown: the marks around code in it are for other readers. */
function shown(text: string): string {
    return text.replace(/`/g, '');
}

/** The blocks of one way to make a call, with argument `now` of it lit; -1 for none. */
function wayBlocks(name: string, way: ApiWay, now: number): ApiBlock[] {
    const { args, gives } = way;
    const lines =
        args.length > 0
            ? [`${name}(`, ...args.map((arg) => `  ${arg},`), `): ${gives}`]
            : [`${name}(): ${gives}`];
    const blocks: ApiBlock[] = [
        { kind: 'code', lines, now: now >= 0 && now < args.length ? now + 1 : -1 },
    ];
    if (way.text) blocks.push({ kind: 'text', text: shown(way.text) });
    return blocks;
}

/** The objects that texts of types name, and those that these name in turn, each once. */
function typesIn(texts: string[]): string[] {
    const found: string[] = [];
    const look = (text: string) => {
        for (const name of text.match(/\w+/g) ?? []) {
            if (!Object.prototype.hasOwnProperty.call(API_TYPES, name) || found.includes(name)) {
                continue;
            }
            found.push(name);
        }
    };
    texts.forEach(look);
    // The list grows while it is gone through
    for (let at = 0; at < found.length; at++) {
        for (const { field } of API_TYPES[found[at]].fields) look(field);
    }
    return found;
}

/** The blocks of an object's type: its name, what it is, and its fields. */
function typeBlocks(name: string): ApiBlock[] {
    const { text, fields } = API_TYPES[name];
    const blocks: ApiBlock[] = [{ kind: 'heading', text: name }];
    if (text) blocks.push({ kind: 'text', text: shown(text) });
    for (const { field, text: what } of fields) {
        blocks.push({ kind: 'field', text: field });
        if (what) blocks.push({ kind: 'note', text: shown(what) });
    }
    return blocks;
}

/** The blocks of a group: its functions one under the other, and its values in a row. */
function groupBlocks(part: string, group: ApiGroup, name: string): ApiBlock[] {
    const links = (entries: ApiEntry[]): ApiLink[] =>
        entries.map((entry) => ({
            text: entry.name,
            place: { part, name: entry.name },
            on: entry.name === name,
        }));
    const calls = group.entries.filter((entry) => entry.ways.length > 0);
    const values = group.entries.filter((entry) => entry.ways.length === 0);
    const of = part || CALLBACKS;
    const blocks: ApiBlock[] = [
        { kind: 'heading', text: group.title ? `${of} · ${group.title}` : of },
    ];
    if (calls.length) blocks.push({ kind: 'rows', links: links(calls) });
    if (values.length) blocks.push({ kind: 'chips', links: links(values) });
    return blocks;
}

/**
 * The page of a place, or of none yet. `now` is the argument that the caret
 * is at, counted from 0, or -1.
 */
export function apiPage(place: ApiPlace | null, now = -1): ApiBlock[] {
    const blocks: ApiBlock[] = [];
    const found = place && entryAt(place);

    if (place && found) {
        const { entry, group } = found;
        blocks.push({ kind: 'title', text: placeText(place) });
        for (const way of entry.ways) blocks.push(...wayBlocks(entry.name, way, now));
        if (entry.text) blocks.push({ kind: 'text', text: shown(entry.text) });
        for (const name of typesIn(entry.ways.flatMap((way) => [...way.args, way.gives]))) {
            blocks.push(...typeBlocks(name));
        }
        blocks.push(...groupBlocks(place.part, group, place.name));
    } else if (place) {
        const { text, groups } = API_TEXT[place.part];
        blocks.push({ kind: 'title', text: placeText(place) });
        blocks.push({ kind: 'text', text: shown(text) || CALLBACKS_TEXT });
        for (const group of groups) blocks.push(...groupBlocks(place.part, group, ''));
    } else {
        blocks.push({ kind: 'text', text: START });
    }
    blocks.push({ kind: 'heading', text: 'All of the API' });
    blocks.push({
        kind: 'chips',
        links: PARTS.map((part) => ({
            text: part || CALLBACKS,
            place: { part, name: '' },
            on: part === place?.part,
        })),
    });
    return blocks;
}

/**
 * The places that a text is looked for and found in: first those whose name
 * is the text, then those whose name starts with it, has it, and last those
 * that are described with it.
 */
export function findInApi(text: string): ApiPlace[] {
    const query = text.trim().toLowerCase();
    const ranks: ApiPlace[][] = [[], [], [], []];
    if (!query) return [];

    const rank = (place: ApiPlace, about: string) => {
        const name = (place.name || placeText(place)).toLowerCase();
        const whole = placeText(place).toLowerCase();
        if (name === query || whole === query) ranks[0].push(place);
        else if (name.startsWith(query) || whole.startsWith(query)) ranks[1].push(place);
        else if (name.includes(query)) ranks[2].push(place);
        else if (about.toLowerCase().includes(query)) ranks[3].push(place);
    };
    for (const part of PARTS) {
        rank({ part, name: '' }, '');
        for (const { title, entries } of API_TEXT[part].groups) {
            for (const { name, ways, text: what } of entries) {
                rank({ part, name }, [title, what, ...ways.map((way) => way.text)].join('\n'));
            }
        }
    }
    return ranks.flat();
}
