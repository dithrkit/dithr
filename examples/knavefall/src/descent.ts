// A descent: three dungeons, one below the other, with a market and two doors between them. The court
// comes in with depth: jacks first, then queens and kings, then the aces. Like rules.ts, this
// makes no call to the engine. Everything random comes from the seed, each part from numbers of its
// own, so that what the player buys doesn't change the cards below.

import {
    ACE,
    dungeonCards,
    isMonster,
    JACK,
    KING,
    numbersFrom,
    QUEEN,
    shuffled,
    valueOf,
} from './cards';
import {
    HEALTH_MOST,
    healthMost,
    openDungeon,
    type Danger,
    type Law,
    type Relic,
    type State,
} from './rules';

/** The strongest monster of each floor. */
const FLOORS = [JACK, KING, ACE];
const COURT = [JACK, QUEEN, KING, ACE];
export const FLOOR_COUNT = FLOORS.length;
const OFFERS = 3;
const DOORS = 2;
const REST_PRICE = 1;

/** In the order of their pictures. */
export const RELIC_PRICES: Record<Relic, number> = {
    grip: 8,
    salt: 18,
    cork: 8,
    steel: 14,
    gloves: 14,
    crowbar: 10,
    lantern: 6,
    candle: 16,
    purse: 8,
    hearth: 12,
    butcher: 18,
};

/** What a danger pays to who gets through its dungeon. */
export const BOUNTIES: Record<Danger, number> = {
    crypt: 10,
    sealed: 12,
    rust: 10,
    bitter: 8,
    hunger: 5,
};

export const RELICS = Object.keys(RELIC_PRICES) as Relic[];
const DANGERS = Object.keys(BOUNTIES) as Danger[];

export interface Descent {
    readonly seed: number;
    /** The floor the player is on or goes to next, from 0. */
    readonly floor: number;
    readonly gold: number;
    readonly health: number;
    readonly relics: readonly Relic[];
    /** The monsters that were bought out of the dungeon. */
    readonly gone: readonly number[];
    /** What was bought in this market: one relic and one monster each time. */
    readonly boughtRelic: boolean;
    readonly boughtOut: boolean;
}

/** Numbers for one purpose on one floor. */
const numbers = (run: Descent, purpose: number): (() => number) =>
    numbersFrom(Math.imul(run.seed, 0x9e3779b1) + run.floor * 16 + purpose);

export const beginDescent = (seed: number): Descent => ({
    seed,
    floor: 0,
    gold: 0,
    health: HEALTH_MOST,
    relics: [],
    gone: [],
    boughtRelic: false,
    boughtOut: false,
});

/** The relics on offer: the first is a gift, later ones have their price. */
export function offers(run: Descent): Relic[] {
    // Shuffled first and filtered after, so that what is owned doesn't change the others
    return shuffled(RELICS, numbers(run, 1))
        .filter((relic) => !run.relics.includes(relic))
        .slice(0, OFFERS);
}

export function doors(run: Descent): Danger[] {
    return run.floor === 0 ? [] : shuffled(DANGERS, numbers(run, 2)).slice(0, DOORS);
}

const lawOf = (run: Descent, ...more: Relic[]): Law => ({
    relics: [...run.relics, ...more],
    dangers: [],
    court: COURT,
});

/** The most health that the player can have on the next floor. */
export const healthMostOf = (run: Descent): number => healthMost(lawOf(run));

/** Take a relic, as the gift at the start. */
export const withRelic = (run: Descent, relic: Relic): Descent => ({
    ...run,
    relics: [...run.relics, relic],
    // The hearth gives its health at once
    health: run.health + healthMost(lawOf(run, relic)) - healthMost(lawOf(run)),
});

export function buyRelic(run: Descent, relic: Relic): Descent {
    const price = RELIC_PRICES[relic];
    if (price > run.gold || run.boughtRelic || run.relics.includes(relic)) return run;
    return withRelic({ ...run, gold: run.gold - price, boughtRelic: true }, relic);
}

/** Pay a monster's value, and it is not in the dungeons below. */
export function buyOut(run: Descent, card: number): Descent {
    const price = valueOf(card);
    if (price > run.gold || run.boughtOut || run.gone.includes(card)) return run;
    return { ...run, gold: run.gold - price, gone: [...run.gone, card], boughtOut: true };
}

/** Buy health back, for REST_PRICE each, as far as the gold and the player's health go. */
export function rest(run: Descent, most = Infinity): Descent {
    const missing = healthMost(lawOf(run)) - run.health;
    const by = Math.min(missing, most, Math.floor(run.gold / REST_PRICE));
    return { ...run, health: run.health + by, gold: run.gold - by * REST_PRICE };
}

export function enterFloor(run: Descent, danger?: Danger): State {
    const cards = dungeonCards(FLOORS[run.floor]).filter((card) => !run.gone.includes(card));
    const law: Law = { ...lawOf(run), dangers: danger ? [danger] : [] };
    return openDungeon(shuffled(cards, numbers(run, 3)), law, run.gold, run.health);
}

/** Come out of a floor, with the health that is left, and the danger pays. */
export function leaveFloor(run: Descent, state: State): Descent {
    const bounty = state.law.dangers.reduce((sum, danger) => sum + BOUNTIES[danger], 0);
    return {
        ...run,
        floor: run.floor + 1,
        gold: state.gold + bounty,
        health: state.health,
        boughtRelic: false,
        boughtOut: false,
    };
}

/** What the player does between two floors. */
export type Deal =
    /** Take the gift at the start, or buy a relic. */
    | { type: 'relic'; relic: Relic }
    | { type: 'rest'; most: number }
    | { type: 'buyOut'; card: number }
    | { type: 'enter'; door: number };

/** Do one thing in the market. What the rules don't allow changes nothing. */
export function deal(run: Descent, what: Deal): Descent {
    if (what.type === 'rest') return rest(run, what.most);
    if (what.type === 'buyOut') return buyOut(run, what.card);
    if (what.type === 'enter' || !offers(run).includes(what.relic)) return run;
    if (run.floor > 0) return buyRelic(run, what.relic);
    return run.relics.length ? run : withRelic(run, what.relic);
}

/** What can be given back as long as the player is in the market. */
export type Purchase = 'relic' | 'rest' | 'buyOut';

/**
 * What was done in a market but for one kind of purchase, to do it again without that. `runs` has the
 * descent before each deal and the one after the last. A rest is asked for by its size: in full, it
 * would take the gold that was just given back.
 */
export const dealsWithout = (
    runs: readonly Descent[],
    deals: readonly Deal[],
    kind: Purchase,
): Deal[] =>
    deals.flatMap((what, i): Deal[] => {
        if (what.type === kind) return [];
        if (what.type !== 'rest') return [what];
        const by = runs[i + 1].health - runs[i].health;
        return Array.from({ length: by }, () => ({ type: 'rest', most: 1 }));
    });

/** The danger behind a door, by its number. The first floor has a door without one. */
export const dangerOf = (run: Descent, door: number): Danger | undefined => doors(run)[door];

/** The monsters that can come on the next floor, by value, for who wants to buy one out. */
export const monstersBelow = (run: Descent): number[] =>
    dungeonCards(FLOORS[run.floor])
        .filter((card) => isMonster(card) && !run.gone.includes(card))
        .sort((a, b) => valueOf(a) - valueOf(b) || a - b);

/** What the health and the gold at the end come to. */
export const descentScore = (run: Descent): number => run.health + run.gold;

export const isThrough = (run: Descent): boolean => run.floor >= FLOOR_COUNT;
