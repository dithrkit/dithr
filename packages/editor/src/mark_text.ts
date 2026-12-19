// ─── Places in a text that is edited ─────────────────────────────────────────
//
// A build and a type check name a place in the file as it was saved. This says
// what stands there, and where the place is once the text has been edited. It
// knows nothing of the editor: code_marks.ts uses it for the marks in the code.

/** Some characters of a line: both counted from 0. */
export interface Span {
    line: number;
    col: number;
    len: number;
}

const WORD = /[\w$]/;

/**
 * What to mark at a column: the word there, or the text in quotes, or one
 * character. At the end of a line it is the place after the last one.
 */
export function wordAt(line: string, col: number): { col: number; len: number } {
    const at = Math.max(0, Math.min(col, line.length));
    const ch = line[at] ?? '';

    if (WORD.test(ch)) {
        let from = at;
        let to = at;
        while (from > 0 && WORD.test(line[from - 1])) from--;
        while (to < line.length && WORD.test(line[to])) to++;
        return { col: from, len: to - from };
    }
    if (ch === '"' || ch === "'" || ch === '`') {
        let to = at + 1;
        while (to < line.length && line[to] !== ch) to += line[to] === '\\' ? 2 : 1;
        // One that is not closed on its line is marked by its quote
        if (to < line.length) return { col: at, len: to + 1 - at };
    }
    return { col: at, len: 1 };
}

/** How many things two lists, or texts, have the same at their start, and after those at their end. */
function common(was: ArrayLike<string>, now: ArrayLike<string>): { head: number; tail: number } {
    const most = Math.min(was.length, now.length);
    let head = 0;
    let tail = 0;

    while (head < most && was[head] === now[head]) head++;
    while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) {
        tail++;
    }
    return { head, tail };
}

/**
 * Where a place is after an edit that made the lines `was` into `now`; null
 * when the edit took all of it away. A place next to the edit stays with the
 * text it is on.
 */
export function mover(
    was: readonly string[],
    now: readonly string[],
): (at: Span) => { line: number; col: number } | null {
    const { head, tail } = common(was, now);
    const end = was.length - tail;
    const oldText = was.slice(head, end).join('\n');
    const newText = now.slice(head, now.length - tail).join('\n');
    const same = common(oldText, newText);
    const cut = oldText.length - same.tail;

    return ({ line, col, len }) => {
        if (line < head) return { line, col };
        if (line >= end) return { line: line + now.length - was.length, col };
        // All of its lines are gone, and none came in their place
        if (head === now.length - tail) return null;

        let from = col;
        for (let idx = head; idx < line; idx++) from += was[idx].length + 1;
        let to = from;
        if (from >= cut) to = from + newText.length - oldText.length;
        else if (from >= same.head) {
            if (from + len <= cut) return null;
            to = same.head;
        }
        const before = newText.slice(0, to).split('\n');
        return { line: head + before.length - 1, col: before[before.length - 1].length };
    };
}
