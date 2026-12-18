// ─── Searching text ──────────────────────────────────────────────────────────
//
// The search of the code tab's SEARCH pane, with no editor state, so that
// tests can run the real code: what is looked for becomes a pattern, a
// pattern finds its matches in a line or in a file's lines, and a line that
// has a match is cut to the piece of it the pane has room to show.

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
export function context(
    line: string,
    hits: readonly Hit[],
    room: number,
): { text: string; marks: Hit[] } {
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
        .map((hit) => ({ x: hit.x - lead - from, len: hit.len }))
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
