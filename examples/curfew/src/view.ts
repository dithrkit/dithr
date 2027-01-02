// The camera that follows the traveler, and the sky behind the scene
import { FIRE, PLASTER, SKY, WATER } from './colors';

export const W = 480;
export const H = 270;

/** Flag 1 on a tile: the camera can't see through it. */
const OPAQUE = 1;
const FAR = 6.5;
const ZOOM = 1.15;
const HEAD = 1.5;

export const view = { x: 0, y: 0, z: 0, yaw: 0, pitch: -0.36, zoom: ZOOM, far: FAR };
// What it looks at: a point that goes after the traveler
const aim = { x: 0, y: 0, z: 0 };

/** Where a direction goes: `yaw` to the left and `pitch` up, both 0 along -z. */
export function toward(yaw: number, pitch: number): [number, number, number] {
    const flat = Math.cos(pitch);
    return [-Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat];
}

/** Stand `far` behind a point, and look at it. */
function behind(x: number, y: number, z: number, far: number): void {
    const [dx, dy, dz] = toward(view.yaw, view.pitch);
    view.x = x - dx * far;
    view.y = y - dy * far;
    view.z = z - dz * far;
}

/** Round the whole island, for the title. */
export function orbit(time: number): void {
    view.yaw = 0.5 + time * 0.08;
    view.pitch = -0.38;
    view.zoom = 1.5;
    behind(7.5, 2.6, 10.5, 24);
}

/** At the gate, while it opens. */
export function watchGate(): void {
    view.yaw = 0.12;
    view.pitch = -0.1;
    view.zoom = ZOOM;
    behind(7, 4.4, 9, 8);
}

/** Go after the traveler. What stands between the two brings the camera nearer. */
export function chase(x: number, y: number, z: number, dt: number, now = false): void {
    view.zoom = ZOOM;
    view.pitch = math.clamp(view.pitch, -1.2, 0.15);
    const k = now ? 1 : 1 - Math.exp(-dt * 12);
    aim.x += (x - aim.x) * k;
    aim.y += (y + HEAD - aim.y) * k;
    aim.z += (z - aim.z) * k;
    const [dx, dy, dz] = toward(view.yaw, view.pitch);
    const wall = scene.ray(aim.x, aim.y, aim.z, -dx, -dy, -dz, FAR + 0.3, OPAQUE);
    const room = wall ? Math.max(0.4, wall.dist - 0.3) : FAR;
    // In at once, and back out with the time
    view.far = now || room < view.far ? room : Math.min(room, view.far + dt * 5);
    behind(aim.x, aim.y, aim.z, view.far);
}

const stars: [number, number, number, number][] = [];
for (let i = 0; i < 90; i++) {
    const [x, y, z] = toward(math.rnd(Math.PI * 2), 0.06 + math.rnd(1.1));
    stars.push([x, y, z, i % 4 ? SKY[5] : PLASTER[5]]);
}
// Over the same side as the light that the scene has from it, but lower, where it is seen
const MOON = toward(-2.22, 0.42);

/** Where something that is endlessly far away is on the screen. */
const afar = ([x, y, z]: readonly number[]) =>
    scene.project(view.x + x * 99, view.y + y * 99, view.z + z * 99);

/** The sky, and the sea as far as it goes. After `scene.look`, before `scene.draw`. */
export function drawSky(): void {
    const level = H / 2 + Math.tan(view.pitch) * view.zoom * H;
    const band = view.zoom * H * 0.13;
    gfx.cls(SKY[1]);
    for (let i = 0; i < 3; i++) {
        const top = level - band * (3 - i);
        gfx.rectfill(0, top, W, level, SKY[i + 2]);
        // Every other pixel of the band above, so that they blend
        gfx.fillp(0xa5a5);
        gfx.rectfill(0, top - band * 0.35, W, top, SKY[i + 2]);
        gfx.fillp();
    }
    for (const star of stars) {
        const p = afar(star);
        if (p) gfx.pset(p.x, p.y, star[3]);
    }
    const moon = afar(MOON);
    if (moon) {
        gfx.circfill(moon.x, moon.y, 13, PLASTER[4]);
        gfx.circfill(moon.x - 1, moon.y - 1, 11, PLASTER[5]);
        gfx.circfill(moon.x + 4, moon.y + 3, 2, PLASTER[4]);
        gfx.circfill(moon.x - 4, moon.y - 4, 1, PLASTER[4]);
        gfx.pset(moon.x - 2, moon.y + 5, FIRE[4]);
    }
    // The sea has the color of the scene's own water, and is darker far away
    gfx.rectfill(0, level, W, H, WATER[2]);
    gfx.rectfill(0, level, W, level + 10, WATER[1]);
    gfx.fillp(0xa5a5);
    gfx.rectfill(0, level + 11, W, level + 20, WATER[1]);
    gfx.fillp();
}
