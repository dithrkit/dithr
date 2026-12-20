// ─── JSON for people to read ─────────────────────────────────────────────────
//
// The text of the JSON files the editor saves whole: the sounds, the music and
// its own settings. What fits is on one line, such as a pattern, and what does
// not has a line for each part. A long list of numbers, or of notes, has the
// same power of two on every line, so that a step is found by counting. A
// change to one thing is then a change to few lines, which a diff shows well.
//
// The engine writes the maps (dev.saveMap), with a line for each row of tiles.

/** The columns a line may take. */
const LINE_MAX = 100;

const INDENT = 4;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const isObject = (value: Json): value is { [key: string]: Json } =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

/** Nothing in it but numbers and text, or short lists of them. */
const isPlain = (value: Json): boolean =>
    Array.isArray(value) ? value.every(isPlain) : !isObject(value);

/** A value on one line. */
function lineOf(value: Json): string {
    if (Array.isArray(value)) return `[${value.map(lineOf).join(', ')}]`;
    if (!isObject(value)) return JSON.stringify(value);
    const members = Object.entries(value).map(
        ([key, member]) => `${JSON.stringify(key)}: ${lineOf(member)}`,
    );
    return members.length > 0 ? `{ ${members.join(', ')} }` : '{}';
}

/** Cells in rows that fit, each row with the same power of two of them. */
function rowsOf(cells: string[], room: number): string[] {
    const widest = cells.reduce((most, cell) => Math.max(most, cell.length), 0) + 2;
    const rows: string[] = [];
    let count = 1;

    while (count * 2 * widest - 1 <= room) count *= 2;
    for (let at = 0; at < cells.length; at += count) {
        rows.push(cells.slice(at, at + count).join(', '));
    }
    return rows;
}

/** A value at a depth, with `before` columns in front of it on its line. */
function textOf(value: Json, depth: number, before: number): string {
    const line = lineOf(value);
    const pad = ' '.repeat(INDENT * depth);
    const inner = pad + ' '.repeat(INDENT);
    const list = Array.isArray(value);

    if ((!list && !isObject(value)) || line.length === 2) return line;
    // The outermost value always has a line for each part, and a comma may follow the others
    if (depth > 0 && before + line.length + 1 <= LINE_MAX) return line;
    let parts: string[];
    if (
        list &&
        isPlain(value) &&
        value.every((item) => inner.length + lineOf(item).length < LINE_MAX)
    ) {
        parts = rowsOf(value.map(lineOf), LINE_MAX - inner.length);
    } else if (list) {
        parts = value.map((item) => textOf(item, depth + 1, inner.length));
    } else {
        parts = Object.entries(value).map(([key, member]) => {
            const name = `${JSON.stringify(key)}: `;
            return name + textOf(member, depth + 1, inner.length + name.length);
        });
    }
    const body = parts.map((part) => inner + part).join(',\n');
    return list ? `[\n${body}\n${pad}]` : `{\n${body}\n${pad}}`;
}

/** What JSON.stringify gives for a value, laid out to be read, with a newline at its end. */
export function jsonText(value: unknown): string {
    // Through JSON first: it drops what JSON cannot say
    return `${textOf(JSON.parse(JSON.stringify(value)) as Json, 0, 0)}\n`;
}
