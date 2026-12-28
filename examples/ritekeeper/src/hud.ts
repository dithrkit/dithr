// What lies over the picture: the bar of orbs, the time and the level, and how the run ended.

import { view } from './arena';
import { outlined } from './effects';
import { text } from './lang';
import { boldNumbers, largeLetters, noteLetters, plainLetters, riteLetters } from './letters';
import { drawScroll, SCROLL_H, SCROLL_W, write } from './parchment';
import { clockText, run } from './run';
import type { Result } from './save';
import {
    COL_BLACK,
    COL_CREAM,
    COL_CYAN,
    COL_EMPTY,
    COL_FLAME,
    COL_EMBER,
    COL_INK,
    COL_MOSS,
    COL_PAPER_DARK,
    COL_SHADE,
    COL_RUNE,
    COL_RUNE_LIT,
    COL_STONE_DARK,
    COL_TEAL,
    COL_VIOLET,
    PIECES,
    RUNES,
} from './sheet';
import { isGolden, levelOf, mostOf, owned, SLOTS, UPGRADES, type UpgradeId } from './upgrades';

export function drawHud(): void {
    const right = view.w - 1;
    gfx.rectfill(0, 0, right, 6, COL_BLACK);
    gfx.rectfill(1, 1, right - 1, 5, COL_EMPTY);
    const full = math.flr((view.w - 2) * (run.orbs / run.need));
    if (full > 0) {
        gfx.rectfill(1, 1, full, 5, COL_TEAL);
        gfx.rectfill(1, 1, full, 2, COL_CYAN);
        gfx.rectfill(full, 1, full, 5, COL_RUNE_LIT);
    }
    const level = `${text.lv} ${run.level}`;
    outlined(level, view.w - 4 - gfx.textWidth(level), 10, COL_RUNE_LIT);
    centred(clockText(run.time), 11, COL_CREAM, 2);
    drawSlots(5, 11, true);
}

/** The bar of the boss, under the time. */
const BOSS_BAR = { w: 184, h: 6, y: 30 };
/** Where the slots of the upgrades end, and how much room the pause button takes at the right. */
const SLOTS_END = { x: 88, y: 60 };
const PAUSE_W = 20;

/** Show how much health the boss has, from 1 to 0. */
export function drawBossBar(health: number): void {
    // In a narrow window it is not in the middle, but between the slots and the pause button
    const { h, y } = BOSS_BAR;
    const w = math.min(BOSS_BAR.w, view.w - SLOTS_END.x - PAUSE_W);
    const x = math.max(SLOTS_END.x, math.flr((view.w - w) / 2));
    gfx.rectfill(x - 1, y - 1, x + w, y + h, COL_BLACK);
    gfx.rectfill(x, y, x + w - 1, y + h - 1, COL_EMPTY);
    const full = math.ceil(w * health);
    if (full > 0) {
        gfx.rectfill(x, y, x + full - 1, y + h - 1, COL_RUNE);
        gfx.rectfill(x, y, x + full - 1, y + 1, COL_VIOLET);
    }
    // At this line it gets worse
    gfx.line(x + w / 2, y, x + w / 2, y + h - 1, COL_BLACK);
}

/** Say who comes, while it does. */
export function drawBossName(): void {
    largeLetters();
    const name = text.stagWakes;
    // Below the slots in a window where it would run into them
    const y = (view.w - gfx.textWidth(name)) / 2 > SLOTS_END.x ? 40 : SLOTS_END.y;
    centred(name, y, COL_CREAM);
    riteLetters();
    centred(text.holdsOpen, y + 25, COL_VIOLET);
    plainLetters();
}

/** From one slot to the next, and its size. */
const SLOT_STEP = 20;
const SLOT_W = 18;
const SLOT_H = 22;

/** The weapons that the keeper has, or the charms. */
function mine(weapon: boolean): UpgradeId[] {
    return owned.filter((id) => UPGRADES[id].weapon === weapon);
}

/**
 * The keeper's upgrades: the weapons in a row, and the charms below them, each with its level.
 * `room` is whether to show the slots that are still empty.
 */
