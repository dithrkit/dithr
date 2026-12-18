// ─── The two mouse buttons of a canvas ───────────────────────────────────────
//
// On the sprite's canvas and on the map each button draws with something of
// its own, and with Alt held picks it up from under the pointer. The button
// that went down first has the canvas until it comes up, and the other does
// nothing until then.

/** The press that goes on, if one does. */
export interface TwoButtons {
    /** The button it began with, and whether it picks up. */
    hold: { right: boolean; pick: boolean } | null;
    /** The button that went down as the other came up: its press begins a frame later. */
    late: { right: boolean } | null;
}

/** No press yet. */
export function twoButtons(): TwoButtons {
    return { hold: null, late: null };
}

/** Forget the press that goes on. */
export function dropButtons(two: TwoButtons): void {
    two.hold = null;
    two.late = null;
}

/**
 * Take this frame's presses of the two buttons; `pick` says whether Alt is
 * held. `held` and `pressed` are of a press that draws. On the frame a press
 * ends neither is set, for the tools to end what they were drawing.
 */
export function stepButtons(
    two: TwoButtons,
    left: DithrUiPress,
    right: DithrUiPress,
    pick: boolean,
): { held: boolean; pressed: boolean } {
    let pressed = false;

    if (two.hold && !(two.hold.right ? right : left).held) {
        two.hold = null;
        two.late = left.pressed || right.pressed ? { right: !left.pressed } : null;
        return { held: false, pressed: false };
    }
    if (!two.hold) {
        const first = left.pressed || right.pressed ? { right: !left.pressed } : two.late;
        two.late = null;
        if (first && (first.right ? right : left).held) {
            two.hold = { right: first.right, pick };
            pressed = !pick;
        }
    }
    return { held: two.hold !== null && !two.hold.pick, pressed };
}
