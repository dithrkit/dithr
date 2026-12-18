// ─── Searching text ──────────────────────────────────────────────────────────
//
// The search of the code tab's SEARCH pane, with no editor state, so that
// tests can run the real code: what is looked for becomes a pattern, a
// pattern finds its matches in a line or in a file's lines, and a line that
// has a match is cut to the piece of it the pane has room to show. Replacing
// is here too: what a match becomes, a line with its matches replaced, and a
// line that shows both what goes and what comes.

/** What is looked for, and how. */
export interface Query {
    text: string;
    /** `Lamp` is not `lamp`. */
    matchCase: boolean;
    /** A match stands alone: `lamp` is not found in `lamps`. */
    word: boolean;
    /** The text is a regular expression. */
    regex: boolean;
}

/** A match in a line: the column it starts at, and how long it is. */
export interface Hit {
    x: number;
    len: number;
}

/** A line with matches; `line` counts from 0. */
export interface LineHits {
    line: number;
    hits: Hit[];
}

/** The most matches kept of one line: a line of data may have thousands. */
export const HITS_PER_LINE = 50;

/** How much of a line is searched: a file that is one long line is not read to its end. */
export const LINE_MOST = 20000;

/**
 * The pattern of a query: null when it looks for nothing, and a message in
 * place of a pattern when its text is no regular expression.
 */
export function compile(query: Query): RegExp | string | null {
    if (!query.text) return null;
    let source = query.regex ? query.text : query.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Alone: with no letter, digit or _ before or after it. Not \b, which
    // text that starts or ends with a sign ($state, foo() never meets
    if (query.word) source = `(?<!\\w)(?:${source})(?!\\w)`;
    try {
        return new RegExp(source, query.matchCase ? 'g' : 'gi');
    } catch {
        return 'Not a regular expression';
    }
}

/** The matches of a pattern in a line, at most `most` of them. A match of no length is none. */
export function lineHits(re: RegExp, line: string, most = HITS_PER_LINE): Hit[] {
    const text = line.length > LINE_MOST ? line.slice(0, LINE_MOST) : line;
    const hits: Hit[] = [];

    re.lastIndex = 0;
    while (hits.length < most) {
        const found = re.exec(text);
        if (found === null) break;
        if (found[0].length === 0) {
            // Nothing was matched here: look on from the next character
            re.lastIndex = found.index + 1;
            if (re.lastIndex > text.length) break;
            continue;
        }
        hits.push({ x: found.index, len: found[0].length });
    }
    return hits;
}

/**
 * The lines of a file that have a match, in order, until `most` matches are
 * found: `cut` says that there were more, in the file or in one of its lines.
 */
export function searchLines(
    lines: readonly string[],
    re: RegExp,
    most: number,
): { found: LineHits[]; count: number; cut: boolean } {
    const found: LineHits[] = [];
    let count = 0;
    let cut = false;

    for (let line = 0; line < lines.length; line++) {
        const room = Math.min(HITS_PER_LINE, most - count);
        // One more than there is room for says that some are left out
        const hits = lineHits(re, lines[line], room + 1);
        if (hits.length === 0) continue;
        if (hits.length > room) {
            cut = true;
            hits.length = room;
        }
        if (room === 0) break;
        found.push({ line, hits });
        count += hits.length;
    }
    return { found, count, cut };
}

/**
 * A line as the list of matches shows it, in at most `room` characters: the
 * space at its ends is left out, a tab is a space, and a line too long is
 * cut round its first match, with `…` where it was cut. `marks` are the
 * matches in `text`, those that are whole in it.
 */
export function context<T extends Hit>(
    line: string,
    hits: readonly T[],
    room: number,
): { text: string; marks: T[] } {
    const lead = line.length - line.trimStart().length;
    const whole = line.trim().replace(/\t/g, ' ');
    const first = hits.length > 0 ? hits[0].x - lead : 0;
    let from = 0;
    let text = whole;

    if (whole.length > room) {
        // The first match near the start, with some of what leads to it
        from = Math.max(0, Math.min(first - Math.floor(room / 6), whole.length - room));
        text = whole.slice(from, from + room);
        if (from > 0) text = `…${text.slice(1)}`;
        if (from + room < whole.length) text = `${text.slice(0, -1)}…`;
    }
    const low = from > 0 ? 1 : 0;
    const high = from + room < whole.length ? text.length - 1 : text.length;
    const marks = hits
        .map((hit) => ({ ...hit, x: hit.x - lead - from }))
        .filter((hit) => hit.x >= low && hit.x + hit.len <= high);
    return { text, marks };
}

/**
 * The match after (dir 1) or before (dir -1) a place in a file's lines of
 * matches: after column `x` of line `line` going forward, before it going
 * back. Null when there is none on that side.
 */
export function stepHit(
    found: readonly LineHits[],
    line: number,
    x: number,
    dir: number,
): { line: number; hit: Hit } | null {
    if (dir > 0) {
        for (const row of found) {
            if (row.line < line) continue;
            for (const hit of row.hits) {
                if (row.line > line || hit.x >= x) return { line: row.line, hit };
            }
        }
        return null;
    }
    for (let at = found.length - 1; at >= 0; at--) {
        const row = found[at];
        if (row.line > line) continue;
        for (let idx = row.hits.length - 1; idx >= 0; idx--) {
            const hit = row.hits[idx];
            if (row.line < line || hit.x < x) return { line: row.line, hit };
        }
    }
    return null;
}

