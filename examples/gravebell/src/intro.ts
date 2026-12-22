// The pages before a new game: the village under its night, the open graves, what rose from
// them, what the apprentice is to do about it, a page of words alone, and the keys. Z or a tap turns a page, Left turns
// back, and X goes straight to the game.

import { printCentred } from './backdrop';
import { onTouch, startPressed, tap } from './controls';
import { wrap } from './hud';
import { play } from './sound';
import {
    COL_AMBER,
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_RED,
    COL_SLATE,
    COL_WHITE,
    S_BANSHEE,
    S_COMB,
    S_FANG,
    S_FLAME,
    S_GRAVE_FILLED,
    S_GRAVE_OPEN,
    S_GREAT_STONE,
    S_MOURNE,
    S_PLAYER_DOWN,
    S_RING,
    S_SPADE_STUCK,
    S_WOLF_PROWL,
    TILE,
} from './sprites';

const SCREEN_W = 320;
/** Sprites in a row of the sheet. */
const SHEET_COLS = 16;

/** The picture of a page: its left, top, width and height in pixels. */
const PIC_X = 32;
const PIC_Y = 30;
const PIC_W = 256;
const PIC_H = 72;
/** Where the ground of a picture begins, from its top: a headstone stands on that line. */
const GROUND = 40;

/** The text under the picture: its top, its width, and from one line to the next. */
const TEXT_Y = 110;
const TEXT_W = 288;
const TEXT_LINE = 11;
/** A page of words alone: the width of its text, from line to line, and its middle. */
const ALONE_W = 288;
const ALONE_LINE = 14;
const ALONE_MID = 84;
/** Seconds before the first line of a page shows, and from one line to the next. */
const LINE_FIRST = 0.2;
const LINE_NEXT = 0.45;
const FOOT_Y = 167;

/** A page: a page with no picture has no title either, and its text stands alone. */
interface Page {
    title: string;
    text: string;
    picture: (() => void) | null;
}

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
        sprite: S_WOLF_PROWL,
        w: 3,
        h: 2,
        took: S_FANG,
    },
    { name: 'Lord Mourne', place: 'in his manor', sprite: S_MOURNE, w: 2, h: 3, took: S_RING },
    {
        name: 'The Banshee',
        place: 'in the bell tower',
        sprite: S_BANSHEE,
        w: 2,
        h: 3,
        took: S_COMB,
    },
];

/** Where the ground of the village's picture begins, from its top. */
const STREET = 62;
/**
 * The houses of the village against the sky: the left of each, its width, the height of
 * its wall and of its roof, and 1 if a window of it is lit.
 */
const HOUSES = [
    [4, 20, 13, 8, 0],
    [27, 16, 18, 7, 1],
    [46, 24, 12, 10, 0],
    [73, 17, 17, 8, 1],
    [93, 22, 13, 9, 0],
    [118, 19, 16, 8, 1],
    [206, 20, 12, 8, 0],
];
/** The headstones at the village's edge: the left of each. */
const STONES = [232, 240, 249];

/** The keys, and what each does. */
const KEYS = [
    ['Arrows', 'or WASD: walk'],
    ['Z', 'swing the spade, read, talk, open'],
    ['X', 'the bell hammer, once you find it'],
    ['M', 'music off or on'],
];
/** The same for a touch screen. */
const TOUCH_KEYS = [
    ['Drag', 'on the left of the screen: walk'],
    ['Z', 'swing the spade, read, talk, open'],
    ['X', 'the bell hammer, once you find it'],
];
/** The corner of the screen that passes the pages over when it is tapped: its width and top. */
const SKIP_W = 110;
const SKIP_Y = 156;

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
        text:
            'Your spade stands by the door of the hut. Begin with the Barrow, to the west: ' +
            'the signs point the way. The clock starts when you step outside.',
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
    printCentred(PAGES[page].title, 9, COL_PALE, 2);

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

/**
 * Draw a block of sprites larger than it is on the sheet: `w` by `h` sprites from
 * `sprite`, each pixel of them `scale` pixels wide and high.
 */
