// ─── Go to line ──────────────────────────────────────────────────────────────
//
// Mod+G asks for a line's number, and Enter goes there: to the last line when
// there are fewer.

import { st } from './state.js';
import { clamp, ensureVisible, resetBlink } from './helpers.js';
import { askNumber } from './tab_ask.js';
import { jumpMade } from './way_back.js';

/** Ask for the line to go to. */
export function askLine(): void {
    askNumber('GO TO LINE', 'Line', `1 to ${st.buf.length}`, (line) => {
        if (line < 1) return 'The first line is 1';
        jumpMade();
        st.cy = clamp(line - 1, 0, st.buf.length - 1);
        st.cx = 0;
        st.anchor = null;
        ensureVisible();
        resetBlink();
        return '';
    });
}
