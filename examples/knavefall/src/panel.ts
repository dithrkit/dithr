// What lies around the room: the deck, what is still in it, and the panel with the health and the weapon.

import { CLUBS, DIAMONDS, HEARTS, SPADES, suitOf } from './cards';
import { FLOOR_COUNT, type Descent } from './descent';
import { game } from './game';
import { isIn, layout } from './layout';
import { healthMost, SHARP, type Relic, type State } from './rules';
import {
    DECK_W,
    DIM,
    drawDeck,
    drawHandCard,
    drawIcon,
    drawPip,
    drawSlot,
    drawStrip,
    GOLD,
    HAND_H,
    HAND_W,
    HEART,
    panel,
    printAt,
    printBold,
    printGold,
    RAMP,
    slab,
    STRIP_W,
    TEXT,
} from './sheet';
import { DANGER_TEXTS, RELIC_TEXTS, text } from './text';

/** How wide the bar of the health is. */
const BAR_W = 122;
const STRIPS_MOST = 3;
const LANTERN = 2;

/** What the panel shows. It is behind the rules by as long as a card takes to get there. */
let shown: State = game.state;

export function showState(state: State): void {
    shown = state;
}

/** Where cards fly to, each a middle. */
export const heartPlace = (): [number, number] => [layout.health.x + 40, layout.health.y + 14];
/** Where the health's changes rise, over the panel. */
export const risePlace = (): [number, number] => [layout.health.x + 40, layout.panel.y - 4];
export const weaponPlace = (): [number, number] => [
    layout.hand.x + HAND_W / 2,
    layout.hand.y + HAND_H / 2,
];
export const stripPlace = (): [number, number] => [layout.hand.x + 70, layout.hand.y + 12];

export function drawSides(state: State): void {
    const { deck, avoided, toCome } = layout;
    drawDeck(state.deck.length, deck.x, deck.y);
    const count = state.deck.length ? text.cards(state.deck.length) : text.noCards;
    printAt(count, deck.x + DECK_W / 2 + 1, deck.y + 72, RAMP.paper[3], 0.5);
    // The lantern shines through the backs of the next two
    if (state.law.relics.includes('lantern')) {
        state.deck.slice(0, LANTERN).forEach((card, i) => {
            drawStrip(card, deck.x + (DECK_W - STRIP_W) / 2, deck.y + 12 + i * 21);
        });
    }

    // The avoided rooms are the last cards of the deck, and the player has seen them
    const known = state.deck.slice(state.deck.length - state.seen);
    if (known.length) {
        const wide = avoided.across * (STRIP_W + 3) - 3;
        const side = layout.upright ? 0 : 0.5;
        printAt(text.avoided, avoided.x + wide * side, avoided.y - 15, DIM, side);
        known.slice(0, avoided.most).forEach((card, i) => {
            const row = math.flr(i / avoided.across);
            drawStrip(card, avoided.x + (i % avoided.across) * (STRIP_W + 3), avoided.y + row * 20);
        });
        const more = known.length - avoided.most;
        if (more > 0) {
            const x = avoided.x + wide * (layout.upright ? 1 : 0.5);
            const y = avoided.y + (layout.upright ? -15 : 82);
            printAt(text.more(more), x, y, DIM, layout.upright ? 1 : 0.5);
        }
    }

    panel(toCome.x, toCome.y, toCome.w, toCome.h);
    const middle = toCome.x + toCome.w / 2;
    if (!layout.upright) printAt(text.toCome, middle, toCome.y + 4, DIM, 0.5);
    [SPADES, CLUBS, DIAMONDS, HEARTS].forEach((suit, i) => {
        const y = toCome.y + (layout.upright ? 8 : 22) + i * (layout.upright ? 21 : 17);
        drawPip(suit, toCome.x + 7, y, 1);
        const left = state.deck.filter((card) => suitOf(card) === suit).length;
        printBold(`${left}`, toCome.x + toCome.w - 7, y, left ? TEXT : DIM, 1);
    });
}

/** Where gold comes from and goes to. */
export const goldPlace = (): [number, number] => [
    layout.bar.x + layout.bar.w - 10,
    layout.bar.y + 16,
];
export const relicPlace = (relic: Relic): [number, number] => {
    const { x, y } = layout.relics[math.max(0, shown.law.relics.indexOf(relic))];
    return [x + 12, y + 12];
};

