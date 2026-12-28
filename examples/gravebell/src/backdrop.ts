// What stands behind the title, the pages before the game and the dawn: the sky, the village
// against it, and the lower graveyard as the game itself draws it.

import { drawArt, drawStanding, type Figure } from './art';
import { drawLids, pictureGrave, stoneFigures, stoneLights } from './graves';
import { drawLampLight, type Frame } from './lamps';
import { drawLayer, showRoomAt, view } from './room';
import { CLOUDS, DAWN_SHAPES, DAWN_SKY, MOON, NIGHT_SHAPES, NIGHT_SKY } from './shades';
import {
    COL_AMBER,
    COL_GLOW_WHITE,
    COL_NIGHT,
    COL_PALE_FLAME,
    COL_RED,
    COL_WHITE,
    S_BAT,
    TILE,
} from './sprites';
import { done } from './things';
import { enterMap, hourLayer, world } from './world';
import { print } from './letters';
import { clipStage, onStage, stage } from './screen';

/** Which pixels of a band take the colour of the next one, more of them the nearer it is. */
const DITHER = [0, 0x0401, 0x0505, 0xa5a5, 0xf5f5, 0xf7fd];

/** A sky between two heights of the stage, across all of it: a band for each colour. */
function drawBands(top: number, bottom: number, colours: number[]): void {
    const tall = (bottom - top) / colours.length;
    colours.forEach((colour, i) => {
        const from = Math.round(top + i * tall);
        const next = Math.round(top + (i + 1) * tall);
        gfx.rectfill(0, from, stage.w - 1, Math.round(from + tall), colour);
        if (i === colours.length - 1) return;
        const step = tall / DITHER.length;
        DITHER.forEach((pattern, at) => {
            if (pattern === 0) return;
            gfx.fillp(pattern);
            const y = Math.round(from + at * step);
            gfx.rectfill(
                0,
                y,
                stage.w - 1,
                at === DITHER.length - 1 ? next - 1 : Math.round(from + (at + 1) * step) - 1,
                colours[i + 1],
            );
        });
        gfx.fillp(0);
    });
}

/** The stars: where each is, as parts of the sky's width and height. */
const STARS = 46;

function drawStars(top: number, bottom: number, now: number): void {
    for (let i = 0; i < STARS; i++) {
        const x = math.flr(((i * 0.6180339) % 1) * stage.w);
        const y = top + math.flr(((i * 0.7548776) % 1) * (bottom - top) * 0.6);
        const twinkles = i % 5 === 0 && math.flr(now * 2 + i) % 7 === 0;
        gfx.pset(x, y, twinkles ? COL_WHITE : NIGHT_SHAPES[2]);
        if (i % 9 === 0) gfx.pset(x, y, COL_WHITE);
    }
}

/** The dark places on the moon: from its middle, and how large. */
const SEAS = [
    [-6, -7, 6],
    [7, 3, 5],
    [-4, 9, 4],
    [10, -9, 3],
    [-13, 2, 3],
];
/** The clouds that cross it: from its middle, and how long. */
const STREAKS = [
    [-44, -9, 58],
    [-20, -6, 62],
    [-58, 8, 50],
    [-30, 11, 84],
    [-8, 14, 46],
];

function drawMoon(x: number, y: number, r: number): void {
    const [shade, plain, lit] = MOON;
    gfx.fillp(0x0505);
    gfx.circfill(x, y, r + 9, shade);
    gfx.fillp(0xa5a5);
    gfx.circfill(x, y, r + 4, shade);
    gfx.fillp(0);
    gfx.circfill(x, y, r, shade);
    gfx.circfill(x - 1, y - 1, r - 1, plain);
    gfx.circfill(x - 3, y - 3, r - 6, lit);
    gfx.circfill(x - 1, y - 1, r - 8, plain);
    for (const [dx, dy, size] of SEAS) {
        gfx.circfill(x + (dx * r) / 26, y + (dy * r) / 26, (size * r) / 26, shade);
    }
    for (const [i, [dx, dy, w]] of STREAKS.entries()) {
        const left = x + dx;
        gfx.line(left, y + dy, left + w, y + dy, CLOUDS[i % 2]);
        gfx.line(left + 6, y + dy + 1, left + w - 9, y + dy + 1, CLOUDS[i % 2]);
    }
}

