// Thorns: spikes that break out of the ground in a line, at the nearest monster.

import { pushOut } from './arena';
import { forNear, nearest, strike, type Monster } from './crowd';
import { keeper } from './keeper';
import { lastFrame, THORN } from './sheet';
import { hitFor, levelOf, rateTimes, reachTimes } from './upgrades';
import { play } from './sound';

/**
 * At each level: how many spikes in a line, their damage, and the lines, in degrees from the way to the
 * monster. */
const LEVELS = [
    { long: 9, damage: 14, lines: [0] },
    { long: 13, damage: 14, lines: [0] },
    { long: 13, damage: 24, lines: [0] },
    { long: 13, damage: 24, lines: [0, 180] },
    { long: 13, damage: 24, lines: [-22, 0, 22, 180] },
    { long: 15, damage: 34, lines: [0, 45, 90, 135, 180, 225, 270, 315] },
];
const EVERY = 2.2;
/** Pixels from one spike to the next, seconds from one to the next, and half the width of what each hits. */
const STEP = 9;
const NEXT = 0.025;
const REACH = 10;
const PUSH = 110;
/** Seconds a spike stands, with coming out and going back. */
const STANDS = 0.5;

interface Thorn {
    x: number;
    y: number;
    /** The way of its line, 1 long. */
    dx: number;
    dy: number;
    /** Seconds since it broke out: below 0 it is still to come. */
    clock: number;
    damage: number;
    /** What its line has hit: each monster once. */
    hit: Set<Monster>;
}
let thorns: Thorn[] = [];
let wait = 0;

export function resetThorns(): void {
    thorns = [];
    wait = 0;
}

export function updateThorns(dt: number): void {
    const level = levelOf('thorns');
    if (level > 0) {
        wait -= dt;
        if (wait <= 0 && attack(LEVELS[level - 1])) wait = EVERY / rateTimes();
    }

    for (const thorn of thorns) {
        const hidden = thorn.clock < 0;
        thorn.clock += dt;
        if (hidden && thorn.clock >= 0) breakOut(thorn);
    }
    thorns = thorns.filter((thorn) => thorn.clock < STANDS);
}

/** Let the lines come at the nearest monster, and return whether one is near enough. */
function attack({ long, damage, lines }: (typeof LEVELS)[number]): boolean {
    const count = math.flr(long * reachTimes());
    const target = nearest(1)[0];
    if (!target || target.far > count * STEP) return false;
    play('thorns');
    const way = Math.atan2(target.y - keeper.y, target.x - keeper.x);
    for (const turn of lines) grow(way + (turn / 180) * Math.PI, count, hitFor(damage));
    return true;
}

/** Let a line of spikes come out of the ground, from the keeper outwards. */
function grow(way: number, long: number, damage: number): void {
    const dx = Math.cos(way);
    const dy = Math.sin(way);
    const hit = new Set<Monster>();
    for (let i = 1; i <= long; i++) {
        // Not quite in line, as nothing that grows is
        const x = keeper.x + dx * (i * STEP + 6) + math.rndRange(-2, 2);
        const y = keeper.y + dy * (i * STEP + 6) + math.rndRange(-1, 1);
        // None comes out of a stone, and those behind it still do
        if (pushOut({ x, y }, 0)) continue;
        thorns.push({ x, y, dx, dy, clock: -i * NEXT, damage, hit });
    }
}

function breakOut({ x, y, dx, dy, damage, hit }: Thorn): void {
    forNear(x, y, REACH * reachTimes(), (one) => {
        if (hit.has(one)) return;
        hit.add(one);
        strike(one, damage, dx * PUSH, dy * PUSH);
    });
}

/** Queue the spikes between `gfx.dlBegin` and `gfx.dlEnd`, sorted by where they stand. */
export function drawThorns(): void {
    for (const { x, y, clock } of thorns) {
        if (clock < 0) continue;
        // They go back the way they came
        const sprite = lastFrame(THORN, math.min(clock, STANDS - clock));
        const foot = math.flr(y);
        gfx.dlSpr(foot, sprite, math.flr(x) - 8, foot - 14, 1, 1, math.flr(x) % 2 === 0);
    }
}