/**
 * Where a text is broken into rows of at most `chars` characters, at most
 * `most` of them: each row as where it starts and ends in the text. A row
 * ends after a space when there is one in its second half, so that a word
 * is not cut in two; what does not fit in the rows is left out.
 */
export function wrapRows(
    text: string,
    chars: number,
    most: number,
): { from: number; to: number }[] {
    const rows: { from: number; to: number }[] = [];
    let from = 0;

    while (rows.length < most && from < text.length) {
        let to = Math.min(text.length, from + chars);
        if (to < text.length) {
            const space = text.lastIndexOf(' ', to - 1);
            if (space >= from + (chars >> 1)) to = space + 1;
        }
        rows.push({ from, to });
        from = to;
    }
    if (rows.length === 0) rows.push({ from: 0, to: 0 });
    return rows;
}

// ─── Replacing ───────────────────────────────────────────────────────────────

/** What a match is replaced with, and how. */
export interface Change {
    text: string;
    /** `$1` to `$99` in the text are the pattern's groups, `$&` the match, `$$` a dollar. */
    regex: boolean;
    /** The new text takes the case of what it replaces: `Lamp` gives `Lantern`, `LAMP` `LANTERN`. */
    keepCase: boolean;
}

/** A piece of a line that shows a replacement: what goes (`old`) or what comes (`new`). */
export interface ChangeMark extends Hit {
    kind: 'old' | 'new';
}

/** The text of a change with the groups of a match put in. */
function withGroups(text: string, found: RegExpExecArray): string {
    return text.replace(/\$(\$|&|\d{1,2})/g, (whole, name: string) => {
        if (name === '$') return '$';
        if (name === '&') return found[0];
        // Two digits name a group if there is one, else the first does
        if (name.length === 2 && Number(name) < found.length && Number(name) > 0) {
            return found[Number(name)] ?? '';
        }
        const one = Number(name[0]);
        if (one > 0 && one < found.length) return (found[one] ?? '') + name.slice(1);
        return whole;
    });
}

/** A text in the case of another: all capitals, all small letters, or a capital first. */
function inCaseOf(text: string, like: string): string {
    const upper = like.toUpperCase();
    const lower = like.toLowerCase();

    // No letters to go by
    if (upper === lower) return text;
    if (like === upper) return text.toUpperCase();
    if (like === lower) return text.toLowerCase();
    if (like[0] !== lower[0]) return text.slice(0, 1).toUpperCase() + text.slice(1);
    return text;
}

/** What a match becomes. */
export function replacement(found: RegExpExecArray, change: Change): string {
    const text = change.regex ? withGroups(change.text, found) : change.text;
    return change.keepCase ? inCaseOf(text, found[0]) : text;
}

/** Every match of a pattern in a line, in order, as the pattern gives them: none of no length. */
function eachMatch(re: RegExp, line: string, most: number): RegExpExecArray[] {
    const text = line.length > LINE_MOST ? line.slice(0, LINE_MOST) : line;
    const all: RegExpExecArray[] = [];

    re.lastIndex = 0;
    while (all.length < most) {
        const found = re.exec(text);
        if (found === null) break;
        if (found[0].length === 0) {
            re.lastIndex = found.index + 1;
            if (re.lastIndex > text.length) break;
            continue;
        }
        all.push(found);
    }
    return all;
}

/**
 * A line with its matches replaced: all of them, or with `only` the one
 * that starts at that column. `count` is how many were. A line longer than
 * what is searched of one is left as it is: where the search stops is no
 * end of a line or of a word, and a pattern could take it for one.
 */
export function replaceLine(
    re: RegExp,
    line: string,
    change: Change,
    only?: number,
): { text: string; count: number } {
    let text = '';
    let last = 0;
    let count = 0;

    if (line.length > LINE_MOST) return { text: line, count: 0 };
    for (const found of eachMatch(re, line, Infinity)) {
        if (only !== undefined && found.index !== only) continue;
        text += line.slice(last, found.index) + replacement(found, change);
        last = found.index + found[0].length;
        count++;
    }
    return { text: text + line.slice(last), count };
}

/**
 * A line that shows a change: after each match, what it becomes. `marks`
 * say which pieces of the text go and which come, for at most `most`
 * matches.
 */
export function preview(
    re: RegExp,
    line: string,
    change: Change,
    most = HITS_PER_LINE,
): { text: string; marks: ChangeMark[] } {
    const marks: ChangeMark[] = [];
    let text = '';
    let last = 0;

    for (const found of eachMatch(re, line, most)) {
        const next = replacement(found, change);
        text += line.slice(last, found.index);
        marks.push({ x: text.length, len: found[0].length, kind: 'old' });
        text += found[0];
        if (next) marks.push({ x: text.length, len: next.length, kind: 'new' });
        text += next;
        last = found.index + found[0].length;
    }
    return { text: text + line.slice(last), marks };
}
