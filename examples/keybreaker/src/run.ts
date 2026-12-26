// One flight: how long it is, what the ship has left, and how the player types.

import { keyOf, knownKeys, layout } from './layout';
import { learn } from './skill';

/**
 * What is flown: a sector with its waves and a mothership, a patrol of three minutes for points, or
 * the flagship, which is the last fight of all.
 */
export type Mode = 'sector' | 'patrol' | 'flagship';

export const SHIELD_MOST = 12;
/** The hyperdrive is full with this many pieces, and so many right keys in a row make one. */
export const DRIVE_MOST = 12;
const DRIVE_KEYS = 6;
/** This many right keys in a row give a piece of the shield back. */
const STREAK_HEALS = 20;
/** Points for each letter of a word that is typed to its end. */
const LETTER_POINTS = 10;
/** So many right keys in a row make them count once more, up to this many times. */
const TIMES_KEYS = 10;
const TIMES_MOST = 4;
/** Points at the end for each word a minute. */
const SPEED_POINTS = 10;
/** Seconds that the enemies hold back after a hit. */
const RELIEF_TIME = 4;
/** A pause between two keys counts as typing up to this many seconds. */
const LONGEST_GAP = 4;

/** How one key went. */
interface KeyRecord {
    right: number;
    wrong: number;
    /** Seconds before it, for all the times it was right. */
    time: number;
}

export const run = {
    mode: 'sector' as Mode,
    /** Cruise mode: nothing can hurt the ship, and there are no points. */
    calm: false,
    points: 0,
    /** The sector, from 0, and the keys that are known in it. */
    sector: 0,
    keys: '',
    time: 0,
    shield: SHIELD_MOST,
    drive: 0,
    /** How well it goes, 0 to 1. The enemies hurry more the higher it is. */
    heat: 0,
    /** Seconds that the enemies still hold back after a hit. */
    relief: 0,
    streak: 0,
    bestStreak: 0,
    right: 0,
    wrong: 0,
    /** Seconds spent typing. */
    typing: 0,
    broken: 0,
    /** Right keys a second, as it was lately. The enemies come at this speed. */
    pace: 1,
    /** Seconds since the last right key, while there was something to type. */
    gap: 0,
    /** Whether the last key was wrong. */
    missed: false,
    records: new Map<string, KeyRecord>(),
};

export function resetRun(sector: number, mode: Mode, calm: boolean): void {
    Object.assign(run, { mode, calm, points: 0 });
    // The pace stays, as it is the same player
    Object.assign(run, { sector, keys: knownKeys(sector), time: 0, shield: SHIELD_MOST });
    Object.assign(run, { drive: 0, heat: 0, relief: 0, gap: 0, missed: false });
    Object.assign(run, { streak: 0, bestStreak: 0, right: 0, wrong: 0, typing: 0, broken: 0 });
    run.records = new Map();
}

/** Count the time for the next key, if there is something to type. */
export function updateRun(dt: number, busy: boolean): void {
    run.time += dt;
    run.relief = math.max(run.relief - dt, 0);
    if (busy) run.gap += dt;
}

function recordOf(char: string): KeyRecord {
    const { key } = keyOf(char);
    let record = run.records.get(key);
    if (!record) {
        record = { right: 0, wrong: 0, time: 0 };
        run.records.set(key, record);
    }
    return record;
}

/** Count a right key. The first one of a word takes the time to find that word too. */
export function countRight(char: string, isFirst: boolean): void {
    const took = math.min(run.gap, LONGEST_GAP);
    run.gap = 0;
    run.missed = false;
    learn(keyOf(char).key, true, isFirst ? undefined : took);
    const record = recordOf(char);
    record.right++;
    record.time += took;
    run.typing += took;
    run.right++;
    run.streak++;
    run.bestStreak = math.max(run.bestStreak, run.streak);
    run.heat = math.min(run.heat + 0.008, 1);
    if (run.streak % DRIVE_KEYS === 0) run.drive = math.min(run.drive + 1, DRIVE_MOST);
    if (run.streak % STREAK_HEALS === 0) run.shield = math.min(run.shield + 1, SHIELD_MOST);
    // The first keys tell most about a new player
    const weight = run.right < 15 ? 0.15 : 0.06;
    // It is the time that is averaged. Of the speeds, one lucky key would count more than all others.
    const usual = math.lerp(1 / run.pace, took, weight);
    run.pace = math.clamp(1 / math.max(usual, 0.05), 0.3, 12);
}

/** Count a wrong key, for the key that was meant if that is known. */
export function countWrong(meant: string | undefined): void {
    if (meant) {
        recordOf(meant).wrong++;
        learn(keyOf(meant).key, false);
    }
    run.missed = true;
    run.wrong++;
    run.streak = 0;
}

/** Give the player some air after a hit, so that it isn't followed by the next one at once. */
export function cool(): void {
    run.heat *= 0.4;
    run.relief = RELIEF_TIME;
}

/** Give a part of the shield back. */
export function mend(amount: number): void {
    run.shield = math.min(run.shield + amount, SHIELD_MOST);
}

export function hurt(amount: number): void {
    if (run.calm) return;
    run.shield = math.max(run.shield - amount, 0);
    run.streak = 0;
}

/** How many times the letters count, by the right keys in a row. */
export function times(): number {
    return math.min(1 + math.flr(run.streak / TIMES_KEYS), TIMES_MOST);
}

/** Count the points for a word that was typed to its end. Gives how many there were. */
export function scoreWord(letters: number): number {
    if (run.calm) return 0;
    // The last fight counts double
    const each = run.mode === 'flagship' ? LETTER_POINTS * 2 : LETTER_POINTS;
    const points = letters * each * times();
    run.points += points;
    return points;
}

/** Points for the speed of a whole flight. They are few: clean typing is what counts. */
export function speedPoints(): number {
    return run.calm ? 0 : math.round(wordsPerMinute()) * SPEED_POINTS;
}

/** Words a minute, where a word is five keys. */
export function wordsPerMinute(): number {
    return run.typing > 0 ? run.right / 5 / (run.typing / 60) : 0;
}

/** The part of the keys that were right, 0 to 1. */
export function accuracy(): number {
    const all = run.right + run.wrong;
    return all > 0 ? run.right / all : 0;
}

/** How weak a key is: seconds it takes, and more for each miss. One that was never typed is new. */
function weakness(char: string): number {
    const record = run.records.get(char);
    if (!record || record.right + record.wrong === 0) return 0;
    const tries = record.right + record.wrong;
    return record.time / math.max(record.right, 1) + (3 * record.wrong) / tries;
}

/** The weakest keys of this flight, the weakest first. */
export function weakest(count: number): string[] {
    return [...run.keys]
        .filter((char) => weakness(char) > 0)
        .sort((a, b) => weakness(b) - weakness(a))
        .slice(0, count);
}

export function sectorName(): string {
    return layout.lessons[run.sector].name;
}