/** The houses of the village against the sky: the left of each, its width, wall and roof. */
const HOUSES = [
    [4, 34, 9, 13],
    [44, 26, 13, 11],
    [76, 40, 8, 14],
    [128, 30, 11, 12],
    [166, 38, 9, 14],
    [212, 28, 14, 11],
    [246, 36, 8, 13],
    [398, 34, 10, 13],
    [440, 40, 8, 14],
];
/** The windows with a light in them: the house each is in, and how far along its wall. */
const LIT = [
    [0, 9],
    [1, 15],
    [3, 7],
    [5, 16],
    [7, 20],
];
/** The manor on its hill, the chapel's roof and the bell tower: the middle of each. */
const MANOR_X = 96;
/** Upright, how far the manor comes in from the side, and what of the skyline is in the middle. */
const MANOR_IN = 48;
const SKYLINE_MID = 239;
const CHAPEL_X = 316;
const TOWER_X = 352;

/** A roof: the light is from the left, and lies along that slope. */
function drawRoof(x: number, y: number, w: number, h: number, colour: number, lit: number): void {
    const mid = x + math.flr(w / 2);
    gfx.trifill(x - 2, y, x + w + 1, y, mid, y - h, colour);
    if (lit >= 0) gfx.line(x - 2, y, mid, y - h, lit);
}

/** The village along the horizon, `ground` its foot. Its windows are lit at night only. */
function drawSkyline(ground: number, shapes: number[], night: boolean): void {
    const [far, near, edge] = shapes;
    // A stage less wide than the village shows the middle of it
    const from = stage.upright ? SKYLINE_MID - math.flr(stage.w / 2) : 0;
    const manor = MANOR_X + (stage.upright ? MANOR_IN : 0);
    gfx.camera(from - stage.x, -stage.y);
    gfx.circfill(manor, ground + 88, 112, far);
    gfx.circfill(430, ground + 150, 168, far);
    // The manor: two gables and three chimneys, and one window that is never dark
    gfx.rectfill(manor - 27, ground - 42, manor + 27, ground - 18, far);
    for (const x of [manor - 27, manor + 11]) drawRoof(x, ground - 42, 16, 12, far, -1);
    for (const x of [-17, 2, 21]) {
        gfx.rectfill(manor + x, ground - 52, manor + x + 2, ground - 40, far);
    }
    if (night) gfx.rectfill(manor - 20, ground - 38, manor - 19, ground - 35, COL_RED);

    for (const [x, w, wall, roof] of HOUSES) {
        gfx.rectfill(x, ground - wall, x + w - 1, ground, near);
        gfx.rectfill(x + w - 11, ground - wall - roof + 1, x + w - 8, ground - wall, near);
        drawRoof(x, ground - wall, w, roof, near, edge);
    }
    // The chapel with its cross, and the bell tower
    gfx.rectfill(CHAPEL_X - 22, ground - 20, CHAPEL_X + 21, ground, near);
    drawRoof(CHAPEL_X - 22, ground - 20, 44, 20, near, edge);
    gfx.line(CHAPEL_X, ground - 49, CHAPEL_X, ground - 39, near);
    gfx.line(CHAPEL_X - 2, ground - 46, CHAPEL_X + 2, ground - 46, near);
    gfx.rectfill(TOWER_X - 9, ground - 52, TOWER_X + 9, ground, near);
    gfx.line(TOWER_X - 9, ground - 52, TOWER_X - 9, ground, edge);
    for (const x of [-10, -3, 4]) {
        gfx.rectfill(TOWER_X + x, ground - 57, TOWER_X + x + 4, ground - 52, near);
    }
    // The Gravebell, dark in its open arch
    gfx.rectfill(
        TOWER_X - 5,
        ground - 47,
        TOWER_X + 5,
        ground - 35,
        night ? MOON[0] : COL_PALE_FLAME,
    );
    gfx.rectfill(TOWER_X - 2, ground - 46, TOWER_X + 2, ground - 40, near);
    gfx.line(TOWER_X - 4, ground - 39, TOWER_X + 4, ground - 39, near);
    for (const [house, along] of night ? LIT : []) {
        const [x, , wall] = HOUSES[house];
        gfx.rectfill(x + along, ground - wall + 3, x + along + 1, ground - wall + 5, COL_AMBER);
    }
    gfx.camera(-stage.x, -stage.y);
}

