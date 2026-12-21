// Light and dark. A room with an object of the type `dark` over it is drawn black but for
// what its lights reach: the apprentice's own sight, the grave lantern, the sconces lit.
// The dark is laid over the room in 4x4 cells, each as dark as it is far from the nearest
// light, in five steps from clear to black, as the Lamplighter example does it.
//
// A light that `wards` is one the Gloom will not come near.

export interface Light {
    /** The middle of the light, in pixels of the map. */
    x: number;
    y: number;
    /** How far it reaches, in pixels. */
    r: number;
    wards: boolean;
}

const CELL = 4;
/** How far out, as a share of a light's reach, each step of the dark starts. */
const STEPS = [0.55, 0.7, 0.82, 0.93];
/** Black over none, a quarter, a half, three quarters and all of each cell. */
const PATTERNS = [0, 0x0505, 0x5a5a, 0xfafa, 0];
/** How much of a light's reach a creature of the dark keeps out of. */
const WARD = 0.75;

let lights: Light[] = [];

/** Say what lights there are: call each frame, before anything asks about them. */
export function setLights(now: Light[]): void {
    lights = now;
}

/** The light that wards a pixel of the map, if one does. */
export function wardAt(x: number, y: number): Light | null {
    for (const light of lights) {
        if (light.wards && math.dist(x, y, light.x, light.y) < light.r * WARD) return light;
    }
    return null;
}

/** Whether any light reaches a pixel of the map. */
export function litAt(x: number, y: number): boolean {
    return lights.some((light) => math.dist(x, y, light.x, light.y) < light.r * STEPS[1]);
}

/** Black out a run of cells of one row, as dark as its level says. */
function fillRun(level: number, x0: number, y: number, from: number, to: number): void {
    if (level === 0 || to <= from) return;
    gfx.fillp(PATTERNS[level]);
    gfx.rectfill(x0 + from * CELL, y, x0 + to * CELL - 1, y + CELL - 1, 0);
}

/** How dark each cell of the row in hand is. */
const levels: number[] = [];

/** Lay the dark over a rectangle of the map, given in pixels that are multiples of four. */
export function drawDarkness(x0: number, y0: number, w: number, h: number): void {
    const cols = w / CELL;
    const rows = h / CELL;
    const black = STEPS.length;
    const reach = lights.map((light) => STEPS.map((step) => step * step * light.r * light.r));

    for (let col = 0; col < cols; col++) levels[col] = black;

    for (let row = 0; row < rows; row++) {
        const y = y0 + row * CELL;
        const middle = y + CELL / 2;

        // Each light is asked only about the cells of this row it can reach: most of a dark
        // room is black, and asking every cell about every light is what the dark would cost
        let first = cols;
        let last = -1;
        for (let i = 0; i < lights.length; i++) {
            const steps = reach[i];
            const dy = middle - lights[i].y;
            const across = steps[black - 1] - dy * dy;
            if (across < 0) continue;

            const half = Math.sqrt(across);
            const lo = Math.max(0, math.flr((lights[i].x - half - x0) / CELL) - 1);
            const hi = Math.min(cols - 1, math.flr((lights[i].x + half - x0) / CELL) + 1);
            for (let col = lo; col <= hi; col++) {
                const dx = x0 + col * CELL + CELL / 2 - lights[i].x;
                const far = dx * dx + dy * dy;
                let step = 0;
                while (step < black && far > steps[step]) step++;
                if (step < levels[col]) levels[col] = step;
            }
            if (lo < first) first = lo;
            if (hi > last) last = hi;
        }

        // Cells of the same darkness side by side are filled as one run
        let from = 0;
        let level = black;
        for (let col = first; col <= last; col++) {
            const here = levels[col];
            levels[col] = black;
            if (here === level) continue;
            fillRun(level, x0, y, from, col);
            from = col;
            level = here;
        }
        if (level !== black && last + 1 < cols) {
            fillRun(level, x0, y, from, last + 1);
            from = last + 1;
            level = black;
        }
        fillRun(level, x0, y, from, cols);
    }
    gfx.fillp(0);
}
