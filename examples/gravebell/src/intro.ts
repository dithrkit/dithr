// The pages before a new game: the village under its night, the open graves, what rose from
// them, what the apprentice is to do about it, a page of words alone, and the keys. Z or a tap turns a page, Left turns
// back, and X goes straight to the game.

import { drawArt, type Figure } from './art';
import { drawGraveyard, drawNight, drawSky, gravesHere, printCentred } from './backdrop';
import { BURIED } from './graves';
import type { Frame } from './lamps';
import { NIGHT_SHAPES } from './shades';
import { onTouch, startPressed, tap } from './controls';
import { wrap, wrapCentred } from './hud';
import { play } from './sound';
import {
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_PALE,
    COL_SLATE,
    COL_WHITE,
    S_BANSHEE,
    S_COMB,
    S_FANG,
    S_FLAME,
    S_MOURNE,
    S_PLAYER_SIDE,
    S_SHADOW,
    S_RING,
    S_WOLF_PROWL,
    FIGURE,
    TALL_W,
    TILE,
    WOLF_ART_H,
    WOLF_ART_W,
} from './sprites';
import { text } from './lang';
import { print } from './letters';
import { clipStage, onStage, stage } from './screen';

/** The picture of a page: its left, top, width and height in pixels. */
const PIC: DithrRect = { x: 48, y: 45, w: 384, h: 108 };
/** Upright it is taller, and what is under it has more room. */
const PIC_UPRIGHT = 150;
const PIC_BESIDE = 12;
/** How far down an upright screen a page begins: this part of it. */
const PAGE_DOWN = 0.12;

/** The lower graveyard in a picture: from its wall down to the foot of its graves. */
function graveyard(): Frame {
    return { x: 0, y: pic.y - 12, shows: pic };
}

/** The text under the picture: how far under it, its width, and from one line to the next. */
const TEXT_UNDER = 17;
const TEXT_W = 340;
const TEXT_LINE = 14;
/** A page of words alone: the width of its text, from line to line, and its middle from half way down. */
const ALONE_W = 340;
const ALONE_LINE = 18;
const ALONE_MID = -9;
/** Seconds before the first line of a page shows, and from one line to the next. */
const LINE_FIRST = 0.2;
const LINE_NEXT = 0.45;
/** The line at the foot: how far from the foot of the stage. */
const FOOT = 20;
const FOOT_UPRIGHT = 36;

/** A page, whose words are in src/text. One with no picture has no title, and its text stands alone. */
interface Page {
    name: keyof typeof text.pages;
    picture: (() => void) | null;
}

/** How much of the two tall ones the page shows, in sprites: they are on their way out of the ground. */
const OUT_OF_GROUND = 3;

/** A creature of a grave as its page shows it: a block of sprites, and what it took. */
interface Risen {
    sprite: number;
    w: number;
    h: number;
    took: number;
}

const RISEN: Risen[] = [
    {
        sprite: S_WOLF_PROWL[0],
        w: WOLF_ART_W,
        h: WOLF_ART_H,
        took: S_FANG,
    },
    {
        sprite: S_MOURNE[0],
        w: TALL_W,
        h: OUT_OF_GROUND,
        took: S_RING,
    },
    {
        sprite: S_BANSHEE[0],
        w: TALL_W,
        h: OUT_OF_GROUND,
        took: S_COMB,
    },
];

/** How deep the ground of the village's picture is, and where the creatures' begins, from its top. */
const STREET = 12;
const STAGE = 75;
/** Upright each creature has ground of its own: how tall its part of the picture is. */
const RISEN_H = 86;
/** Seconds from one burial to the next on the page of what is to be done, and the rest after them. */
const NEXT_BURIAL = BURIED + 0.4;
const REST = 3;

/** From one key to the next on their page. */
const KEYS_LINE = 16;
/** The corner of the screen that passes the pages over when it is tapped: how much of the width, and from the line at the foot. */
const SKIP_W = 0.34375;
const SKIP_H = 16;

const PAGES: Page[] = [
    { name: 'village', picture: drawVillage },
    { name: 'graves', picture: drawGraves },
    { name: 'rose', picture: drawRisen },
    { name: 'task', picture: drawTask },
    { name: 'only', picture: null },
    { name: 'before', picture: drawKeys },
];

let page = 0;
let pageTime = 0;
let lines: string[] = [];
/** How wide the lines were broken, and the picture of the page as the stage has room for it. */
let brokenAt = 0;
let pic = PIC;

export function startIntro(): void {
    turnTo(0);
}

function turnTo(next: number): void {
    page = next;
    pageTime = 0;
    fitPage();
}