/** What a descent has more: the floor with its danger, the gold and the relics. */
export function drawDescent(run: Descent): void {
    const { x, y, w } = layout.bar;
    // Once a floor is done the descent is at the next one already
    const n = game.state.over === 'won' ? run.floor : run.floor + 1;
    const floor = layout.upright ? text.floorShort(n) : text.floor(n, FLOOR_COUNT);
    printBold(floor, x, y, TEXT);
    const [danger] = shown.law.dangers;
    if (danger) {
        const [name, , , line] = DANGER_TEXTS[danger];
        const long = layout.upright ? line : `${name}: ${line.toLowerCase()}`;
        printAt(long, x + (layout.upright ? 48 : 84), y, DIM);
    }
    printGold(shown.gold, x + w, y);
    shown.law.relics.forEach((relic, i) => {
        const place = layout.relics[i];
        drawSlot(relic, place.x, place.y);
        if (relic === 'candle' && shown.candleUsed) {
            gfx.fillp(0x5a5a);
            gfx.rectfill(place.x, place.y, place.x + 23, place.y + 23, RAMP.stone[1]);
            gfx.fillp();
        }
        if (relic === 'cork' && shown.corked) {
            printBold(`${shown.corked}`, place.x + 23, place.y + 13, RAMP.blood[3], 1);
        }
    });
}

/** What the relic does that the pointer is on. */
export function drawRelicTip(): void {
    const i = layout.relics.findIndex((place) => isIn(mouse.x(), mouse.y(), place));
    if (i < 0 || i >= shown.law.relics.length) return;
    const [name, ...lines] = RELIC_TEXTS[shown.law.relics[i]];
    const w = lines.reduce((most, line) => math.max(most, gfx.textWidth(line)), 60) + 14;
    const h = 20 + lines.length * 11;
    const place = layout.relics[i];
    const x = math.min(place.x + 24, layout.w - 4) - w;
    panel(x, place.y - h - 4, w, h);
    printBold(name, x + 7, place.y - h, TEXT);
    lines.forEach((line, k) => printAt(line, x + 7, place.y - h + 12 + k * 11, DIM));
}

/** `ahead` is the health after what the player points at, and `line` says what that does. */
export function drawPanel(ahead: number, line: string, moving: boolean): void {
    const { x, y, w, h } = layout.panel;
    panel(x, y, w, h);
    drawHealth(moving ? shown.health : ahead, moving ? '' : line);
    drawWeapon();
}

function drawHealth(ahead: number, line: string): void {
    const { x, y } = layout.health;
    const { health } = shown;
    const most = healthMost(shown.law);
    drawIcon(HEART, x + 14, y + 13);
    gfx.font('xl', 'mavee', 'bold');
    const low = health <= 5;
    const end = x + 32 + gfx.textWidth(`${health}`);
    gfx.print(`${health}`, x + 32, y + 2, low ? RAMP.blood[3] : TEXT);
    gfx.font('sm');
    printAt(text.ofHealth(most), end + 6, y + 10, DIM);
    // One piece for each point: what is there, what goes and what comes
    const step = math.flr(BAR_W / most);
    for (let i = 0; i < most; i++) {
        const left = x + i * step;
        const stays = i < math.min(health, ahead);
        const colour = stays ? RAMP.blood[2] : i < health ? GOLD : RAMP.stone[3];
        slab(left, y + 29, step - 1, 9, i >= health && i < ahead ? RAMP.blood[3] : colour);
        if (stays) gfx.rectfill(left + 1, y + 29, left + step - 3, y + 29, RAMP.blood[3]);
    }
    const colour = ahead <= 0 ? RAMP.blood[3] : ahead === health ? DIM : GOLD;
    gfx.printWrapped(line, x, y + 44, layout.upright ? 240 : BAR_W + 16, colour);
}

function drawWeapon(): void {
    const { x, y } = layout.hand;
    if (!shown.weapon) {
        // An empty place for one
        gfx.rect(x, y, x + HAND_W - 1, y + HAND_H - 1, RAMP.stone[3]);
        printBold(text.bareShort, x + HAND_W + 10, y + 26, DIM);
        return;
    }
    drawHandCard(shown.weaponCard, shown.weapon, x, y);
    const left = x + HAND_W + 10;
    const { slain, edge } = shown;
    slain.slice(-STRIPS_MOST).forEach((card, i) => {
        drawStrip(card, left + i * (STRIP_W + 3), y + 4);
    });
    if (slain.length) {
        const pay = slain.length * (shown.law.relics.includes('purse') ? 2 : 1);
        const line = game.run ? text.pays(pay) : text.kills(slain.length);
        printAt(line, left, y + 48, DIM);
    }
    const most = edge - 1;
    const hits = edge === SHARP ? text.sharp : most < 2 ? text.dull : text.hits(most);
    printBold(hits, left, y + 32, TEXT);
}
