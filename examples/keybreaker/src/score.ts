// The final score: the best points of every place on the star map together. The rank is for right keys
// only, as the stars are.

import { FLAGSHIP, saved } from './save';

/** The ranks, each with the part of right keys that it takes. */
const RANKS: readonly [string, number][] = [
    ['Commander', 0.98],
    ['Captain', 0.96],
    ['Lieutenant', 0.93],
    ['Pilot', 0.88],
    ['Cadet', 0],
];
/** The most stars there are. */
export const STARS_MOST = (FLAGSHIP + 1) * 3;

export function rankFor(right: number): string {
    return (RANKS.find(([, from]) => right >= from) ?? RANKS[RANKS.length - 1])[0];
}

/** The rank after this one, with the part of right keys it takes, or nothing at the top. */
export function rankAfter(right: number): [string, number] | undefined {
    return [...RANKS].reverse().find(([, from]) => from > right);
}

/** All places together: the points, the stars, how many were cleared, and speed and right keys there. */
export function campaign(): {
    points: number;
    stars: number;
    cleared: number;
    speed: number;
    right: number;
} {
    const cleared = saved.best.filter((best) => best.stars > 0);
    const sum = (values: number[]): number => values.reduce((all, value) => all + value, 0);
    const count = math.max(cleared.length, 1);
    return {
        points: sum(cleared.map((best) => best.points)),
        stars: sum(cleared.map((best) => best.stars)),
        cleared: cleared.length,
        speed: sum(cleared.map((best) => best.speed)) / count,
        right: sum(cleared.map((best) => best.right)) / count,
    };
}

/** A number with a comma between the thousands. */
export function grouped(value: number): string {
    return `${math.round(value)}`.replace(/\B(?=(\d{3})+$)/g, ',');
}
