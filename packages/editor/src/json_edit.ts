// ─── Editing cart.json in place ──────────────────────────────────────────────
//
// The editor writes its shared settings into the editor section of the
// project's cart.json. A person wrote that file, so only the value that
// changes is touched: the rest keeps its spacing, its order and its lines.

/** A member of an object: where its key starts and its value lies. */
interface Member {
    key: string;
    keyStart: number;
    valueStart: number;
    valueEnd: number;
    /** The value's members, when the value is an object. */
    object?: JsonObject;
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
    value(): { start: number; end: number; object?: JsonObject } {
        this.skipSpace();
        const start = this.pos;
        const ch = this.text[this.pos];
        if (ch === '{') {
            const object = this.object();
            return { start, end: this.pos, object };
        }
        if (ch === '[') this.array();
        else if (ch === '"') this.string();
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

    array(): void {
        this.pos++;
        this.skipSpace();
        while (this.text[this.pos] !== ']') {
            this.value();
            this.skipSpace();
            if (this.text[this.pos] === ',') this.pos++;
            this.skipSpace();
        }
        this.pos++;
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
 * Add a member at the end of an object, set apart from the one before it as
 * that one is from what precedes it: on a new line, or on the same line.
 */
function append(text: string, object: JsonObject, member: string): string {
    const last = object.members[object.members.length - 1];
    if (!last) return splice(text, object.open + 1, object.close, ` ${member} `);
    let gap = last.keyStart;
    while (gap > 0 && SPACE.includes(text[gap - 1])) gap--;
    return splice(
        text,
        last.valueEnd,
        last.valueEnd,
        `,${text.slice(gap, last.keyStart)}${member}`,
    );
}

/**
 * Set editor.<key> to a number in the text of a cart.json, changing nothing
 * else in it. Null when the text is not a JSON object.
 */
export function setEditorNumber(text: string, key: string, value: number): string | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;

    const root = new Scanner(text).value().object;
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
 * Set `maps` to a list of paths in the text of a cart.json, changing nothing
 * else in it. Null when the text is not a JSON object.
 */
export function setMaps(text: string, paths: string[]): string | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;

    const root = new Scanner(text).value().object;
    if (!root) return null;
    const list = JSON.stringify(paths);
    const maps = memberOf(root, 'maps');
    if (!maps) return append(text, root, `"maps": ${list}`);
    return splice(text, maps.valueStart, maps.valueEnd, list);
}
