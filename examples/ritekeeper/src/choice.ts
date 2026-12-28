// The choice of an upgrade when the keeper reaches a level or opens a chest: three pages of a spell book.
// The SDK's own controls (`uikit`) say what the arrows or WASD, a pad, the mouse or a finger do.

import * as uikit from '@dithrkit/sdk/uikit';
import { view } from './arena';
import { beginKit, followMouse } from './follow';
import { centred, drawPips } from './hud';
import { text } from './lang';
import { largeLetters, noteLetters, plainLetters, riteLetters } from './letters';
import { drawPage, write, writeLines } from './parchment';
import { run } from './run';
import {
    COL_CYAN,
    COL_EMBER,
    COL_FLAME,
    COL_GREEN,
    COL_MOSS,
    COL_PALE,
    COL_PAPER_DARK,
    COL_RED,
    COL_TEAL,
    PAGE,
    PAGE_ICON,
} from './sheet';
import { describe, drawOffers, take, UPGRADES, type Offer } from './upgrades';
import { play } from './sound';

const GAP = 14;
/** How many cards are side by side where three have no room, as on a phone held upright. */
const FEW = 2;
/** Seconds the cards take to rise, and until one can be chosen: whoever fights presses a lot. */
const RISES = 0.2;
const READY = 0.35;

let offers: Offer[] = [];
let clock = 0;
let ready = false;

export function resetChoice(): void {
    offers = [];
}

/** Let the choice go on while the fight waits. Call it in `_fixedUpdate` while `isChoosing`. */
export function updateChoice(dt: number): void {
    if (offers.length === 0) {
        offers = drawOffers();
        clock = 0;
        ready = false;
        return;
    }
    clock += dt;
}

function choose(offer: Offer): void {
    play(describe(offer).golden ? 'treasure' : 'take');
    take(offer);
    offers = [];
    // The levels come first
    if (run.picks > 0) run.picks--;
    else run.gifts--;
}

/** How wide or high so many cards are together, by the width or height of one. */
function room(count: number, size: number): number {
    return count * size + (count - 1) * GAP;
}

/** Draw the cards over the picture. */
export function drawChoice(): void {
    if (offers.length === 0) return;

    const most = room(offers.length, PAGE.w) <= view.w ? offers.length : FEW;
    const rows = math.ceil(offers.length / most);
    const y = math.flr((view.h - room(rows, PAGE.h)) / 2) + 16;
    // With two levels at once, the first choice is for the lower one
    largeLetters();
    if (run.picks > 0) centred(text.levelIs(run.level - run.picks + 1), y - 50, COL_CYAN);
    else centred(text.treasure, y - 50, COL_FLAME);
    riteLetters();
    centred(text.chooseOne, y - 24, COL_PALE);
    plainLetters();

    if (clock >= READY && !ready) {
        ready = true;
        uikit.setFocus('card0');
    }
    beginKit(true);
    const rise = math.flr(30 * math.max(0, 1 - clock / RISES) ** 2);
    let chosen: Offer | undefined;
    offers.forEach((offer, i) => {
        // The kit says what is pressed, and the page is drawn here in place of a button
        const id = `card${i}`;
        const row = math.flr(i / most);
        // A last row that is not full stands in the middle too
        const inRow = math.min(most, offers.length - row * most);
        const left = math.flr((view.w - room(inRow, PAGE.w)) / 2);
        const card = {
            x: left + (i % most) * (PAGE.w + GAP),
            y: y + row * (PAGE.h + GAP) + rise,
            w: PAGE.w,
            h: PAGE.h,
        };
        const press = uikit.control(id, card, { disabled: !ready }, describe(offer).name);
        if (press.pressed) chosen = offer;
        followMouse(id, ready && press.hover);
        const focused = uikit.focusShown() && uikit.focus() === id;
        drawCard(offer, card, ready && (press.hover || focused));
    });
    uikit.end();
    if (uikit.focusMoved()) play('move');
    if (chosen) choose(chosen);
}

/** The inks of the circles, plain and glowing: a weapon's, a charm's and the healing's. */
const INKS = {
    weapon: [COL_EMBER, COL_RED],
    charm: [COL_TEAL, COL_CYAN],
    heal: [COL_MOSS, COL_GREEN],
};

/** Draw an offer as a page of a spell book. The one that would be chosen is lifted, and its circle glows. */
function drawCard(offer: Offer, { x, y, w }: DithrRect, lit: boolean): void {
    const { name, icon, level, most, gives, golden } = describe(offer);
    const isHeal = offer === 'heal' || offer === 'blessing';
    const [ink, glow] = INKS[isHeal ? 'heal' : UPGRADES[offer].weapon ? 'weapon' : 'charm'];
    const top = lit ? y - 4 : y;
    const mid = x + w / 2;
    // The fight stands still, so the choice has the only thing that moves
    drawPage(x, top, lit && math.flr(clock * 3) % 2 === 0 ? glow : ink, lit, golden);
    gfx.spr(icon, x + PAGE_ICON.x - 8, top + PAGE_ICON.y - 8);

    riteLetters();
    write(name, mid, top + 81);
    noteLetters();
    if (most > 0) {
        write(
            golden ? text.isGolden : level === 1 ? text.isNew : text.levelIs(level),
            mid,
            top + 97,
        );
        const pips = most * 3 - 1;
        drawPips(math.flr(mid - pips / 2), top + 108, level, most, ink, COL_PAPER_DARK);
    }
    writeLines(gives, mid, top + 113, w - 22);
    plainLetters();
}
