// The three graves of the lower graveyard. Each stands open, its coffin's lid thrown to one
// side. When its grave good is laid in it, the lid slides shut, the earth goes back over it,
// and what is carved on its headstone begins to glow, and glows from then on.
//
// The headstones' carvings are drawn on the sheet in two colours that nothing else uses, so
// a stone is made to glow by drawing it once more with those two colours changed.

import { drawArt, type Figure } from './art';
import type { Lamp } from './lamps';
import { LIT_FROM, LIT_TO } from './shades';
import {
    COL_CARVED,
    COL_CARVED_LIP,
    COL_GLOW,
    COL_GLOW_BRIGHT,
    COL_GLOW_DIM,
    COL_GLOW_WHITE,
    S_COMB,
    S_FANG,
    S_GRAVE_FILLED,
    S_LID,
    S_MONUMENTS,
    S_RING,
    TILE,
} from './sprites';
import { spriteAt, world } from './world';

/** What lies in each grave, in the order of the graves. */
const GOODS = [S_FANG, S_RING, S_COMB];

/** When each part of a burial begins, in seconds: the lid moves, it is shut, the earth goes back. */
const LID_MOVES = 0.6;
const LID_SHUT = 1.05;
const EARTH = 1.9;
/** When a burial is over, its headstone alight. */
export const BURIED = 3.4;
/** How long the carving takes to come alight. */
const KINDLE = 1.2;

/** The lid lies this far into its grave, and is drawn in slices so that it can lie askew. */
const LID_X = 6;
const LID_Y = 16;
const LID_H = 24;
const SLICE = 3;
/** How far its head and its foot lie from the coffin while it is open, in pixels. */
const HEAD_OFF = 11;
const FOOT_OFF = 5;
const DOWN_OFF = 2;

/** From a grave's corner to the foot of its headstone's tiles, and how many rows of tops it may have. */
const STONE_ROWS = 2;
const TOP_ROWS = 6;
/** Seconds from one swell of the glow to the next. */
const SWELL = 2.6;
/** The sparks that rise from a stone alight. */
const SPARKS = 5;

/** The burial under way, and how long it has been. */
let burying: { grave: DithrMapObject; which: number } | null = null;
let time = 0;
/** The grave that was shut last, whose carving is still coming alight, and since when. */
let kindling: DithrMapObject | null = null;
let alight = 0;

/** What a burial has come to: the lid is shut, the earth goes back, or it is over. */
export type Step = 'shut' | 'earth' | 'over';

export function startBurial(grave: DithrMapObject, which: number): void {
    burying = { grave, which };
    time = 0;
}

/** The grave being filled, and which of the three it is, or null when none is. */
export function burial(): { grave: DithrMapObject; which: number } | null {
    return burying;
}

/** Forget a burial that was broken off. */
export function clearBurial(): void {
    burying = null;
    kindling = null;
}

/** Move a burial on. Gives what it has come to in this frame, if it has come to anything. */
export function updateBurial(dt: number): Step | null {
    if (!burying) return null;
    const before = time;
    time += dt;
    const reached = (at: number): boolean => before < at && time >= at;
    if (reached(LID_SHUT)) return 'shut';
    if (reached(EARTH)) {
        kindling = burying.grave;
        alight = 0;
        return 'earth';
    }
    if (time < BURIED) return null;
    burying = null;
    return 'over';
}

export function updateGlow(dt: number): void {
    if (kindling) alight += dt;
}

/** How far a lid is from shut, from 1 to 0, some seconds into a burial. */
function lidOff(at: number): number {
    const part = math.clamp((at - LID_MOVES) / (LID_SHUT - LID_MOVES), 0, 1);
    return 1 - part * part;
}

/** Draw the lid of a grave's coffin, `off` its coffin by a part of the way from 0 to 1. */
function drawLid(x: number, y: number, off: number): void {
    const sx = (S_LID % 16) * TILE;
    const sy = math.flr(S_LID / 16) * TILE;
    for (let row = 0; row < LID_H; row += SLICE) {
        const across = HEAD_OFF + ((FOOT_OFF - HEAD_OFF) * row) / LID_H;
        const left = x + LID_X + Math.round(across * off);
        const top = y + LID_Y + row + Math.round(DOWN_OFF * off);
        gfx.sspr(sx, sy + row, TILE, SLICE, left, top, TILE, SLICE);
    }
}

/** Draw a grave some seconds into its burial: its lid, and what is laid in it. 0 is an open one. */
export function drawOpenGrave(x: number, y: number, which: number, at: number): void {
    if (at > 0 && at < LID_SHUT) {
        const fall = math.clamp(at / LID_MOVES, 0, 1);
        const top = y + 4 + Math.round(16 * fall * fall);
        gfx.spr(GOODS[which], x + LID_X, top);
    }
    drawLid(x, y, lidOff(at));
}

/** Whether two are one grave: a map gives its objects anew each time it is asked. */
function isSame(one: DithrMapObject | null, other: DithrMapObject): boolean {
    return one !== null && one.x === other.x && one.y === other.y;
}

