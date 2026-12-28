// ─── The pointer ─────────────────────────────────────────────────────────────
//
// The system's pointer says what can be done where it is: the beam over text,
// arrows over an edge that drags, and the arrow everywhere else, buttons
// included. What it is over asks for one in each frame, and once the frame is
// drawn the engine is told. The sprite canvas hides it (mouse.hide).

import * as kit from '../../sdk/uikit/index.js';

/** What was asked for so far this frame. */
let asked: DevCursor | null = null;
/** What the engine was last told. */
let told: DevCursor = 'arrow';

/**
 * Ask for a pointer for this frame. The first to ask gets it: what has the
 * mouse, such as an edge being dragged, is asked about before what lies under it.
 */
export function askPointer(name: DevCursor): void {
    asked ??= name;
}

/** Tell the engine of this frame's pointer. Call when everything is drawn. */
export function givePointer(): void {
    const name = asked ?? (kit.overText() ? 'text' : 'arrow');

    asked = null;
    if (name === told || typeof dev === 'undefined') return;
    dev.cursor(name);
    told = name;
}
