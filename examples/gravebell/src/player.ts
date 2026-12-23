// The gravekeeper's apprentice: walking, the spade, and being hurt.

import { held } from './controls';
import {
    FLAG_CUT,
    FLAG_DIG,
    FLAG_GRAVE,
    FLAG_SOLID,
    S_DUG_HOLE,
    S_HAMMER,
    S_PLAYER_DOWN,
    S_PLAYER_SIDE,
    S_PLAYER_UP,
    S_SPADE_H,
    S_SPADE_V,
    S_WEEDS_CUT,
    COL_MIST,
    COL_SKIN,
    TILE,
} from './sprites';
import { play } from './sound';
import { feetBlocked as blocked, spriteAt, world } from './world';

const SPEED = 48; // pixels per second
const SWING_TIME = 0.26;
/** How far in front of the apprentice the spade lands, in pixels. */
const REACH = 7;
/** How far to either side of its reach the spade still finds weeds, in pixels. */
const CUT_SIDE = 3;
/** How many pixels of a corner the apprentice steps round without being steered. */
const CORNER = 3;
/** Seconds nothing can hurt the apprentice after a hurt. */
const SPARED_TIME = 1.2;
/** How fast and for how long a hurt throws the apprentice back. */
const THROWN_SPEED = 110;
const THROWN_TIME = 0.12;
/** Seconds a chill lasts, and how much of their speed it leaves. */
const CHILL_TIME = 2.5;
const CHILL_SPEED = 0.5;
/** Seconds from one peal of the bell hammer to the next, and how long the hammer is up. */
const PEAL_EVERY = 0.8;
const HAMMER_UP = 0.25;
/** Seconds a peal's ring takes to spread, and how far it carries, in pixels. */
export const PEAL_TIME = 0.3;
export const PEAL_REACH = 28;

export type Dir = 'down' | 'up' | 'left' | 'right';

/** What a swing of the spade met. */
export type Struck = 'nothing' | 'cut' | 'dug' | 'grave' | 'stone';

interface Player {
    /** The top-left corner of the sprite, in pixels of the map. */
    x: number;
    y: number;
    dir: Dir;
    walk: number;
    moving: boolean;
    /** Seconds of the swing left, or 0. */
    swing: number;
    hasSpade: boolean;
    hasHammer: boolean;
    /** The grave lantern: it is carried lit, and Z holds it to what will take a flame. */
    hasLantern: boolean;
    /** Seconds since the bell hammer last pealed. */
    pealed: number;
    health: number;
    healthMax: number;
    /** Seconds left in which nothing can hurt. */
    spared: number;
    /** Seconds left of being thrown back, and which way. */
    thrown: number;
    thrownX: number;
    thrownY: number;
    /** Seconds left of walking slowly, after a shade's touch. */
    chill: number;
}

export const player: Player = {
    x: 0,
    y: 0,
    dir: 'down',
    walk: 0,
    moving: false,
    swing: 0,
    hasSpade: false,
    hasHammer: false,
    hasLantern: false,
    pealed: PEAL_EVERY,
    health: 3,
    healthMax: 3,
    spared: 0,
    thrown: 0,
    thrownX: 0,
    thrownY: 0,
    chill: 0,
};

export function resetPlayer(x: number, y: number): void {
    player.x = x;
    player.y = y;
    player.dir = 'down';
    player.walk = 0;
    player.moving = false;
    player.swing = 0;
    player.hasSpade = false;
    player.hasHammer = false;
    player.hasLantern = false;
    player.pealed = PEAL_EVERY;
    player.health = 3;
    player.healthMax = 3;
    player.spared = 0;
    player.thrown = 0;
    player.chill = 0;
}

/** The middle of the apprentice's feet: where they stand. */
export function standsAt(): { x: number; y: number } {
    return { x: player.x + 4, y: player.y + 6 };
}