function drawSlots(left: number, top: number, room: boolean): void {
    for (const weapon of [true, false]) {
        const row = mine(weapon);
        const y = weapon ? top : top + SLOT_H + 2;
        for (let i = 0; i < SLOTS; i++) {
            const x = left + i * SLOT_STEP;
            const id = row[i];
            if (!id) {
                // An empty one shows only that there is room
                if (room) gfx.rect(x, y, x + SLOT_W - 1, y + SLOT_W - 1, COL_BLACK);
                continue;
            }
            gfx.rectfill(x, y, x + SLOT_W - 1, y + SLOT_H - 1, COL_BLACK);
            gfx.rectfill(x + 1, y + 1, x + SLOT_W - 2, y + SLOT_W - 2, COL_EMPTY);
            gfx.line(x + 1, y + 1, x + SLOT_W - 2, y + 1, COL_STONE_DARK);
            gfx.spr(UPGRADES[id].icon, x + 1, y + 1);
            if (isGolden(id)) gfx.rect(x, y, x + SLOT_W - 1, y + SLOT_W - 1, COL_FLAME);
            drawPips(x + 2, y + SLOT_W, levelOf(id), mostOf(id));
        }
    }
}

/** A level as lit pips out of the most there are. */
export function drawPips(
    x: number,
    y: number,
    level: number,
    most: number,
    lit = COL_FLAME,
    unlit = COL_STONE_DARK,
): void {
    for (let i = 0; i < most; i++) {
        gfx.rectfill(x + i * 3, y, x + i * 3 + 1, y + 1, i < level ? lit : unlit);
    }
}

/** Darken the picture behind what the player is to read. */
export function dimPicture(): void {
    gfx.fillp(0xa5a5);
    gfx.rectfill(0, 0, view.w - 1, view.h - 1, COL_BLACK);
    gfx.fillp(0);
}

/** From one rune to the next on the scroll. */
const RUNE_STEP = 17;

/** The ten runes of the seal in a row, the lit ones in one colour and the others hardly to be seen. */
function drawRuneRow(midX: number, y: number, lit: number, col: number): void {
    const { sx, sy } = PIECES.seal;
    const left = midX - math.flr(((RUNES.length - 1) * RUNE_STEP) / 2) - 2;
    RUNES.forEach(([rx, ry], i) => {
        for (let at = 0; at < 25; at++) {
            const row = math.flr(at / 5);
            // They are cut into the stone, so only their own colour is taken
            if (gfx.sget(sx + rx + (at % 5), sy + ry + row) !== COL_RUNE) continue;
            gfx.pset(left + i * RUNE_STEP + (at % 5), y + row, i < lit ? col : COL_PAPER_DARK);
        }
    });
}

/** Seconds the scroll takes to open, and until its words are written. */
const OPENS = 0.45;

/**
 * How the run ended, on a scroll over the picture. `clock` is the seconds since it came, `again`
 * whether the player can go on yet, and `lit` how many runes were. `best` is the best run, and `isNew`
 * whether it is this one. Gives where the buttons go, once the scroll is open.
 */
export function drawEnd(
    won: boolean,
    clock: number,
    again: boolean,
    lit: number,
    best: Result | undefined,
    isNew: boolean,
): DithrRect | undefined {
    dimPicture();
    const open = 1 - (1 - math.min(1, clock / OPENS)) ** 3;
    const x = math.flr((view.w - SCROLL_W) / 2);
    const y = math.flr((view.h - SCROLL_H) / 2);
    const paper = drawScroll(x, y, open);
    if (clock < OPENS) return undefined;

    const mid = math.flr(paper.x + paper.w / 2);
    largeLetters();
    const col = won ? COL_MOSS : COL_EMBER;
    write(won ? text.won : text.lost, mid, paper.y + 4, col);
    drawRuneRow(mid, paper.y + 30, lit, col);

    const facts = [
        [text.time, clockText(run.time)],
        [text.level, String(run.level)],
        [text.banished, String(run.kills)],
        [isNew ? text.newBest : text.best, best ? clockText(best.time) : '-'],
    ];
    facts.forEach(([name, value], i) => {
        const at = mid + (i - 1.5) * 56;
        noteLetters();
        const isBest = i === facts.length - 1;
        write(name, at, paper.y + 40, isBest && isNew ? COL_SHADE : COL_INK);
        boldNumbers();
        write(value, at, paper.y + 49, isBest && best?.won ? COL_SHADE : COL_INK);
    });
    plainLetters();
    const most = math.max(mine(true).length, mine(false).length);
    drawSlots(mid - math.flr((most * SLOT_STEP - 2) / 2), paper.y + 69, false);
    return again ? { x: mid - 92, y: paper.y + 122, w: 184, h: 16 } : undefined;
}

export function centred(line: string, y: number, col: number, scale = 1): void {
    outlined(line, math.flr((view.w - gfx.textWidth(line) * scale) / 2), y, col, scale);
}
