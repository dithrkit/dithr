// The market between two floors, and the doors down. Before the first floor it has the gift and one
// door. Its parts are controls of the SDK's uikit, so that keys and a gamepad reach them all.

import * as uikit from '@dithrkit/sdk/uikit';

import { suitOf, valueOf } from './cards';
import {
    BOUNTIES,
    doors,
    FLOOR_COUNT,
    healthMostOf,
    monstersBelow,
    RELIC_PRICES,
    type Deal,
    type Descent,
    type Purchase,
} from './descent';
import { game, giveBack, makeDeal, offersHere, runBefore, undoDeal } from './game';
import { layout, type Rect } from './layout';
import type { Danger, Relic } from './rules';
import {
    DIM,
    DOOR_H,
    DOOR_W,
    drawDoor,
    drawFloor,
    drawIcon,
    drawSlot,
    drawStrip,
    GOLD,
    HEART,
    panel,
    printAt,
    printBold,
    printGold,
    RAMP,
    slab,
    STRIP_H,
    STRIP_W,
    TEXT,
} from './sheet';
import { play, type Sound } from './sound';
import { DANGER_TEXTS, nameOf, RELIC_TEXTS, text } from './text';

const ROW_H = 38;
const ROW_STEP = 41;
const DOOR_PANEL_W = 116;
const DOOR_PANEL_H = 64;

/** Whether the list of the monsters is open. */
let buying = false;
/** The door that was pressed once. Pressed again, it leads down: there is no way back from there. */
let chosen = -1;
/** The door that was gone through, and how far the way down is, from 0 to 1. */
let leaving = { door: -1, at: 0 };
const LEAVE_SECONDS = 0.55;

export function openMarket(): void {
    buying = false;
    chosen = -1;
    leaving = { door: -1, at: 0 };
}

/** Whether a list lies over the market, which the menu key closes first. */
export const isChoosing = (): boolean => buying;

/** Gives back whether the player is down on the next floor. */
export function updateMarket(dt: number): boolean {
    if (leaving.door < 0) return false;
    leaving.at += dt / LEAVE_SECONDS;
    if (leaving.at < 1) return false;
    return makeDeal({ type: 'enter', door: leaving.door });
}

function trade(deal: Deal, sound: Sound): void {
    chosen = -1;
    if (makeDeal(deal)) play(sound);
}

function takeBack(kind: Purchase): void {
    chosen = -1;
    if (giveBack(kind)) play('undo');
}

interface Places {
    head: [number, number];
    gold: [number, number];
    rows: Rect[];
    rest: Rect;
    buyOut: Rect;
    buttons: Rect[];
    /** The middle of each door, and where they begin. */
    doors: number[];
    doorTop: number;
}

function placesFor(count: number): Places {
    const { x, upright, w: across } = layout;
    const y = layout.y - (upright ? 10 : 0);
    const left = x + (upright ? 8 : 14);
    const w = upright ? 254 : 194;
    const top = y + (upright ? 40 : 46);
    const below = top + 3 * ROW_STEP;
    const buttonsY = upright ? y + 446 : y + 236;
    const half = math.flr((w - 6) / 2);
    const middle = upright ? math.flr(across / 2) : x + 348;
    const apart = upright ? 64 : 65;
    return {
        head: [left, y + (upright ? 4 : 8)],
        gold: [upright ? x + 260 : x + 466, y + (upright ? 6 : 10)],
        rows: [0, 1, 2].map((i) => ({ x: left, y: top + i * ROW_STEP, w, h: ROW_H })),
        rest: { x: left, y: below, w, h: ROW_H - 4 },
        buyOut: { x: left, y: below + ROW_H - 1, w, h: 20 },
        buttons: [0, 1].map((i) => ({ x: left + i * (half + 6), y: buttonsY, w: half, h: 22 })),
        doors: count === 1 ? [middle] : [middle - apart, middle + apart],
        doorTop: upright ? y + 230 : y + 28,
    };
}