/** Lay the page out for the stage, again when a phone was turned. */
function fitPage(): void {
    pic = stage.upright
        ? {
              x: PIC_BESIDE,
              y: math.flr(stage.h * PAGE_DOWN) + 31,
              w: stage.w - 2 * PIC_BESIDE,
              h: picH(),
          }
        : PIC;
    const width = Math.min(PAGES[page].picture ? TEXT_W : ALONE_W, stage.w - 2 * PIC_BESIDE);
    if (width === brokenAt && pageTime > 0) return;
    brokenAt = width;
    // A line of a page's text may be ended where it is written
    lines = text.pages[PAGES[page].name].says
        .split('\n')
        .flatMap((part) => wrapCentred(part, width));
}

/** How tall a page's picture is upright. */
function picH(): number {
    if (PAGES[page].picture === drawRisen) return RISEN.length * RISEN_H;
    if (PAGES[page].picture === drawKeys)
        return 9 + (keyLines().length + candleLines().length) * KEYS_LINE + 6;
    return PIC_UPRIGHT;
}

/** How many lines of the page's text show yet. */
function linesShown(): number {
    if (pageTime < LINE_FIRST) return 0;
    return Math.min(lines.length, 1 + math.flr((pageTime - LINE_FIRST) / LINE_NEXT));
}

/** Turn the pages by the keys. True when the last is read, or the rest are passed over. */
export function updateIntro(dt: number): boolean {
    pageTime += dt;
    const at = tap();
    if (input.btnp('tool') || (at && at.x < stage.w * SKIP_W && at.y >= footY() - SKIP_H)) {
        play('start');
        return true;
    }
    if (input.btnp('left') && page > 0) {
        play('move');
        turnTo(page - 1);
        return false;
    }
    if (!startPressed()) return false;

    // The first press shows the rest of a page that is still being written
    if (linesShown() < lines.length) {
        pageTime = LINE_FIRST + lines.length * LINE_NEXT;
        return false;
    }
    if (page === PAGES.length - 1) {
        play('start');
        return true;
    }
    play('next');
    turnTo(page + 1);
    return false;
}

export function drawIntro(): void {
    gfx.pal();
    fitPage();
    const shown = linesShown();
    const picture = PAGES[page].picture;
    if (!picture) {
        // Words alone stand in the middle of the screen
        const top = math.flr(stage.h / 2) + ALONE_MID - math.flr((lines.length * ALONE_LINE) / 2);
        for (let i = 0; i < shown; i++) {
            printCentred(lines[i], top + i * ALONE_LINE, COL_PALE, 1);
        }
        drawFoot();
        return;
    }
    printCentred(text.pages[PAGES[page].name].title, pic.y - 31, COL_PALE, 2);

    const { x, y, w, h } = pic;
    gfx.rectfill(x, y, x + w - 1, y + h - 1, COL_DEEP_NAVY);
    clipStage(x, y, w, h);
    picture();
    onStage();
    gfx.rect(x - 1, y - 1, x + w, y + h, COL_NAVY);

    for (let i = 0; i < shown; i++) {
        printCentred(lines[i], y + h + TEXT_UNDER + i * TEXT_LINE, COL_LIGHT_SLATE, 1);
    }
    drawFoot();
}

function footY(): number {
    return stage.h - (stage.upright ? FOOT_UPRIGHT : FOOT);
}

// Which page this is, and the keys that turn it
function drawFoot(): void {
    const y = footY();
    print(onTouch() ? text.skipTouch : text.skip, pic.x, y, COL_SLATE);
    const last = page === PAGES.length - 1;
    const turn = onTouch() ? text.turnPageTouch : text.turnPage;
    const begin = onTouch() ? text.beginTouch : text.begin;
    const next = last ? begin : turn;
    const colour = linesShown() < lines.length || math.flr(pageTime * 2) % 2 === 0;
    print(next, pic.x + pic.w - gfx.textWidth(next), y, colour ? COL_WHITE : COL_GREY_BLUE);
    // Upright the marks of the pages are over the line, which is full
    const marks = stage.upright ? y - 14 : y + 2;
    const left = math.flr(stage.w / 2) - PAGES.length * 4 + 1;
    for (let i = 0; i < PAGES.length; i++) {
        const x = left + i * 8;
        gfx.rectfill(x, marks, x + 2, marks + 2, i === page ? COL_PALE : COL_SLATE);
    }
}

/** Sprites in a row of the sheet. */
const SHEET_COLS = 16;

/** Draw a block of sprites larger than it is on the sheet. */
function drawBig(sprite: number, w: number, h: number, x: number, y: number, scale: number): void {
    const sx = (sprite % SHEET_COLS) * TILE;
    const sy = math.flr(sprite / SHEET_COLS) * TILE;
    gfx.sspr(sx, sy, w * TILE, h * TILE, x, y, w * TILE * scale, h * TILE * scale);
}

