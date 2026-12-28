import assert from "node:assert/strict";
import { test } from "node:test";

import {
    ACE,
    cardOf,
    CLUBS,
    DIAMONDS,
    dungeonCards,
    HEARTS,
    JACK,
    KING,
    numbersFrom,
    QUEEN,
    shuffled,
    SPADES,
} from "../src/cards";
import {
    actionsOf,
    canAvoid,
    canStrike,
    CLASSIC,
    HEALTH_MOST,
    openDungeon,
    play,
    scoreOf,
    SHARP,
    strength,
    woundOf,
    type Danger,
    type Happening,
    type Law,
    type Relic,
    type State,
} from "../src/rules";
import { referee } from "./referee";
import { solveDeck } from "./solver";

const club = (value: number): number => cardOf(CLUBS, value);
const spade = (value: number): number => cardOf(SPADES, value);
const blade = (value: number): number => cardOf(DIAMONDS, value);
const potion = (value: number): number => cardOf(HEARTS, value);

const withRelics = (...relics: Relic[]): Law => ({ ...CLASSIC, relics });
const withDanger = (danger: Danger): Law => ({ ...CLASSIC, dangers: [danger] });
const COURT: Law = { ...CLASSIC, court: [JACK, QUEEN, KING, ACE] };

/** Take the cards in some places: 'w' behind a number fights with the weapon. */
function go(state: State, ...moves: (string | number)[]): State {
    for (const move of moves) {
        const armed = String(move).endsWith("w");
        const after = play(state, { type: "take", place: parseInt(String(move)), armed });
        assert.notDeepEqual(after.happened, [], `move ${move} is not allowed`);
        state = after.state;
    }
    return state;
}

const types = (happened: Happening[]): string[] => happened.map(({ type }) => type);

test("the dungeon has 44 cards: 26 monsters, 9 weapons and 9 potions", () => {
    const cards = dungeonCards();
    assert.equal(new Set(cards).size, 44);
    assert.equal(cards.filter((card) => card >> 4 <= SPADES).length, 26);
    assert.equal(dungeonCards(JACK).length, 38);
});

test("a seed deals the same cards each time", () => {
    const deal = (seed: number): number[] => shuffled(dungeonCards(), numbersFrom(seed));
    assert.deepEqual(deal(5), deal(5));
    assert.notDeepEqual(deal(5), deal(6));
    assert.deepEqual([...deal(5)].sort(), dungeonCards().sort());
});

test("three cards of a room are faced and the fourth stays in its place", () => {
    const state = go(
        openDungeon([club(2), club(3), club(4), club(5), club(6), club(7), club(8)]),
        0,
        1,
        3,
    );
    assert.deepEqual(state.room, [club(6), club(7), club(4), club(8)]);
    assert.equal(state.health, 20 - 2 - 3 - 5);
    assert.equal(state.kept, 2);
});

test("a weapon takes its value off a wound, and then only hits weaker monsters", () => {
    let state = openDungeon([blade(5), club(12), club(6), spade(6), club(12)]);
    assert.equal(canStrike(state, 1), false, "bare hands");
    state = go(state, 0, "1w");
    assert.equal(state.health, 20 - 7);
    assert.equal(state.edge, 12);
    state = go(state, "2w");
    assert.equal(state.health, 20 - 7 - 1);
    assert.equal(canStrike(state, 3), false, "as strong as the last one");
    assert.equal(woundOf(state, 3, false), 6);
    const refused = play(state, { type: "take", place: 3, armed: true });
    assert.equal(refused.state.health, state.health);
    assert.deepEqual(refused.happened, []);
});

test("a new weapon takes the place of the old one and is sharp", () => {
    const state = go(openDungeon([blade(5), club(4), blade(2), club(9)]), 0, "1w", 2);
    assert.equal(state.weapon, 2);
    assert.equal(state.edge, SHARP);
    assert.deepEqual(state.slain, []);
});

test("only the first potion of a room heals, and never past full health", () => {
    const state = go(openDungeon([club(5), potion(4), potion(9), club(2), club(3)]), 0, 1, 2);
    assert.equal(state.health, 19);
    assert.equal(go(openDungeon([club(2), potion(9), club(3), club(4)]), 0, 1).health, 20);
});

test("an avoided room goes under the deck in order, and not two in a row", () => {
    const deck = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(club);
    const start = openDungeon(deck);
    let state = play(start, { type: "avoid" }).state;
    assert.deepEqual(state.deck, [10, 2, 3, 4, 5].map(club));
    assert.equal(state.seen, 4);
    assert.equal(canAvoid(state), false);
    state = go({ ...state, health: 99 }, 0, 1, 2);
    assert.equal(canAvoid(state), true);
    assert.equal(canAvoid(go(state, 0)), false, "a room that was entered");
    assert.deepEqual(start, openDungeon(deck), "the state before stays as it was");
});

test("a room that cannot be filled is the last, and all of it is faced", () => {
    let state = go(openDungeon([2, 3, 2, 3, 2].map(club)), 0, 1, 2);
    assert.equal(state.left, 2);
    assert.equal(canAvoid(state), false);
    state = go(state, 0, 3);
    assert.equal(state.over, "won");
    assert.deepEqual(actionsOf(state), []);
});

test("the score is the health, with a last potion on top of full health", () => {
    const win = go(openDungeon([club(2), potion(3), potion(7)]), 0, 1, 2);
    assert.equal(scoreOf(win), 27);
    assert.equal(scoreOf(go(openDungeon([club(2), potion(3), club(5)]), 0, 1, 2)), 15);
    const lost = go(
        openDungeon([club(14), club(13), club(2), blade(2), club(9), potion(9), spade(8)]),
        0,
        1,
    );
    assert.equal(lost.over, "died");
    assert.equal(lost.health, 0);
    assert.equal(scoreOf(lost), -17);
});

