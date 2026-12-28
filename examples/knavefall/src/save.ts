// What is kept between dungeons: the settings, how it went so far, and the dungeon that is open. Each is
// a name of the cart's own save. What can't be read counts as not there.

export const VOLUME_MOST = 6;
/** Monsters have the values 2 to 14. */
const VALUES = 13;
const MOST = 1e6;

export const settings = { sound: VOLUME_MOST, music: 4, shake: true };

/** The kinds of dungeons. Each has a record and an open dungeon of its own. */
export type Mode = 'classic' | 'daily' | 'descent';

export interface Tally {
    played: number;
    won: number;
    /** Won in a row now, and the most ever. A day that is missed ends the row of the daily ones. */
    streak: number;
    longest: number;
    /** The best score, if there is one. */
    best: number | undefined;
    /** The last day that was won, for the daily ones. */
    day: number;
}

const newTally = (): Tally => ({
    played: 0,
    won: 0,
    streak: 0,
    longest: 0,
    best: undefined,
    day: 0,
});

export const record = {
    classic: newTally(),
    daily: newTally(),
    descent: newTally(),
    /** How many monsters fell, and how often each value of them was the end, from 2 on. */
    slain: 0,
    fellTo: Array<number>(VALUES).fill(0),
};

function readObject(name: string): Record<string, unknown> {
    try {
        const kept: unknown = JSON.parse(cart.load(name) ?? '{}');
        return typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

const whole = (kept: unknown, least: number, most: number, other: number): number =>
    Number.isInteger(kept) ? math.clamp(kept as number, least, most) : other;

export function readAll(): void {
    const { sound, music, shake } = readObject('settings');
    settings.sound = whole(sound, 0, VOLUME_MOST, settings.sound);
    settings.music = whole(music, 0, VOLUME_MOST, settings.music);
    settings.shake = shake !== false;
    const kept = readObject('record');
    record.classic = tallyFrom(kept.classic);
    record.daily = tallyFrom(kept.daily);
    record.descent = tallyFrom(kept.descent);
    record.slain = whole(kept.slain, 0, MOST, 0);
    const fellTo = Array.isArray(kept.fellTo) ? (kept.fellTo as unknown[]) : [];
    record.fellTo = record.fellTo.map((_, i) => whole(fellTo[i], 0, MOST, 0));
}

function tallyFrom(kept: unknown): Tally {
    if (typeof kept !== 'object' || kept === null) return newTally();
    const { played, won, streak, longest, best, day } = kept as Record<string, unknown>;
    const tally = newTally();
    tally.played = whole(played, 0, MOST, 0);
    tally.won = whole(won, 0, tally.played, 0);
    tally.streak = whole(streak, 0, tally.won, 0);
    tally.longest = whole(longest, tally.streak, MOST, tally.streak);
    tally.best = Number.isInteger(best) ? (best as number) : undefined;
    tally.day = whole(day, 0, MOST, 0);
    return tally;
}

export function keepSettings(): void {
    cart.save('settings', JSON.stringify(settings));
}

/** How a dungeon ended. */
export interface End {
    won: boolean;
    /** There is none for a dungeon that was given up, or a descent that was lost. */
    score?: number;
    slain: number;
    /** The value of the monster that was too much. */
    fellTo?: number;
    /** The day, for a daily one. */
    day?: number;
}

/** Write down how a dungeon went. Gives back whether it is the best score so far. */
export function keepResult(mode: Mode, end: End): boolean {
    const tally = record[mode];
    const missed = end.day !== undefined && tally.day !== end.day - 1;
    tally.played++;
    if (end.won) {
        tally.won++;
        tally.streak = missed ? 1 : tally.streak + 1;
        tally.longest = math.max(tally.longest, tally.streak);
        tally.day = end.day ?? 0;
    } else {
        tally.streak = 0;
    }
    const isBest = end.score !== undefined && (tally.best === undefined || end.score > tally.best);
    if (isBest) tally.best = end.score;
    record.slain += end.slain;
    if (end.fellTo) record.fellTo[end.fellTo - 2]++;
    cart.save('record', JSON.stringify(record));
    return isBest;
}

/** The daily ones won in a row up to today, or to yesterday if today's isn't done. */
export const dailyStreak = (today: number): number =>
    record.daily.day >= today - 1 ? record.daily.streak : 0;

/** The open dungeon is kept as its number, a seed or a day, and its letters (see letters.ts). */
const SLOTS = { classic: 'open', daily: 'day', descent: 'descent' };

export function keepOpen(mode: Mode, number: number, done: string): void {
    cart.save(SLOTS[mode], `${number} ${done}`);
}

export function readOpen(mode: Mode): { number: number; done: string } | undefined {
    const [, number, done] = /^(\d+) (\w*)$/.exec(cart.load(SLOTS[mode]) ?? '') ?? [];
    return number === undefined ? undefined : { number: Number(number), done };
}

export function dropOpen(mode: Mode): void {
    cart.delete(SLOTS[mode]);
}
