// The size of the picture and what is in it: the field where the ships fly, and the panel below it.
// The picture follows the screen's shape, so nothing here is a fixed number but the panel's height.

import { saved } from './save';
import { NEXT, RAMP } from './sheet';

export const PANEL = 58;

export const view = { w: 480, h: 270, field: 212 };

/** Seconds that the picture still shakes. */
let shaking = 0;

export function updateView(dt: number): void {
    view.w = sys.width();
    view.h = sys.height();
    view.field = view.h - PANEL;
    shaking = math.max(shaking - dt, 0);
}

export function shake(seconds: number): void {
    if (saved.shake) shaking = math.max(shaking, seconds);
}

/** Move all that is drawn next, by a pixel or two while the picture shakes. */
export function beginField(): void {
    const by = shaking > 0.15 ? 2 : 1;
    if (shaking > 0) cam.set(math.rndInt(by * 2 + 1) - by, math.rndInt(by * 2 + 1) - by);
}

export function endField(): void {
    cam.reset();
}

/** Fill a box. The two corners on the left and the right can be left out. */
export function box(x: number, y: number, w: number, h: number, colour: number, round = 0): void {
    if (w <= 0 || h <= 0) return;
    gfx.rectfill(x, y + round, x + w - 1, y + h - 1 - round, colour);
    if (round > 0) gfx.rectfill(x + round, y, x + w - 1 - round, y + h - 1, colour);
}

/** Print with the middle of the text at x. */
export function printMiddle(text: string, x: number, y: number, colour: number): void {
    gfx.print(text, math.flr(x - gfx.textWidth(text) / 2), y, colour);
}

/** Make what is there darker, for words over it: every second pixel goes dark. */
export function dim(): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, 0, view.w - 1, view.h - 1, RAMP.space[0]);
    gfx.fillp();
}

const STAR = ['   #   ', '  ###  ', '#######', ' ##### ', ' ## ## ', '##   ##'];

/** Draw three stars with their middle at x, and so many of them lit. */
export function drawStars(x: number, y: number, count: number): void {
    for (let i = 0; i < 3; i++) {
        const left = math.flr(x) - 12 + i * 9;
        const colour = i < count ? NEXT : RAMP.steel[3];
        STAR.forEach((row, j) => {
            for (let k = 0; k < row.length; k++) {
                if (row[k] === '#') gfx.pset(left + k, y + j, colour);
            }
        });
    }
}
