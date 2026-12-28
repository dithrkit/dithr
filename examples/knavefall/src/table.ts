// The table: the room, what the player points at, and what each way through a card would cost.

import { ACE, isPotion, isWeapon, JACK, KING, QUEEN, valueOf } from './cards';
import { printAt, printBold } from './fonts';
import { act, canUndo, game, undo } from './game';
import { text } from './lang';
import { isIn, layout, updateLayout, type Rect } from './layout';
import {
    after,
    beginShake,
    drawMotion,
    endShake,
    finish,
    fly,
    isMoving,
    rise,
    shake,
    slash,
    updateMotion,
} from './motion';
import {
    drawDescent,
    drawPanel,
    drawRelicTip,
    drawSides,
    goldPlace,
    heartPlace,
    relicPlace,
    risePlace,
    showState,
    stripPlace,
    weaponPlace,
} from './panel';
import {
    canAvoid,
    canStrike,
    hasTrait,
    healthMost,
    strength,
    woundOf,
    type Action,
    type Happening,
    type State,
} from './rules';
import {
    CARD_H,
    CARD_W,
    DECK_H,
    DECK_W,
    DIM,
    drawCard,
    drawFloor,
    drawShadow,
    GOLD,
    HAND_W,
    INK,
    RAMP,
    slab,
    TEXT,
} from './sheet';
import { play, type Sound } from './sound';

/** How far the card that is pointed at rises. */
const RISE = 7;
const ROW = 17;
const BOX_W = 110;
/** The size of a card in the deck and in the hand, as a part of a whole one. */
const DECK_SIZE = DECK_H / CARD_H;
const HAND_SIZE = HAND_W / CARD_W;
const STRIP_SIZE = 0.3;

/** The card that is pointed at, or -1, and whether it is to be fought with the weapon. */
const pick = { place: -1, armed: false };
/** Whether the mouse moves the pick. Keys and fingers leave it where it is. */
let byMouse = true;
/** Seconds until the card in each place is there to be seen. */
const arrives = [0, 0, 0, 0];
let ended = false;

/** One way to face a card. */
interface Way {
    armed: boolean;
    label: string;
    effect: string;
    colour: number;
    open: boolean;
}

function waysFor(state: State, place: number): Way[] {
    const card = state.room[place];
    if (isWeapon(card)) {
        const effect = `${strength(state, place)}`;
        return [{ armed: false, label: text.equip, effect, colour: RAMP.steel[2], open: true }];
    }
    if (isPotion(card)) {
        const by = healOf(state, place);
        const label = state.drank ? text.pour : text.drink;
        const colour = by ? RAMP.blood[3] : DIM;
        return [{ armed: false, label, effect: `+${by}`, colour, open: true }];
    }
    const stays = costOfLeaving(state, card);
    const more = stays ? [stays] : [];
    const fight = (armed: boolean): Way => {
        const wound = woundOf(state, place, armed);
        const effect = wound >= state.health ? text.deadly : wound ? `-${wound}` : '0';
        const label = armed ? text.weapon(valueOf(state.weaponCard)) : text.bare;
        const colour = wound ? RAMP.blood[armed ? 3 : 2] : RAMP.moss[2];
        return { armed, label, effect, colour, open: true };
    };
    if (!state.weapon) return [fight(false), ...more];
    if (canStrike(state, place)) return [fight(true), fight(false), ...more];
    const label = text.dull;
    return [fight(false), { armed: true, label, effect: '', colour: DIM, open: false }, ...more];
}

/** What the court of a descent does when a card is the one that is left for the next room. */
function costOfLeaving(state: State, card: number): Way | undefined {
    if (!hasTrait(state, card, valueOf(card))) return undefined;
    const effects: Record<number, string> = {
        [JACK]: text.steals,
        [QUEEN]: text.grows,
        [KING]: text.bars,
        [ACE]: text.reaps,
    };
    const effect = effects[valueOf(card)];
    return { armed: false, label: text.ifLeft, effect, colour: GOLD, open: false };
}

const healOf = (state: State, place: number): number =>
    state.drank ? 0 : math.min(strength(state, place), healthMost(state.law) - state.health);

/** The health after what is pointed at, for the bar, and a line on it. */
export function outlook(): { health: number; line: string } {
    const { state } = game;
    const { place, armed } = pick;
    const card = state.room[place];
    if (!card) return { health: state.health, line: roomLine(state) };
    if (isWeapon(card)) {
        const line = state.weapon ? text.swap(valueOf(state.weaponCard)) : text.first;
        return { health: state.health, line };
    }
    if (isPotion(card)) {
        const by = healOf(state, place);
        return { health: state.health + by, line: state.drank ? text.second : text.heals(by) };
    }
    const health = state.health - woundOf(state, place, armed);
    return { health, line: text.left(health) };
}

