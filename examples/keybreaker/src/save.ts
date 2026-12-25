// What stays from one day to the next: who plays, the best flight of each sector, the last flights and
// how well each key goes. All of it is kept as numbers with a space between them. A text that isn't
// only numbers is left out, and the game starts fresh.

import { layout } from './layout';

/** When the next key is shown: as long as it needs it, always, or never. */
export const HINTS = ['auto', 'always', 'never'] as const;

/** How one flight went. */
export interface Flight {
    sector: number;
    /** Words a minute. */
    speed: number;
    /** The part of the keys that were right, 0 to 1. */
    right: number;
    won: boolean;
}

/** The best that was done in a sector: 0 stars if it was never cleared. */
export interface Best {
    stars: number;
    speed: number;
    right: number;
}

/** This many flights are kept. */
const FLIGHTS_MOST = 40;
/** No one types faster, so a higher speed is a broken one. */
const SPEED_MOST = 300;
/** Stars are for right keys only, as speed comes from them: two and three from these on. */
const TWO_STARS = 0.93;
const THREE_STARS = 0.97;

export const saved = {
    /** Whether the typing test was done or skipped. */
    tested: false,
    sector: 0,
    /** Right keys a second. */
    pace: 1,
    hints: 0,
    best: [] as Best[],
    flights: [] as Flight[],
};

/** The numbers kept under a name, in groups of a size. */
export function loadGroups(name: string, size: number): number[][] {
    const numbers = (cart.load(name) ?? '').split(' ').filter(Boolean).map(Number);
    if (numbers.length % size !== 0 || !numbers.every(Number.isFinite)) return [];
    const groups: number[][] = [];
    for (let i = 0; i < numbers.length; i += size) groups.push(numbers.slice(i, i + size));
    return groups;
}

export function saveGroups(name: string, groups: number[][]): void {
    cart.save(name, groups.map((group) => group.join(' ')).join(' '));
}

/** A number with no more than three places behind the point, to keep the texts short. */
export function short(value: number): number {
    return math.round(value * 1000) / 1000;
}

export function loadAll(): void {
    const last = layout.lessons.length - 1;
    saved.best = layout.lessons.map(() => ({ stars: 0, speed: 0, right: 0 }));
    for (const [tested, sector, pace, hints] of loadGroups('player', 4)) {
        saved.tested = tested > 0;
        saved.sector = math.clamp(math.flr(sector), 0, last);
        saved.pace = math.clamp(pace, 0.3, 12);
        saved.hints = math.clamp(math.flr(hints), 0, HINTS.length - 1);
    }
    loadGroups('best', 3)
        .slice(0, last + 1)
        .forEach(([stars, speed, right], i) => {
            saved.best[i] = {
                stars: math.clamp(math.flr(stars), 0, 3),
                speed: math.clamp(speed, 0, SPEED_MOST),
                right: math.clamp(right, 0, 1),
            };
        });
    saved.flights = loadGroups('flights', 4)
        .map(([sector, speed, right, won]) => ({
            sector: math.clamp(math.flr(sector), 0, last),
            speed: math.clamp(speed, 0, SPEED_MOST),
            right: math.clamp(right, 0, 1),
            won: won > 0,
        }))
        .slice(-FLIGHTS_MOST);
}

export function savePlayer(): void {
    const { tested, sector, pace, hints } = saved;
    saveGroups('player', [[tested ? 1 : 0, sector, short(pace), hints]]);
}

function starsFor(right: number): number {
    if (right >= THREE_STARS) return 3;
    return right >= TWO_STARS ? 2 : 1;
}

/** Put a flight in the log. Gives its stars, and the best speed in the sector before it. */
export function addFlight(flight: Flight): { stars: number; before: number } {
    const best = saved.best[flight.sector];
    const before = best.speed;
    const stars = flight.won ? starsFor(flight.right) : 0;
    if (flight.won) {
        best.stars = math.max(best.stars, stars);
        best.speed = math.max(best.speed, flight.speed);
        best.right = math.max(best.right, flight.right);
    }
    saved.flights = [...saved.flights, flight].slice(-FLIGHTS_MOST);
    const row = (one: Flight): number[] => [
        one.sector,
        short(one.speed),
        short(one.right),
        one.won ? 1 : 0,
    ];
    saveGroups('flights', saved.flights.map(row));
    saveGroups(
        'best',
        saved.best.map((one) => [one.stars, short(one.speed), short(one.right)]),
    );
    return { stars, before };
}
