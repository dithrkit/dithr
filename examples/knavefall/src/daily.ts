// The dungeon of the day: the same cards for everyone, one try, and a way out for sure.

import { dungeonCards, numbersFrom, shuffled } from './cards';
import { actionOf } from './letters';
import { openDungeon, play } from './rules';

const MS_A_DAY = 86400000;
const DAY_1 = Date.UTC(2026, 11, 28);
/** Daily seeds begin past those of the other dungeons, with ten for each day. */
const FIRST_SEED = 1e9;

/**
 * The days on which the first deck has no way out that the solver knows, and which of the ten decks
 * does. `npm run days -- 1 3650` writes it, and past the last day the first deck is taken as it is.
 */
// prettier-ignore
const OTHER_DECKS: Record<number, number> = {
    24: 1, 138: 1, 163: 1, 166: 1, 180: 1, 244: 1, 274: 1, 444: 1, 549: 1, 557: 1,
    586: 1, 607: 1, 611: 1, 629: 1, 682: 1, 688: 1, 706: 1, 776: 2, 777: 1, 865: 1,
    953: 1, 964: 1, 993: 1, 1074: 1, 1144: 1, 1159: 1, 1183: 1, 1197: 1, 1206: 1, 1224: 1,
    1307: 1, 1358: 1, 1421: 1, 1516: 1, 1557: 1, 1586: 1, 1600: 1, 1741: 1, 1753: 1, 1763: 1,
    1764: 1, 1770: 1, 1785: 1, 1820: 1, 1896: 1, 1926: 1, 1932: 1, 2088: 1, 2147: 1, 2210: 1,
    2212: 1, 2285: 1, 2310: 1, 2332: 1, 2352: 1, 2518: 1, 2558: 1, 2571: 1, 2583: 1, 2587: 1,
    2622: 1, 2686: 1, 2688: 1, 2692: 1, 2806: 1, 2841: 1, 2907: 1, 2908: 1, 2962: 1, 2975: 1,
    3010: 1, 3041: 1, 3092: 1, 3117: 1, 3195: 1, 3209: 1, 3231: 1, 3276: 1, 3345: 1, 3401: 2,
    3485: 1, 3580: 1, 3587: 1, 3603: 1, 3608: 1, 3644: 1,
};

/** The number of a day where the player is, from 1 on. */
export function dayOf(date: Date): number {
    const midnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.max(1, Math.round((midnight - DAY_1) / MS_A_DAY) + 1);
}

/** The minutes until the next day begins. */
export function minutesLeft(date: Date): number {
    return 24 * 60 - date.getHours() * 60 - date.getMinutes();
}

export const daySeed = (day: number, deck = OTHER_DECKS[day] ?? 0): number =>
    FIRST_SEED + day * 10 + deck;

export const deckOf = (seed: number): number[] => shuffled(dungeonCards(), numbersFrom(seed));

/** How a room went. */
export type Mark = 'avoided' | 'unhurt' | 'hurt' | 'badly' | 'died';
/** The wounds in one room from which on it went badly. */
const BADLY = 6;

/** How each room of a dungeon went, and nothing on what was in it: a friend may still play it. */
export function marksOf(seed: number, done: string): Mark[] {
    const marks: Mark[] = [];
    let state = openDungeon(deckOf(seed));
    let wounds = 0;
    for (const letter of done) {
        const after = play(state, actionOf(letter));
        state = after.state;
        for (const one of after.happened) if (one.type === 'slain') wounds += one.wound;
        if (!state.over && state.touched) continue;
        const went = wounds >= BADLY ? 'badly' : wounds ? 'hurt' : 'unhurt';
        const avoided = after.happened[0]?.type === 'avoided';
        marks.push(state.over === 'died' ? 'died' : avoided ? 'avoided' : went);
        wounds = 0;
    }
    return marks;
}
