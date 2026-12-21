// What the player can see: recursive shadowcasting over the eight octants around
// them. A cell that blocks sight is seen itself, and hides what is behind it.

const OCTANTS: [number, number, number, number][] = [
    [1, 0, 0, 1],
    [0, 1, 1, 0],
    [0, -1, 1, 0],
    [-1, 0, 0, 1],
    [-1, 0, 0, -1],
    [0, -1, -1, 0],
    [0, 1, -1, 0],
    [1, 0, 0, -1],
];

export function computeFov(
    ox: number,
    oy: number,
    radius: number,
    blocks: (x: number, y: number) => boolean,
    see: (x: number, y: number) => void,
): void {
    see(ox, oy);
    for (const [xx, xy, yx, yy] of OCTANTS) {
        castLight(ox, oy, radius, 1, 1.0, 0.0, xx, xy, yx, yy, blocks, see);
    }
}

function castLight(
    ox: number,
    oy: number,
    radius: number,
    row: number,
    start: number,
    end: number,
    xx: number,
    xy: number,
    yx: number,
    yy: number,
    blocks: (x: number, y: number) => boolean,
    see: (x: number, y: number) => void,
): void {
    if (start < end) return;
    const r2 = radius * radius + radius;
    let newStart = start;
    for (let j = row; j <= radius; j++) {
        let blocked = false;
        for (let dx = -j, dy = -j; dx <= 0; dx++) {
            const lSlope = (dx - 0.5) / (dy + 0.5);
            const rSlope = (dx + 0.5) / (dy - 0.5);
            if (start < rSlope) continue;
            if (end > lSlope) break;
            const x = ox + dx * xx + dy * xy;
            const y = oy + dx * yx + dy * yy;
            if (dx * dx + dy * dy <= r2) see(x, y);
            if (blocked) {
                if (blocks(x, y)) {
                    newStart = rSlope;
                } else {
                    blocked = false;
                    start = newStart;
                }
            } else if (blocks(x, y) && j < radius) {
                blocked = true;
                castLight(ox, oy, radius, j + 1, start, lSlope, xx, xy, yx, yy, blocks, see);
                newStart = rSlope;
            }
        }
        if (blocked) break;
    }
}
