// Where each picture is in sprites.hex, and the ramps of palette.hex, each from dark to light.

import { CLUBS, DIAMONDS, HEARTS, isMonster, isPotion, SPADES, suitOf, valueOf } from './cards';
import { RELICS } from './descent';
import type { Danger, Relic } from './rules';

/** The colours, as numbers of the palette. */
export const RAMP = {
    stone: [1, 2, 3, 4, 5, 6, 7],
    paper: [8, 9, 10, 11, 12],
    ink: [13, 14, 15],
    moss: [16, 17, 18],
    dusk: [19, 20, 21],
    steel: [22, 23, 24, 25],
    blood: [26, 27, 28, 29],
    gold: [30, 31, 32, 33],
} as const;

export const INK = RAMP.ink[0];
/** Words on the dark: what matters, and the rest. */
export const TEXT = RAMP.paper[4];
export const DIM = RAMP.paper[1];
export const GOLD = RAMP.gold[2];

export const CARD_W = 76;
export const CARD_H = 108;
/** The small cards: the weapon in the hand, and the deck. */
export const HAND_W = 46;
export const HAND_H = 64;
export const DECK_W = 44;
export const DECK_H = 62;

/** A picture in the sheet: its place and its size. */
type Picture = readonly [x: number, y: number, w: number, h: number];

const PAPER: Picture = [512, 168, CARD_W, CARD_H];
const PAPER_SMALL: Picture = [512, 280, HAND_W, HAND_H];
const BACK: Picture = [592, 168, CARD_W, CARD_H];
const BACK_SMALL: Picture = [562, 280, DECK_W, DECK_H];
const FLOOR: Picture = [0, 168, 512, 288];
/** The middle of the light on the floor. */
const LIGHT_X = 256;
const LIGHT_Y = 118;
/** The name in letters of its own, with room for its last letters to fall. */
const NAME: Picture = [620, 458, 260, 60];
const ICON_X = 672;
const ICON_Y = 168;
const ICON = 24;
const PIP_Y = 220;
const PIP = 6;

/** What is on the cards: 13 in a row, monsters, then weapons, then potions. */
const ART_ROW = 13;
const ART_H = 84;
/** Where a card's picture begins, under the number. */
const ART_TOP = CARD_H - ART_H;
const WEAPONS_FROM = 13;
const POTIONS_FROM = 22;

function artOf(card: number): number {
    const value = valueOf(card);
    if (isMonster(card)) return value - 2;
    if (isPotion(card)) return POTIONS_FROM + (value < 5 ? 0 : value < 8 ? 1 : 2);
    return WEAPONS_FROM + value - 2;
}

/** The monsters are drawn for clubs. On spades their green is violet. */
function colourFor(card: number): void {
    if (suitOf(card) !== SPADES) return;
    RAMP.moss.forEach((colour, i) => gfx.pal(colour, RAMP.dusk[i]));
}

function draw([sx, sy, w, h]: Picture, x: number, y: number, dw = w, dh = h): void {
    gfx.sspr(sx, sy, w, h, x, y, dw, dh);
}

/** The colour of a suit: 0 for on paper, 1 for on the dark. */
export function suitColour(suit: number, tone = 0): number {
    if (suit === HEARTS) return RAMP.blood[1 + tone];
    if (suit === DIAMONDS) return RAMP.steel[1 + tone];
    return tone || suit === CLUBS ? RAMP[suit === CLUBS ? 'moss' : 'dusk'][1 + tone] : INK;
}

export function drawPip(suit: number, x: number, y: number, tone = 0): void {
    gfx.sspr(ICON_X + (suit - 1) * 8, PIP_Y + tone * 8, PIP, PIP, x, y);
}

/** Draw a picture of the icons with its middle at a place. */
export function drawIcon(n: number, x: number, y: number): void {
    draw([ICON_X + n * ICON, ICON_Y, ICON, ICON], x - ICON / 2, y - ICON / 2);
}
export const HEART = 0;
export const COIN = 1;
const RELICS_FROM = 2;

const SLOT = 24;

/** The picture of a relic in its frame, which is gold for one that the player has. */
export function drawSlot(relic: Relic, x: number, y: number, lit = false): void {
    slab(x - 1, y - 1, SLOT + 2, SLOT + 2, lit ? GOLD : INK);
    slab(x, y, SLOT, SLOT, RAMP.stone[2]);
    drawIcon(RELICS_FROM + RELICS.indexOf(relic), x + SLOT / 2, y + SLOT / 2);
}

export const DOOR_W = 102;
export const DOOR_H = 126;
const DOOR_Y = 457;
/** The doors in the sheet. The first floor has the one without a danger. */
const DOORS: (Danger | undefined)[] = [undefined, 'crypt', 'sealed', 'rust', 'bitter', 'hunger'];

export function drawDoor(danger: Danger | undefined, x: number, y: number): void {
    draw([DOORS.indexOf(danger) * DOOR_W, DOOR_Y, DOOR_W, DOOR_H], x, y);
}

/** A coin with a number before it, whose right side is at x. */
export function printGold(
    gold: number | string,
    x: number,
    y: number,
    colour: number = GOLD,
): void {
    gfx.font('sm', 'mavee', 'bold');
    const w = gfx.textWidth(`${gold}`);
    gfx.font('sm');
    printBold(`${gold}`, x, y, colour, 1);
    drawIcon(COIN, x - w - 7, y + 4);
}

export function drawName(midX: number, y: number): void {
    draw(NAME, math.flr(midX - NAME[2] / 2), y);
}

