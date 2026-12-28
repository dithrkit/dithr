// The rules of a dungeon, and nothing else: no drawing, no sound and no call to the engine. `play`
// takes a state and what the player does, and gives back the next state and what happened. The state
// before is never changed, so that undo is only to go back to it, and the tests and the solver in
// test/ play by the same rules as the game.
//
// The game is Scoundrel, by Zach Gage and Kurt Bieg (2011). A descent adds relics, dangers and the
// court to it; without them a dungeon follows the first rules.

import {
    ACE,
    isMonster,
    isPotion,
    isWeapon,
    JACK,
    KING,
    QUEEN,
    SPADES,
    suitOf,
    valueOf,
} from "./cards";

export const ROOM_SIZE = 4;
export const HEALTH_MOST = 20;
/** The edge of a weapon that has hit nothing yet: it can hit everything. */
export const SHARP = 99;

/** What the player owns on a descent. `text.ts` will have what each says. */
export type Relic =
    | "grip" // The weapon can hit a monster as strong as the last one
    | "salt" // The first wound in each room is 1 less
    | "cork" // The second potion of a room is drunk when the next room opens
    | "steel" // Weapons under 5 count as 5
    | "gloves" // Bare hands take 2 off each wound
    | "crowbar" // Two rooms in a row can be avoided
    | "lantern" // The next two cards are seen
    | "candle" // Once in each dungeon a deadly wound leaves 1 health
    | "purse" // Chains pay double
    | "hearth" // 5 more health
    | "butcher"; // Monsters of 5 and less leave the edge as it was

/** What lies behind a door, for one dungeon. */
export type Danger =
    | "crypt" // Spades under 8 are 1 stronger
    | "sealed" // Only two rooms can be avoided
    | "rust" // Weapons over 8 count as 8
    | "bitter" // Potions heal 1 less
    | "hunger"; // Each avoided room costs 1 health

/** What stays the same through a dungeon. */
export interface Law {
    relics: readonly Relic[];
    dangers: readonly Danger[];
    /** The values of the monsters that have their trait: jack, queen, king and ace. */
    court: readonly number[];
}

export const CLASSIC: Law = { relics: [], dangers: [], court: [] };

export interface State {
    readonly law: Law;
    /** The cards to come, the next one first. */
    readonly deck: readonly number[];
    /** How many cards at the end of the deck the player has seen, as rooms they avoided. */
    readonly seen: number;
    /** Four places, 0 where no card is left. */
    readonly room: readonly number[];
    /** The place of the card that was left from the room before, or -1, and how much it grew. */
    readonly kept: number;
    readonly grown: number;
    /** How many cards are still to be faced before the next room. */
    readonly left: number;
    readonly touched: boolean;
    readonly drank: boolean;
    readonly wounded: boolean;
    /** How many rooms in a row were avoided, and how many in the whole dungeon. */
    readonly avoided: number;
    readonly fled: number;
    /** A king was left behind, so this room can't be avoided. */
    readonly barred: boolean;
    readonly health: number;
    /** The strength of the weapon, 0 for bare hands, and the card it is. */
    readonly weapon: number;
    readonly weaponCard: number;
    /** The weapon only hits monsters weaker than this. */
    readonly edge: number;
    /** The monsters that this weapon killed. */
    readonly slain: readonly number[];
    /** A potion that waits for the next room, with the cork. */
    readonly corked: number;
    readonly candleUsed: boolean;
    /** The value of the last card if it was a potion, for the score. */
    readonly lastPotion: number;
    readonly gold: number;
    readonly over: "" | "won" | "died";
}

export type Action =
    | { type: "avoid" }
    /** Face the card in a place. `armed` says whether to fight a monster with the weapon. */
    | { type: "take"; place: number; armed: boolean };

/** What happened, in order, for the table to show. */
export type Happening =
    | { type: "avoided" }
    | { type: "dealt"; places: number[] }
    | { type: "equipped"; place: number }
    | { type: "healed"; place: number; by: number }
    | { type: "spilled"; place: number }
    | { type: "corked"; place: number }
    | { type: "uncorked"; by: number }
    | { type: "slain"; place: number; armed: boolean; wound: number }
    | { type: "paid"; gold: number }
    | { type: "robbed"; gold: number }
    | { type: "grew"; place: number }
    | { type: "barred" }
    | { type: "reaped"; wound: number }
    | { type: "hungered"; wound: number }
    | { type: "saved" }
    | { type: "won" }
    | { type: "died" };

const CORK_LEAST = 1;
const SALT = 1;
const GLOVES = 2;
const STEEL_LEAST = 5;
const HEARTH = 5;
const BUTCHER_MOST = 5;
const BITTER = 1;
const HUNGER = 1;
const CRYPT_UNDER = 8;
const RUST_MOST = 8;
const SEALED_MOST = 2;
const THEFT = 3;
const GROWTH = 2;
const TOLL = 2;

