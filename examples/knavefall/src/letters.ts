// What was done in a dungeon, a letter for each action. With the seed that is all a save needs, as the
// rules lead from there to the same place again.

import { cardOf, CLUBS, SPADES, suitOf, valueOf } from './cards';
import { RELICS, type Deal } from './descent';
import type { Action } from './rules';

/** a for avoid, then the four places bare and the four armed. */
const LETTERS = 'abcdefghi';
/** What is done in a market: the relics in their order, the rest by one and in full, the doors. */
const RELIC_LETTERS = 'ABCDEFGHIJK';
const REST_ONE = 'r';
const REST_FULL = 'R';
const DOOR_LETTERS = '012';
/** The monsters that can be bought out, clubs and then spades, from 2 on. */
const MONSTER_LETTERS = 'jklmnopqstuvwxyzLMNOPQSTUV';
const VALUES = 13;

export const letterOf = (action: Action): string =>
    action.type === 'avoid' ? 'a' : LETTERS[1 + action.place + (action.armed ? 4 : 0)];

export function actionOf(letter: string): Action {
    const n = LETTERS.indexOf(letter) - 1;
    return n < 0 ? { type: 'avoid' } : { type: 'take', place: n % 4, armed: n >= 4 };
}

export function letterOfDeal(deal: Deal): string {
    if (deal.type === 'relic') return RELIC_LETTERS[RELICS.indexOf(deal.relic)];
    if (deal.type === 'rest') return deal.most === 1 ? REST_ONE : REST_FULL;
    if (deal.type === 'enter') return DOOR_LETTERS[deal.door];
    return MONSTER_LETTERS[valueOf(deal.card) - 2 + (suitOf(deal.card) === SPADES ? VALUES : 0)];
}

export function dealOf(letter: string): Deal {
    if (letter === REST_ONE) return { type: 'rest', most: 1 };
    if (letter === REST_FULL) return { type: 'rest', most: Infinity };
    const relic = RELIC_LETTERS.indexOf(letter);
    if (relic >= 0) return { type: 'relic', relic: RELICS[relic] };
    const monster = MONSTER_LETTERS.indexOf(letter);
    if (monster < 0) return { type: 'enter', door: Math.max(0, DOOR_LETTERS.indexOf(letter)) };
    const suit = monster < VALUES ? CLUBS : SPADES;
    return { type: 'buyOut', card: cardOf(suit, (monster % VALUES) + 2) };
}

/** The floor that a descent has come to, from 1 on: a door was gone through to each. */
export function floorOf(done: string): number {
    const doors = [...done].filter((letter) => DOOR_LETTERS.includes(letter)).length;
    return Math.max(1, doors);
}
