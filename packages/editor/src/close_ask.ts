// ─── Closing a file with unsaved edits ───────────────────────────────────────
//
// Ctrl+W and a middle click on a file's tab ask first when the file has edits
// that are not saved: S saves and closes it, D closes it without saving, and
// Esc keeps it open.

import { removeText } from './fileio.js';
import { st } from './state.js';
import { CH, CW, FG, PANELBG, TABHOV, UI_LIGHT_GREY } from './config.js';
import { closeFile, saveOpenFile, keptName } from './buffer.js';
import { dialog, fillRect } from './layout.js';
import { disarm, ready } from './question.js';

const ID = 'closeAsk';

/** Whether the question about closing a file is open. */
export function closeAskOpen(): boolean {
    return st.closeAsk !== '';
}

function indexOfAsked(): number {
    return st.openFiles.findIndex((f: any) => f.path === st.closeAsk);
}

/** Close the file asked about: save its edits first, or let them go. */
function answerClose(save: boolean): void {
    const idx = indexOfAsked();
    st.closeAsk = '';
    disarm(ID);
    if (idx < 0) return;
    if (save) {
        if (!saveOpenFile(idx)) return;
    } else {
        // Edits kept from an earlier session go with them
        removeText(keptName(st.openFiles[idx].path));
    }
    closeFile(idx);
}

function cancelClose(): void {
    st.closeAsk = '';
    disarm(ID);
}

/** Take the keyboard for the question: S saves, D does not, Esc cancels. */
export function updateCloseAsk(): void {
    if (indexOfAsked() < 0) {
        cancelClose();
        return;
    }
    if (!ready(ID, [key.S, key.D, key.ESCAPE])) return;
    if (key.btnp(key.S)) answerClose(true);
    else if (key.btnp(key.D)) answerClose(false);
    else if (key.btnp(key.ESCAPE)) cancelClose();
}

export function drawCloseAsk(): void {
    if (!closeAskOpen()) return;
    const { box, title, body, hint } = dialog(CW * 52, CH * 8);
    fillRect(box, PANELBG);
    gfx.rect(box.x, box.y, box.x + box.w - 1, box.y + box.h - 1, FG);
    gfx.print('Close with unsaved edits', title.x, title.y, FG);
    gfx.print(st.closeAsk, body.x, body.y, FG);
    gfx.print('Its edits are not saved.', body.x, body.y + CH + 2, UI_LIGHT_GREY);

    // Three buttons along the bottom
    const saveText = ' S: save ';
    const dropText = ' D: do not save ';
    const keepText = ' Esc: keep open ';
    const saveRect = ui.rect(hint.x, hint.y - 2, saveText.length * CW, CH + 2);
    const dropRect = ui.rect(hint.x + saveRect.w + CW, hint.y - 2, dropText.length * CW, CH + 2);
    const keepW = keepText.length * CW;
    const keepRect = ui.rect(hint.x + hint.w - keepW, hint.y - 2, keepW, CH + 2);
    const save = ui.press('closeAskSave', saveRect);
    const drop = ui.press('closeAskDrop', dropRect);
    const keep = ui.press('closeAskKeep', keepRect);
    if (save.hover) fillRect(saveRect, TABHOV);
    if (drop.hover) fillRect(dropRect, TABHOV);
    if (keep.hover) fillRect(keepRect, TABHOV);
    gfx.print(saveText, saveRect.x, hint.y, FG);
    gfx.print(dropText, dropRect.x, hint.y, FG);
    gfx.print(keepText, keepRect.x, hint.y, FG);
    if (save.pressed) answerClose(true);
    else if (drop.pressed) answerClose(false);
    else if (keep.pressed) cancelClose();
}