// The village against the sky, the red moon over it
function drawVillage(): void {
    const ground = pic.y + pic.h - STREET;
    drawNight(pic.y, ground, pic.x + math.flr(pic.w * 0.48), pageTime);
    drawGround(ground);
}

/** The ground of a picture, from a height down to its foot. */
function drawGround(y: number, foot = pic.y + pic.h): void {
    gfx.rectfill(pic.x, y, pic.x + pic.w - 1, foot - 1, NIGHT_SHAPES[1]);
}

// The three graves, open
function drawGraves(): void {
    drawGraveyard(graveyard(), pageTime);
}

// The three that rose, each with its name, where it is and what it took: side by side, or upright
// one under the other
function drawRisen(): void {
    drawSky(pic.y, pic.y + (stage.upright ? pic.h : STAGE), pageTime);
    if (!stage.upright) drawGround(pic.y + STAGE);
    for (let i = 0; i < RISEN.length; i++) {
        const risen = RISEN[i];
        const w = risen.w * TILE * 2;
        const h = risen.h * TILE * 2;
        const top = pic.y + (stage.upright ? i * RISEN_H : 0);
        const mid = pic.x + (stage.upright ? math.flr(pic.w * 0.3) : 65 + i * 128);
        if (stage.upright) drawGround(top + STAGE, top + RISEN_H);
        drawBig(risen.sprite, risen.w, risen.h, mid - w / 2 - 12, top + STAGE - h, 2);
        drawBig(risen.took, 1, 1, mid + w / 2 - 6, top + 51, 2);
        const says = stage.upright ? pic.x + math.flr(pic.w * 0.76) : mid;
        const y = top + (stage.upright ? 34 : 80);
        printCentred(text.names[i], y, COL_PALE, 1, says);
        const place = stage.upright ? COL_LIGHT_SLATE : COL_GREY_BLUE;
        printCentred(text.places[i], y + 13, place, 1, says);
    }
}

// The apprentice at each grave in turn: what was taken goes back, and its headstone comes alight
function drawTask(): void {
    const graves = gravesHere();
    if (graves.length === 0) return;
    const now = pageTime % (graves.length * NEXT_BURIAL + REST);
    const burials = graves.map((_, i) => math.clamp(now - 0.6 - i * NEXT_BURIAL, 0, NEXT_BURIAL));
    const at = graves[Math.min(math.flr(now / NEXT_BURIAL), graves.length - 1)];
    const x = at.x + 2 * TILE + 4;
    const y = at.y + 4;
    const apprentice: Figure = {
        foot: y + 2 * TILE,
        draw: () => {
            drawArt(S_SHADOW, x + 2, y + TILE + 7, 3, 1);
            drawArt(S_PLAYER_SIDE[1], x, y, FIGURE, FIGURE, true);
        },
    };
    drawGraveyard(graveyard(), pageTime, { others: [apprentice], burials });
}

/** A line of the page of keys: the cap of a key, if it begins with one, and what it says. */
interface KeyLine {
    cap: string;
    says: string;
}

/** The keys and what each does. Upright, what does not fit beside its key goes on under it. */
function keyLines(): KeyLine[] {
    const keys = onTouch() ? text.firstTouch : text.firstKeys;
    return keys.flatMap(([cap, does]) => {
        const room = stage.upright ? stage.w - 2 * PIC_BESIDE - 34 - gfx.textWidth(cap) : Infinity;
        return wrap(does, room).map((says, i) => ({ cap: i === 0 ? cap : '', says }));
    });
}

/** What the candles are, beside three of them. */
function candleLines(): string[] {
    return wrap(text.candles, stage.upright ? stage.w - 2 * PIC_BESIDE - 66 : Infinity);
}

// The keys, each in a cap, and the candles
function drawKeys(): void {
    let beside = 0;
    keyLines().forEach(({ cap, says }, i) => {
        const y = pic.y + 9 + i * KEYS_LINE;
        if (cap !== '') {
            beside = gfx.textWidth(cap);
            gfx.rect(pic.x + 12, y - 2, pic.x + 18 + beside, y + 8, COL_GREY_BLUE);
            print(cap, pic.x + 17, y, COL_WHITE);
        }
        print(says, pic.x + 27 + beside, y, COL_LIGHT_SLATE);
    });
    const y = pic.y + 9 + keyLines().length * KEYS_LINE;
    for (let i = 0; i < 3; i++) gfx.spr(S_FLAME, pic.x + 12 + i * 14, y - 3);
    candleLines().forEach((line, i) => {
        print(line, pic.x + 60, y + i * KEYS_LINE, COL_LIGHT_SLATE);
    });
}
