// The mouse and the keys share one focus, so that never two choices are lit at once.

import * as uikit from '@dithrkit/sdk/uikit';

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