/** Draws it all, and gives back whether the menu was asked for. */
export function drawMarket(): boolean {
    const { run } = game;
    if (!run) return false;
    const first = run.floor === 0;
    const dangers: (Danger | undefined)[] = first ? [undefined] : doors(run);
    const at = placesFor(dangers.length);

    gfx.cls(RAMP.stone[0]);
    drawFloor(layout.upright ? layout.x + 135 : layout.x + 340, at.doorTop + 72);
    const [headX, headY] = at.head;
    gfx.font('lg', 'mavee', 'bold');
    gfx.print(first ? text.gift : text.market, headX, headY, TEXT);
    gfx.font('sm');
    printAt(first ? text.giftHint : text.marketHint, headX, headY + 20, DIM);
    if (!first) printGold(run.gold, at.gold[0], at.gold[1]);

    offersHere().forEach((relic, i) => drawOffer(run, relic, at.rows[i]));
    if (!first) {
        drawRest(run, at.rest);
        drawBuyOut(run, at.buyOut);
    }
    dangers.forEach((danger, i) => drawWay(run, danger, i, at.doors[i], at.doorTop));
    const undone = { disabled: !game.dealt.length };
    if (uikit.button('market-undo', at.buttons[0], text.undo, undone).pressed && undoDeal()) {
        play('undo');
    }
    const menu = uikit.button('market-menu', at.buttons[1], text.menu).pressed;
    if (buying) drawMonsters(run);
    if (leaving.door >= 0) drawDark();
    return menu && leaving.door < 0;
}

/** A box that can be pressed. It has a gold edge when it is pointed at. */
function pressBox(id: string, rect: Rect, name: string, open: boolean): boolean {
    const { x, y, w, h } = rect;
    const res = uikit.control(id, rect, { disabled: !open }, name);
    const lit = uikit.focusLit(id) || (open && res.hover);
    panel(x, y, w, h);
    if (lit) gfx.rect(x - 1, y - 1, x + w, y + h, GOLD);
    return res.pressed && leaving.door < 0;
}

function drawOffer(run: Descent, relic: Relic, rect: Rect): void {
    const { x, y, w } = rect;
    const [name, ...lines] = RELIC_TEXTS[relic];
    const free = run.floor === 0;
    const price = RELIC_PRICES[relic];
    const mine = run.relics.includes(relic);
    // The one that was bought here goes back for its price, also when another is taken for it
    const had = runBefore()?.relics ?? [];
    const bought = run.relics.find((one) => !had.includes(one));
    const purse = run.gold + (bought ? RELIC_PRICES[bought] : 0);
    const open = free ? !mine : mine || price <= purse;
    if (pressBox(`relic-${relic}`, rect, name, open)) {
        if (mine) {
            takeBack('relic');
        } else {
            giveBack('relic');
            trade({ type: 'relic', relic }, free ? 'take' : 'coin');
        }
    }
    drawSlot(relic, x + 6, y + 7, mine);
    const bright = open || mine;
    printBold(name, x + 38, y + 3, bright ? TEXT : DIM);
    lines.forEach((line, i) => printAt(line, x + 38, y + 14 + i * 11, DIM));
    if (mine) printBold(free ? text.yours : text.giveBack, x + w - 6, y + 3, RAMP.moss[2], 1);
    else if (free) printBold(text.free, x + w - 6, y + 3, GOLD, 1);
    else printGold(price, x + w - 6, y + 3, open ? GOLD : DIM);
}

function drawRest(run: Descent, rect: Rect): void {
    const { x, y, w, h } = rect;
    const most = healthMostOf(run);
    const missing = most - run.health;
    const full = math.min(missing, run.gold);
    panel(x, y, w, h);
    drawIcon(HEART, x + 18, y + 18);
    printBold(text.rest, x + 38, y + 4, TEXT);
    printAt(text.restLine(run.health, most), x + 38, y + 17, DIM);
    const button = { y: y + 2, w: 26, h: 13 };
    const rested = restedHere(run);
    if (rested) {
        const back = { ...button, x: x + w - (missing ? 87 : 29) };
        if (uikit.button('rest-back', back, `-${rested}`).pressed) takeBack('rest');
    }
    if (!missing) return;
    const one = { ...button, x: x + w - 58 };
    const all = { ...button, x: x + w - 29 };
    if (uikit.button('rest-one', one, '+1', { disabled: full < 1 }).pressed) {
        trade({ type: 'rest', most: 1 }, 'drink');
    }
    const label = `+${full || missing}`;
    if (uikit.button('rest-all', all, label, { disabled: full < 1 }).pressed) {
        trade({ type: 'rest', most: Infinity }, 'drink');
    }
}

/** The health that was bought here: one for each gold that went to nothing else. */
function restedHere(run: Descent): number {
    const before = runBefore();
    if (!before) return 0;
    let spent = before.gold - run.gold;
    for (const relic of run.relics)
        if (!before.relics.includes(relic)) spent -= RELIC_PRICES[relic];
    for (const card of run.gone) if (!before.gone.includes(card)) spent -= valueOf(card);
    return spent;
}