type Draft = { -readonly [Name in keyof State]: State[Name] };

const owns = (state: State, relic: Relic): boolean => state.law.relics.includes(relic);
const faces = (state: State, danger: Danger): boolean => state.law.dangers.includes(danger);

/** Whether a card is of the court, and minds being left behind. */
export const hasTrait = (state: State, card: number, value: number): boolean =>
    isMonster(card) && valueOf(card) === value && state.law.court.includes(value);

export const healthMost = (law: Law): number =>
    HEALTH_MOST + (law.relics.includes("hearth") ? HEARTH : 0);

/**
 * A dungeon with its first room open. The deck is dealt in the order it has. A descent brings the
 * gold and the health along from the floor above.
 */
export function openDungeon(
    deck: readonly number[],
    law: Law = CLASSIC,
    gold = 0,
    health = healthMost(law),
): State {
    const state: Draft = {
        law,
        deck,
        seen: 0,
        room: [0, 0, 0, 0],
        kept: -1,
        grown: 0,
        left: 0,
        touched: false,
        drank: false,
        wounded: false,
        avoided: 0,
        fled: 0,
        barred: false,
        health,
        weapon: 0,
        weaponCard: 0,
        edge: SHARP,
        slain: [],
        corked: 0,
        candleUsed: false,
        lastPotion: 0,
        gold,
        over: "",
    };
    deal(state, []);
    return state;
}

/** The number that counts for a card: for a monster its wound, for a weapon what it takes off. */
export function strength(state: State, place: number): number {
    const card = state.room[place];
    const value = valueOf(card);
    if (isWeapon(card)) {
        const steel = owns(state, "steel") ? Math.max(value, STEEL_LEAST) : value;
        return faces(state, "rust") ? Math.min(steel, RUST_MOST) : steel;
    }
    if (isPotion(card)) return Math.max(0, value - (faces(state, "bitter") ? BITTER : 0));
    const crypt = faces(state, "crypt") && suitOf(card) === SPADES && value < CRYPT_UNDER ? 1 : 0;
    return value + crypt + (place === state.kept ? state.grown : 0);
}

/** Whether the weapon can hit the monster in a place. */
export function canStrike(state: State, place: number): boolean {
    if (!state.weapon || !isMonster(state.room[place])) return false;
    const strong = strength(state, place);
    return strong < state.edge || (strong === state.edge && owns(state, "grip"));
}

/** The health that a fight costs. The table shows it before the player decides. */
export function woundOf(state: State, place: number, armed: boolean): number {
    const off = armed ? state.weapon : owns(state, "gloves") ? GLOVES : 0;
    const wound = Math.max(0, strength(state, place) - off);
    return wound > 0 && !state.wounded && owns(state, "salt") ? Math.max(0, wound - SALT) : wound;
}

/** The edge that the weapon has after it killed the monster in a place. */
export function edgeAfter(state: State, place: number): number {
    const strong = strength(state, place);
    return owns(state, "butcher") && strong <= BUTCHER_MOST ? state.edge : strong;
}

export function canAvoid(state: State): boolean {
    if (state.over || state.touched || !state.deck.length) return false;
    if (state.barred || (faces(state, "sealed") && state.fled >= SEALED_MOST)) return false;
    if (faces(state, "hunger") && state.health <= HUNGER) return false;
    return state.avoided < (owns(state, "crowbar") ? 2 : 1);
}

/** All that the player can do. */
export function actionsOf(state: State): Action[] {
    if (state.over) return [];
    const actions: Action[] = canAvoid(state) ? [{ type: "avoid" }] : [];
    state.room.forEach((card, place) => {
        if (!card) return;
        actions.push({ type: "take", place, armed: false });
        if (canStrike(state, place)) actions.push({ type: "take", place, armed: true });
    });
    return actions;
}

/** Do one thing. An action that the rules don't allow changes nothing. */
export function play(before: State, action: Action): { state: State; happened: Happening[] } {
    const state: Draft = { ...before };
    const happened: Happening[] = [];
    if (action.type === "avoid") {
        if (canAvoid(before)) avoid(state, happened);
    } else if (!before.over && before.room[action.place]) {
        if (!action.armed || canStrike(before, action.place)) {
            take(state, action.place, action.armed, happened);
        }
    }
    return { state, happened };
}

function avoid(state: Draft, happened: Happening[]): void {
    happened.push({ type: "avoided" });
    state.deck = [...state.deck, ...state.room];
    state.seen += ROOM_SIZE;
    state.room = [0, 0, 0, 0];
    state.kept = -1;
    state.grown = 0;
    state.avoided++;
    state.fled++;
    if (faces(state, "hunger")) {
        state.health -= HUNGER;
        happened.push({ type: "hungered", wound: HUNGER });
    }
    deal(state, happened);
}

