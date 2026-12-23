// ─── Closing a file with unsaved edits ───────────────────────────────────────
//
// Ctrl+W, a file's cross and a middle click on its tab ask first when the file
// has edits that are not saved: SAVE (S) saves and closes it, DON'T SAVE (D)
// closes it without saving, and CANCEL (Esc) keeps it open.

import { closeFile, keptName, saveOpenFile } from './buffer.js';
import { removeText } from './fileio.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Whether the question about closing a file is open. */
export function closeAskOpen(): boolean {
    return st.closeAsk !== '';
}

/** Draw the question, over everything, and do what is answered. */
export function drawCloseAsk(): void {
    const path = st.closeAsk;
    const idx = st.openFiles.findIndex((file: { path: string }) => file.path === path);
    const answer =
        idx < 0
            ? 0
            : kit.ask('closeAsk', `${path} has edits that are not saved.`, [
                  'CANCEL',
                  { label: "DON'T SAVE", kind: 'danger', code: key.D, key: 'D' },
                  { label: 'SAVE', kind: 'accent', code: key.S, key: 'S' },
              ]);

    if (answer === null) return;
    st.closeAsk = '';
    if (answer === 0) return;
    if (answer === 2) {
        if (!saveOpenFile(idx)) return;
    } else {
        // Edits kept from an earlier session go with them
        removeText(keptName(path));
    }
    closeFile(idx);
}
