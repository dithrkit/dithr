// The blue fire of the stag. One flame of it is drawn for all its attacks. And this is the attack that
// hunts the keeper: fire breaks out where they stand, again and again, and each place burns on. Whoever
// keeps walking leaves it behind them, but can't go back the way they came.

import { fillEllipse, SLANT } from './arena';
import { drawDanger } from './bombs';
import { hurtKeeper, keeper } from './keeper';
import { BLUES, FLAME_FRAMES, FLAMES } from './sheet';
import { play } from './sound';

/** How often it breaks out, and seconds from one to the next. */
const PLACES = 8;
const EVERY = 0.4;
/** Seconds that a place is marked before it burns, and that it burns. */
const WARNS = 0.65;
const BURNS = 2.8;
/** Half the width of a place. */
const RADIUS = 21;
/** What it costs to be there as it breaks out, and to stand in it later. */
const BURST_DAMAGE = 18;
const BURN_DAMAGE = 10;

interface Place {
    x: number;
    y: number;
    clock: number;
}
let places: Place[] = [];
/** How many are still to come, and seconds until the next one. */
const hunt = { left: 0, wait: 0 };

export function resetGhostfire(): void {
    places = [];
    hunt.left = 0;
}

/** Let the fire hunt the keeper. */
export function startGhostfire(): void {
    hunt.left = PLACES;
    hunt.wait = 0;
}

export function updateGhostfire(dt: number): void {
    hunt.wait -= dt;
    if (hunt.left > 0 && hunt.wait <= 0) {
        hunt.left--;
        hunt.wait += EVERY;
        places.push({ x: keeper.x, y: keeper.y, clock: 0 });
    }
    for (const place of places) {
        const marked = place.clock < WARNS;
        place.clock += dt;
        if (place.clock < WARNS) continue;
        if (marked) play('fire');
        const dx = keeper.x - place.x;
        const dy = (keeper.y - place.y) * SLANT;
        if (dx * dx + dy * dy > RADIUS * RADIUS) continue;
        hurtKeeper(marked ? BURST_DAMAGE : BURN_DAMAGE, marked);
    }
    places = places.filter((place) => place.clock < WARNS + BURNS);
}

/** How large the fire of a place is, as a share: it is there at once, and dies down at its end. */
function sizeOf({ clock }: Place): number {
    const age = clock - WARNS;
    return math.clamp(math.min(age / 0.1, (BURNS - age) / 0.4), 0, 1);
}

/** Draw the places on the ground: a red ring before they burn, and the glow of the fire after it. */
export function drawGhostfireMarks(): void {
    for (const place of places) {
        const { x, y, clock } = place;
        if (clock < WARNS) {
            drawDanger(x, y, RADIUS, clock / WARNS);
            continue;
        }
        const wide = RADIUS * sizeOf(place);
        if (wide < 3) continue;
        gfx.fillp(0xa5a5);
        fillEllipse(x, y, wide, wide / SLANT, BLUES[1]);
        gfx.fillp(0);
        fillEllipse(x, y, wide * 0.8, (wide * 0.8) / SLANT, BLUES[1]);
        gfx.fillp(0xa0a0);
        fillEllipse(x, y, wide * 0.65, (wide * 0.65) / SLANT, BLUES[2]);
        gfx.fillp(0);
    }
}

/** Where the flames of a place stand: how far from its middle, as a share of its radius. */
const STAND = [
    [-0.55, -0.15],
    [0.1, -0.55],
    [0.6, 0],
    [-0.05, 0.1],
    [-0.35, 0.55],
    [0.35, 0.6],
];

/** Queue the flames between `gfx.dlBegin` and `gfx.dlEnd`. */
export function drawGhostfire(): void {
    for (const place of places) {
        const wide = RADIUS * sizeOf(place);
        if (place.clock < WARNS || wide < 6) continue;
        // Not all in step
        STAND.forEach(([fx, fy], i) => {
            queueFlame(
                place.x + fx * wide,
                place.y + (fy * wide) / SLANT,
                2,
                place.clock + i * 0.13,
            );
        });
    }
}

/** Queue a blue flame of a size in FLAMES, by the middle of its foot. */
export function queueFlame(x: number, y: number, size: number, clock: number): void {
    const { sx, sy, w, h } = FLAMES[size];
    const from = sx + (math.flr(clock / 0.06) % FLAME_FRAMES) * w;
    gfx.dlSspr(math.flr(y), from, sy, w, h, math.flr(x) - w / 2, math.flr(y) - h + 3, w, h);
}