/** The bats before the moon: how fast each flies, and how high. */
const BATS = [
    [31, 8, 0],
    [23, 22, 170],
    [27, 15, 390],
];
const WINGS = [0, 1, 2, 1];

function drawBats(top: number, now: number): void {
    BATS.forEach(([speed, high, from], i) => {
        const x = ((from + now * speed) % (stage.w + 60)) - 30;
        const y = top + high + Math.sin(now * 1.9 + i * 2) * 5;
        const wing = WINGS[math.flr(now * 9 + i) % WINGS.length];
        drawArt(S_BAT[wing], math.flr(x), math.flr(y), 2, 1);
    });
}

/** The sky of the night and its stars, from `top` down to `ground`. */
export function drawSky(top: number, ground: number, now: number): void {
    drawBands(top, ground, NIGHT_SKY);
    drawStars(top, ground, now);
}

/** The night over the village, from `top` down to `ground`. The moon is `moonDown` of the way down. */
export function drawNight(
    top: number,
    ground: number,
    moonX: number,
    now: number,
    moonDown = 0.42,
): void {
    drawSky(top, ground, now);
    drawMoon(moonX, top + math.flr((ground - top) * moonDown), 24);
    drawSkyline(ground, NIGHT_SHAPES, true);
    drawBats(top, now);
}

/** The sky of the dawn, the sun `up` pixels over the horizon. */
export function drawDawn(ground: number, up: number): void {
    drawBands(0, ground, DAWN_SKY);
    gfx.circfill(math.flr(stage.w / 2), ground + 20 - up, 24, COL_PALE_FLAME);
    gfx.circfill(math.flr(stage.w / 2), ground + 20 - up, 21, COL_GLOW_WHITE);
    drawSkyline(ground, DAWN_SHAPES, false);
}

/** The three graves of the lower graveyard, in the order of their creatures. */
let graves: DithrMapObject[] = [];

/** Go to the lower graveyard, for a picture of it. The map stays in use until the game begins. */
export function visitGraveyard(): void {
    enterMap('village');
    world.hour = 'waking';
    graves = map.objects().filter((thing) => thing.type === 'grave');
    showGraves();
}

/** Look at the graves, the middle one in the middle where not all of their room shows. */
export function showGraves(): void {
    if (graves.length > 1) showRoomAt(graves[1].x + TILE, graves[1].y);
}

export function gravesHere(): DithrMapObject[] {
    return graves;
}

/** What a picture of the graveyard has of its own. */
interface Picture {
    /** Whether its lamps are lit: they are unless told. */
    lamps?: boolean;
    /** Who stands in it. */
    others?: Figure[];
    /** Seconds into the burial of each grave, to show one under way. */
    burials?: number[];
}

/**
 * Draw the lower graveyard as the game does, its room's corner at `frame`. Call visitGraveyard
 * first.
 */
export function drawGraveyard(frame: Frame, now: number, picture: Picture = {}): void {
    const { lamps = true, others = [], burials = [] } = picture;
    onStage(view.x - frame.x, view.y - frame.y);
    const { x, y, w, h } = frame.shows;
    clipStage(x, y, w, h);
    drawLayer(world.ground);
    drawLayer(world.props);
    drawLayer(hourLayer());
    if (lamps) drawLampLight(stoneLights(graves, done), frame);
    const figures = stoneFigures(graves, done, now).concat(others);
    if (burials.length === 0) drawLids(graves.filter((grave) => !done(grave)));
    burials.forEach((at, which) => {
        const stone = pictureGrave(graves[which], which, at, now);
        if (stone) figures.push(stone);
    });
    drawStanding(figures);
    onStage();
}

/** White text with a dark edge under it, to be read on a bright sky. */
export function printShadowed(text: string, y: number, scale: number, mid = stage.w / 2): void {
    printCentred(text, y + scale, COL_NIGHT, scale, mid);
    printCentred(text, y, COL_WHITE, scale, mid);
}

/** Text with its middle at `mid`, which is the middle of the screen unless given. */
export function printCentred(
    text: string,
    y: number,
    colour: number,
    scale: number,
    mid = stage.w / 2,
): void {
    const w = gfx.textWidth(text) * scale;
    print(text, math.flr(mid - w / 2), y, colour, scale);
}
