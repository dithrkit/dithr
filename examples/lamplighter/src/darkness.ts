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

/**
 * Draw something in the light and the dark, for the view whose top-left corner is (viewX, viewY).
 * Call it with the camera there. `draw` draws the rows of the view from `y`, `h` high: it is called
 * for all of the view in the dark, then for each lit row, and need not draw what is outside. The
 * colours are left as they were for the last call.
 */
export function drawLit(
    lights: Light[],
    viewX: number,
    viewY: number,
    viewW: number,
    viewH: number,
    draw: (y: number, h: number) => void,
): void {
    // Only the lights that reach the view
    const near = lights.filter(
        (l) =>
            l.x + l.r > viewX &&
            l.x - l.r < viewX + viewW &&
            l.y + l.r > viewY &&
            l.y - l.r < viewY + viewH,
    );

    setLevel(LEVEL_DARK);
    draw(viewY, viewH);

    // From the dimmest to the brightest, each over the one before
    for (let level = LEVEL_DARK - 1; level >= LEVEL_BRIGHT; level--) {
        setLevel(level);
        for (let y = viewY; y < viewY + viewH; y += STEP) {
            findSpans(near, REACH[level], y + STEP / 2);
            for (const span of spans) {
                gfx.clip(span.left - viewX, y - viewY, span.right - span.left, STEP);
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
