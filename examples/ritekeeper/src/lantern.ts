// The keeper's first weapon: the lantern swings by itself, on the side the keeper faces, and then
// back behind them. The way back reaches less far, but it helps whoever runs away.

import { SLANT } from './arena';
import { forNear, strike } from './crowd';
import { keeper } from './keeper';
import { COL_CREAM, COL_EMBER, COL_FLAME, COL_ORANGE } from './sheet';
import { hitFor, isGolden, levelOf, rateTimes, reachTimes } from './upgrades';
import { play } from './sound';

/** What the swing does at each level: seconds to the next, half its width, and its damage. */
const LEVELS = [
    { every: 1, front: 43, back: 32, damage: 10 },
    { every: 1, front: 52, back: 38, damage: 10 },
    { every: 1, front: 52, back: 38, damage: 16 },
    { every: 1, front: 52, back: 52, damage: 16 },
    { every: 0.75, front: 52, back: 52, damage: 22 },
    // Golden: each sweep goes all round
    { every: 0.75, front: 62, back: 62, damage: 34 },
];
/** How long a sweep is seen, when in it the hit comes, and when the one behind the keeper starts. */
const SEEN = 0.35;
const HIT_AT = 0.1;
const BACK_AT = 0.16;
/** How far a sweep still reaches on its other side. */
const BEHIND = 14;
const PUSH = 90;

/** One way of the swing. */
interface Sweep {
    /** Seconds after the swing began. */
    start: number;
    /** 1 to the side the keeper faces, -1 behind them. */
    side: number;
    /** Half its width. */
    radius: number;
}

/** The sweeps of a swing, as wide as they are now. */
function sweeps(): Sweep[] {
    const { front, back } = LEVELS[levelOf('lantern') - 1];
    return [
        { start: 0, side: 1, radius: front * reachTimes() },
        { start: BACK_AT, side: -1, radius: back * reachTimes() },
    ];
}

/** The swing. `hits` is how many of its sweeps have hit. */
const swing = { clock: 0, left: false, hits: 0 };

export function resetLantern(): void {
    // The first swing comes soon
    swing.clock = LEVELS[0].every / 2;
    swing.hits = 2;
}

export function updateLantern(dt: number): void {
    const every = LEVELS[levelOf('lantern') - 1].every / rateTimes();
    swing.clock += dt;
    if (swing.clock >= every) {
        swing.clock -= every;
        swing.left = keeper.left;
        swing.hits = 0;
        play('lantern');
    }
    const next = sweeps()[swing.hits];
    if (next && swing.clock >= next.start + HIT_AT) {
        swing.hits++;
        hitAll(next);
    }
}

function hitAll(sweep: Sweep): void {
    const side = swing.left ? -sweep.side : sweep.side;
    const { damage } = LEVELS[levelOf('lantern') - 1];
    forNear(keeper.x, keeper.y, sweep.radius, (one) => {
        const dx = one.x - keeper.x;
        const dy = one.y - keeper.y;
        if (dx * side < -BEHIND && !isGolden('lantern')) return;
        const push = PUSH / math.max(one.far, 1);
        strike(one, hitFor(damage), dx * push, dy * push);
    });
}

/** The colours of the swing from its tail to its edge, and how hot it is where each begins. */
const HEAT: [col: number, from: number][] = [
    [COL_EMBER, -Infinity],
    [COL_ORANGE, 0.2],
    [COL_FLAME, 0.45],
    [COL_CREAM, 0.72],
];
/** The same when it is golden. */
const GOLDEN_HEAT: typeof HEAT = [
    [COL_ORANGE, -Infinity],
    [COL_FLAME, 0.1],
    [COL_CREAM, 0.4],
];
/** Degrees a sweep turns, and into how many pieces it is cut to draw it. */
const TURN = 250;
const PIECES = 16;
/** How thick it is at its head, as a share of its radius. */
const THICK = 0.3;

export function drawLantern(): void {
    for (const sweep of sweeps()) {
        const clock = swing.clock - sweep.start;
        if (clock >= 0 && clock < SEEN) drawSweep(sweep, clock);
    }
}

/** Draw a sweep: a crescent, thin and cool at its tail, thick and hot at its head. */
function drawSweep({ side: way, radius }: Sweep, clock: number): void {
    // It turns to its end in the first part, and then its tail comes after it and it cools
    const age = clock * 20;
    const late = math.max(0, age - 3);
    const head = -TURN / 2 + TURN * math.min(1, (age + 1) / 4);
    const tail = late > 0 ? -TURN / 2 + late * 62 : math.max(-TURN / 2, head - 190);
    if (tail >= head) return;

    const fade = 1 - late * 0.22;
    const midX = math.flr(keeper.x);
    const midY = math.flr(keeper.y) - 7;
    const side = swing.left ? -way : way;
    for (const [col, from] of isGolden('lantern') ? GOLDEN_HEAT : HEAT) {
        let before: number[] | undefined;
        for (let i = 0; i <= PIECES; i++) {
            const part = i / PIECES;
            // How far in from the edge this colour goes, as a share of the crescent there
            const depth = math.clamp((part * 1.1 - late * 0.13 - from) / 0.55, 0, 1);
            const inner = radius - radius * THICK * Math.pow(part, 0.8) * fade * depth;
            const turn = ((tail + (head - tail) * part) * Math.PI) / 180;
            const x = Math.cos(turn) * side;
            const y = Math.sin(turn) / SLANT;
            const now = [
                midX + x * radius,
                midY + y * radius,
                midX + x * inner,
                midY + y * inner,
            ].map(math.flr);
            if (before && depth > 0) {
                gfx.trifill(before[0], before[1], now[0], now[1], now[2], now[3], col);
                gfx.trifill(before[0], before[1], before[2], before[3], now[2], now[3], col);
            }
            before = now;
        }
    }
}