export function drawFloor(midX: number, midY: number): void {
    draw(FLOOR, math.flr(midX) - LIGHT_X, math.flr(midY) - LIGHT_Y);
}

/** The number of a card and its suit, in its corner. */
function drawCorner(card: number, label: number, x: number, y: number, small: boolean): void {
    const suit = suitOf(card);
    gfx.font(small ? 'md' : 'xl', 'mavee', 'bold');
    const red = suit === HEARTS || suit === DIAMONDS;
    gfx.print(`${label}`, x + (small ? 4 : 5), y + (small ? 3 : 2), red ? suitColour(suit) : INK);
    drawPip(suit, x + (small ? 5 : 6), y + (small ? 18 : 23));
    gfx.font('sm');
}

/** The dark that a card throws on the floor. */
export function drawShadow(x: number, y: number, w: number, h: number, far: number): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(x + far, y + far + 1, x + w + far, y + h + far, RAMP.stone[0]);
    gfx.fillp();
}

/** A card with its face up. `label` is the number that counts for it now. */
export function drawCard(
    card: number,
    label: number,
    x: number,
    y: number,
    edge: number = INK,
): void {
    const left = math.flr(x);
    const top = math.flr(y);
    outline(left, top, CARD_W, CARD_H, edge);
    draw(PAPER, left, top);
    const art = artOf(card);
    colourFor(card);
    draw(
        [(art % ART_ROW) * CARD_W, math.flr(art / ART_ROW) * ART_H, CARD_W, ART_H - 1],
        left,
        top + ART_TOP,
    );
    gfx.pal();
    drawCorner(card, label, left, top, false);
}

/** A card in a smaller size, of which the picture shows its upper part. */
export function drawHandCard(card: number, label: number, x: number, y: number): void {
    const left = math.flr(x);
    const top = math.flr(y);
    outline(left, top, HAND_W, HAND_H, INK);
    draw(PAPER_SMALL, left, top);
    const art = artOf(card);
    const side = (CARD_W - HAND_W) / 2 + 1;
    const high = 46;
    colourFor(card);
    draw(
        [(art % ART_ROW) * CARD_W + side, math.flr(art / ART_ROW) * ART_H, HAND_W - 2, high],
        left + 1,
        top + HAND_H - high - 1,
    );
    gfx.pal();
    drawCorner(card, label, left, top, true);
}

/**
 * A card on its way: any size, and turned by a part of the whole. At 0 its back shows, at 1 its face.
 */
export function drawTurning(
    card: number,
    midX: number,
    midY: number,
    size: number,
    turned: number,
): void {
    const face = turned > 0.5;
    const w = math.max(1, math.round(CARD_W * size * math.abs(turned * 2 - 1)));
    const h = math.round(CARD_H * size);
    const x = math.round(midX - w / 2);
    const y = math.round(midY - h / 2);
    gfx.rectfill(x - 1, y - 1, x + w, y + h, INK);
    draw(face ? PAPER : BACK, x, y, w, h);
    if (!face) return;
    const art = artOf(card);
    const top = math.round(ART_TOP * size);
    colourFor(card);
    draw(
        [(art % ART_ROW) * CARD_W, math.flr(art / ART_ROW) * ART_H, CARD_W, ART_H],
        x,
        y + top,
        w,
        h - top,
    );
    gfx.pal();
    if (turned === 1 && size === 1) drawCorner(card, valueOf(card), x, y, false);
}

/** The deck, as high as the cards that are in it. */
export function drawDeck(cards: number, x: number, y: number): void {
    const layers = math.min(math.ceil(cards / 9), 5);
    for (let i = layers - 1; i >= 0; i--) {
        outline(x + i, y + i, DECK_W, DECK_H, INK);
        draw(BACK_SMALL, x + i, y + i);
    }
}

/** A narrow card that shows only its corner. */
export const STRIP_W = 30;
export const STRIP_H = 16;
export function drawStrip(card: number, x: number, y: number): void {
    outline(x, y, STRIP_W, STRIP_H, INK);
    slab(x, y, STRIP_W, STRIP_H, RAMP.paper[3]);
    const suit = suitOf(card);
    gfx.font('md', 'mavee', 'bold');
    const red = suit === HEARTS || suit === DIAMONDS;
    gfx.print(`${valueOf(card)}`, x + 3, y + 1, red ? suitColour(suit) : INK);
    gfx.font('sm');
    drawPip(suit, x + STRIP_W - 9, y + 5);
}

/** A filled box without its corners. */
export function slab(x: number, y: number, w: number, h: number, colour: number): void {
    gfx.rectfill(x + 1, y, x + w - 2, y + h - 1, colour);
    gfx.rectfill(x, y + 1, x + w - 1, y + h - 2, colour);
}

function outline(x: number, y: number, w: number, h: number, colour: number): void {
    slab(x - 1, y - 1, w + 2, h + 2, colour);
}

/** A box for words, with a light upper edge. */
export function panel(x: number, y: number, w: number, h: number): void {
    slab(x - 1, y - 1, w + 2, h + 2, INK);
    slab(x, y, w, h, RAMP.stone[1]);
    gfx.rectfill(x + 1, y, x + w - 2, y, RAMP.stone[4]);
}

/** Print with a side of the text at x: 0 its left, 0.5 its middle, 1 its right. */
export function printAt(text: string, x: number, y: number, colour: number, side = 0): void {
    gfx.print(text, math.flr(x - gfx.textWidth(text) * side), y, colour);
}

export function printBold(text: string, x: number, y: number, colour: number, side = 0): void {
    gfx.font('sm', 'mavee', 'bold');
    printAt(text, x, y, colour, side);
    gfx.font('sm');
}
