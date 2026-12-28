// The pages before a new game: the village under its night, the open graves, what rose from
// them, what the apprentice is to do about it, a page of words alone, and the keys. Z or a tap turns a page, Left turns
// back, and X goes straight to the game.

import { drawArt, type Figure } from './art';
import { drawGraveyard, drawNight, drawSky, gravesHere, printCentred } from './backdrop';
import { BURIED } from './graves';
import type { Frame } from './lamps';
import { NIGHT_SHAPES } from './shades';
import { onTouch, startPressed, tap } from './controls';
import { wrap } from './hud';
import { play } from './sound';
import {
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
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

const SCREEN_W = 480;

/** The picture of a page: its left, top, width and height in pixels. */
const PIC_X = 48;
const PIC_Y = 45;
const PIC_W = 384;
const PIC_H = 108;
/** The lower graveyard in a picture: from its wall down to the foot of its graves. */
const GRAVEYARD: Frame = {
    x: 0,
    y: PIC_Y - 12,
    shows: { x: PIC_X, y: PIC_Y, w: PIC_W, h: PIC_H },
};

/** The text under the picture: its top, its width, and from one line to the next. */
const TEXT_Y = 170;
const TEXT_W = 340;
const TEXT_LINE = 14;
/** A page of words alone: the width of its text, from line to line, and its middle. */
const ALONE_W = 340;
const ALONE_LINE = 18;
const ALONE_MID = 126;
/** Seconds before the first line of a page shows, and from one line to the next. */
const LINE_FIRST = 0.2;
const LINE_NEXT = 0.45;
const FOOT_Y = 250;

/** A page: a page with no picture has no title either, and its text stands alone. */
interface Page {
    title: string;
    text: string;
    picture: (() => void) | null;
}

/** How much of the two tall ones the page shows, in sprites: they are on their way out of the ground. */
const OUT_OF_GROUND = 3;

/** A creature of a grave as its page shows it: a block of sprites, and what it took. */
interface Risen {
    name: string;
    place: string;
    sprite: number;
    w: number;
    h: number;
    took: number;
}

const RISEN: Risen[] = [
    {
        name: 'The Werewolf',
        place: 'in the Barrow',
        sprite: S_WOLF_PROWL[0],
        w: WOLF_ART_W,
        h: WOLF_ART_H,
        took: S_FANG,
    },
    {
        name: 'Lord Mourne',
        place: 'in his manor',
        sprite: S_MOURNE[0],
        w: TALL_W,
        h: OUT_OF_GROUND,
        took: S_RING,
    },
    {
        name: 'The Banshee',
        place: 'in the bell tower',
        sprite: S_BANSHEE[0],
        w: TALL_W,
        h: OUT_OF_GROUND,
        took: S_COMB,
    },
];

/** Where the ground of the village's picture begins, and of the creatures', from its top. */
const STREET = 96;
const STAGE = 75;
/** Seconds from one burial to the next on the page of what is to be done, and the rest after them. */
const NEXT_BURIAL = BURIED + 0.4;
const REST = 3;

/** From one key to the next on their page. */
const KEYS_LINE = 16;
/** The keys, and what each does. */
const KEYS = [
    ['Arrows', 'or WASD: walk'],
    ['Z', 'swing the spade, read, talk, open'],
    ['X', 'the bell hammer, once you find it'],
    ['P', "pause, and read the keeper's ledger"],
    ['M', 'music off or on'],
];
/** The same for a touch screen. */
const TOUCH_KEYS = [
    ['Drag', 'on the left of the screen: walk'],
    ['Z', 'swing the spade, read, talk, open'],
    ['X', 'the bell hammer, once you find it'],
    ['Bars', "at the top: pause, and read the keeper's ledger"],
];
/** The corner of the screen that passes the pages over when it is tapped: its width and top. */
const SKIP_W = 165;
const SKIP_Y = 234;

const PAGES: Page[] = [
    {
        title: 'MOURNWICK',
        text:
            'In the village of Mournwick, a great darkness has taken root. Endless horrors ' +
            'terrorize the villagers, as something evil has been unearthed.',
        picture: drawVillage,
    },
    {
        title: 'THE NIGHT WILL NOT END',
        text:
            'Three graves in the lower graveyard stand open, and what rose from them ' +
            'keeps the dawn away.',
        picture: drawGraves,
    },
    {
        title: 'WHAT ROSE',
        text:
            'These creatures have taken what was buried with them: a fang, a signet ring ' +
            'and a silver comb. Each must be returned to have any hope of seeing the dawn again.',
        picture: drawRisen,
    },
    {
        title: 'WHAT YOU MUST DO',
        text:
            "You are the gravekeeper's apprentice, and the keeper is missing. Bring each " +
            'creature down, take what it leaves and bury it in its own grave.',
        picture: drawTask,
    },
    {
        title: '',
        text:
            'Only you can end the perpetual darkness,\n' +
            'and bring the village into the light once more.',
        picture: null,
    },
    {
        title: 'BEFORE YOU GO',
        text: 'Your spade stands by the door of the hut. The clock starts when you step outside.',
        picture: drawKeys,
    },
];

let page = 0;
let pageTime = 0;
let lines: string[] = [];

export function startIntro(): void {
    turnTo(0);
}

function turnTo(next: number): void {
    page = next;
    pageTime = 0;
    // A line of a page's text may be ended where it is written
    const width = PAGES[page].picture ? TEXT_W : ALONE_W;
    lines = PAGES[page].text.split('\n').flatMap((part) => wrap(part, width));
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
    if (input.btnp('tool') || (at && at.x < SKIP_W && at.y >= SKIP_Y)) {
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
    gfx.cls(COL_NIGHT);
    const shown = linesShown();
    const picture = PAGES[page].picture;
    if (!picture) {
        // Words alone stand in the middle of the screen
        const top = ALONE_MID - math.flr((lines.length * ALONE_LINE) / 2);
        for (let i = 0; i < shown; i++) {
            printCentred(lines[i], top + i * ALONE_LINE, COL_PALE, 1);
        }
        drawFoot();
        return;
    }
    printCentred(PAGES[page].title, 14, COL_PALE, 2);

    gfx.rectfill(PIC_X, PIC_Y, PIC_X + PIC_W - 1, PIC_Y + PIC_H - 1, COL_DEEP_NAVY);
    gfx.clip(PIC_X, PIC_Y, PIC_W, PIC_H);
    picture();
    gfx.clip();
    gfx.rect(PIC_X - 1, PIC_Y - 1, PIC_X + PIC_W, PIC_Y + PIC_H, COL_NAVY);

    for (let i = 0; i < shown; i++) {
        printCentred(lines[i], TEXT_Y + i * TEXT_LINE, COL_LIGHT_SLATE, 1);
    }
    drawFoot();
}

// Which page this is, and the keys that turn it
function drawFoot(): void {
    gfx.print(onTouch() ? 'SKIP' : 'X: skip', PIC_X, FOOT_Y, COL_SLATE);
    const last = page === PAGES.length - 1;
    const next = `${onTouch() ? 'Tap' : 'Z'}: ${last ? 'begin' : 'next'}`;
    const colour = linesShown() < lines.length || math.flr(pageTime * 2) % 2 === 0;
    gfx.print(
        next,
        PIC_X + PIC_W - gfx.textWidth(next),
        FOOT_Y,
        colour ? COL_WHITE : COL_GREY_BLUE,
    );
    const left = SCREEN_W / 2 - PAGES.length * 4 + 1;
    for (let i = 0; i < PAGES.length; i++) {
        const x = left + i * 8;
        gfx.rectfill(x, FOOT_Y + 2, x + 2, FOOT_Y + 4, i === page ? COL_PALE : COL_SLATE);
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
    const ground = PIC_Y + STREET;
    drawNight(PIC_Y, ground, PIC_X + 184, pageTime);
    gfx.rectfill(PIC_X, ground, PIC_X + PIC_W - 1, PIC_Y + PIC_H - 1, NIGHT_SHAPES[1]);
}

// The three graves, open
function drawGraves(): void {
    drawGraveyard(GRAVEYARD, pageTime);
}

// The three that rose, each with its name, where it is and what it took
function drawRisen(): void {
    drawSky(PIC_Y, PIC_Y + STAGE, pageTime);
    gfx.rectfill(PIC_X, PIC_Y + STAGE, PIC_X + PIC_W - 1, PIC_Y + PIC_H - 1, NIGHT_SHAPES[1]);
    for (let i = 0; i < RISEN.length; i++) {
        const risen = RISEN[i];
        const mid = PIC_X + 65 + i * 128;
        const w = risen.w * TILE * 2;
        const h = risen.h * TILE * 2;
        drawBig(risen.sprite, risen.w, risen.h, mid - w / 2 - 12, PIC_Y + STAGE - h, 2);
        drawBig(risen.took, 1, 1, mid + w / 2 - 6, PIC_Y + 51, 2);
        printCentred(risen.name, PIC_Y + 80, COL_PALE, 1, mid);
        printCentred(risen.place, PIC_Y + 93, COL_GREY_BLUE, 1, mid);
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
    drawGraveyard(GRAVEYARD, pageTime, { others: [apprentice], burials });
}

// The keys, each in a cap, and the candles
function drawKeys(): void {
    const keys = onTouch() ? TOUCH_KEYS : KEYS;
    for (let i = 0; i < keys.length; i++) {
        const y = PIC_Y + 9 + i * KEYS_LINE;
        const w = gfx.textWidth(keys[i][0]);
        gfx.rect(PIC_X + 12, y - 2, PIC_X + 18 + w, y + 8, COL_GREY_BLUE);
        gfx.print(keys[i][0], PIC_X + 17, y, COL_WHITE);
        gfx.print(keys[i][1], PIC_X + 27 + w, y, COL_LIGHT_SLATE);
    }
    const y = PIC_Y + 9 + keys.length * KEYS_LINE;
    for (let i = 0; i < 3; i++) gfx.spr(S_FLAME, PIC_X + 12 + i * 14, y - 3);
    gfx.print('your candles: a hurt puts one out', PIC_X + 60, y, COL_LIGHT_SLATE);
}