/** Walk as the keys or the stick say. Returns whether the apprentice moved. */
export function walkPlayer(dt: number): boolean {
    if (player.thrown > 0) return beThrown(dt);

    let dx = 0;
    let dy = 0;
    if (player.swing <= 0) {
        if (held('left')) dx -= 1;
        if (held('right')) dx += 1;
        if (held('up')) dy -= 1;
        if (held('down')) dy += 1;
    }
    if (dx !== 0 && dy !== 0) {
        dx *= Math.SQRT1_2;
        dy *= Math.SQRT1_2;
    }

    // Face along the larger part of the move, sideways on a tie
    if (dx !== 0 && Math.abs(dx) >= Math.abs(dy)) player.dir = dx < 0 ? 'left' : 'right';
    else if (dy !== 0) player.dir = dy < 0 ? 'up' : 'down';

    player.moving = dx !== 0 || dy !== 0;
    if (!player.moving) return false;
    player.walk += dt;

    const step = SPEED * (player.chill > 0 ? CHILL_SPEED : 1) * dt;
    const fromX = player.x;
    const fromY = player.y;
    if (!blocked(player.x + dx * step, player.y)) player.x += dx * step;
    if (!blocked(player.x, player.y + dy * step)) player.y += dy * step;

    // Caught on a corner by a few pixels: step round it
    if (player.x === fromX && player.y === fromY) {
        const asideX = dx === 0 ? roundCorner(0, dy * step) * step : 0;
        const asideY = dy === 0 ? roundCorner(dx * step, 0) * step : 0;
        if (!blocked(player.x + asideX, player.y + asideY)) {
            player.x += asideX;
            player.y += asideY;
        }
    }
    return player.x !== fromX || player.y !== fromY;
}

// Carried back from what hurt, as far as the walls let
function beThrown(dt: number): boolean {
    const dx = player.thrownX * THROWN_SPEED * dt;
    const dy = player.thrownY * THROWN_SPEED * dt;
    const fromX = player.x;
    const fromY = player.y;
    if (!blocked(player.x + dx, player.y)) player.x += dx;
    if (!blocked(player.x, player.y + dy)) player.y += dy;
    player.moving = false;
    return player.x !== fromX || player.y !== fromY;
}

/** Carry the apprentice a little way, as far as the walls let: a wind, not a blow. */
export function pushPlayer(dx: number, dy: number): void {
    if (!blocked(player.x + dx, player.y)) player.x += dx;
    if (!blocked(player.x, player.y + dy)) player.y += dy;
}

/** Throw the apprentice back from a pixel of the map for some seconds, without hurting them. */
export function throwPlayer(fromX: number, fromY: number, seconds: number): void {
    const dx = player.x + 4 - fromX;
    const dy = player.y + 4 - fromY;
    const far = Math.sqrt(dx * dx + dy * dy);
    player.swing = 0;
    player.thrown = seconds;
    player.thrownX = far > 0 ? dx / far : 0;
    player.thrownY = far > 0 ? dy / far : 1;
}

/**
 * Hurt the apprentice by one flame, from a pixel of the map: they are thrown back from it
 * and spared for a moment. A chill slows them too. Returns whether it hurt.
 */
export function hurtPlayer(fromX: number, fromY: number, chill = false): boolean {
    if (player.spared > 0 || player.health <= 0) return false;
    player.health -= 1;
    play(chill ? 'chill' : 'hurt');
    player.spared = SPARED_TIME;
    player.swing = 0;
    if (chill) player.chill = CHILL_TIME;

    const dx = player.x + 4 - fromX;
    const dy = player.y + 4 - fromY;
    const far = Math.sqrt(dx * dx + dy * dy);
    player.thrown = THROWN_TIME;
    player.thrownX = far > 0 ? dx / far : 0;
    player.thrownY = far > 0 ? dy / far : 1;
    return true;
}

/**
 * Which way to step aside, -1 or 1, so that a blocked move along one axis has a clear way,
 * or 0 when nothing is clear within reach.
 */
function roundCorner(moveX: number, moveY: number): number {
    for (let by = 1; by <= CORNER; by++) {
        for (const side of [-1, 1]) {
            const x = player.x + moveX + (moveX === 0 ? side * by : 0);
            const y = player.y + moveY + (moveY === 0 ? side * by : 0);
            if (!blocked(x, y)) return side;
        }
    }
    return 0;
}

/** The pixel of the map in front of the apprentice that the spade, or a hand, reaches. */
export function reaches(): { x: number; y: number } {
    let x = player.x + 4;
    let y = player.y + 5;
    if (player.dir === 'left') x -= REACH;
    if (player.dir === 'right') x += REACH;
    if (player.dir === 'up') y -= REACH;
    if (player.dir === 'down') y += REACH;
    return { x, y };
}

/** Stand the apprentice somewhere, facing a way: on the far side of a door. */
export function placePlayer(x: number, y: number, dir: Dir): void {
    player.x = x;
    player.y = y;
    player.dir = dir;
    player.moving = false;
    player.swing = 0;
    player.thrown = 0;
}

/** Whether a cell of the map holds weeds that the spade can cut. */
function weedsIn(cx: number, cy: number): boolean {
    const sprite = spriteAt(cx, cy, world.props);
    return sprite >= 0 && gfx.fget(sprite, FLAG_CUT);
}

