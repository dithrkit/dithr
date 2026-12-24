// What the dead leave: orbs, which make the keeper's next level, now and then a heart, and the chests
// of the elders. Orbs and hearts lie where they fell until the keeper comes near, and then fly to them.
// To a chest the keeper has to go.

import { view, walkBy } from './arena';
import { heal, keeper } from './keeper';
import { run, takeOrbs } from './run';
import { CHEST, HEART, ORB, ORB_BIG } from './sheet';
import { pullTimes } from './upgrades';
import { play, playOrb } from './sound';

/** How near the keeper pulls things in, before the lodestone, and how near they are taken. */
const PULL = 36;
const TAKE = 7;
/** Seconds something lies before it can be pulled, so that one sees what fell. */
const REST = 0.2;
/** With this many, two that lie far away become one before a new one falls. */
const MOST = 300;
/** From this worth on an orb is a large one. */
const BIG = 3;
const HEART_CHANCE = 0.01;
const HEART_HEALS = 20;
/** How near the keeper opens a chest. */
const OPENS = 14;
/** Seconds a chest lies there before it can be opened, so that it is seen. */
const SHUT = 0.7;

interface Drop {
    x: number;
    y: number;
    /** What it is worth in orbs, or 0 for a heart. */
    worth: number;
    clock: number;
    /** How fast it flies to the keeper, or 0 while it lies. */
    speed: number;
}
let drops: Drop[] = [];

/** The chests that no one has opened. */
let chests: { x: number; y: number; clock: number }[] = [];

export function resetDrops(): void {
    drops = [];
    chests = [];
}

/** Leave what a monster was worth where it died. */
export function leaveDrop(x: number, y: number, worth: number): void {
    if (math.rnd() < HEART_CHANCE) addDrop(x, y, 0);
    if (drops.length >= MOST) joinFar();
    addDrop(x, y, worth);
}

/** Make room where nobody looks: the orb furthest from the keeper goes into the one nearest to it. */
function joinFar(): void {
    const far = furthest(keeper, 1);
    if (far < 0) return;
    const { x, y, worth } = drops[far];
    drops[far] = drops[drops.length - 1];
    drops.pop();
    const near = furthest({ x, y }, -1);
    if (near >= 0) drops[near].worth += worth;
}

/** The number of the lying orb that is furthest from a place, or with -1 the nearest. -1 for none. */
function furthest(from: { x: number; y: number }, sign: 1 | -1): number {
    let found = -1;
    let most = -Infinity;
    drops.forEach(({ x, y, worth, speed }, i) => {
        // A heart stays one, and one that flies is as good as taken
        if (worth === 0 || speed > 0) return;
        const far = sign * ((x - from.x) ** 2 + (y - from.y) ** 2);
        if (far <= most) return;
        most = far;
        found = i;
    });
    return found;
}

export function leaveChest(x: number, y: number): void {
    const chest = { x, y, clock: 0 };
    walkBy(chest, 0, 0, 8);
    chests.push(chest);
}

function addDrop(x: number, y: number, worth: number): void {
    const drop = { x: x + math.rndRange(-3, 3), y, worth, clock: 0, speed: 0 };
    // What dies in the forest leaves it where the keeper can get it
    walkBy(drop, 0, 0, 4);
    drops.push(drop);
}

export function updateDrops(dt: number): void {
    chests = chests.filter((chest) => {
        chest.clock += dt;
        const near = math.abs(keeper.x - chest.x) < OPENS && math.abs(keeper.y - chest.y) < OPENS;
        if (!near || chest.clock < SHUT) return true;
        run.gifts++;
        return false;
    });

    const pull = PULL * pullTimes();
    for (let i = drops.length - 1; i >= 0; i--) {
        const drop = drops[i];
        drop.clock += dt;
        const dx = keeper.x - drop.x;
        const dy = keeper.y - 6 - drop.y;
        const far = Math.sqrt(dx * dx + dy * dy);
        if (drop.speed === 0) {
            if (far < pull && drop.clock > REST) drop.speed = 60;
            continue;
        }

        // It gets faster all the time, so nobody can run away from it
        drop.speed += 400 * dt;
        const step = drop.speed * dt;
        if (far > TAKE && far > step) {
            drop.x += (dx / far) * step;
            drop.y += (dy / far) * step;
            continue;
        }
        if (drop.worth > 0) {
            takeOrbs(drop.worth);
            playOrb();
        } else {
            heal(HEART_HEALS);
            play('heart');
        }
        drops[i] = drops[drops.length - 1];
        drops.pop();
    }
}

export function drawDrops(): void {
    for (const { x, y } of chests) gfx.spr(CHEST, math.flr(x) - 8, math.flr(y) - 13);
    for (const { x, y, worth, clock } of drops) {
        const left = math.flr(x) - 8;
        const top = math.flr(y) - 10;
        if (left < view.x - 16 || top < view.y - 16) continue;
        if (left > view.x + view.w || top > view.y + view.h) continue;
        const up = Math.sin(clock * 7) > 0 ? 1 : 0;
        gfx.spr(worth === 0 ? HEART : worth < BIG ? ORB : ORB_BIG, left, top - up);
    }
}

/**
 * Show at the edge of the picture where a chest is that lies outside it. Call it with the camera at
 * 0, 0. `clock` goes round with time.
 */
export function drawChestMarks(clock: number): void {
    for (const chest of chests) {
        const x = chest.x - view.x;
        const y = chest.y - view.y;
        if (x > -4 && y > 0 && x < view.w + 4 && y < view.h + 8) continue;
        if (math.flr(clock * 3) % 3 === 0) continue;
        const left = math.clamp(math.flr(x) - 8, 4, view.w - 20);
        // Not over the bar at the top
        const top = math.clamp(math.flr(y) - 13, 38, view.h - 20);
        gfx.spr(CHEST, left, top);
    }
}