test("a chain on one weapon pays 1 more for each kill", () => {
    const cards = [blade(10), club(9), club(8), club(7), club(6)];
    const state = go(openDungeon(cards), 0, "1w", "2w", "3w");
    assert.equal(state.gold, 0 + 1 + 2);
    assert.equal(go(openDungeon(cards, withRelics("purse")), 0, "1w", "2w", "3w").gold, 6);
});

test("each relic does what it says", () => {
    const open = (relic: Relic, ...cards: number[]): State => openDungeon(cards, withRelics(relic));
    assert.equal(
        canStrike(go(open("grip", blade(5), club(6), spade(6), club(2)), 0, "1w"), 2),
        true,
    );
    assert.equal(go(open("salt", club(5), club(4), club(3), club(2)), 0, 1).health, 20 - 4 - 4);
    assert.equal(strength(open("steel", blade(2), blade(9)), 0), 5);
    assert.equal(strength(open("steel", blade(2), blade(9)), 1), 9);
    assert.equal(go(open("gloves", club(2), club(5)), 0, 1).health, 17);
    assert.equal(open("hearth", club(2)).health, 25);

    const corked = go(open("cork", club(9), potion(2), potion(6), club(3), club(4)), 0, 1, 2);
    assert.equal(corked.health, 20 - 9 + 2 + 6);

    const butcher = go(open("butcher", blade(5), club(4), spade(5), club(9)), 0, "1w", "2w");
    assert.equal(butcher.edge, SHARP);

    const fled = play(open("crowbar", ...dungeonCards()), { type: "avoid" }).state;
    assert.equal(canAvoid(fled), true);
    assert.equal(canAvoid(play(fled, { type: "avoid" }).state), false);

    const candle = play(go(open("candle", club(14), club(13), club(5), club(2)), 0), {
        type: "take",
        place: 1,
        armed: false,
    });
    assert.equal(candle.state.health, 1);
    assert.deepEqual(types(candle.happened), ["slain", "saved"]);
    assert.equal(go(candle.state, 2).over, "died");
});

test("each danger does what it says", () => {
    const open = (danger: Danger, ...cards: number[]): State =>
        openDungeon(cards, withDanger(danger));
    const crypt = open("crypt", spade(7), spade(8), club(7));
    assert.deepEqual(
        [0, 1, 2].map((place) => strength(crypt, place)),
        [8, 8, 7],
    );
    assert.equal(strength(open("rust", blade(10)), 0), 8);
    assert.equal(strength(open("bitter", potion(5)), 0), 4);
    assert.equal(play(open("hunger", ...dungeonCards()), { type: "avoid" }).state.health, 19);

    let sealed: State = { ...open("sealed", ...dungeonCards(8)), health: 999 };
    for (let i = 0; i < 2; i++) sealed = go(play(sealed, { type: "avoid" }).state, 0, 1, 2);
    assert.equal(sealed.fled, 2);
    assert.equal(canAvoid(sealed), false);
});

test("the court minds being left behind", () => {
    const leave = (value: number, gold = 0) => {
        const deck = [club(2), club(2), club(2), spade(value), club(3), club(3), club(3), club(3)];
        const { state, happened } = play(go(openDungeon(deck, COURT, gold), 0, 1), {
            type: "take",
            place: 2,
            armed: false,
        });
        return { state, types: types(happened) };
    };
    assert.equal(leave(JACK, 5).state.gold, 2);
    assert.equal(leave(JACK, 1).state.gold, 0);
    assert.equal(leave(10).state.health, 14);
    assert.equal(leave(ACE).state.health, 12);

    const king = leave(KING).state;
    assert.equal(canAvoid(king), false);
    assert.equal(
        canAvoid(go({ ...king, deck: dungeonCards() }, 0, 1, 3)),
        false,
        "left behind again",
    );

    const queen = leave(QUEEN).state;
    assert.equal(strength(queen, 3), 14);
    assert.equal(strength(go({ ...queen, deck: [club(4)] }, 0, 1, 2), 3), 16);
});

test("the rules agree with the referee, who has them from the sheet of 2011", () => {
    let solved = 0;
    for (let seed = 1; seed <= 12; seed++) {
        const deck = shuffled(dungeonCards(), numbersFrom(seed));
        const way = solveDeck(deck, 60);
        if (!way) continue;
        solved++;
        assert.equal(referee(deck, way.actions), way.score, `seed ${seed}`);
    }
    assert.ok(solved >= 6, `only ${solved} solved`);
});

test("no card is lost or doubled on the way, whatever is done", () => {
    for (let seed = 1; seed <= 200; seed++) {
        const next = numbersFrom(seed);
        const deck = shuffled(dungeonCards(), next);
        let state = openDungeon(deck, { ...CLASSIC, court: [JACK, KING, ACE] });
        const taken: number[] = [];
        let steps = 0;
        while (!state.over) {
            assert.ok(++steps < 200, "the dungeon ends");
            const actions = actionsOf(state);
            const action = actions[Math.floor(next() * actions.length)];
            if (action.type === "take") taken.push(state.room[action.place]);
            // Healthy again before each card, so that every dungeon is played to its end
            state = play({ ...state, health: HEALTH_MOST }, action).state;
            const cards = [...taken, ...state.deck, ...state.room.filter(Boolean)];
            assert.deepEqual(cards.sort(), [...deck].sort());
        }
        assert.equal(state.over, "won");
    }
});