function roomLine(state: State): string {
    if (state.over) return '';
    if (state.touched) return text.face(state.left);
    if (!state.deck.length) return text.faceLast;
    if (canAvoid(state)) return text.faceNew;
    if (state.barred) return text.faceKing;
    return state.avoided ? text.faceBarred : text.faceSealed;
}

export function openTable(): void {
    finish();
    // A daily dungeon that is done opens at its end
    ended = game.state.over !== '';
    pick.place = -1;
    showState(game.state);
    const places = game.state.room.map((card, i) => (card ? i : -1)).filter((i) => i >= 0);
    if (ended) arrives.fill(0);
    else dealTo(places, 0.1);
}

/** Whether the dungeon is over and all has been shown. */
export const isEnded = (): boolean => ended;

const middle = (place: number): [number, number] => {
    const { x, y } = layout.cards[place];
    return [x + CARD_W / 2, y + CARD_H / 2];
};

const deckMiddle = (): [number, number] => [layout.deck.x + DECK_W / 2, layout.deck.y + DECK_H / 2];

/** Send cards from the deck to their places. Gives back when the last one is there. */
function dealTo(places: number[], start: number): number {
    const each = 0.08;
    const time = 0.28;
    places.forEach((place, i) => {
        const wait = start + i * each;
        arrives[place] = wait + time;
        const size = [DECK_SIZE, 1] as const;
        const card = game.state.room[place];
        fly({ card, wait, time, from: deckMiddle(), to: middle(place), size, turns: true });
        after(wait, () => play('deal'));
    });
    return places.length ? start + (places.length - 1) * each + time : start;
}

/** Show what happened, one after the other. */
function show(before: State, happened: Happening[]): void {
    const state = game.state;
    let at = 0;
    for (const one of happened) {
        if (one.type === 'slain') at = showFight(before, one.place, one.armed, one.wound);
        else if (one.type === 'equipped') at = showEquip(before, one.place);
        else if (one.type === 'healed') at = showDrink(before, one.place, one.by);
        else if (one.type === 'spilled') at = showWaste(before, one.place);
        else if (one.type === 'avoided') at = showAvoid(before);
        else if (one.type === 'dealt') at = dealTo(one.places, at);
        else if (one.type === 'corked') at = showCork(before, one.place);
        else if (one.type === 'won' || one.type === 'died') {
            const sound = one.type;
            after(at + 0.25, () => play(sound));
            after(at + 0.8, () => (ended = true));
        } else at = showMore(one, at);
        if (one.type !== 'dealt') after(at, () => showState(state));
    }
}

/** What only a descent has. Gives back when to go on. */
function showMore(one: Happening, at: number): number {
    const tell = (words: string, place: [number, number], colour: number, sound?: Sound): void => {
        after(at, () => {
            rise(words, ...place, colour);
            if (sound) play(sound);
        });
    };
    const over = middleOfRoom();
    if (one.type === 'paid') tell(`+${one.gold}`, goldPlace(), GOLD, 'coin');
    if (one.type === 'uncorked') tell(`+${one.by}`, risePlace(), RAMP.gold[3], 'drink');
    if (one.type === 'saved') tell(text.saved, over, GOLD, 'take');
    if (one.type === 'hungered') tell(`-${one.wound}`, risePlace(), RAMP.blood[3], 'hurt');
    if (one.type === 'robbed') tell(`-${one.gold}`, goldPlace(), RAMP.blood[3], 'waste');
    if (one.type === 'grew') tell(text.grows, middle(one.place), RAMP.dusk[2], 'waste');
    if (one.type === 'barred') tell(text.barred, over, GOLD, 'waste');
    if (one.type === 'reaped') tell(`-${one.wound}`, risePlace(), RAMP.blood[3], 'hurt');
    // The court takes its due before the next cards come
    const waits = ['robbed', 'grew', 'barred', 'reaped'].includes(one.type);
    return waits ? at + 0.3 : at;
}

function middleOfRoom(): [number, number] {
    const [first, , , last] = layout.cards;
    return [(first.x + last.x + CARD_W) / 2, (first.y + last.y + CARD_H) / 2];
}

/** A second potion goes where the cork is, for the next room. */
function showCork(before: State, place: number): number {
    const time = 0.26;
    const to = relicPlace('cork');
    fly({ card: before.room[place], wait: 0, time, from: middle(place), to, size: [1, 0.15] });
    after(time, () => rise(text.corked, to[0], to[1] - 12, RAMP.gold[3]));
    play('drink');
    return time;
}