function drawBig(sprite: number, w: number, h: number, x: number, y: number, scale: number): void {
    const sx = (sprite % SHEET_COLS) * TILE;
    const sy = math.flr(sprite / SHEET_COLS) * TILE;
    gfx.sspr(sx, sy, w * TILE, h * TILE, x, y, w * TILE * scale, h * TILE * scale);
}

function drawMoon(): void {
    gfx.circfill(PIC_X + 232, PIC_Y + 18, 12, COL_RED);
    gfx.circfill(PIC_X + 227, PIC_Y + 15, 11, COL_DEEP_NAVY);
}

// The village, dark against the sky: the manor on its hill, the houses, the chapel and
// its bell tower, and the graveyard's edge
function drawVillage(): void {
    drawMoon();
    const ground = PIC_Y + STREET;

    // Far off, the hills and the manor
    gfx.circfill(PIC_X + 56, PIC_Y + 112, 76, COL_NAVY);
    gfx.circfill(PIC_X + 210, PIC_Y + 150, 104, COL_NAVY);
    gfx.rectfill(PIC_X + 40, PIC_Y + 26, PIC_X + 72, PIC_Y + 38, COL_NAVY);
    for (const x of [38, 68]) {
        gfx.rectfill(PIC_X + x, PIC_Y + 20, PIC_X + x + 6, PIC_Y + 38, COL_NAVY);
        gfx.trifill(
            PIC_X + x - 1,
            PIC_Y + 20,
            PIC_X + x + 7,
            PIC_Y + 20,
            PIC_X + x + 3,
            PIC_Y + 13,
            COL_NAVY,
        );
    }
    gfx.pset(PIC_X + 55, PIC_Y + 31, COL_RED);

    // The street and its houses
    gfx.rectfill(PIC_X, ground, PIC_X + PIC_W - 1, PIC_Y + PIC_H - 1, COL_NIGHT);
    for (const house of HOUSES) {
        const x = PIC_X + house[0];
        const top = ground - house[2];
        gfx.rectfill(x, top, x + house[1] - 1, ground, COL_NIGHT);
        gfx.trifill(
            x - 2,
            top,
            x + house[1] + 1,
            top,
            x + math.flr(house[1] / 2),
            top - house[3],
            COL_NIGHT,
        );
        gfx.rectfill(x + 3, top - house[3] + 1, x + 5, top, COL_NIGHT);
        if (house[4] === 1) gfx.rectfill(x + 5, top + 5, x + 6, top + 7, COL_AMBER);
    }

    // The chapel, and the tower of the Gravebell
    gfx.rectfill(PIC_X + 148, PIC_Y + 16, PIC_X + 160, ground, COL_NIGHT);
    gfx.trifill(
        PIC_X + 146,
        PIC_Y + 16,
        PIC_X + 162,
        PIC_Y + 16,
        PIC_X + 154,
        PIC_Y + 3,
        COL_NIGHT,
    );
    gfx.rectfill(PIC_X + 151, PIC_Y + 21, PIC_X + 157, PIC_Y + 29, COL_DEEP_NAVY);
    gfx.rectfill(PIC_X + 153, PIC_Y + 23, PIC_X + 155, PIC_Y + 26, COL_NIGHT);
    gfx.rectfill(PIC_X + 160, PIC_Y + 42, PIC_X + 194, ground, COL_NIGHT);
    gfx.trifill(
        PIC_X + 158,
        PIC_Y + 42,
        PIC_X + 196,
        PIC_Y + 42,
        PIC_X + 177,
        PIC_Y + 30,
        COL_NIGHT,
    );
    gfx.rectfill(PIC_X + 176, PIC_Y + 48, PIC_X + 178, PIC_Y + 54, COL_AMBER);

    // A bare tree, and the first of the headstones
    gfx.line(PIC_X + 226, ground, PIC_X + 226, PIC_Y + 44, COL_NIGHT);
    gfx.line(PIC_X + 226, PIC_Y + 50, PIC_X + 220, PIC_Y + 42, COL_NIGHT);
    gfx.line(PIC_X + 226, PIC_Y + 47, PIC_X + 232, PIC_Y + 40, COL_NIGHT);
    gfx.line(PIC_X + 229, PIC_Y + 43, PIC_X + 228, PIC_Y + 38, COL_NIGHT);
    for (const stone of STONES) {
        gfx.rectfill(PIC_X + stone, ground - 5, PIC_X + stone + 4, ground, COL_NIGHT);
        gfx.rectfill(PIC_X + stone + 1, ground - 6, PIC_X + stone + 3, ground - 6, COL_NIGHT);
    }
}

