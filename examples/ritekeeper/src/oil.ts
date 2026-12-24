// Oil: flasks that the keeper throws among the monsters. Each leaves a pool that burns for a while.

import { fillEllipse, SLANT } from './arena';
import { anyBetween, forNear, strike } from './crowd';
import { keeper } from './keeper';
import { COL_EMBER, COL_ORANGE, FLAME, FLASK, loopFrame, SHADOW } from './sheet';
import { hitFor, levelOf, rateTimes, reachTimes } from './upgrades';
import { play } from './sound';

/** At each level: how many flasks, half the width of a pool, its damage, and seconds it burns. */
const LEVELS = [
    { flasks: 1, radius: 22, damage: 5, burns: 3 },
    { flasks: 1, radius: 30, damage: 5, burns: 3 },
    { flasks: 1, radius: 30, damage: 9, burns: 3 },
    { flasks: 2, radius: 30, damage: 9, burns: 3 },
    { flasks: 2, radius: 30, damage: 9, burns: 5.5 },
    { flasks: 3, radius: 42, damage: 14, burns: 5.5 },
];
const EVERY = 3.4;
/** A flask goes to any monster that is so far away, so the pool burns those who are still to come. */
const FROM = 35;
const TO = 130;
/** Seconds a flask flies, how high, and how high it is thrown from. */
const FLIES = 0.55;
const HIGH = 26;
const HAND = 12;
/** Seconds from one burn to the next of what stands in a pool. */
const AGAIN = 0.4;

interface Pool {
    fromX: number;
    fromY: number;
    x: number;
    y: number;
    radius: number;
    damage: number;
    /** Seconds it burns, and since it was thrown. */
    burns: number;
    clock: number;
    /** Seconds until it burns what stands in it. */
    wait: number;
}
let pools: Pool[] = [];
let wait = 0;

export function resetOil(): void {
    pools = [];
    wait = 0;
}

export function updateOil(dt: number): void {
    const level = levelOf('oil');
    if (level > 0) {
        wait -= dt;
        if (wait <= 0 && throwFlasks(LEVELS[level - 1])) wait = EVERY / rateTimes();
    }

    for (const pool of pools) {
        const flew = pool.clock < FLIES;
        pool.clock += dt;
        if (pool.clock < FLIES) continue;
        if (flew) play('fire');
        pool.wait -= dt;
        if (pool.wait > 0) continue;
        pool.wait += AGAIN;
        // The fire doesn't push
        forNear(pool.x, pool.y, pool.radius, (one) => {
            strike(one, hitFor(pool.damage));
        });
    }
    pools = pools.filter((pool) => pool.clock < FLIES + pool.burns);
}

/** Throw flasks among the monsters, and return whether there was any to throw at. */
function throwFlasks({ flasks, radius, damage, burns }: (typeof LEVELS)[number]): boolean {
    for (let i = 0; i < flasks; i++) {
        const target = anyBetween(FROM, TO);
        if (!target) return i > 0;
        pools.push({
            fromX: keeper.x,
            fromY: keeper.y,
            x: target.x,
            y: target.y,
            radius: radius * reachTimes(),
            damage,
            burns,
            clock: 0,
            wait: 0,
        });
    }
    return true;
}

/** How large a pool is now, as a share: it spreads at once and dies down at its end. */
function sizeOf({ clock, burns }: Pool): number {
    const age = clock - FLIES;
    return math.clamp(math.min(age / 0.12, (burns - age) / 0.4), 0, 1);
}

/** Draw the pools on the ground. */
export function drawPools(): void {
    for (const pool of pools) {
        const wide = pool.radius * sizeOf(pool);
        if (pool.clock < FLIES || wide < 3) continue;
        const { x, y } = pool;
        gfx.fillp(0xa5a5);
        fillEllipse(x, y, wide, wide / SLANT, COL_EMBER);
        gfx.fillp(0);
        fillEllipse(x, y, wide * 0.82, (wide * 0.82) / SLANT, COL_EMBER);
        gfx.fillp(0xa0a0);
        fillEllipse(x, y, wide * 0.7, (wide * 0.7) / SLANT, COL_ORANGE);
        gfx.fillp(0);
    }
}

/** Where the flames of a pool stand: how far from its middle, as a share of its radius. */
const FLAMES = [
    [-0.62, -0.1],
    [-0.28, -0.55],
    [0.3, -0.45],
    [0.66, 0.05],
    [0.02, 0.05],
    [-0.36, 0.5],
    [0.34, 0.55],
];

/** Queue the flames between `gfx.dlBegin` and `gfx.dlEnd`, sorted by where they stand. */
export function drawFlames(): void {
    for (const pool of pools) {
        const wide = pool.radius * sizeOf(pool);
        if (pool.clock < FLIES || wide < 6) continue;
        FLAMES.forEach(([fx, fy], i) => {
            const foot = math.flr(pool.y + (fy * wide) / SLANT);
            const left = math.flr(pool.x + fx * wide) - 8;
            // Not all in step
            const sprite = loopFrame(FLAME, pool.clock + i * 0.17);
            gfx.dlSpr(foot, sprite, left, foot - 14, 1, 1, i % 2 === 0);
        });
    }
}

/** Draw the flasks in the air, over all that stands on the ground. */
export function drawFlasks(): void {
    for (const { fromX, fromY, x, y, clock } of pools) {
        if (clock >= FLIES) continue;
        const part = clock / FLIES;
        const left = math.flr(fromX + (x - fromX) * part) - 8;
        const ground = math.flr(fromY + (y - fromY) * part) - 8;
        const high = HAND * (1 - part) + HIGH * 4 * part * (1 - part);
        gfx.spr(SHADOW, left, ground);
        gfx.spr(loopFrame(FLASK, clock), left, math.flr(ground - high));
    }
}
