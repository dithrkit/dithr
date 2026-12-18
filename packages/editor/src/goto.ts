// ─── Go to line ──────────────────────────────────────────────────────────────
//
// Mod+G asks for a line's number on the tab's footer, and Enter goes there.

import { st } from './state.js';
import { CW, FG, HEADBG, textMid } from './config.js';
import { codeShell, fillRect } from './layout.js';
import { clamp, ensureVisible, resetBlink } from './helpers.js';
import { DIGITS, printPrompt, promptField } from './prompt.js';

export function updateGoto() {
    // Backspace in an empty field closes it
    const empty = st.gotoText.length === 0;
    const field = promptField('goto', st.gotoText, { allow: DIGITS });

    st.gotoText = field.text;
    if (field.cancelled || (empty && key.btnr(key.BACKSPACE))) {
        st.gotoMode = false;
        return;
    }
    if (field.submitted) {
        const line = parseInt(st.gotoText, 10);
        if (line > 0) {
            st.cy = clamp(line - 1, 0, st.buf.length - 1);
            st.cx = 0;
            st.anchor = null;
            ensureVisible();
            resetBlink();
        }
        st.gotoMode = false;
    }
}

export function drawGoto() {
    const { text, footer } = codeShell();
    const footY = footer.y;
    const gutterPx = text.x;
    fillRect(footer, HEADBG);
    const footTextY = textMid(footY, footer.h);
    const gl = 'Go to line: ';
    gfx.print(gl, gutterPx, footTextY, FG);
    printPrompt('goto', st.gotoText, gutterPx + gl.length * CW, footTextY, FG);
}