/**
 * The cell of weeds the spade reaches: in front, or a little to either side of it, so that
 * weeds are not missed by a pixel. Null when there are none.
 */
function weedsReached(): { cx: number; cy: number } | null {
    const at = reaches();
    const across = player.dir === 'left' || player.dir === 'right';
    for (const side of [0, -CUT_SIDE, CUT_SIDE]) {
        const cx = math.flr((at.x + (across ? 0 : side)) / TILE);
        const cy = math.flr((at.y + (across ? side : 0)) / TILE);
        if (weedsIn(cx, cy)) return { cx, cy };
    }
    return null;
}

/** Whether what the apprentice faces is weeds that the spade can cut. */
export function facesWeeds(): boolean {
    return weedsReached() !== null;
}

/** Swing the spade, if it is in hand and at rest. Returns what it met, and where. */
export function swingSpade(): { struck: Struck; cx: number; cy: number } | null {
    if (!player.hasSpade || player.swing > 0) return null;
    player.swing = SWING_TIME;

    const weeds = weedsReached();
    if (weeds) {
        map.set(weeds.cx, weeds.cy, S_WEEDS_CUT + 1, world.props);
        return { struck: 'cut', cx: weeds.cx, cy: weeds.cy };
    }
    const at = reaches();
    const cx = math.flr(at.x / TILE);
    const cy = math.flr(at.y / TILE);
    const sprite = spriteAt(cx, cy, world.props);
    let struck: Struck = 'nothing';
    if (sprite >= 0 && gfx.fget(sprite, FLAG_DIG)) {
        map.set(cx, cy, S_DUG_HOLE + 1, world.props);
        struck = 'dug';
    } else if (sprite >= 0 && gfx.fget(sprite, FLAG_GRAVE)) {
        struck = 'grave';
    } else if (sprite >= 0 && gfx.fget(sprite, FLAG_SOLID)) {
        struck = 'stone';
    }
    return { struck, cx, cy };
}

/** Raise the bell hammer for a peal, if it is in hand and the last has died away. */
export function swingHammer(): boolean {
    if (!player.hasHammer || player.pealed < PEAL_EVERY || player.swing > 0) return false;
    player.pealed = 0;
    return true;
}

/** Run down the swing and what a hurt leaves. */
export function updatePlayer(dt: number): void {
    player.pealed += dt;
    player.swing = Math.max(0, player.swing - dt);
    player.spared = Math.max(0, player.spared - dt);
    player.thrown = Math.max(0, player.thrown - dt);
    player.chill = Math.max(0, player.chill - dt);
}

// The spade through its swing: raised to one side, then brought down in front
function drawSpade(x: number, y: number): void {
    const raised = player.swing > SWING_TIME / 2;
    switch (player.dir) {
        case 'right':
            gfx.spr(S_SPADE_H, x + (raised ? 4 : 6), y + (raised ? -3 : 1));
            break;
        case 'left':
            gfx.spr(S_SPADE_H, x - (raised ? 4 : 6), y + (raised ? -3 : 1), 1, 1, true);
            break;
        case 'down':
            gfx.spr(S_SPADE_V, x + (raised ? 4 : 0), y + (raised ? 3 : 6));
            break;
        case 'up':
            gfx.spr(S_SPADE_V, x - (raised ? 4 : 0), y - (raised ? 4 : 7), 1, 1, false, true);
            break;
    }
}

export function drawPlayer(): void {
    // Spared: the apprentice flickers
    if (player.spared > 0 && math.flr(player.spared * 16) % 2 === 0) return;
    // Chilled: their skin is the colour of mist
    if (player.chill > 0) gfx.pal(COL_SKIN, COL_MIST);

    const frame = player.moving ? math.flr(player.walk * 8) % 2 : 0;
    const x = math.flr(player.x);
    const y = math.flr(player.y);

    // Behind the apprentice when they face away
    if (player.swing > 0 && player.dir === 'up') drawSpade(x, y);
    if (player.dir === 'up') gfx.spr(S_PLAYER_UP + frame, x, y);
    else if (player.dir === 'down') gfx.spr(S_PLAYER_DOWN + frame, x, y);
    else gfx.spr(S_PLAYER_SIDE + frame, x, y, 1, 1, player.dir === 'left');
    if (player.swing > 0 && player.dir !== 'up') drawSpade(x, y);
    // The hammer is held up while its peal goes out
    if (player.hasHammer && player.pealed < HAMMER_UP) gfx.spr(S_HAMMER, x, y - 8);
    gfx.pal(COL_SKIN, COL_SKIN);
}
