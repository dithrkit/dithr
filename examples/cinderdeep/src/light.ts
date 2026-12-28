// Light. The palette is four banks of 64 colours: the dungeon as it is close to a light, further
// off, at the light's edge, and in the dark of what is only remembered. What the player sees is
// drawn once in the dimmest of the first three, then again where the light is stronger, row by
// row, so that a light has a round edge although sight goes by cells.

import { setLight } from './colours';

export interface Light {
    /** Its middle on the screen, and how far it reaches, in pixels. */
    x: number;
    y: number;
    r: number;
}

export const BRIGHT = 0;
export const MIDDLE = 1;
export const DIM = 2;
export const DARK = 3;

// How far out the bright and the middle light reach, as a share of the whole
const REACH = [0.5, 0.76];
// The edge of a light steps by this many pixels: large steps look better than a smooth circle
const STEP = 2;

/** How well lit a place on the screen is: BRIGHT, MIDDLE or DIM. */
export function lightAt(lights: Light[], x: number, y: number): number {
    let level = DIM;
    for (const light of lights) {
        const d = math.dist(x, y, light.x, light.y);
        while (level > BRIGHT && d < light.r * REACH[level - 1]) level--;
    }
    return level;
}

/**
 * Draw what is in sight, in a part of the screen, by the lights. `draw` draws the rows of it from
 * `y`, `h` high: it is called for the whole part in the dim light, then for each row where the
 * light is better, with the clip set to the lit piece of it. The clip is left at the whole part.
 */
export function drawLit(
    lights: Light[],
    part: DithrRect,
    phase: number,
    draw: (y: number, h: number) => void,
): void {
    const right = part.x + part.w;
    const foot = part.y + part.h;
    setLight(DIM, phase);
    gfx.clip(part.x, part.y, part.w, part.h);
    draw(part.y, part.h);
    for (let level = MIDDLE; level >= BRIGHT; level--) {
        setLight(level, phase);
        for (let y = part.y; y < foot; y += STEP) {
            findSpans(lights, REACH[level], y + STEP / 2);
            for (const span of spans) {
                const from = Math.max(span.left, part.x);
                const to = Math.min(span.right, right);
                if (from >= to) continue;
                const h = Math.min(STEP, foot - y);
                gfx.clip(from, y, to - from, h);
                draw(y, h);
            }
        }
    }
    gfx.pal();
    gfx.clip(part.x, part.y, part.w, part.h);
}

interface Span {
    left: number;
    right: number;
}

/** The parts of the row in hand that are lit, from left to right. */
let spans: Span[] = [];

/** Find the parts of a row that are within a share of the lights' reach. */
function findSpans(lights: Light[], reach: number, y: number): void {
    const found: Span[] = [];
    for (const light of lights) {
        const dy = y - light.y;
        const r = light.r * reach;
        const across = r * r - dy * dy;
        if (across <= 0) continue;
        const half = math.flr(Math.sqrt(across) / STEP) * STEP;
        const x = math.flr(light.x);
        found.push({ left: x - half, right: x + half });
    }
    if (found.length > 1) found.sort((a, b) => a.left - b.left);

    // Lights that overlap are drawn as one
    spans = [];
    for (const span of found) {
        const last = spans[spans.length - 1];
        if (last && span.left <= last.right) last.right = Math.max(last.right, span.right);
        else spans.push(span);
    }
}
