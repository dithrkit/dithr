// Finds a way out of a dungeon whose whole deck is known. It goes room by room and keeps the best few
// thousand places to be in, so a way that it finds is one, but a dungeon that it gives up on may still
// have one.

import { isMonster, isPotion, isWeapon, valueOf } from '../src/cards';
import {
    actionsOf,
    openDungeon,
    play,
    scoreOf,
    SHARP,
    type Action,
    type State,
} from '../src/rules';

export interface Way {
    score: number;
    health: number;
    actions: Action[];
}

interface Step {
    state: State;
    worth: number;
    action?: Action;
    before?: Step;
}

/** What is left in the deck and the room, against what there is to face it with. */
function worthOf(state: State): number {
    let worth = state.health * 2;
    for (const cards of [state.deck, state.room]) {
        for (const card of cards) {
            if (isMonster(card)) worth -= valueOf(card);
            else if (isPotion(card)) worth += valueOf(card) * 0.8;
            else if (isWeapon(card)) worth += valueOf(card) * 1.2;
        }
    }
    const reach = Math.min(state.edge, SHARP) === SHARP ? 15 : state.edge;
    return worth + (state.weapon * reach) / 12;
}

function keyOf(state: State): string {
    const { deck, room, weapon, edge, avoided, touched, drank, corked } = state;
    const { wounded, candleUsed, barred, fled } = state;
    const cards = [...room].sort((a, b) => a - b);
    const kept = state.grown ? state.room[state.kept] : 0;
    const flags = [touched, drank, wounded, candleUsed, barred].map(Number).join('');
    return [
        cards,
        deck.join('.'),
        weapon,
        edge,
        avoided,
        fled,
        flags,
        corked,
        kept,
        state.grown,
    ].join('|');
}

/** All states with a room just opened, or at the end, that a room leads to. */
function throughRoom(from: Step): Step[] {
    const ends: Step[] = [];
    let open: Step[] = [from];
    while (open.length) {
        const next = new Map<string, Step>();
        for (const step of open) {
            for (const action of actionsOf(step.state)) {
                const { state } = play(step.state, action);
                if (state.over === 'died') continue;
                const after: Step = { state, worth: 0, action, before: step };
                if (state.over || !state.touched) {
                    ends.push(after);
                    continue;
                }
                const key = keyOf(state);
                const same = next.get(key);
                if (!same || same.state.health < state.health) next.set(key, after);
            }
        }
        open = [...next.values()];
    }
    return ends;
}

function wayTo(step: Step): Way {
    const actions: Action[] = [];
    for (let at: Step | undefined = step; at?.action; at = at.before) actions.unshift(at.action);
    return { score: scoreOf(step.state), health: step.state.health, actions };
}

/** The best way out that it finds, or null. `width` is how many places it keeps after each room. */
export function solve(start: State, width = 2000): Way | null {
    let best: Step | null = null;
    let front: Step[] = [{ state: start, worth: 0 }];
    while (front.length) {
        const next = new Map<string, Step>();
        for (const from of front) {
            for (const step of throughRoom(from)) {
                if (step.state.over) {
                    if (!best || scoreOf(step.state) > scoreOf(best.state)) best = step;
                    continue;
                }
                const key = keyOf(step.state);
                const same = next.get(key);
                if (same && same.state.health >= step.state.health) continue;
                step.worth = worthOf(step.state);
                next.set(key, step);
            }
        }
        front = [...next.values()].sort((a, b) => b.worth - a.worth).slice(0, width);
    }
    return best && wayTo(best);
}

export const solveDeck = (deck: readonly number[], width?: number): Way | null =>
    solve(openDungeon(deck), width);
