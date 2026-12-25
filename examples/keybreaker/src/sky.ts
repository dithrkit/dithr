// What is behind the ships: clouds, stars and a planet, each slower the further away it is.

import { drawPiece, PIECES, RAMP, WHITE } from './sheet';
import { view } from './view';

interface Star {
    x: number;
    y: number;
    /** Pixels a second. */
    speed: number;
    colour: number;
}

const STARS = 110;
const stars: Star[] = [];
let clock = 0;

export function initSky(): void {
    for (let i = 0; i < STARS; i++) {
        const near = math.rnd();
        stars.push({
            x: math.rnd(),
            y: math.rnd(),
            speed: 5 + near * 22,
            colour: near > 0.85 ? WHITE : near > 0.45 ? RAMP.space[6] : RAMP.space[5],
        });
    }
}

export function updateSky(dt: number): void {
    clock += dt;
}

export function drawSky(): void {
    const { sky, planet, moon } = PIECES;
    const from = math.flr(clock * 3) % sky.w;
    // The sheet's sky is as high as most screens. A higher one gets its last colour below it.
    gfx.cls(RAMP.space[1]);
    for (let x = -from; x < view.w; x += sky.w) drawPiece(sky, x, 0);
    for (const star of stars) {
        const x = view.w - ((star.x * view.w + clock * star.speed) % view.w);
        gfx.pset(math.flr(x), math.flr(star.y * view.field), star.colour);
    }
    // The planet takes minutes to pass
    drawPiece(moon, view.w * 0.56 - ((clock * 0.6) % (view.w * 0.8)), 24);
    drawPiece(planet, view.w - 46 - ((clock * 1.1) % (view.w + 140)), 4);
}