function take(state: Draft, place: number, armed: boolean, happened: Happening[]): void {
    const card = state.room[place];
    state.lastPotion = 0;
    if (isWeapon(card)) equip(state, place, happened);
    else if (isPotion(card)) drink(state, place, happened);
    else fight(state, place, armed, happened);
    state.room = state.room.map((other, i) => (i === place ? 0 : other));
    state.touched = true;
    state.left--;
    if (state.health <= 0) {
        state.health = 0;
        state.over = "died";
        happened.push({ type: "died" });
    } else if (state.left === 0) {
        leaveRoom(state, happened);
    }
}

function equip(state: Draft, place: number, happened: Happening[]): void {
    state.weapon = strength(state, place);
    state.weaponCard = state.room[place];
    state.edge = SHARP;
    state.slain = [];
    happened.push({ type: "equipped", place });
}

function drink(state: Draft, place: number, happened: Happening[]): void {
    const value = strength(state, place);
    // As the last card it counts for the score even when it is wasted
    state.lastPotion = value;
    if (!state.drank) {
        const by = Math.min(value, healthMost(state.law) - state.health);
        state.health += by;
        state.drank = true;
        happened.push({ type: "healed", place, by });
    } else if (owns(state, "cork") && value >= CORK_LEAST && !state.corked) {
        state.corked = value;
        happened.push({ type: "corked", place });
    } else {
        happened.push({ type: "spilled", place });
    }
}

function fight(state: Draft, place: number, armed: boolean, happened: Happening[]): void {
    const card = state.room[place];
    const wound = woundOf(state, place, armed);
    state.health -= wound;
    if (wound > 0) state.wounded = true;
    happened.push({ type: "slain", place, armed, wound });
    if (state.health <= 0 && owns(state, "candle") && !state.candleUsed) {
        state.health = 1;
        state.candleUsed = true;
        happened.push({ type: "saved" });
    }
    if (!armed) return;
    // Each kill on the same weapon pays 1 more than the one before, and the first one nothing
    const gold = state.slain.length * (owns(state, "purse") ? 2 : 1);
    if (gold && state.health > 0) {
        state.gold += gold;
        happened.push({ type: "paid", gold });
    }
    state.edge = edgeAfter(state, place);
    state.slain = [...state.slain, card];
}

/** All cards that had to be faced are: on to the next room, or out. */
function leaveRoom(state: Draft, happened: Happening[]): void {
    const kept = state.room.findIndex((card) => card > 0);
    if (kept < 0 && !state.deck.length) {
        state.over = "won";
        happened.push({ type: "won" });
        return;
    }
    if (kept !== state.kept) state.grown = 0;
    state.kept = kept;
    state.avoided = 0;
    state.barred = false;
    if (kept >= 0) leaveBehind(state, kept, happened);
    deal(state, happened);
}

/** The court of a descent doesn't like to be left behind. */
function leaveBehind(state: Draft, place: number, happened: Happening[]): void {
    const card = state.room[place];
    if (hasTrait(state, card, JACK) && state.gold) {
        const gold = Math.min(THEFT, state.gold);
        state.gold -= gold;
        happened.push({ type: "robbed", gold });
    } else if (hasTrait(state, card, QUEEN)) {
        state.grown += GROWTH;
        happened.push({ type: "grew", place });
    } else if (hasTrait(state, card, KING)) {
        state.barred = true;
        happened.push({ type: "barred" });
    } else if (hasTrait(state, card, ACE)) {
        // It hurts but doesn't kill
        const wound = Math.min(TOLL, state.health - 1);
        state.health -= wound;
        if (wound) happened.push({ type: "reaped", wound });
    }
}

/** Fill the room from the deck. A room that can't be filled is the last, and all of it is faced. */
function deal(state: Draft, happened: Happening[]): void {
    const room = [...state.room];
    const places: number[] = [];
    let at = 0;
    for (let place = 0; place < ROOM_SIZE; place++) {
        if (room[place] || at >= state.deck.length) continue;
        room[place] = state.deck[at++];
        places.push(place);
    }
    state.room = room;
    state.deck = state.deck.slice(at);
    state.seen = Math.min(state.seen, state.deck.length);
    const cards = room.filter(Boolean).length;
    state.left = cards === ROOM_SIZE ? ROOM_SIZE - 1 : cards;
    state.touched = false;
    state.drank = false;
    state.wounded = false;
    happened.push({ type: "dealt", places });
    if (state.corked) {
        const by = Math.min(state.corked, healthMost(state.law) - state.health);
        state.health += by;
        state.corked = 0;
        happened.push({ type: "uncorked", by });
    }
}

/**
 * The score of the first rules: the health at the end, and a last potion on top of full health. Who
 * died gets the monsters still in the deck, as a number below 0.
 */
export function scoreOf(state: State): number {
    if (state.over === "won") {
        return state.health + (state.health === healthMost(state.law) ? state.lastPotion : 0);
    }
    return -state.deck.reduce((sum, card) => sum + (isMonster(card) ? valueOf(card) : 0), 0);
}
