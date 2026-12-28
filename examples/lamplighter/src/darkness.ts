// Light and dark. The palette is four banks of 64 colours: the cavern as it looks close to a
// light, further away, at the edge of what one can see, and in the dark, where all is black but
// the few things that glow. To light the cavern, the map is drawn once for each bank, each time
// only where the light is that strong: a bank's colours are the first bank's with 64 more added.

export interface Light {
    x: number;
    y: number;
    r: number;
}

export const LEVEL_BRIGHT = 0;
export const LEVEL_DARK = 3;

const BANK = 64;
// How far out, as a share of a light's radius, the bright, the middle and the dim light reach
const REACH = [0.56, 0.77, 0.95];
// Three colours of the water take turns to shine
const COL_GLITTER = 21;
const COL_WATER_SHINE = 19;
// The light's edge steps by this many pixels, as large ones look better than a smooth circle
const STEP = 2;

/** Draw from now on with the colours of a level of light. */
export function setLevel(level: number): void {
    const bank = level * BANK;
    for (let col = 1; col < BANK; col++) gfx.pal(col, col + bank);
    if (level < LEVEL_DARK) gfx.pal(COL_GLITTER + glitter, COL_WATER_SHINE + bank);
}

/** Let another third of the glitter on the water shine. */
export function setGlitter(phase: number): void {
    glitter = phase % 3;
}

let glitter = 0;

/** How well lit a place is, from `LEVEL_BRIGHT` to `LEVEL_DARK`. */
export function levelAt(lights: Light[], x: number, y: number): number {
    let level = LEVEL_DARK;
    for (const light of lights) {
        const d = math.dist(x, y, light.x, light.y);
        while (level > 0 && d < light.r * REACH[level - 1]) level--;
    }
    return level;
}

/** What the screen shows of the cavern: a rectangle of it, in pixels. */
export interface View {
    x: number;
    y: number;
    w: number;
    h: number;
}

/**
 * Draw something in the light and the dark. `view` is what the screen shows: call it with the
 * camera there. `part` is where the thing is, or `view` for all of it. `draw` draws the rows from
 * `y`, `h` high: it is called once in the dark, then for each lit row, and need not draw what is
 * outside. The colours are left as they were for the last call.
 */
export function drawLit(
    lights: Light[],
    view: View,
    part: View,
    draw: (y: number, h: number) => void,
): void {
    const left = Math.max(view.x, part.x);
    const right = Math.min(view.x + view.w, part.x + part.w);
    const top = Math.max(view.y, part.y);
    const foot = Math.min(view.y + view.h, part.y + part.h);
    if (left >= right || top >= foot) return;

    // Only the lights that reach it
    const near = lights.filter(
        (l) => l.x + l.r > left && l.x - l.r < right && l.y + l.r > top && l.y - l.r < foot,
    );

    setLevel(LEVEL_DARK);
    gfx.clip(left - view.x, top - view.y, right - left, foot - top);
    draw(top, foot - top);

    // From the dimmest to the brightest, each over the one before. Rows are counted from the
    // view's top, so that the light's edge is the same on all that is drawn
    const first = view.y + math.flr((top - view.y) / STEP) * STEP;
    for (let level = LEVEL_DARK - 1; level >= LEVEL_BRIGHT; level--) {
        setLevel(level);
        for (let y = first; y < foot; y += STEP) {
            findSpans(near, REACH[level], y + STEP / 2);
            for (const span of spans) {
                const from = Math.max(span.left, left);
                const to = Math.min(span.right, right);
                if (from >= to) continue;
                gfx.clip(from - view.x, y - view.y, to - from, STEP);
                draw(y, STEP);
            }
        }
    }
    gfx.clip();
}

interface Span {
    left: number;
    right: number;
}

/** The parts of the row in hand that are lit, from left to right. */
let spans: Span[] = [];

/** Find the parts of a row that are within a share of the lights' radius. */
function findSpans(lights: Light[], reach: number, y: number): void {
    const found: Span[] = [];
    for (const light of lights) {
        const dy = y - light.y;
        const r = light.r * reach;
        const across = r * r - dy * dy;
        if (across <= 0) continue;
        const half = math.flr(Math.sqrt(across) / STEP) * STEP;
        found.push({ left: math.flr(light.x) - half, right: math.flr(light.x) + half });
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
