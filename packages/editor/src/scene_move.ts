// ─── Moving a part or an object by a drag ────────────────────────────────────
//
// What is dragged stays under the pointer: on the level it was taken at, or,
// taken with Alt, straight up and down. It goes in steps, so that it stands on
// cells. The edit is seen at once, and ended by the tab when the button comes up
// (settleScene).

import { historyNumber } from './scene_history.js';
import { distanceTo, lookAxis, pointOn } from './scene_view.js';
import type { Vec } from './scene_view.js';

/** How far the button is dragged before anything moves, in pixels: a press only chooses. */
const DRAG_PX = 3;

/** How many times as far away as it was taken something is dragged: near the horizon a pixel is miles. */
const MOST_FAR = 4;

interface Move {
    /** Where the button went down, until it has been dragged. */
    press: readonly [number, number] | null;
    /** The history the edit is a part of: of another number, what is dragged is gone. */
    history: number;
    /** The flat place the pointer is followed on: where `axis` is `plane`. */
    axis: number;
    plane: number;
    /** Where the pointer took it, and where it was. */
    from: Vec;
    was: Vec;
    step: number;
    put: (to: Vec) => void;
}

let move: Move | null = null;

/** Whether a drag goes on. */
export function moving(): boolean {
    return move !== null;
}

/** Forget the drag: what it did is ended or taken back. */
export function dropMove(): void {
    move = null;
}

/**
 * Take something that is at `was` by the point `at` of it, under a pixel. `put`
 * is given where it goes, in steps of `step`.
 */
export function beginMove(
    [px, py]: readonly [number, number],
    at: Vec,
    was: Vec,
    step: number,
    up: boolean,
    put: (to: Vec) => void,
): void {
    const axis = up ? lookAxis() : 1;
    const from = pointOn(px, py, axis, at[axis]);
    move = from && {
        press: [px, py],
        history: historyNumber(),
        axis,
        plane: at[axis],
        from,
        was,
        step,
        put,
    };
}

/** Go on with the drag. */
export function goMove(px: number, py: number): void {
    if (!move) return;
    if (move.history !== historyNumber()) {
        move = null;
        return;
    }
    const { axis, plane, from, was, step, put } = move;
    if (move.press) {
        const [fromX, fromY] = move.press;
        if (Math.abs(px - fromX) + Math.abs(py - fromY) < DRAG_PX) return;
        move.press = null;
    }
    const now = pointOn(px, py, axis, plane);
    if (!now || distanceTo(now) > distanceTo(from) * MOST_FAR + MOST_FAR) return;
    put(
        was.map((start, at) => {
            // Up and down, or over its level, but not both
            const by = (at === 1) === (axis !== 1) ? now[at] - from[at] : 0;
            return Math.abs(by) < step / 2 ? start : Math.round((start + by) / step) * step;
        }) as Vec,
    );
}
