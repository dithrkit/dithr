// What moves the focus in the menus and between the cards: the keys and a pad, and the mouse. They share
// one focus, so that never two choices are lit at once.

import * as uikit from '@dithrkit/sdk/uikit';

/** The keys that the game walks with. Confirm and Back stay the kit's: Enter, Space, Z or A, and Esc, X or B. */
const WALKS = { up: 'up', down: 'down', left: 'left', right: 'right' };
/** How far a pad's stick is pushed to count. The kit itself asks for more. */
const PUSHED = 0.3;

/**
 * Begin a frame of the kit's controls. The keys that walk move the focus, and so does a pad's stick: the
 * kit reads it only for a direction without a key of the game's own, so there are none while it is pushed.
 */
export function beginKit(nav: boolean): void {
    const stick = math.max(math.abs(pad.axis(pad.LX)), math.abs(pad.axis(pad.LY)));
    uikit.navInput(stick > PUSHED ? {} : WALKS);
    uikit.begin({ nav });
}

/** The control that the mouse is on. */
let under = '';

/**
 * Give a control the focus when the mouse comes onto it. Only then, so that the keys can still move it
 * away while the mouse rests. `hover` is what the kit gave for the control in this frame.
 */
export function followMouse(id: string, hover: boolean): void {
    if (hover) {
        if (under !== id) uikit.setFocus(id);
        under = id;
    } else if (under === id) {
        under = '';
    }
}
