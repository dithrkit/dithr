// The bell: a ring of sound that spreads from the keeper, and pushes back what it comes to.

import { fillRing } from './arena';
import { forRing, strike } from './crowd';
import { keeper } from './keeper';
import { COL_CREAM, COL_PALE, COL_STONE } from './sheet';
import { hitFor, levelOf, rateTimes, reachTimes } from './upgrades';
import { play } from './sound';

/** At each level: how far the ring goes, its damage, seconds to the next, and rings in a row. */
const LEVELS = [
    { radius: 58, damage: 7, every: 4, rings: 1 },
    { radius: 78, damage: 7, every: 4, rings: 1 },
    { radius: 78, damage: 14, every: 4, rings: 1 },
    { radius: 78, damage: 14, every: 2.8, rings: 1 },
    { radius: 78, damage: 14, every: 2.8, rings: 2 },
    { radius: 100, damage: 28, every: 2.8, rings: 3 },
];
/** Seconds a ring takes to its end, and from one to the next in a row. */
const SPREADS = 0.4;
const NEXT = 0.3;
/** How fast it pushes: in all, a monster goes a tenth of that. */
const PUSH = 340;

interface Ring {
    x: number;
    y: number;
    radius: number;
    damage: number;
    clock: number;
}
let rings: Ring[] = [];
let wait = 0;
/** How many are still to come in a row, and the seconds until the next of them. */
let left = 0;
let nextIn = 0;

export function resetBell(): void {
    rings = [];
    wait = 0;
    left = 0;
}

/** How far a ring is, some seconds after its start: fast at first. */
function ringAt({ radius }: Ring, clock: number): number {
    return radius * (1 - (1 - math.clamp(clock / SPREADS, 0, 1)) ** 2);
}

export function updateBell(dt: number): void {
    const level = levelOf('bell');
    if (level > 0) {
        const { radius, damage, every, rings: row } = LEVELS[level - 1];
        wait -= dt;
        if (wait <= 0) {
            wait = every / rateTimes();
            left = row;
            nextIn = 0;
        }
        nextIn -= dt;
        if (left > 0 && nextIn <= 0) {
            left--;
            nextIn = NEXT;
            play('bell');
            rings.push({
                x: keeper.x,
                y: keeper.y,
                radius: radius * reachTimes(),
                damage,
                clock: 0,
            });
        }
    }

    for (const ring of rings) {
        const from = ring.clock === 0 ? -1 : ringAt(ring, ring.clock);
        ring.clock += dt;
        forRing(ring.x, ring.y, from, ringAt(ring, ring.clock), (one, wayX, wayY) => {
            strike(one, hitFor(ring.damage), wayX * PUSH, wayY * PUSH);
        });
    }
    rings = rings.filter((ring) => ring.clock < SPREADS);
}

/** Draw the rings on the ground. */
export function drawBell(): void {
    for (const ring of rings) {
        const { x, y, clock } = ring;
        const outer = ringAt(ring, clock);
        if (outer < 4) continue;
        const age = clock / SPREADS;
        gfx.fillp(age < 0.6 ? 0xa5a5 : 0xa0a0);
        fillRing(x, y, outer, outer * (0.72 + age * 0.2), COL_STONE);
        if (age < 0.8) gfx.fillp(0);
        fillRing(x, y, outer, outer - 3 + age * 2, COL_PALE);
        if (age < 0.7) fillRing(x, y, outer, outer - 1, COL_CREAM);
        gfx.fillp(0);
    }
}
