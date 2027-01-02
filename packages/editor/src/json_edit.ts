// ─── Editing cart.json in place ──────────────────────────────────────────────
//
// The editor writes its shared settings into the editor section of the
// project's cart.json, and the new path of a file it names when that is moved.
// A person wrote that file, so only the value that changes is touched: the
// rest keeps its spacing, its order and its lines.

/** A step into a value: the key of an object's member, or a place in a list. */
export type Step = string | number;

/** Where a value lies, and what is in it. */
interface Value {
    start: number;
    end: number;
    /** Its members, when it is an object. */
    object?: JsonObject;
    /** What it lists, when it is a list. */
    items?: Value[];
}

/** A member of an object: where its key starts and its value lies. */
interface Member {
    key: string;
    keyStart: number;
    valueStart: number;
    valueEnd: number;
    /** The value's members, when the value is an object. */
    object?: JsonObject;
    /** What the value lists, when it is a list. */
    items?: Value[];
}

/** An object: where its braces are, and its members in order. */
interface JsonObject {
    open: number; // the index of its {
    close: number; // the index of its }
    members: Member[];
}

const SPACE = ' \t\r\n';

/** Where the values in text a JSON.parse accepts lie. */
class Scanner {
    pos = 0;

    constructor(private readonly text: string) {}

    skipSpace(): void {
        while (this.pos < this.text.length && SPACE.includes(this.text[this.pos])) this.pos++;
    }

    string(): string {
        const start = this.pos;
        this.pos++;
        while (this.text[this.pos] !== '"') this.pos += this.text[this.pos] === '\\' ? 2 : 1;
        this.pos++;
        return JSON.parse(this.text.slice(start, this.pos)) as string;
    }

    /** A value from here: where it lies, and its members if it is an object. */
    value(): Value {
        this.skipSpace();
        const start = this.pos;
        const ch = this.text[this.pos];
        if (ch === '{') {
            const object = this.object();
            return { start, end: this.pos, object };
        }
        if (ch === '[') {
            const items = this.array();
            return { start, end: this.pos, items };
        }
        if (ch === '"') this.string();
        else
            while (this.pos < this.text.length && !`,}]${SPACE}`.includes(this.text[this.pos]))
                this.pos++;
        return { start, end: this.pos };
    }

    object(): JsonObject {
        const open = this.pos;
        const members: Member[] = [];
        this.pos++;
        this.skipSpace();
        while (this.text[this.pos] !== '}') {
            const keyStart = this.pos;
            const key = this.string();
            this.skipSpace();
            this.pos++; // the :
            const value = this.value();
            members.push({
                key,
                keyStart,
                valueStart: value.start,
                valueEnd: value.end,
                object: value.object,
                items: value.items,
            });
            this.skipSpace();
            if (this.text[this.pos] === ',') {
                this.pos++;
                this.skipSpace();
            }
        }
        this.pos++;
        return { open, close: this.pos - 1, members };
    }

    array(): Value[] {
        const items: Value[] = [];
        this.pos++;
        this.skipSpace();
        while (this.text[this.pos] !== ']') {
            items.push(this.value());
            this.skipSpace();
            if (this.text[this.pos] === ',') this.pos++;
            this.skipSpace();
        }
        this.pos++;
        return items;
    }
}

/** The member that JSON.parse reads for a key: the last one with it. */
function memberOf(object: JsonObject, key: string): Member | undefined {
    for (let i = object.members.length - 1; i >= 0; i--) {
        if (object.members[i].key === key) return object.members[i];
    }
    return undefined;
}

function splice(text: string, start: number, end: number, insert: string): string {
    return text.slice(0, start) + insert + text.slice(end);
}

/**
 * Add a member after another, set apart from that one as that one is from what
 * precedes it: on a new line, or on the same line.
 */
function addAfter(text: string, before: Member, member: string): string {
    let gap = before.keyStart;
    while (gap > 0 && SPACE.includes(text[gap - 1])) gap--;
    return splice(
        text,
        before.valueEnd,
        before.valueEnd,
        `,${text.slice(gap, before.keyStart)}${member}`,
    );
}

/** Add a member at the end of an object. */
function append(text: string, object: JsonObject, member: string): string {
    const last = object.members[object.members.length - 1];
    if (!last) return splice(text, object.open + 1, object.close, ` ${member} `);
    return addAfter(text, last, member);
}

/** Take a member out of an object, with the comma that set it apart. */
function remove(text: string, object: JsonObject, member: Member): string {
    const at = object.members.indexOf(member);
    const before = object.members[at - 1];
    const after = object.members[at + 1];
    if (after) return splice(text, member.keyStart, after.keyStart, '');
    if (before) return splice(text, before.valueEnd, member.valueEnd, '');
    return splice(text, object.open + 1, object.close, '');
}

