// What stays from one day to the next: the settings, the best flight of each sector, the best patrols,
// the last flights and how well each key goes. All of it is kept as numbers with a space between them. A text that isn't
// only numbers is left out, and the game starts fresh.

import { layout } from './layout';

/** When the next key is shown: as long as it needs it, always, or never. */
export const HINTS = ['auto', 'always', 'never'] as const;

/** The place on the star map after the last sector. */
export const FLAGSHIP = layout.lessons.length;
/** The loudest that the music and the sounds can be set. */
export const VOLUME_MOST = 10;
/** The best patrols that are kept, and the most letters of a name. */
export const PATROLS_MOST = 5;
export const NAME_MOST = 10;

/** How one flight went. */
export interface Flight {
    sector: number;
    /** Words a minute. */
    speed: number;
    /** The part of the keys that were right, 0 to 1. */
    right: number;
    won: boolean;
}

/** The best that was done in a place of the star map: 0 stars if it was never cleared. */
export interface Best {
    stars: number;
    speed: number;
    right: number;
    points: number;
}

/** One of the best patrols. */
export interface Patrol {
    name: string;
    points: number;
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
    /** The place on the star map: a sector, or FLAGSHIP. */
    place: 0,
    /** Right keys a second. */
    pace: 1,
    hints: 0,
    music: 6,
    sound: 8,
    /** Whether nothing can hurt the ship, and whether hits shake the picture. */
    cruise: false,
    shake: true,
    /** The best of each place, and the best patrols from the top. */
    best: [] as Best[],
    patrols: [] as Patrol[],
    /** Who had a place among them last. */
    name: '',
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
    for (const [tested, place, pace, hints] of loadGroups('player', 4)) {
        saved.tested = tested > 0;
        saved.place = math.clamp(math.flr(place), 0, FLAGSHIP);
        saved.pace = math.clamp(pace, 0.3, 12);
        saved.hints = math.clamp(math.flr(hints), 0, HINTS.length - 1);
    }
    for (const [music, sound, cruise, shake] of loadGroups('settings', 4)) {
        saved.music = math.clamp(math.flr(music), 0, VOLUME_MOST);
        saved.sound = math.clamp(math.flr(sound), 0, VOLUME_MOST);
        saved.cruise = cruise > 0;
        saved.shake = shake > 0;
    }
    const best = loadGroups('best', 3);
    const points = loadGroups('points', 1);
    saved.best = [];
    for (let i = 0; i <= FLAGSHIP; i++) {
        const [stars, speed, right] = best[i] ?? [0, 0, 0];
        saved.best.push({
            stars: math.clamp(math.flr(stars), 0, 3),
            speed: math.clamp(speed, 0, SPEED_MOST),
            right: math.clamp(right, 0, 1),
            points: math.max(math.flr(points[i]?.[0] ?? 0), 0),
        });
    }
    if (!isOpen(saved.place)) saved.place = FLAGSHIP - 1;
    const names = (cart.load('names') ?? '').split(' ');
    saved.name = cleanName(names[0]);
    saved.patrols = loadGroups('patrols', 3)
        .slice(0, PATROLS_MOST)
        .map(([score, speed, right], i) => ({
            name: cleanName(names[i + 1] ?? ''),
            points: math.max(math.flr(score), 0),
            speed: math.clamp(speed, 0, SPEED_MOST),
            right: math.clamp(right, 0, 1),
        }));
    saved.flights = loadGroups('flights', 4)
        .map(([sector, speed, right, won]) => ({
            sector: math.clamp(math.flr(sector), 0, FLAGSHIP - 1),
            speed: math.clamp(speed, 0, SPEED_MOST),
            right: math.clamp(right, 0, 1),
            won: won > 0,
        }))
        .slice(-FLIGHTS_MOST);
}

/** Only the letters of a name, as they are kept with a space between them. */
export function cleanName(text: string): string {
    return text.replace(/[^\p{L}\d]/gu, '').slice(0, NAME_MOST);
}

/** Whether a place on the star map can be flown to: the flagship only once the last sector is clear. */
export function isOpen(place: number): boolean {
    return place < FLAGSHIP || saved.best[FLAGSHIP - 1].stars > 0;
}

export function savePlayer(): void {
    const { tested, place, pace, hints, music, sound, cruise, shake } = saved;
    saveGroups('player', [[tested ? 1 : 0, place, short(pace), hints]]);
    saveGroups('settings', [[music, sound, cruise ? 1 : 0, shake ? 1 : 0]]);
}

/** Forget all flights, for someone else to start. The settings stay. */
export function eraseFlights(): void {
    for (const best of saved.best) Object.assign(best, { stars: 0, speed: 0, right: 0, points: 0 });
    Object.assign(saved, { tested: false, place: 0, pace: 1, patrols: [], flights: [] });
    savePlayer();
    saveBest();
    savePatrols();
    saveFlights();
}

function saveBest(): void {
    saveGroups(
        'best',
        saved.best.map((one) => [one.stars, short(one.speed), short(one.right)]),
    );
    saveGroups(
        'points',
        saved.best.map((one) => [one.points]),
    );
}

function savePatrols(): void {
    saveGroups(
        'patrols',
        saved.patrols.map((one) => [one.points, short(one.speed), short(one.right)]),
    );
    cart.save('names', [saved.name, ...saved.patrols.map((one) => one.name)].join(' '));
}

function saveFlights(): void {
    const row = (one: Flight): number[] => [
        one.sector,
        short(one.speed),
        short(one.right),
        one.won ? 1 : 0,
    ];
    saveGroups('flights', saved.flights.map(row));
}

/** Put a patrol among the best. Gives its place there, from 0, or -1 if it is not one of them. */
export function addPatrol(patrol: Patrol): number {
    if (patrol.points <= 0) return -1;
    const at = saved.patrols.filter((one) => one.points >= patrol.points).length;
    if (at >= PATROLS_MOST) return -1;
    saved.patrols.splice(at, 0, patrol);
    saved.patrols = saved.patrols.slice(0, PATROLS_MOST);
    savePatrols();
    return at;
}

/** Write a name to one of the best patrols. */
export function namePatrol(at: number, name: string): void {
    saved.name = saved.patrols[at].name = cleanName(name);
    savePatrols();
}

function starsFor(right: number): number {
    if (right >= THREE_STARS) return 3;
    return right >= TWO_STARS ? 2 : 1;
}

/**
 * Put a flight in the log, and in the best of a place on the star map if it was one of those. Gives its
 * stars, and the best speed and points there before it.
 */
export function addFlight(
    flight: Flight,
    points: number,
    place?: number,
): { stars: number; before: number; pointsBefore: number } {
    saved.flights = [...saved.flights, flight].slice(-FLIGHTS_MOST);
    saveFlights();
    const stars = flight.won ? starsFor(flight.right) : 0;
    if (place === undefined) return { stars, before: 0, pointsBefore: 0 };
    const best = saved.best[place];
    const { speed: before, points: pointsBefore } = best;
    if (flight.won) {
        best.stars = math.max(best.stars, stars);
        best.speed = math.max(best.speed, flight.speed);
        best.right = math.max(best.right, flight.right);
        best.points = math.max(best.points, points);
    }
    saveBest();
    return { stars, before, pointsBefore };
}
