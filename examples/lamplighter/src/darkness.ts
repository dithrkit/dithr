// Darkness: the screen is covered in 4x4 cells, each as dark as its
// distance from the nearest light, in five steps from clear to black. The
// steps between are dithered with fill patterns.

export interface Light {
    x: number;
    y: number;
    r: number;
}

const CELL = 4;

// How far out, as a share of a light's radius, each step starts
const STEPS = [0.55, 0.7, 0.82, 0.93];

// Black over 0, 25, 50, 75 and 100 percent of each 4x4 block
const PATTERNS = [0, 0x0505, 0x5a5a, 0xfafa, 0];

/**
 * Draw the darkness over the world, in world coordinates, for the view
 * whose top-left corner is (viewX, viewY).
 */
export function drawDarkness(
    lights: Light[],
    viewX: number,
    viewY: number,
    viewW: number,
    viewH: number,
): void {
    const cols = Math.ceil(viewW / CELL) + 1;
    const rows = Math.ceil(viewH / CELL) + 1;
    const x0 = Math.floor(viewX / CELL) * CELL;
    const y0 = Math.floor(viewY / CELL) * CELL;

    // Only the lights that reach the view, with their squared step radii
    const near = lights.filter(
        (l) =>
            l.x + l.r > viewX &&
            l.x - l.r < viewX + viewW &&
            l.y + l.r > viewY &&
            l.y - l.r < viewY + viewH,
    );
    const radii = near.map((l) => STEPS.map((s) => s * s * l.r * l.r));

    for (let row = 0; row < rows; row++) {
        const y = y0 + row * CELL;
        const cy = y + CELL / 2;
        let runStart = 0;
        let runLevel = -1;
        for (let col = 0; col <= cols; col++) {
            const level = col === cols ? -1 : levelAt(near, radii, x0 + col * CELL + CELL / 2, cy);
            if (level === runLevel) continue;
            if (runLevel > 0) {
                fillRun(x0 + runStart * CELL, y, (col - runStart) * CELL, runLevel);
            }
            runStart = col;
            runLevel = level;
        }
    }
    gfx.fillp(0);
}

function levelAt(near: Light[], radii: number[][], x: number, y: number): number {
    let level = STEPS.length;
    for (let i = 0; i < near.length && level > 0; i++) {
        const dx = x - near[i].x;
        const dy = y - near[i].y;
        const d2 = dx * dx + dy * dy;
        const r = radii[i];
        let step = 0;
        while (step < r.length && d2 > r[step]) step++;
        if (step < level) level = step;
    }
    return level;
}

function fillRun(x: number, y: number, w: number, level: number): void {
    gfx.fillp(PATTERNS[level]);
    gfx.rectfill(x, y, x + w - 1, y + CELL - 1, 0);
}
