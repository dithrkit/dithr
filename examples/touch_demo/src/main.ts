// Touch Demo — multi-touch input
//
// Each finger draws a coloured trail. Taps are logged with their position in
// framebuffer coordinates, which the browser smoke test checks.

interface TrailPoint {
    x: number;
    y: number;
    life: number;
}

const TRAIL_LIFE = 0.6; // seconds a trail point stays visible
const FINGER_COLORS = [8, 9, 10, 11, 12, 13, 14, 15, 6, 7];

const trails: TrailPoint[][] = [];
let taps = 0;

export function _init(): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) trails.push([]);
}

export function _update(dt: number): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        const trail = trails[i];
        for (const point of trail) point.life -= dt;
        while (trail.length > 0 && trail[0].life <= 0) trail.shift();

        if (touch.pressed(i)) {
            taps++;
            sys.log(`tap: ${math.flr(touch.x(i))},${math.flr(touch.y(i))}`);
        }
        if (touch.active(i)) {
            trail.push({ x: touch.x(i), y: touch.y(i), life: TRAIL_LIFE });
        }
    }
}

export function _draw(): void {
    gfx.cls(1);

    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        const color = FINGER_COLORS[i];
        for (const point of trails[i]) {
            const radius = math.flr((point.life / TRAIL_LIFE) * 4);
            gfx.circfill(math.flr(point.x), math.flr(point.y), radius, color);
        }
        if (touch.active(i)) {
            const x = math.flr(touch.x(i));
            const y = math.flr(touch.y(i));
            gfx.circ(x, y, 10, color);
            gfx.print(`${i}`, x + 12, y - 3, 7);
        }
    }

    gfx.print('TOUCH DEMO', 4, 4, 7);
    gfx.print(`fingers: ${touch.count()}  taps: ${taps}`, 4, 12, 6);
    if (touch.count() === 0) {
        gfx.print('touch the screen with one or more fingers', 4, 170, 5);
    }
}