/** The object the text of a JSON file is, or null when it is not one. */
function rootOf(text: string): JsonObject | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return new Scanner(text).value().object ?? null;
}

/** The value some steps into an object, or null when it has none there. */
function valueAt(root: JsonObject, steps: Step[]): Value | null {
    let at: Value = { start: root.open, end: root.close + 1, object: root };

    for (const step of steps) {
        if (typeof step === 'number') {
            const item = at.items?.[step];
            if (!item) return null;
            at = item;
            continue;
        }
        const member = at.object && memberOf(at.object, step);
        if (!member) return null;
        at = {
            start: member.valueStart,
            end: member.valueEnd,
            object: member.object,
            items: member.items,
        };
    }
    return at;
}

/** The line and the column, from 1, of the value some steps into a JSON text; its start if none is there. */
export function placeIn(text: string, steps: Step[]): { line: number; col: number } {
    const root = rootOf(text);
    const before = text.slice(0, (root && valueAt(root, steps)?.start) ?? 0);

    return {
        line: before.split('\n').length,
        col: before.length - before.lastIndexOf('\n'),
    };
}

/**
 * Set the path that a cart.json has some steps in, `['sprites', 'sheet']` or
 * `['maps', 1]`, changing nothing else in it. One it does not have is added.
 * Null when the text is not a JSON object, or there is no place for it.
 */
export function setPath(text: string, steps: Step[], path: string): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const value = JSON.stringify(path);
    const old = valueAt(root, steps);
    if (old) return splice(text, old.start, old.end, value);

    const [section, name] = steps;
    if (section === 'maps') return setMaps(text, [path]);
    const member = `${JSON.stringify(name)}: ${value}`;
    const inside = valueAt(root, [section]);
    if (!inside) return append(text, root, `${JSON.stringify(section)}: { ${member} }`);
    return inside.object ? append(text, inside.object, member) : null;
}

/**
 * Set `sprites.flagNames`, the names of the sprites' flags in the order of
 * their numbers, in the text of a cart.json, changing nothing else in it:
 * after `flags` when it is new. With no name in the list it is taken out. Null
 * when the text is not a JSON object, or its `sprites` is something else.
 */
export function setFlagNames(text: string, names: string[]): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const sprites = memberOf(root, 'sprites');
    if (sprites && !sprites.object) return null;
    const inside = sprites?.object;
    const old = inside && memberOf(inside, 'flagNames');
    let count = names.length;
    while (count > 0 && names[count - 1] === '') count--;
    if (count === 0) {
        // One listed twice is taken out twice: the other would be read
        return old ? setFlagNames(remove(text, inside, old), names) : text;
    }
    const list = `[${names
        .slice(0, count)
        .map((name) => JSON.stringify(name))
        .join(', ')}]`;
    if (old) return splice(text, old.valueStart, old.valueEnd, list);
    const member = `"flagNames": ${list}`;
    if (!inside) return append(text, root, `"sprites": { ${member} }`);
    const flags = memberOf(inside, 'flags');
    return flags ? addAfter(text, flags, member) : append(text, inside, member);
}

/**
 * Set editor.<key> to a number in the text of a cart.json, changing nothing
 * else in it. Null when the text is not a JSON object.
 */
export function setEditorNumber(text: string, key: string, value: number): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const number = String(value);
    const editor = memberOf(root, 'editor');
    if (!editor) return append(text, root, `"editor": { ${JSON.stringify(key)}: ${number} }`);
    if (!editor.object) {
        return splice(
            text,
            editor.valueStart,
            editor.valueEnd,
            `{ ${JSON.stringify(key)}: ${number} }`,
        );
    }
    const member = memberOf(editor.object, key);
    if (member) return splice(text, member.valueStart, member.valueEnd, number);
    return append(text, editor.object, `${JSON.stringify(key)}: ${number}`);
}

/**
 * Set a value of a cart.json, `['title']` or `['timing', 'fps']`, to a text, a
 * number or a yes or no, changing nothing else in it. One that is new goes
 * after the last of `before` that is there, the members it comes after, or at
 * the end; a section that is new is made for it. Null when the text is not a
 * JSON object, or the section is something else.
 */
export function setValue(
    text: string,
    steps: string[],
    value: string | number | boolean,
    before: string[] = [],
): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const name = steps[steps.length - 1];
    const json = JSON.stringify(value);
    const member = `${JSON.stringify(name)}: ${json}`;
    let inside = root;

    if (steps.length > 1) {
        const section = memberOf(root, steps[0]);
        if (!section) return append(text, root, `${JSON.stringify(steps[0])}: { ${member} }`);
        if (!section.object) return null;
        inside = section.object;
    }
    const old = memberOf(inside, name);
    if (old) return splice(text, old.valueStart, old.valueEnd, json);
    for (let at = before.length - 1; at >= 0; at--) {
        const prior = memberOf(inside, before[at]);
        if (prior) return addAfter(text, prior, member);
    }
    return append(text, inside, member);
}

