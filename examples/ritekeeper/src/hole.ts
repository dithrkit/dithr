// A hole in the ground that monsters climb out of: the portal in the seal, and the small ones that the
// stag opens.

import { fillEllipse } from './arena';
import { COL_BLACK, COL_RUNE, COL_SHADE, COL_VIOLET } from './sheet';

/** How high a hole is for its width: that of the seal's circles. */
export const HOLE_HIGH = 0.554;
/** The arms of the whirl in it, how far each winds, and how fast it turns. */
const ARMS = 5;
const WINDS = 2.6;
const TURNS = 2.2;

/** Draw a hole on the ground. `wide` is half its width, and `clock` goes on with time. */
export function drawHole(
    x: number,
    y: number,
    wide: number,
    clock: number,
    rim = COL_VIOLET,
): void {
    if (wide < 2) return;
    fillEllipse(x, y, wide, wide * HOLE_HIGH, rim);
    fillEllipse(x, y, wide - 2, (wide - 2) * HOLE_HIGH, COL_SHADE);
    gfx.fillp(0xa5a5);
    fillEllipse(x, y, wide * 0.8, wide * 0.8 * HOLE_HIGH, COL_BLACK);
    gfx.fillp(0);
    fillEllipse(x, y, wide * 0.55, wide * 0.55 * HOLE_HIGH, COL_BLACK);
    for (let arm = 0; arm < ARMS; arm++) {
        for (let far = wide * 0.2; far < wide - 3; far += 0.7) {
            const at = (arm / ARMS) * 2 * Math.PI + clock * TURNS - (far / wide) * WINDS;
            const px = x + Math.cos(at) * far;
            const py = y + Math.sin(at) * far * HOLE_HIGH;
            gfx.pset(px, py, far > wide * 0.6 ? COL_VIOLET : COL_RUNE);
            if (far > wide * 0.45) gfx.pset(px + 1, py, COL_RUNE);
        }
    }
}