// The red moon, and the ground under it
function drawNightGround(): void {
    drawMoon();
    gfx.rectfill(PIC_X, PIC_Y + GROUND, PIC_X + PIC_W - 1, PIC_Y + PIC_H - 1, COL_NIGHT);
}

// A headstone and the grave at its foot, which runs on below the picture
function drawGrave(grave: number, x: number): void {
    drawBig(S_GREAT_STONE, 2, 2, x, PIC_Y + GROUND - 32, 2);
    drawBig(grave, 2, 4, x, PIC_Y + GROUND, 2);
}

// Three graves, open
function drawGraves(): void {
    drawNightGround();
    for (let i = 0; i < RISEN.length; i++) drawGrave(S_GRAVE_OPEN, PIC_X + 48 + i * 64);
}

// The three that rose, each with its name, where it is and what it took
function drawRisen(): void {
    for (let i = 0; i < RISEN.length; i++) {
        const risen = RISEN[i];
        const mid = PIC_X + 43 + i * 85;
        const w = risen.w * TILE * 2;
        const h = risen.h * TILE * 2;
        drawBig(risen.sprite, risen.w, risen.h, mid - w / 2 - 8, PIC_Y + 50 - h, 2);
        drawBig(risen.took, 1, 1, mid + w / 2 - 4, PIC_Y + 34, 2);
        printCentred(risen.name, PIC_Y + 53, COL_PALE, 1, mid);
        printCentred(risen.place, PIC_Y + 62, COL_GREY_BLUE, 1, mid);
    }
}

// The apprentice and the spade, what is to be buried, and a grave filled
function drawTask(): void {
    drawNightGround();
    drawBig(S_PLAYER_DOWN, 1, 1, PIC_X + 24, PIC_Y + 34, 3);
    drawBig(S_SPADE_STUCK, 1, 1, PIC_X + 50, PIC_Y + 34, 3);
    for (let i = 0; i < RISEN.length; i++) {
        drawBig(RISEN[i].took, 1, 1, PIC_X + 92 + i * 20, PIC_Y + 40, 2);
    }
    drawArrow(PIC_X + 158, PIC_Y + 47);
    drawGrave(S_GRAVE_FILLED, PIC_X + 186);
}

function drawArrow(x: number, y: number): void {
    gfx.rectfill(x, y, x + 10, y + 1, COL_PALE);
    gfx.trifill(x + 10, y - 4, x + 10, y + 5, x + 16, y, COL_PALE);
}

// The keys, each in a cap, and the candles
function drawKeys(): void {
    const keys = onTouch() ? TOUCH_KEYS : KEYS;
    for (let i = 0; i < keys.length; i++) {
        const y = PIC_Y + 5 + i * 13;
        const w = gfx.textWidth(keys[i][0]);
        gfx.rect(PIC_X + 8, y - 2, PIC_X + 12 + w, y + 8, COL_GREY_BLUE);
        gfx.print(keys[i][0], PIC_X + 11, y, COL_WHITE);
        gfx.print(keys[i][1], PIC_X + 18 + w, y, COL_LIGHT_SLATE);
    }
    const y = PIC_Y + 5 + keys.length * 13;
    for (let i = 0; i < 3; i++) gfx.spr(S_FLAME, PIC_X + 8 + i * 9, y - 1);
    gfx.print('your candles: a hurt puts one out', PIC_X + 38, y, COL_LIGHT_SLATE);
}
