// ─── Saves that failed ───────────────────────────────────────────────────────
//
// A file that could not be saved stays on the status bar of every tab, with the
// reason and TRY AGAIN (hint.ts), until it is saved or has nothing to save any
// more (save.ts): the edits are only in the editor until then. What could not
// be saved counts as edited, whether it was or not.

import { keepEditorLine } from './console_panel.js';
import { normalPath, writeError } from './fileio.js';
import { st } from './state.js';

/** The files that could not be saved, each with the reason, oldest first. */
const failed = new Map<string, string>();

/** Note how the save of a project file went. Not for the copies the editor keeps in .dithr. */
export function saveEnded(path: string, ok: boolean): void {
    const own = normalPath(path);

    if (own.startsWith('.dithr/')) return;
    if (ok) {
        failed.delete(own);
        return;
    }
    const why = writeError();
    // What the bar said before gives way to it, and CONSOLE keeps it
    if (!failed.has(own)) {
        st.msg = '';
        keepEditorLine(`Could not save ${own}${why ? `: ${why}` : ''}`, true);
    }
    failed.set(own, why);
}

/** The files that could not be saved, oldest first. */
export function failedPaths(): string[] {
    return [...failed.keys()];
}

/** Forget the files that `unsaved` says have nothing to save any more. */
export function settleFailed(unsaved: (path: string) => boolean): void {
    for (const path of failedPaths()) if (!unsaved(path)) failed.delete(path);
}

/** What the status bar says of the files that could not be saved, or '' when there are none. */
export function failedText(): string {
    const [first] = failed;
    if (!first) return '';
    const [path, why] = first;
    const more = failed.size > 1 ? ` and ${failed.size - 1} more` : '';
    return `Could not save ${path}${more}${why ? `: ${why}` : ''}`;
}

/** TRY AGAIN was pressed, and is not yet done. */
let asked = false;

/** Ask for the files to be saved again. */
export function askAgain(): void {
    asked = true;
}

/** Whether TRY AGAIN was pressed since the last call. */
export function takeAgain(): boolean {
    const was = asked;
    asked = false;
    return was;
}
