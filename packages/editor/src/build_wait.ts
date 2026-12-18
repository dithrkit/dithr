// ─── Waiting for a build ─────────────────────────────────────────────────────
//
// `dithrkit dev` builds the game's code again whenever a file of it is saved,
// which takes a moment. Play waits for it (game.ts): until then the code there
// is to play is the code from before the save. The editor hears only that a
// build ended, and not which files it read, so a file that is in no build is
// waited for in vain: the wait is cut short.

import { normalPath } from './fileio.js';

/** Seconds after a save at which its build is no longer waited for. */
const LONGEST = 3;

/** The code files a build can read; not the declarations, which hold no code. */
const CODE = /\.[cm]?[jt]sx?$/i;
const DECLARATIONS = /\.d\.[cm]?ts$/i;

/** A build has ended before: without `dithrkit dev`, or in plain JavaScript, none does. */
let builds = false;

/** When the last code file not yet built was saved. */
let savedAt: number | null = null;

/** A build ended in the frame before this one, or in this one. */
let ended = false;

/** The editor wrote a project file: code is to be built. */
export function codeWritten(path: string): void {
    const own = normalPath(path);
    if (!builds || own.startsWith('.') || !CODE.test(own) || DECLARATIONS.test(own)) return;
    savedAt = sys.time();
    ended = false;
}

/** A build ended, well or with errors, which follow in messages of their own. */
export function buildEnded(): void {
    builds = true;
    ended = true;
}

/** Before a frame's messages are taken: the errors of a build that ended are all in. */
export function settleBuild(): void {
    if (ended) savedAt = null;
    ended = false;
}

/** Whether code was saved that is still to be built. */
export function buildDue(): boolean {
    return savedAt !== null && sys.time() - savedAt < LONGEST;
}
