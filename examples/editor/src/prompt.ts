// ─── Text prompts ────────────────────────────────────────────────────────────
//
// The one-line fields of the editor: find, go to, rename, resize and the Vim
// command line. ui.textField edits the text; the caret is kept here, because
// a cart has to hold it between frames.

import { CW, CH } from './config.js';

/** The characters a number prompt takes. */
export const DIGITS = '0123456789';

let activeId = '';
let caret = 0;
let lastFrame = -2;

/**
 * Edit a prompt's text with this frame's keyboard. Call it once a frame while
 * the prompt has the keyboard. The caret starts at the end of the text when
 * the prompt opens, which is when another prompt was edited last or this one
 * was not edited on the frame before.
 */
export function promptField(
    id: string,
    text: string,
    opts: DithrUiTextFieldOpts = {},
): DithrUiTextField {
    const frame = sys.frame();
    const wasOpen = id === activeId && frame - lastFrame <= 1;
    const res = ui.textField(text, { ...opts, caret: wasOpen ? caret : text.length });

    activeId = id;
    lastFrame = frame;
    caret = res.caret;
    return res;
}

/** Where a prompt's caret is, as an index into its text. */
function promptCaret(id: string, text: string) {
    const live = id === activeId && sys.frame() === lastFrame;
    return live ? Math.min(caret, text.length) : text.length;
}

/**
 * Print a prompt's text with its caret: a block on the character that typing
 * goes in front of, like the Vim cursor in the code. The character shows
 * through in the colour the prompt is drawn on.
 */
export function printPrompt(id: string, text: string, x: number, y: number, col: number) {
    const at = promptCaret(id, text);
    const caretX = x + at * CW;
    const back = gfx.pget(caretX, y);

    gfx.print(text, x, y, col);
    gfx.rectfill(caretX, y, caretX + CW - 2, y + CH - 2, col);
    if (at < text.length) gfx.print(text[at], caretX, y, back);
}
