// Embers: sparks that fly at the nearest monsters.

import { forNear, nearest, strike, type Monster } from './crowd';
import { keeper } from './keeper';
import { COL_CREAM, COL_EMBER, COL_FLAME, COL_ORANGE } from './sheet';
import { hitFor, levelOf, rateTimes, reachTimes } from './upgrades';
import { play } from './sound';

/** At each level: how many sparks, their damage, and how many monsters each flies through. */
const LEVELS = [
    { sparks: 1, damage: 10, through: 0 },
    { sparks: 2, damage: 10, through: 0 },
    { sparks: 2, damage: 16, through: 0 },
    { sparks: 2, damage: 16, through: 1 },
    { sparks: 4, damage: 16, through: 1 },
    { sparks: 8, damage: 20, through: 3 },
];
const EVERY = 0.9;
/** Pixels a second, seconds a spark flies, and half its width. */
const SPEED = 170;
const FLIES = 0.9;
const RADIUS = 3;
const PUSH = 50;
/** How high over the ground they fly. */
const HIGH = 8;

interface Spark {
    /** The place on the ground below it. */
    x: number;
    y: number;
    /** Its way, 1 long. */
    dx: number;
    dy: number;
    clock: number;
    damage: number;
    /** How many monsters it can still hit, and those it has. */
    hits: number;
    hit: Monster[];
}
let sparks: Spark[] = [];
let wait = 0;

export function resetEmbers(): void {
    sparks = [];
    wait = 0;
}

export function updateEmbers(dt: number): void {
    const level = levelOf('embers');
    if (level > 0) {
        wait -= dt;
        if (wait <= 0 && fire(LEVELS[level - 1])) wait = EVERY / rateTimes();
    }
    for (const spark of sparks) fly(spark, dt);
    sparks = sparks.filter((spark) => spark.hits > 0 && spark.clock < FLIES * reachTimes());
}

/** Send sparks at as many monsters, and return whether there was any. */
function fire({ sparks: count, damage, through }: (typeof LEVELS)[number]): boolean {
    const targets = nearest(count);
    if (targets.length === 0) return false;
    play('ember');
    for (let i = 0; i < count; i++) {
        const target = targets[i % targets.length];
        const way = Math.atan2(target.y - keeper.y, target.x - keeper.x);
        // With fewer monsters than sparks, the others fly a little beside the first ones
        const turn = way + math.flr(i / targets.length) * 0.25;
        sparks.push({
            x: keeper.x,
            y: keeper.y,
            dx: Math.cos(turn),
            dy: Math.sin(turn),
            clock: 0,
            damage: hitFor(damage),
            hits: through + 1,
            hit: [],
        });
    }
    return true;
}

function fly(spark: Spark, dt: number): void {
    spark.clock += dt;
    spark.x += spark.dx * SPEED * dt;
    spark.y += spark.dy * SPEED * dt;
    forNear(spark.x, spark.y, RADIUS * reachTimes(), (one) => {
        if (spark.hits === 0 || spark.hit.includes(one)) return;
        spark.hits--;
        spark.hit.push(one);
        strike(one, spark.damage, spark.dx * PUSH, spark.dy * PUSH);
    });
}

/** The tail of a spark from its end to its head: how far behind it each part is, and its colour. */
const TAIL = [
    [9, COL_EMBER],
    [6, COL_ORANGE],
    [3, COL_FLAME],
];

export function drawEmbers(): void {
    for (const { x, y, dx, dy, clock } of sparks) {
        const high = y - HIGH;
        // Its tail grows as it leaves the lantern
        const grown = math.min(1, clock * 12);
        for (const [far, col] of TAIL) {
            const back = far * grown;
            gfx.line(x - dx * back, high - dy * back, x, high, col);
        }
        gfx.rectfill(x - 1, high - 1, x + 1, high + 1, COL_FLAME);
        gfx.pset(x, high, COL_CREAM);
    }
}