function showFight(before: State, place: number, armed: boolean, wound: number): number {
    const card = before.room[place];
    const from = middle(place);
    const [x, y] = from;
    if (armed) {
        slash(x, y);
        play('slash');
        const size = [1, STRIP_SIZE] as const;
        fly({ card, wait: 0.16, time: 0.24, from, to: stripPlace(), size, lies: true });
    } else {
        const down = [x, y + 26] as const;
        const size = [1, 1] as const;
        fly({ card, wait: 0, time: 0.1, from, to: down, size });
        const out = [x, layout.h + CARD_H] as const;
        fly({ card, wait: 0.1, time: 0.3, from: down, to: out, size, ease: 'easeInQuad' });
        after(0.1, () => play('punch'));
    }
    after(0.12, () => {
        if (!wound) return;
        const [riseX, riseY] = risePlace();
        rise(`-${wound}`, riseX, riseY, RAMP.blood[3]);
        play('hurt');
        shake();
    });
    return armed ? 0.4 : 0.3;
}

function showEquip(before: State, place: number): number {
    const to = weaponPlace();
    const time = 0.24;
    const small = [HAND_SIZE, HAND_SIZE] as const;
    if (before.weaponCard) {
        const out = [to[0], layout.h + CARD_H] as const;
        fly({ card: before.weaponCard, wait: 0, time, from: to, to: out, size: small });
    }
    const card = before.room[place];
    fly({ card, wait: 0, time, from: middle(place), to, size: [1, HAND_SIZE] });
    play('take');
    return time;
}

function showDrink(before: State, place: number, by: number): number {
    const time = 0.26;
    const to = heartPlace();
    fly({ card: before.room[place], wait: 0, time, from: middle(place), to, size: [1, 0.1] });
    after(time, () => rise(`+${by}`, ...risePlace(), RAMP.gold[3]));
    play('drink');
    return time;
}

function showWaste(before: State, place: number): number {
    const [x, y] = middle(place);
    const to = [x, layout.h + CARD_H] as const;
    const card = before.room[place];
    fly({ card, wait: 0, time: 0.35, from: [x, y], to, size: [1, 1], ease: 'easeInQuad' });
    rise(text.wasted, x, y, RAMP.paper[4]);
    play('waste');
    return 0.3;
}

function showAvoid(before: State): number {
    before.room.forEach((card, i) => {
        const size = [1, DECK_SIZE] as const;
        fly({
            card,
            wait: i * 0.04,
            time: 0.24,
            from: middle(i),
            to: deckMiddle(),
            size,
            lies: true,
        });
    });
    play('avoid');
    return 0.4;
}

function perform(action: Action): void {
    const before = game.state;
    const happened = act(action);
    if (!happened.length) return;
    arrives.fill(0);
    show(before, happened);
    if (byMouse || game.state.over) pick.place = -1;
    else pointAt(nearest(math.max(pick.place, 0)));
}

export function avoidRoom(): void {
    finish();
    perform({ type: 'avoid' });
}

export function takeBack(): void {
    finish();
    if (!undo()) return;
    arrives.fill(0);
    showState(game.state);
    if (pick.place >= 0) pointAt(pick.place);
    play('undo');
}

function take(): void {
    const { place, armed } = pick;
    if (!game.state.room[place]) return;
    perform({ type: 'take', place, armed: armed && canStrike(game.state, place) });
}

/** Point at the card in a place. The weapon is what most would fight with, if it can hit. */
function pointAt(place: number): void {
    pick.place = place;
    pick.armed = place >= 0 && canStrike(game.state, place);
}

/** The place itself if there is a card, or else the nearest one with a card, or -1. */
function nearest(place: number): number {
    const places = [0, 1, 2, 3].filter((i) => game.state.room[i]);
    places.sort((a, b) => math.abs(a - place) - math.abs(b - place));
    return places[0] ?? -1;
}

/** The box with the ways to face the card that is pointed at. */
function boxOf(place: number): Rect {
    const card = layout.cards[place];
    const h = waysFor(game.state, place).length * ROW + 6;
    // On a wide screen the first one stays clear of the avoided cards. Held upright, the box begins
    // on its own card, to end before the one below.
    const x = card.x + (layout.upright || place ? (CARD_W - BOX_W) / 2 : 0);
    const more = math.max(0, h - 2 * ROW - 6);
    return { x, y: card.y + CARD_H - RISE + (layout.upright ? -4 - more : 6), w: BOX_W, h };
}

