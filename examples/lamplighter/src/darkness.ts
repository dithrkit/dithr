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
    const black = STEPS.length;
    for (let col = 0; col < cols; col++) levels[col] = black;

    for (let row = 0; row < rows; row++) {
        const y = y0 + row * CELL;
        const cy = y + CELL / 2;

        // Each light is asked only about the cells of this row it reaches: most of the
        // screen is black, and asking every cell about every light is what the dark costs
        let first = cols;
        let last = -1;
        for (let i = 0; i < near.length; i++) {
            const r = radii[i];
            const dy = cy - near[i].y;
            const across = r[black - 1] - dy * dy;
            if (across < 0) continue;

            const half = Math.sqrt(across);
            const lo = Math.max(0, Math.floor((near[i].x - half - x0) / CELL) - 1);
            const hi = Math.min(cols - 1, Math.floor((near[i].x + half - x0) / CELL) + 1);
            for (let col = lo; col <= hi; col++) {
                const dx = x0 + col * CELL + CELL / 2 - near[i].x;
                const d2 = dx * dx + dy * dy;
                let step = 0;
                while (step < black && d2 > r[step]) step++;
                if (step < levels[col]) levels[col] = step;
            }
            if (lo < first) first = lo;
            if (hi > last) last = hi;
        }

        // Cells of the same darkness side by side are filled as one run; the cells no
        // light reaches, before the first and after the last, are black
        let runStart = 0;
        let runLevel = black;
        for (let col = first; col <= last; col++) {
            const level = levels[col];
            levels[col] = black;
            if (level === runLevel) continue;
            fillRun(x0, y, runStart, col, runLevel);
            runStart = col;
            runLevel = level;
        }
        if (runLevel !== black && last + 1 < cols) {
            fillRun(x0, y, runStart, last + 1, runLevel);
            runStart = last + 1;
            runLevel = black;
        }
        fillRun(x0, y, runStart, cols, runLevel);
    }
    gfx.fillp(0);
}

/** How dark each cell of the row in hand is, from 0 (clear) to black. */
const levels: number[] = [];

/** Black out the cells `from` to `to` (not included) of a row, as dark as `level` says. */
function fillRun(x0: number, y: number, from: number, to: number, level: number): void {
    if (level === 0 || to <= from) return;
    gfx.fillp(PATTERNS[level]);
    gfx.rectfill(x0 + from * CELL, y, x0 + to * CELL - 1, y + CELL - 1, 0);
}
