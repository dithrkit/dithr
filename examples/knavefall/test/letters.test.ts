import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isMonster, valueOf } from '../src/cards';
import {
    beginDescent,
    dangerOf,
    deal,
    dealsWithout,
    descentScore,
    enterFloor,
    isThrough,
    leaveFloor,
    monstersBelow,
    offers,
    RELIC_PRICES,
    RELICS,
    type Deal,
    type Descent,
} from '../src/descent';
import { actionOf, dealOf, letterOf, letterOfDeal } from '../src/letters';
import { play, type State } from '../src/rules';
import { chooseRoom } from './player';

test('a letter leads back to its action', () => {
    for (const letter of 'abcdefghi') assert.equal(letterOf(actionOf(letter)), letter);
});

test('each deal has a letter of its own that leads back to it', () => {
    const monsters = monstersBelow({ ...beginDescent(1), floor: 2 });
    assert.equal(monsters.length, 26);
    const deals: Deal[] = [
        ...RELICS.map((relic) => ({ type: 'relic', relic }) as const),
        { type: 'rest', most: 1 },
        { type: 'rest', most: Infinity },
        ...monsters.map((card) => ({ type: 'buyOut', card }) as const),
        ...[0, 1, 2].map((door) => ({ type: 'enter', door }) as const),
    ];
    const letters = deals.map(letterOfDeal);
    assert.equal(new Set(letters).size, deals.length);
    assert.ok(letters.every((letter) => /^\w$/.test(letter)));
    assert.deepEqual(letters.map(dealOf), deals);
});

test('the gift is one of the three, only one, and costs nothing', () => {
    const run = beginDescent(3);
    const [first, second] = offers(run);
    const other = RELICS.find((relic) => !offers(run).includes(relic));
    assert.ok(other);
    assert.equal(deal(run, { type: 'relic', relic: other }), run);
    const given = deal(run, { type: 'relic', relic: first });
    assert.deepEqual(given.relics, [first]);
    assert.equal(given.gold, 0);
    assert.equal(deal(given, { type: 'relic', relic: second }), given);
});

test('only monsters of the next floor are for sale, and not those that are gone', () => {
    const run = { ...beginDescent(3), floor: 1, gold: 30 };
    const cards = monstersBelow(run);
    assert.ok(cards.every(isMonster));
    assert.equal(cards.length, 24);
    const after = deal(run, { type: 'buyOut', card: cards[5] });
    assert.ok(!monstersBelow(after).includes(cards[5]));
});

test('what was bought goes back, and the rest of the market stays as it was', () => {
    const start = { ...beginDescent(3), floor: 1, gold: 30, health: 2 };
    const relic = offers(start).filter((one) => one !== 'hearth')[0];
    const card = monstersBelow(start)[0];
    const deals: Deal[] = [
        { type: 'relic', relic },
        { type: 'buyOut', card },
        { type: 'rest', most: Infinity },
    ];
    const runs = [start];
    for (const what of deals) runs.push(deal(runs[runs.length - 1], what));
    const [, , before, last] = runs;
    const again = (kind: 'relic' | 'rest' | 'buyOut'): Descent =>
        dealsWithout(runs, deals, kind).reduce(deal, start);

    const noRelic = again('relic');
    assert.deepEqual(noRelic.relics, []);
    assert.deepEqual(noRelic.gone, [card]);
    // The gold that comes back is there to spend, and not rested away
    assert.equal(noRelic.health, last.health);
    assert.equal(noRelic.gold, last.gold + RELIC_PRICES[relic]);

    assert.deepEqual(again('rest'), before);
    const noMonster = again('buyOut');
    assert.deepEqual(noMonster, {
        ...last,
        gone: [],
        boughtOut: false,
        gold: last.gold + valueOf(card),
    });
});

/** Play a descent with simple choices, and write down its letters. */
function playDescent(seed: number): { run: Descent; state: State; done: string } {
    let run = beginDescent(seed);
    let done = '';
    const make = (what: Deal): void => {
        run = deal(run, what);
        done += letterOfDeal(what);
    };
    let state: State;
    do {
        make({ type: 'relic', relic: offers(run)[0] });
        make({ type: 'rest', most: 1 });
        make({ type: 'rest', most: Infinity });
        make({ type: 'buyOut', card: monstersBelow(run)[0] });
        make({ type: 'enter', door: seed % 2 });
        state = enterFloor(run, dangerOf(run, seed % 2));
        while (!state.over) {
            for (const action of chooseRoom(state)) {
                if (state.over) break;
                state = play(state, action).state;
                done += letterOf(action);
            }
        }
        if (state.over === 'won') run = leaveFloor(run, state);
    } while (state.over === 'won' && !isThrough(run));
    return { run, state, done };
}

test('the seed and the letters lead through a whole descent again', () => {
    let through = 0;
    for (let seed = 1; seed <= 60; seed++) {
        const first = playDescent(seed);
        let run = beginDescent(seed);
        let state: State | undefined;
        for (const letter of first.done) {
            if (state) {
                state = play(state, actionOf(letter)).state;
                if (state.over !== 'won') continue;
                run = leaveFloor(run, state);
                if (!isThrough(run)) state = undefined;
                continue;
            }
            const what = dealOf(letter);
            if (what.type === 'enter') state = enterFloor(run, dangerOf(run, what.door));
            else run = deal(run, what);
        }
        assert.deepEqual(run, first.run, `seed ${seed}`);
        assert.deepEqual(state, first.state, `seed ${seed}`);
        if (isThrough(run)) through++;
        if (isThrough(run)) assert.equal(descentScore(run), run.health + run.gold);
    }
    assert.ok(through > 0, 'none of them came through');
});
