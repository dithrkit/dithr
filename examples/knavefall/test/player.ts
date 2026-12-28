// A player for balance runs: sees only what a person sees, and tries every way through the open room.

import { isMonster, isPotion, isWeapon, numbersFrom, shuffled, valueOf } from "../src/cards";
import { actionsOf, healthMost, play, SHARP, type Action, type State } from "../src/rules";

/**
 * What the player cares for, found by trying: how much low health frightens, a sharp weapon, its edge,
 * a card that stays (a monster, a potion, a weapon), and how bad a room is before it is avoided.
 */
export const CARES = {
    fear: 0.049,
    low: 3.7,
    blade: 0.168,
    edge: 0.052,
    foe: 0.483,
    potion: 0.606,
    steel: 1.822,
    flee: 37.2,
};

/** How good it is to stand here, from the health, the weapon and the card that stays. */
function feel(state: State, stays: readonly number[]): number {
    if (state.over === "died") return -1000;
    if (state.over === "won") return 1000 + state.health;
    const most = healthMost(state.law);
    const reach = state.edge === SHARP ? 15 : state.edge;
    let good = state.health - Math.max(0, CARES.low - state.health) * CARES.fear;
    good += state.weapon * Math.max(0, reach - 2) * CARES.edge;
    if (state.edge === SHARP) good += state.weapon * CARES.blade;
    good += state.gold * 0.3 + state.corked * 0.5;
    for (const card of stays) {
        const value = valueOf(card);
        if (isPotion(card)) good += Math.min(value, most - state.health + 4) * CARES.potion;
        else if (isWeapon(card)) good += Math.max(0, value - state.weapon * 0.5) * CARES.steel;
        // The weapon takes its part of a monster that it can still hit
        else if (isMonster(card))
            good -= (value - (value < reach ? state.weapon * 0.6 : 0)) * CARES.foe;
    }
    return good;
}

/**
 * What a careful player does with a room: the actions up to the next room. The next room's new cards
 * are not looked at.
 */
export function chooseRoom(state: State): Action[] {
    let best: Action[] = [];
    let most = -Infinity;
    const before = new Set(state.room.filter(Boolean));
    const look = (at: State, actions: Action[]): void => {
        for (const action of actionsOf(at)) {
            if (action.type === "avoid") continue;
            const place = action.place;
            const after = play(at, action).state;
            const list = [...actions, action];
            if (!after.over && after.touched) {
                look(after, list);
                continue;
            }
            const left = at.room.filter((card, i) => card && i !== place && before.has(card));
            const good = feel(after, left);
            if (good > most) [most, best] = [good, list];
        }
    };
    look(state, []);
    const avoid = actionsOf(state)[0];
    // Avoiding only puts the cards off, and the next room can't be avoided then
    if (avoid?.type === "avoid" && most < feel(state, []) - CARES.flee) return [avoid];
    return best;
}

export function playOut(start: State): State {
    let state = start;
    while (!state.over) {
        for (const action of chooseRoom(state)) state = play(state, action).state;
    }
    return state;
}

/** All ways through the open room that end in different places, the ones that feel best first. */
function waysThrough(state: State): { end: State; actions: Action[]; good: number }[] {
    const ways = new Map<string, { end: State; actions: Action[]; good: number }>();
    const look = (at: State, actions: Action[]): void => {
        for (const action of actionsOf(at)) {
            const end = play(at, action).state;
            const list = [...actions, action];
            if (!end.over && end.touched) {
                look(end, list);
                continue;
            }
            const stays =
                action.type === "avoid" ? [] : at.room.filter((c, i) => c && i !== action.place);
            const key = [action.type, stays, end.weapon, end.edge, end.gold, end.corked].join();
            const same = ways.get(key);
            if (!same || same.end.health < end.health) {
                ways.set(key, { end, actions: list, good: feel(end, stays) });
            }
        }
    };
    look(state, []);
    return [...ways.values()].sort((a, b) => b.good - a.good);
}

/**
 * A skilled player: knows which cards are still to come, but not in which order, and plays each way
 * through the room some dungeons ahead in the head. Rooms that were avoided stay where they are.
 */
export function playSkilled(start: State, seed: number, tries = 16, most = 8): State {
    const next = numbersFrom(seed);
    let state = start;
    while (!state.over) {
        const hidden = state.deck.length - state.seen;
        const orders = Array.from({ length: tries }, () => [
            ...shuffled(state.deck.slice(0, hidden), next),
            ...state.deck.slice(hidden),
        ]);
        let best: Action[] = [];
        let score = -Infinity;
        const all = waysThrough(state);
        const avoid = all.filter((way) => way.actions[0].type === "avoid");
        for (const way of [
            ...all.filter((w) => w.actions[0].type !== "avoid").slice(0, most),
            ...avoid,
        ]) {
            let sum = 0;
            for (const deck of orders) {
                let at: State = { ...state, deck };
                for (const action of way.actions) at = play(at, action).state;
                const end = playOut(at);
                // How deep it gets counts a little, or all ways look the same when none wins
                sum += end.over === "won" ? 100 + end.health + end.gold * 0.5 : -end.deck.length;
            }
            if (sum > score) [score, best] = [sum, way.actions];
        }
        for (const action of best) state = play(state, action).state;
    }
    return state;
}
