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

function levelAt(reach: number[][], x: number, y: number): number {
    let level = STEPS.length;
    for (let i = 0; i < lights.length && level > 0; i++) {
        const dx = x - lights[i].x;
        const dy = y - lights[i].y;
        const far = dx * dx + dy * dy;
        let step = 0;
        while (step < STEPS.length && far > reach[i][step]) step++;
        if (step < level) level = step;
    }
    return level;
}

/** Lay the dark over a rectangle of the map, given in pixels that are multiples of four. */
export function drawDarkness(x0: number, y0: number, w: number, h: number): void {
    const cols = w / CELL;
    const rows = h / CELL;
    const reach = lights.map((light) => STEPS.map((step) => step * step * light.r * light.r));

    for (let row = 0; row < rows; row++) {
        const y = y0 + row * CELL;
        let from = 0;
        let level = -1;
        // Cells of the same darkness side by side are filled as one run
        for (let col = 0; col <= cols; col++) {
            const here =
                col === cols ? -1 : levelAt(reach, x0 + col * CELL + CELL / 2, y + CELL / 2);
            if (here === level) continue;
            if (level > 0) {
                gfx.fillp(PATTERNS[level]);
                gfx.rectfill(x0 + from * CELL, y, x0 + col * CELL - 1, y + CELL - 1, 0);
            }
            from = col;
            level = here;
        }
    }
    gfx.fillp(0);
}
