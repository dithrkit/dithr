import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardOf, CLUBS, KING } from '../src/cards';
import {
    beginDescent,
    BOUNTIES,
    buyOut,
    buyRelic,
    doors,
    enterFloor,
    isThrough,
    leaveFloor,
    offers,
    RELIC_PRICES,
    rest,
    withRelic,
    type Descent,
} from '../src/descent';

const rich = (more: Partial<Descent> = {}): Descent => ({ ...beginDescent(7), gold: 99, ...more });

test('each floor has stronger monsters, up to the whole dungeon', () => {
    const cards = [0, 1, 2].map((floor) => {
        const { deck, room } = enterFloor(rich({ floor }));
        return deck.length + room.length;
    });
    assert.deepEqual(cards, [38, 42, 44]);
});

test('what is bought changes neither the doors nor the order of the cards', () => {
    const run = rich({ floor: 1 });
    const bought = buyRelic(run, offers(run)[0]);
    assert.deepEqual(doors(bought), doors(run));
    assert.deepEqual(enterFloor(bought).deck, enterFloor(run).deck);
});

test('offers are three relics that the player does not own', () => {
    let run = beginDescent(3);
    for (let i = 0; i < 5; i++) {
        const [first, ...others] = offers(run);
        assert.equal(others.length, 2);
        assert.ok(!run.relics.includes(first));
        run = withRelic(run, first);
    }
});

test('a market sells one relic and one monster, for gold', () => {
    const [first, second] = offers(rich());
    const run = buyRelic(rich(), first);
    assert.equal(run.gold, 99 - RELIC_PRICES[first]);
    assert.equal(buyRelic(run, second), run);
    assert.equal(buyRelic(beginDescent(7), first).relics.length, 0, 'no gold');

    const king = cardOf(CLUBS, KING);
    const without = buyOut(rich({ floor: 2 }), king);
    assert.equal(without.gold, 99 - KING);
    assert.equal(buyOut(without, king - 1), without);
    const { deck, room } = enterFloor(without);
    assert.equal(deck.length + room.length, 43);
    assert.ok(![...deck, ...room].includes(king));
});

test('rest gives health back as far as the gold goes, and not past full', () => {
    assert.deepEqual(
        [rest(rich({ health: 5 }))].map(({ health, gold }) => [health, gold]),
        [[20, 84]],
    );
    assert.equal(rest(rich({ health: 5, gold: 4 })).health, 9);
    assert.equal(rest(rich({ health: 5 }), 3).health, 8);
    assert.equal(withRelic(rich({ health: 5 }), 'hearth').health, 10);
});

test('who gets through takes the health, the gold and the bounty along', () => {
    let run = rich({ floor: 1 });
    const state = { ...enterFloor(run, 'crypt'), health: 6, gold: 50, over: 'won' as const };
    run = leaveFloor({ ...run, boughtRelic: true }, state);
    assert.equal(run.gold, 50 + BOUNTIES.crypt);
    assert.equal(run.boughtRelic, false);
    assert.equal(enterFloor(run).health, 6);
    assert.equal(isThrough(run), false);
    assert.equal(isThrough({ ...run, floor: 3 }), true);
});
