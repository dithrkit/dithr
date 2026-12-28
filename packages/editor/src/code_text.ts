// ─── What is code in a file of code ──────────────────────────────────────────
//
// A file of TypeScript with its comments and what it has in quotes taken out.
// A template keeps the code that is in it, and a regular expression is told
// from a division by what stands before it. The text is gone through once, by
// hand: one pattern for all of it keeps every character of a long text in
// quotes in memory, and the engine ends a program that has none left.

/** What to stop at in code; in the code of a template its braces count too. */
const STOP = /["'`/]/g;
const STOP_INNER = /["'`/{}]/g;
/** What to stop at in quotes of each kind, and in a template. */
const IN_QUOTES: Record<string, RegExp> = { '"': /["\\\n]/g, "'": /['\\\n]/g };
const IN_TEMPLATE = /[`\\]|\$\{/g;
const IN_REGEX = /[/\\[\]\n]/g;

/** The words that a value comes after, so that a slash after one starts a regular expression. */
const BEFORE_VALUE =
    /(?:^|[^\w$.])(?:return|typeof|case|in|of|delete|void|throw|do|else|yield|await)$/;

/** The next match of a pattern from `at` on, or null. */
function next(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
    pattern.lastIndex = at;
    return pattern.exec(text);
}

/** Where what starts with a quote at `at` ends: past its other quote, at the end of its line, or -1. */
function pastQuotes(text: string, at: number): number {
    const pattern = IN_QUOTES[text[at]];
    for (let hit = next(pattern, text, at + 1); hit; hit = next(pattern, text, hit.index + 2)) {
        if (hit[0] === '\n') return hit.index;
        if (hit[0] !== '\\') return hit.index + 1;
    }
    return -1;
}

/** Where the regular expression at `at` ends, as pastQuotes tells it. */
function pastRegex(text: string, at: number): number {
    let inSet = false;
    let from = at + 1;
    for (let hit = next(IN_REGEX, text, from); hit; hit = next(IN_REGEX, text, from)) {
        from = hit.index + 1;
        if (hit[0] === '\n') return hit.index;
        if (hit[0] === '\\') from++;
        else if (hit[0] === '[') inSet = true;
        else if (hit[0] === ']') inSet = false;
        else if (!inSet) return from;
    }
    return -1;
}

/** Whether a slash after this code starts a regular expression. */
function startsRegex(before: string): boolean {
    const code = before.trimEnd();
    // After a value these are its own: `left! / 2`, `i++ / 2`
    if (/[\w$)\]](?:!|\+\+|--)$/.test(code)) return false;
    return code === '' || /[(,=:[!&|?{;+\-*%~^<>]$/.test(code) || BEFORE_VALUE.test(code);
}

/**
 * The code of a text: a space stands for each comment and each piece of text
 * in quotes. `open` tells that the text ends inside one of those, and
 * `placeOf` where in the text a place in the code is. `quoted` has where each
 * piece in quotes starts and ends, with the quote after it, and a template's
 * pieces between its code.
 */
export function codeOf(text: string): {
    code: string;
    open: boolean;
    quoted: readonly (readonly [number, number])[];
    placeOf: (at: number) => number;
} {
    const pieces: string[] = [];
    // The templates that the place is in the code of, and how many braces are open in each
    const braces: number[] = [];
    let at = 0;
    let inTemplate = false;
    // Where each piece starts in the text
    const from: number[] = [];
    const quoted: [number, number][] = [];
    // Where the piece of a template that is gone through starts
    let templateFrom = 0;
    const push = (start: number, past: number) => {
        pieces.push(text.slice(start, past));
        from.push(start);
    };
    // Where each piece starts in the code, counted when a place is first asked for
    let codeFrom: number[] | null = null;
    const placeOf = (place: number) => {
        if (!codeFrom) {
            codeFrom = [];
            let sum = 0;
            for (const piece of pieces) {
                codeFrom.push(sum);
                sum += piece.length + 1;
            }
        }
        // The last piece that starts at the place or before it: the space
        // after a piece is that piece's end
        let low = 0;
        let high = Math.max(0, pieces.length - 1);
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (codeFrom[mid] <= place) low = mid;
            else high = mid - 1;
        }
        return from[low] + place - (codeFrom[low] ?? 0);
    };
    const end = (open: boolean) => ({ code: pieces.join(' '), open, quoted, placeOf });

    for (;;) {
        if (inTemplate) {
            const hit = next(IN_TEMPLATE, text, at);
            if (!hit) {
                quoted.push([templateFrom, text.length]);
                return end(true);
            }
            at = hit.index + (hit[0] === '`' ? 1 : 2);
            if (hit[0] === '\\') continue;
            quoted.push([templateFrom, hit.index]);
            if (hit[0] !== '`') braces.push(0);
            inTemplate = false;
        }
        const start = at;
        // To the next comment, quote or end of a template's code
        for (;;) {
            const inner = braces.length > 0;
            const hit = next(inner ? STOP_INNER : STOP, text, at);
            if (!hit) {
                push(start, text.length);
                return end(false);
            }
            const { index } = hit;
            const ch = hit[0];
            let past = 0;

            at = index + 1;
            if (ch === '{') {
                braces[braces.length - 1]++;
                continue;
            } else if (ch === '}') {
                if (braces[braces.length - 1]-- > 0) continue;
                braces.pop();
                inTemplate = true;
            } else if (ch === '`') {
                inTemplate = true;
            } else if (ch !== '/') {
                past = pastQuotes(text, index);
                quoted.push([at, past < 0 ? text.length : past]);
            } else if (text[at] === '/') {
                past = text.indexOf('\n', at);
            } else if (text[at] === '*') {
                past = text.indexOf('*/', at + 1);
                if (past >= 0) past += 2;
            } else if (startsRegex(text.slice(Math.max(start, index - 40), index))) {
                past = pastRegex(text, index);
            } else {
                // A division
                continue;
            }
            push(start, index);
            if (past < 0) return end(true);
            if (inTemplate) templateFrom = at;
            else at = past;
            break;
        }
    }
}

/** A character in quotes by its code, `\u00e9`, `\u{e9}` or `\xe9`, or another mark after a slash. */
const ESCAPE = /\\(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2})|[^])/gi;

/** What a text has in quotes, one piece to a line, with the characters written by their codes. */
export function textsIn(text: string): string {
    const pieces = codeOf(text).quoted.map(([from, past]) => text.slice(from, past));
    return pieces.join('\n').replace(ESCAPE, (all, long, four, two) => {
        const code = parseInt(long ?? four ?? two ?? '', 16);
        // No code: it is a mark such as \n, of ASCII
        return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    });
}
