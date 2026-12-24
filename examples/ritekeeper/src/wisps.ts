// Wisps: lights that circle the keeper and burn what they touch.

import { forNear, strike } from './crowd';
import { fillEllipse, SLANT } from './arena';
import { keeper } from './keeper';
import { run } from './run';
import { COL_FLAME, COL_MOSS, loopFrame, WISP } from './sheet';
import { hitFor, isGolden, levelOf, rateTimes, reachTimes } from './upgrades';

/** At each level: how many, their damage, how far from the keeper, and turns a second. */
const LEVELS = [
    { count: 2, damage: 6, radius: 34, turns: 0.45 },
    { count: 3, damage: 6, radius: 34, turns: 0.45 },
    { count: 3, damage: 10, radius: 34, turns: 0.45 },
    { count: 3, damage: 10, radius: 44, turns: 0.6 },
    { count: 5, damage: 10, radius: 44, turns: 0.6 },
    { count: 9, damage: 20, radius: 50, turns: 0.75 },
];
/** Half the width of a wisp, and how high over the ground it floats. */
const SIZE = 5;
const HIGH = 6;
/** Seconds until a wisp can burn the same monster again. */
const AGAIN = 0.5;
const PUSH = 45;

let turn = 0;

export function resetWisps(): void {
    turn = 0;
}

/** Where each wisp is over the ground. */
function places(): { x: number; y: number }[] {
    const level = levelOf('wisps');
    if (level === 0) return [];
    const { count, radius } = LEVELS[level - 1];
    const far = radius * reachTimes();
    return Array.from({ length: count }, (_, i) => {
        const at = (turn + i / count) * 2 * Math.PI;
        return { x: keeper.x + Math.cos(at) * far, y: keeper.y + (Math.sin(at) * far) / SLANT };
    });
}

export function updateWisps(dt: number): void {
    const level = levelOf('wisps');
    if (level === 0) return;
    const { damage, turns } = LEVELS[level - 1];
    turn = (turn + turns * rateTimes() * dt) % 1;
    for (const { x, y } of places()) {
        forNear(x, y, SIZE, (one) => {
            if (run.time < one.wispAfter) return;
            one.wispAfter = run.time + AGAIN / rateTimes();
            const push = PUSH / math.max(one.far, 1);
            strike(one, hitFor(damage), (one.x - keeper.x) * push, (one.y - keeper.y) * push);
        });
    }
}

/** Their light on the ground. */
export function drawWispLight(): void {
    const col = isGolden('wisps') ? COL_FLAME : COL_MOSS;
    gfx.fillp(0xa5a5);
    for (const { x, y } of places()) fillEllipse(x, y, 8, 4, col);
    gfx.fillp(0);
}

/** Queue the wisps between `gfx.dlBegin` and `gfx.dlEnd`, sorted by the ground below them. */
export function drawWisps(): void {
    for (const { x, y } of places()) {
        const foot = math.flr(y);
        gfx.dlSpr(foot, loopFrame(WISP, run.time + x), math.flr(x) - 8, foot - HIGH - 10);
    }
}
