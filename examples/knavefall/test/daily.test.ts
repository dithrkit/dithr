import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayOf, daySeed, deckOf, marksOf, minutesLeft, type Mark } from '../src/daily';
import { actionOf, letterOf } from '../src/letters';
import { openDungeon, play } from '../src/rules';
import { resultToCopy } from '../src/text';
import { solveDeck } from './solver';

test('a day begins at midnight where the player is', () => {
    assert.equal(dayOf(new Date(2026, 11, 28)), 1);
    assert.equal(dayOf(new Date(2026, 11, 28, 23, 59)), 1);
    assert.equal(dayOf(new Date(2026, 11, 29)), 2);
    assert.equal(dayOf(new Date(2027, 11, 28, 12)), 366);
    // A clock that is set back can't lead to a day before the first
    assert.equal(dayOf(new Date(2001, 0, 1)), 1);
});

test('each day is one more than the last through a whole year, clock changes included', () => {
    for (let i = 0; i < 366; i++) {
        assert.equal(dayOf(new Date(2026, 11, 28 + i, 1, 30)), i + 1);
        assert.equal(dayOf(new Date(2026, 11, 28 + i, 23, 30)), i + 1);
    }
});

test('the time to the next day', () => {
    assert.equal(minutesLeft(new Date(2027, 0, 1, 0, 0)), 24 * 60);
    assert.equal(minutesLeft(new Date(2027, 0, 1, 23, 59, 30)), 1);
});

test('no two days share a deck', () => {
    const decks = new Set<string>();
    for (let day = 1; day <= 3650; day++) decks.add(deckOf(daySeed(day)).join());
    assert.equal(decks.size, 3650);
});

test('daily decks have a way out, also where the first deck of the day has none', () => {
    const others: number[] = [];
    for (let day = 1; others.length < 5; day++) if (daySeed(day) % 10) others.push(day);
    for (const day of [1, 2, 3, 4, 5, ...others]) {
        assert.ok(solveDeck(deckOf(daySeed(day)), 200), `day ${day}`);
    }
});

test('a letter leads back to its action', () => {
    for (const letter of 'abcdefghi') assert.equal(letterOf(actionOf(letter)), letter);
});

test('a result has a mark for each room, and the marks for a way out end alive', () => {
    const seed = daySeed(1);
    const way = solveDeck(deckOf(seed), 200);
    assert.ok(way);
    const marks = marksOf(seed, way.actions.map(letterOf).join(''));
    const rooms = way.actions.filter(({ type }) => type === 'avoid').length;
    assert.equal(marks.filter((mark) => mark === 'avoided').length, rooms);
    // 44 cards: three from each room but the last, which has what is left
    assert.equal(marks.length - rooms, 15);
    assert.ok(!marks.includes('died'));
});

test('the last mark of a dungeon that was lost is the end, and an open room has none', () => {
    const seed = daySeed(1);
    let state = openDungeon(deckOf(seed));
    let done = '';
    while (!state.over) {
        const action = {
            type: 'take',
            place: state.room.findIndex(Boolean),
            armed: false,
        } as const;
        state = play(state, action).state;
        done += letterOf(action);
    }
    assert.equal(state.over, 'died');
    const marks = marksOf(seed, done);
    assert.equal(marks.at(-1), 'died');
    assert.equal(marks.length, Math.ceil(done.length / 3));
    assert.deepEqual(marksOf(seed, done.slice(0, 1)), []);
});

test('the result to copy has ten rooms in a line and names no card', () => {
    const marks: Mark[] = ['avoided', ...Array<Mark>(9).fill('unhurt'), 'hurt', 'badly', 'died'];
    assert.equal(
        resultToCopy(12, 'The ogre got me, 9 cards to go', marks),
        'Knavefall, day 12\nThe ogre got me, 9 cards to go\n⬛🟩🟩🟩🟩🟩🟩🟩🟩🟩\n🟨🟥💀',
    );
});