/** Draw the lids of the graves that stand open. */
export function drawLids(graves: DithrMapObject[]): void {
    graves.forEach((grave) => {
        const under = burying && isSame(burying.grave, grave) ? burying : null;
        drawOpenGrave(grave.x, grave.y, under ? under.which : 0, under ? time : 0);
    });
}

/** The colours of a carving and of its lip, `since` seconds after its grave was shut. */
function glow(since: number, now: number, which: number): number[] {
    if (since < KINDLE * 0.3) return [COL_GLOW_DIM, COL_CARVED_LIP];
    if (since < KINDLE * 0.7) return [COL_GLOW, COL_GLOW_DIM];
    if (since < KINDLE) return [COL_GLOW_WHITE, COL_GLOW_BRIGHT];
    const swell = Math.sin(((now + which * 0.7) / SWELL) * Math.PI * 2);
    if (swell > 0.75) return [COL_GLOW_WHITE, COL_GLOW];
    return swell > -0.4 ? [COL_GLOW_BRIGHT, COL_GLOW] : [COL_GLOW, COL_GLOW_DIM];
}

/** Draw a headstone alight: its carving, the stone round it, and the sparks that rise from it. */
export function drawAlight(
    x: number,
    y: number,
    which: number,
    now: number,
    since = Infinity,
): void {
    const [carved, lip] = glow(since, now, which);
    if (since > KINDLE * 0.3) LIT_FROM.forEach((colour, i) => gfx.pal(colour, LIT_TO[0][i]));
    gfx.pal(COL_CARVED, carved);
    gfx.pal(COL_CARVED_LIP, lip);
    const foot = y - STONE_ROWS * TILE;
    for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
    ]) {
        gfx.spr(S_MONUMENTS[which] + dx + dy * 16, x + dx * TILE, foot + dy * TILE);
    }
    const cx = math.flr(x / TILE);
    const cy = math.flr(foot / TILE);
    for (let up = 1; up <= TOP_ROWS; up++) {
        for (let i = 0; i < 2; i++) {
            const top = cy - up < 0 ? -1 : spriteAt(cx + i, cy - up, world.over);
            if (top >= 0) gfx.spr(top, x + i * TILE, foot - up * TILE);
        }
    }
    for (const colour of LIT_FROM) gfx.pal(colour, colour);
    gfx.pal(COL_CARVED, COL_CARVED);
    gfx.pal(COL_CARVED_LIP, COL_CARVED_LIP);

    for (let i = 0; i < SPARKS; i++) {
        const life = (now * 0.35 + i / SPARKS + which * 0.13) % 1;
        const sway = Math.sin((now + i * 2.1) * 1.7) * 2;
        const at = x + 3 + ((i * 7 + which * 5) % 18) + sway;
        const colour = life < 0.5 ? COL_GLOW_BRIGHT : life < 0.8 ? COL_GLOW : COL_GLOW_DIM;
        gfx.pset(math.flr(at), math.flr(y - 8 - life * 62), colour);
    }
}

/** The headstones that are alight, to be drawn among who stands. `shut` are their graves. */
export function stoneFigures(
    graves: DithrMapObject[],
    shut: (grave: DithrMapObject) => boolean,
    now: number,
): Figure[] {
    const figures: Figure[] = [];
    graves.forEach((grave, which) => {
        if (!shut(grave)) return;
        const since = isSame(kindling, grave) ? alight : Infinity;
        // A stone comes right after the tops of its own, and before who stands in front of it
        const foot = grave.y + 0.5;
        figures.push({ foot, draw: () => drawAlight(grave.x, grave.y, which, now, since) });
    });
    return figures;
}

/** The light the headstones that are alight throw on the ground before them. */
export function stoneLights(
    graves: DithrMapObject[],
    shut: (grave: DithrMapObject) => boolean,
): Lamp[] {
    return graves
        .filter((grave) => shut(grave) && (!isSame(kindling, grave) || alight > KINDLE * 0.7))
        .map((grave) => ({ x: grave.x + TILE, y: grave.y + 6, size: 0.75 }));
}

/**
 * Draw a grave of a picture some seconds into its burial. The picture is of the map as it is, with
 * the grave open. Gives its headstone alight once the earth is back, to be drawn among who stands.
 */
export function pictureGrave(
    grave: DithrMapObject,
    which: number,
    at: number,
    now: number,
): Figure | null {
    const { x, y } = grave;
    if (at < EARTH) {
        drawOpenGrave(x, y, which, at);
        return null;
    }
    drawArt(S_GRAVE_FILLED, x, y, 2, 4);
    // The heap of earth beside it went back into it
    const cx = math.flr(x / TILE) + 2;
    const cy = math.flr(y / TILE) + 3;
    map.draw(cx, cy, cx * TILE, cy * TILE, 2, 1, world.ground);
    return { foot: y + 0.5, draw: () => drawAlight(x, y, which, now, at - EARTH) };
}
