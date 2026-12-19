// ─── The call that the caret is in ───────────────────────────────────────────
//
// Which calls a place in the code is between the brackets of, which argument
// of each it is at, and what the API says of the one called. It knows nothing
// of the editor: call_hint.ts shows it, and test_call_args.js runs this alone.

import { argsOf, typedAt } from './complete.js';

/** A call whose brackets are not closed yet. */
export interface Call {
    /** Where its bracket is in the code. */
    at: number;
    /** The part of the API and the function in it; `''` for what is not of the API. */
    part: string;
    name: string;
    /** The argument the place is at, counted from 0. */
    arg: number;
}

/** How much code before a place is looked at: a call is seldom as long. */
export const REACH = 5000;

/** How long what is called may be: `particles.setGravity`. */
const NAME_REACH = 200;

/** Words that have brackets after them and call nothing. */
const NO_CALL =
    /(?:^|[^\w$.])(?:if|for|while|switch|catch|return|typeof|in|of|case|await|yield|function|async)$/;

/** What the brace of a function or a block comes after; that of an object does not. */
const BLOCK = /(?:\)|=>|[^\w$](?:else|do|try|finally)|\)\s*:\s*[\w$.<>[\]| ]+)$/;

/** Where the types of a call start, `<A, B>` in `f<A, B>(`, for code that ends with them; or its end. */
function beforeTypes(code: string): number {
    if (!code.endsWith('>') || code.endsWith('=>')) return code.length;
    let depth = 0;
    for (let at = code.length - 1; at >= 0; at--) {
        if (code[at] === '>' && code[at - 1] !== '=') depth++;
        // A name is right before them: they are no comparison
        if (code[at] === '<' && --depth === 0) return /[\w$]/.test(code[at - 1]) ? at : code.length;
    }
    return code.length;
}

/**
 * The calls that the end of `code` is in, the innermost first. `code` has no
 * comments and no text in quotes, as codeOf gives it. A function written as an
 * argument has statements of its own, which are not in the call.
 */
export function callsAt(code: string): Call[] {
    const calls: Call[] = [];
    const least = Math.max(0, code.length - REACH);
    let depth = 0;
    let commas = 0;

    for (let at = code.length - 1; at >= least; at--) {
        const ch = code[at];
        if (ch === ')' || ch === ']' || ch === '}') {
            depth++;
        } else if (ch === '(' || ch === '[' || ch === '{') {
            let before = code.slice(Math.max(0, at - NAME_REACH), at).trimEnd();
            const bracket = at;
            if (ch === '(') {
                // The types have commas of their own
                const named = beforeTypes(before);
                if (named < before.length) {
                    at = Math.max(0, at - NAME_REACH) + named;
                    before = before.slice(0, named);
                }
                before = before.replace(/(?:\?\.|!)$/, '');
            }
            if (depth > 0) {
                depth--;
                continue;
            }
            if (ch === '{' && BLOCK.test(before)) break;
            // Brackets round a value are in the same argument
            if (ch === '(' && /[\w$]$/.test(before) && !NO_CALL.test(before)) {
                const { part, prefix } = typedAt(before, before.length);
                calls.push({ at: bracket, part, name: prefix, arg: commas });
            }
            commas = 0;
        } else if (depth === 0) {
            if (ch === ';') break;
            if (ch === ',') commas++;
        }
    }
    return calls;
}

/** A way to make a call, in pieces: `gfx.spr(`, its arguments, and which of them is the one. */
export interface Way {
    head: string;
    args: string[];
    /** The place of the argument in `args`: past its end when this way does not have as many. */
    now: number;
}

/** The ways to make a call that the API has; none for one that takes nothing, or is not of the API. */
export function waysOf(call: Call): Way[] {
    if (!call.part) return [];
    const ways = argsOf(call.part, call.name).map((text) => {
        const args = text.slice(1, -1).split(', ').filter(Boolean);
        // The last one may stand for all that follow
        const rest = args.length > 0 && args[args.length - 1].startsWith('...');
        const now = rest ? Math.min(call.arg, args.length - 1) : call.arg;
        return { head: `${call.part}.${call.name}(`, args, now };
    });
    return ways.some((way) => way.args.length > 0) ? ways : [];
}