function drawBuyOut(run: Descent, rect: Rect): void {
    const { x, y, w } = rect;
    const least = monstersBelow(run)[0];
    const open = run.boughtOut || run.gold >= valueOf(least);
    if (pressBox('buy-out', rect, text.buyOut, open)) {
        if (run.boughtOut) {
            takeBack('buyOut');
            return;
        }
        buying = true;
        play('move');
    }
    const label = run.boughtOut
        ? text.boughtOut(nameOf(run.gone[run.gone.length - 1]))
        : text.buyOut;
    printAt(label, x + 7, y + 5, open ? TEXT : DIM);
    if (run.boughtOut) printAt(text.putBack, x + w - 6, y + 5, RAMP.moss[2], 1);
    else printAt(text.itsValue, x + w - 6, y + 5, open ? GOLD : DIM, 1);
}

/** One of the doors, with what is behind it. */
function drawWay(
    run: Descent,
    danger: Danger | undefined,
    door: number,
    middle: number,
    top: number,
): void {
    const x = middle - DOOR_PANEL_W / 2;
    const boxTop = top + DOOR_H + 6;
    const [name, one, other] = danger ? DANGER_TEXTS[danger] : text.down;
    const open = run.relics.length > 0;
    const whole = { x, y: top, w: DOOR_PANEL_W, h: boxTop - top + DOOR_PANEL_H };
    const res = uikit.control(`door-${door}`, whole, { disabled: !open }, name);
    const lit = uikit.focusLit(`door-${door}`) || (open && res.hover);
    drawDoor(danger, middle - DOOR_W / 2, top);
    panel(x, boxTop, DOOR_PANEL_W, DOOR_PANEL_H);
    if (lit) gfx.rect(x - 1, boxTop - 1, x + DOOR_PANEL_W, boxTop + DOOR_PANEL_H, GOLD);
    printBold(name, middle, boxTop + 5, open ? TEXT : DIM, 0.5);
    printAt(one, middle, boxTop + 18, RAMP.paper[2], 0.5);
    printAt(other, middle, boxTop + 29, RAMP.paper[2], 0.5);
    if (chosen === door) {
        slab(x + 6, boxTop + 41, DOOR_PANEL_W - 12, 17, GOLD);
        printBold(text.goDown, middle, boxTop + 45, RAMP.stone[0], 0.5);
    } else if (danger) printGold(text.doorPays(BOUNTIES[danger]), middle + 28, boxTop + 45);
    else printBold(text.floor(1, FLOOR_COUNT), middle, boxTop + 45, GOLD, 0.5);
    if (!res.pressed || leaving.door >= 0) return;
    if (chosen !== door) {
        chosen = door;
        play('move');
    } else {
        leaving = { door, at: 0 };
        play('avoid');
    }
}

/** The dark closes from both sides on the way down. */
function drawDark(): void {
    const wide = math.ceil((layout.w / 2 + 1) * tween.ease(math.min(1, leaving.at), 'easeInQuad'));
    gfx.rectfill(0, 0, wide, layout.h, RAMP.stone[0]);
    gfx.rectfill(layout.w - wide, 0, layout.w, layout.h, RAMP.stone[0]);
}

const CELL_W = STRIP_W + 5;
const CELL_H = STRIP_H + 6;

/** The monsters of the next floor, to pay for one of them not to be there. */
function drawMonsters(run: Descent): void {
    const cards = monstersBelow(run);
    const across = layout.upright ? 6 : 11;
    const down = math.ceil(cards.length / across);
    const w = across * CELL_W + 20;
    const box = uikit.popup('monsters', text.buyOutTitle, w, down * CELL_H + 36, (body) => {
        const left = body.x + (body.w - across * CELL_W + 5) / 2;
        cards.forEach((card, i) => {
            const x = math.flr(left + (i % across) * CELL_W);
            const y = body.y + 4 + math.flr(i / across) * CELL_H;
            const rect = { x, y, w: STRIP_W, h: STRIP_H };
            const id = `out-${suitOf(card)}-${valueOf(card)}`;
            const open = valueOf(card) <= run.gold;
            const res = uikit.control(id, rect, { name: nameOf(card), disabled: !open });
            if (uikit.focusLit(id) || (open && res.hover)) {
                slab(x - 3, y - 3, STRIP_W + 6, STRIP_H + 6, GOLD);
            }
            drawStrip(card, x, y);
            if (!open) {
                gfx.fillp(0x5a5a);
                gfx.rectfill(x, y, x + STRIP_W - 1, y + STRIP_H - 1, RAMP.stone[1]);
                gfx.fillp();
            }
            if (!res.pressed) return;
            trade({ type: 'buyOut', card }, 'coin');
            buying = false;
        });
    });
    if (box.closed) buying = false;
}