/** The object some keys lead to, and whether the text has it; null when one of them is not an object. */
function objectAt(root: JsonObject, keys: string[]): JsonObject | null | undefined {
    let inside = root;

    for (const key of keys) {
        const section = memberOf(inside, key);
        if (!section) return undefined;
        if (!section.object) return null;
        inside = section.object;
    }
    return inside;
}

/**
 * Set the member some keys lead to, to a value written as JSON. An object on
 * the way that the text does not have is made, and a member it does not have
 * goes last in its object. Null when the text is not a JSON object, or has
 * something that is no object on the way.
 */
export function setMember(text: string, keys: string[], json: string): string | null {
    const root = rootOf(text);
    let inside = root;

    if (!inside || keys.length === 0) return null;
    for (let at = 0; at < keys.length - 1; at++) {
        const section = memberOf(inside, keys[at]);

        if (!section) {
            // The rest of the way is made in one piece
            let made = `${JSON.stringify(keys[keys.length - 1])}: ${json}`;

            for (let back = keys.length - 2; back >= at; back--) {
                made = `${JSON.stringify(keys[back])}: { ${made} }`;
            }
            return append(text, inside, made);
        }
        if (!section.object) return null;
        inside = section.object;
    }
    const name = keys[keys.length - 1];
    const old = memberOf(inside, name);

    if (old) return splice(text, old.valueStart, old.valueEnd, json);
    return append(text, inside, `${JSON.stringify(name)}: ${json}`);
}

/** Give the member some keys lead to another key, where it is. Null when the text has no such member. */
export function renameMember(text: string, keys: string[], name: string): string | null {
    const root = rootOf(text);
    const inside = root && objectAt(root, keys.slice(0, -1));
    const member = inside && memberOf(inside, keys[keys.length - 1]);
    let end = (member?.keyStart ?? 0) + 1;

    if (!member) return null;
    while (text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
    return splice(text, member.keyStart, end + 1, JSON.stringify(name));
}

/** Take out the member some keys lead to. Null when the text has no such member. */
export function removeMember(text: string, keys: string[]): string | null {
    const root = rootOf(text);
    const inside = root && objectAt(root, keys.slice(0, -1));
    const member = inside && memberOf(inside, keys[keys.length - 1]);

    return inside && member ? remove(text, inside, member) : null;
}

/** Set a member of a cart.json to a list of paths. */
function setList(text: string, key: string, paths: string[]): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const list = JSON.stringify(paths);
    const old = memberOf(root, key);
    if (!old) return append(text, root, `${JSON.stringify(key)}: ${list}`);
    return splice(text, old.valueStart, old.valueEnd, list);
}

/**
 * Set `maps` to a list of paths in the text of a cart.json, changing nothing
 * else in it. Null when the text is not a JSON object.
 */
export function setMaps(text: string, paths: string[]): string | null {
    return setList(text, 'maps', paths);
}

/** Set `scenes`, as setMaps does. */
export function setScenes(text: string, paths: string[]): string | null {
    return setList(text, 'scenes', paths);
}

/** Set `fonts`, as setMaps does. With no path it is taken out. */
export function setFonts(text: string, paths: string[]): string | null {
    if (paths.length > 0) return setList(text, 'fonts', paths);
    const root = rootOf(text);
    const old = root && memberOf(root, 'fonts');
    // One listed twice is taken out twice: the other would be read
    return old ? setFonts(remove(text, root, old), paths) : root && text;
}

/**
 * Set `label`, the picture on the project's cartridge, in the text of a cart.json,
 * changing nothing else in it. Null when the text is not a JSON object.
 */
export function setLabel(text: string, path: string): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const old = memberOf(root, 'label');
    const value = JSON.stringify(path);
    if (old) return splice(text, old.valueStart, old.valueEnd, value);
    return append(text, root, `"label": ${value}`);
}

/**
 * Set `startMap`, the file of the map the game starts on, in the text of a
 * cart.json, changing nothing else in it: after `maps` when it is new. With ''
 * it is taken out. Null when the text is not a JSON object.
 */
export function setStartMap(text: string, path: string): string | null {
    const root = rootOf(text);
    if (!root) return null;
    const old = memberOf(root, 'startMap');
    if (path === '') {
        // One listed twice is taken out twice: the other would be read
        return old ? setStartMap(remove(text, root, old), '') : text;
    }
    const value = JSON.stringify(path);
    if (old) return splice(text, old.valueStart, old.valueEnd, value);
    const maps = memberOf(root, 'maps');
    const member = `"startMap": ${value}`;
    return maps ? addAfter(text, maps, member) : append(text, root, member);
}