export function updateTable(dt: number, open: boolean): void {
    updateLayout();
    updateMotion(dt);
    for (let i = 0; i < arrives.length; i++) arrives[i] = math.max(0, arrives[i] - dt);
    if (!open || game.state.over) return;
    updateKeys();
    updatePointer();
}

function updateKeys(): void {
    const step = Number(input.btnp('right')) - Number(input.btnp('left'));
    if (step) {
        byMouse = false;
        let place = pick.place < 0 ? (step > 0 ? -1 : 4) : pick.place;
        do place = (place + step + 4) % 4;
        while (!game.state.room[place]);
        pointAt(place);
        play('move');
    }
    [key.NUM1, key.NUM2, key.NUM3, key.NUM4].forEach((number, place) => {
        if (!key.btnp(number) || !game.state.room[place]) return;
        const again = place === pick.place && !byMouse;
        byMouse = false;
        if (again) confirm();
        else pointAt(place);
    });
    if (input.btnp('other') && pick.place >= 0 && canStrike(game.state, pick.place)) {
        pick.armed = !pick.armed;
        play('move');
    }
    if (input.btnp('take')) {
        if (pick.place >= 0) confirm();
        else pointAt(nearest(0));
        byMouse = false;
    }
    if (input.btnp('avoid')) avoidRoom();
    if (input.btnp('undo')) takeBack();
}

/** Face the card that is pointed at. What still moves is brought to its end first. */
function confirm(): void {
    finish();
    arrives.fill(0);
    take();
}

function updatePointer(): void {
    const x = mouse.x();
    const y = mouse.y();
    const finger = touch.count() > 0 || touch.released(0);
    if (finger) byMouse = false;
    else if (mouse.dx() || mouse.dy()) byMouse = true;
    const pressed = mouse.btnp();
    if (!byMouse && !pressed) return;

    // The box lies over the cards, so it is asked first
    const box = pick.place >= 0 ? boxOf(pick.place) : undefined;
    if (box && isIn(x, y, box)) {
        const way = waysFor(game.state, pick.place)[math.flr((y - box.y - 3) / ROW)];
        if (!way?.open) return;
        pick.armed = way.armed;
        if (pressed) confirm();
        return;
    }
    const over = layout.cards.findIndex(
        (card, i) => game.state.room[i] && isIn(x, y, { ...card, h: card.h + 6 }),
    );
    const was = pick.place;
    if (over !== was) pointAt(over);
    // A finger can't point without touching: its first touch does, and the second takes
    if (pressed && over >= 0 && (over === was || byMouse)) confirm();
}

export function drawTable(): void {
    const { state } = game;
    gfx.cls(RAMP.stone[0]);
    beginShake();
    const mid = layout.upright ? layout.x + 135 : layout.x + 240;
    drawFloor(mid, layout.y + (layout.upright ? 150 : 96));
    drawSides(state);
    state.room.forEach((card, i) => {
        if (!card || arrives[i] > 0) return;
        const { x, y } = layout.cards[i];
        const up = i === pick.place ? RISE : 0;
        drawShadow(x, y, CARD_W, CARD_H, 3 + up / 2);
        drawCard(card, strength(state, i), x, y - up, up ? GOLD : INK);
    });
    const ahead = outlook();
    drawPanel(ahead.health, ahead.line, isMoving());
    if (game.run) drawDescent(game.run);
    if (pick.place >= 0 && state.room[pick.place] && arrives[pick.place] <= 0) drawBox();
    if (game.run) drawRelicTip();
    drawMotion();
    endShake();
}

function drawBox(): void {
    const { x, y, w, h } = boxOf(pick.place);
    slab(x - 1, y - 1, w + 2, h + 2, INK);
    slab(x, y, w, h, RAMP.stone[1]);
    gfx.rectfill(x + 1, y, x + w - 2, y, GOLD);
    const ways = waysFor(game.state, pick.place);
    ways.forEach((way, i) => {
        const top = y + 4 + i * ROW;
        const alone = ways.filter(({ open }) => open).length === 1;
        const on = way.open && (alone || way.armed === pick.armed);
        if (on) slab(x + 3, top - 1, w - 6, ROW - 1, RAMP.stone[3]);
        const print = on ? printBold : printAt;
        print(way.label, x + 7, top + 1, on ? TEXT : DIM);
        printBold(way.effect, x + w - 7, top + 1, way.colour, 1);
    });
}

/** What the buttons beside the table can do now. */
export const canDo = (): { avoid: boolean; undo: boolean } => ({
    avoid: canAvoid(game.state),
    undo: canUndo(),
});
