// The force that goes out from the keeper at a new level, and when they open a chest: a ring that throws the monsters back, in
// light from above. The fight goes on in it, slower and slower, until the cards come.

import { fillRing, SLANT, view } from './arena';
import { putOutBombs } from './bombs';
import { forRing, shove } from './crowd';
import { outlined, rise } from './effects';
import { drawKeeperOver, keeper } from './keeper';
import { text } from './lang';
import { largeLetters, plainLetters } from './letters';
import { run } from './run';
import {
    COL_CREAM,
    COL_CYAN,
    COL_EMBER,
    COL_FLAME,
    COL_ORANGE,
    COL_RUNE_LIT,
    COL_TEAL,
} from './sheet';
import { play } from './sound';

/** Seconds until the cards come, and from when on the fight gets slower. */
const LASTS = 0.85;
const SLOWS_AT = 0.5;
/** How far the ring goes, and in how many seconds. */
const REACH = 130;
const SPREADS = 0.32;
/** How fast it throws back who stands at the keeper, and who stands at its end: see `shove`. */
const PUSH_NEAR = 620;
const PUSH_FAR = 220;

/** The force, from where the keeper stood. `clock` is below 0 while there is none. */
const surge = { x: 0, y: 0, clock: -1, why: 'level' as keyof typeof LOOKS };
/** Its colours: the darkest, the middle one and the brightest. */
const LOOKS = {
    level: { cols: [COL_TEAL, COL_CYAN, COL_RUNE_LIT] },
    chest: { cols: [COL_ORANGE, COL_FLAME, COL_CREAM] },
};

/** Whether there is an upgrade to choose. */
function isDue(): boolean {
    return run.picks + run.gifts > 0;
}

export function resetSurge(): void {
    surge.clock = -1;
}

/** Whether the player has an upgrade to choose, and the force of the new level is over. */
export function isChoosing(): boolean {
    return isDue() && surge.clock >= LASTS;
}

/** How fast the fight goes, from 1 to nearly 0. */
export function surgeSpeed(): number {
    return 1 - math.clamp((surge.clock - SLOWS_AT) / (LASTS - SLOWS_AT), 0, 0.9);
}

/** How far the ring is some seconds after its start: fast at first. */
function ringAt(clock: number): number {
    return REACH * (1 - (1 - math.clamp(clock / SPREADS, 0, 1)) ** 2);
}

/** Start the force when there is a new level, and let it go on. Call it after `updateCrowd`. */
export function updateSurge(dt: number): void {
    keeper.safe = isDue();
    if (!isDue()) {
        surge.clock = -1;
        return;
    }
    if (surge.clock < 0) {
        surge.x = keeper.x;
        surge.y = keeper.y;
        surge.clock = 0;
        surge.why = run.picks > 0 ? 'level' : 'chest';
        rise(keeper.x, keeper.y, 20, surge.why);
        play(surge.why === 'level' ? 'level' : 'treasure');
    }

    const from = surge.clock === 0 ? -1 : ringAt(surge.clock);
    surge.clock += dt;
    const to = ringAt(surge.clock);
    if (to <= from) return;
    putOutBombs(surge.x, surge.y, to);
    forRing(surge.x, surge.y, from, to, (one, wayX, wayY, far) => {
        const push = math.lerp(PUSH_NEAR, PUSH_FAR, far / REACH);
        // A brute lets its arms down
        one.swing = -1;
        shove(one, wayX * push, wayY * push);
    });
}

/** Draw the ring on the ground. */
export function drawSurgeRing(): void {
    const { x, y, clock } = surge;
    if (clock < 0 || clock >= LASTS) return;
    const [dark, mid, bright] = LOOKS[surge.why].cols;

    const radius = ringAt(clock);
    // Once it is out there it fades
    const age = math.clamp((clock - SPREADS * 0.7) / (LASTS - SPREADS), 0, 1);
    if (radius > 4 && age < 0.9) {
        const wide = radius * 0.45 * (1 - age);
        gfx.fillp(age < 0.4 ? 0xa0a0 : 0x8020);
        fillRing(x, y, radius, radius - wide, dark);
        gfx.fillp(age < 0.2 ? 0xffff : age < 0.5 ? 0xa5a5 : 0xa0a0);
        fillRing(x, y, radius, radius - 2 - wide * 0.25, mid);
        if (age < 0.2) fillRing(x, y, radius, radius - 2, bright);
        gfx.fillp(0);
    }
}

/** Draw the light that falls on the keeper, over all that stands in the arena. */
export function drawSurge(): void {
    const { clock } = surge;
    if (clock < 0 || clock >= LASTS) return;
    const [dark, mid, bright] = LOOKS[surge.why].cols;

    // A column that is wide at once and gets thinner
    const part = clock / LASTS;
    const wide = 17 * math.min(1, clock / 0.05) * (1 - part) ** 0.8;
    for (const [share, dots, col] of [
        [1, 0xa0a0, dark],
        [0.7, 0xa5a5, mid],
        [0.4, 0xffff, mid],
        [0.2, 0xffff, bright],
    ]) {
        const half = wide * share;
        if (half < 0.5) continue;
        gfx.fillp(dots);
        gfx.rectfill(keeper.x - half, view.y, keeper.x + half, keeper.y - 2, col);
        // Its foot is round
        for (let row = -1; row < half / SLANT / 2; row++) {
            const less = half * Math.sqrt(1 - ((math.max(0, row) * SLANT * 2) / half) ** 2);
            gfx.rectfill(keeper.x - less, keeper.y + row, keeper.x + less, keeper.y + row, col);
        }
    }
    gfx.fillp(0);

    if (clock < 0.14) {
        gfx.pal(COL_EMBER, dark);
        gfx.pal(COL_ORANGE, mid);
        gfx.pal(COL_FLAME, bright);
    }
    drawKeeperOver();
    gfx.pal();
}

/** Say what happened, over the numbers and all the rest. */
export function drawSurgeText(): void {
    const { clock } = surge;
    if (clock < 0 || clock >= LASTS) return;

    const word = surge.why === 'level' ? text.levelUp : text.treasure;
    largeLetters();
    const left = math.flr(keeper.x - gfx.textWidth(word) / 2);
    const up = 8 * math.min(1, clock / 0.15);
    outlined(word, left, math.flr(keeper.y - 50 - up), COL_CREAM);
    plainLetters();
}
