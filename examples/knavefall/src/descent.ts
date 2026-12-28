// A descent: three dungeons, one below the other, with a market and two doors between them. The court
// comes in with depth: jacks first, then queens and kings, then the aces. Like rules.ts, this
// makes no call to the engine. Everything random comes from the seed, each part from numbers of its
// own, so that what the player buys doesn't change the cards below.

import { ACE, dungeonCards, JACK, KING, numbersFrom, QUEEN, shuffled, valueOf } from "./cards";
import {
    HEALTH_MOST,
    healthMost,
    openDungeon,
    type Danger,
    type Law,
    type Relic,
    type State,
} from "./rules";

/** The strongest monster of each floor. */
const FLOORS = [JACK, KING, ACE];
const COURT = [JACK, QUEEN, KING, ACE];
export const FLOOR_COUNT = FLOORS.length;
const OFFERS = 3;
const DOORS = 2;
const REST_PRICE = 1;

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

const RELICS = Object.keys(RELIC_PRICES) as Relic[];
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

export const isThrough = (run: Descent): boolean => run.floor >= FLOOR_COUNT;
