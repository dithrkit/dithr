// The Werewolf, who keeps the Barrow's den: see boss.ts for what a creature is.
//
// He prowls, throws back his head and howls, then charges where the apprentice stood, too
// fast to strike. A peal of the den's bell while he charges staggers him, whether the
// hammer rings it or he runs into it himself, and while he reels the spade lands.

import { drawArt } from './art';
import { Blow, puffAt, whiten } from './enemies';
import { showHint } from './hud';
import { hurtPlayer, player } from './player';
import { play } from './sound';
import { roomRect, type Sighted } from './room';
import {
    HALF,
    S_WOLF_CHARGE,
    S_WOLF_HOWL,
    S_WOLF_PROWL,
    S_WOLF_STAGGER,
    TILE,
    WOLF_ART_H,
    WOLF_ART_W,
} from './sprites';
import { done, textOf } from './things';
import { solidAt } from './world';
import { text } from './lang';

type State = 'prowl' | 'howl' | 'charge' | 'spent' | 'stagger';

interface Wolf {
    /** The thing of the map he rose from. */
    thing: DithrMapObject;
    /** The top-left corner of him, in pixels of the map. */
    x: number;
    y: number;
    state: State;
    /** Seconds in this state. */
    time: number;
    /** Seconds of prowling left before the next howl. */
    wait: number;
    /** The way he charges, one pixel long. */
    wayX: number;
    wayY: number;
    /** Which way round he circles what stands in his way: 1 or -1. */
    round: number;
    /** Whether he faces left. */
    left: boolean;
    health: number;
    /** Blows taken since he was last staggered. */
    blows: number;
    /** Seconds of white left after a blow. */
    flash: number;
}

/** His size in pixels: three sprites by two. */
const WOLF_W = 3 * TILE;
const WOLF_H = 2 * TILE;
/** How far in from each side of him his feet are. */
const FEET_IN = 10;
const WOLF_HEALTH = 6;
const PROWL_SPEED = 33;
/** Seconds he prowls before he first howls, and between a charge and the next howl. */
const PROWL_FIRST = 2;
const PROWL_LEAST = 1.3;
const PROWL_MORE = 1;
/** How near he comes before he stops and waits to howl, in pixels. */
const KEEP_OFF = 66;
/** How much of the way to the apprentice must be clear before he howls, and how finely it is tried. */
const RUN_CLEAR = 42;
const RUN_STEP = 6;
/** Seconds the howl lasts: the time to get to the bell. */
const HOWL_TIME = 0.75;
const CHARGE_SPEED = 225;
const CHARGE_MOST = 1.3;
/** Seconds he stands spent after a charge. */
const SPENT_TIME = 0.5;
/** Seconds he reels after the bell, and the blows he takes before he shakes it off. */
const STAGGER_TIME = 2.6;
const STAGGER_BLOWS = 3;
const FLASH_TIME = 0.15;
/** How far from his middle the spade can land and still strike him, each way. */
const STRIKE_X = 22;
const STRIKE_Y = 20;

let wolf: Wolf | null = null;
/** The bell of the den he keeps, if it has one. */
let denBell: DithrMapObject | null = null;
/** The thing of a creature that fell and that the game has not yet been told of. */
let fallen: DithrMapObject | null = null;

/** Raise the creature among a room's things, unless it has fallen already. */
export function raiseWolf(things: DithrMapObject[]): void {
    wolf = null;
    denBell =
        things.find((thing) => thing.type === 'bell' && textOf(thing, 'rings') !== '') ?? null;
    for (const thing of things) {
        if (thing.type !== 'boss' || textOf(thing, 'kind') !== 'werewolf' || done(thing)) continue;
        wolf = {
            thing,
            x: thing.x,
            y: thing.y,
            state: 'prowl',
            time: 0,
            wait: PROWL_FIRST,
            wayX: 0,
            wayY: 0,
            round: 1,
            left: false,
            health: WOLF_HEALTH,
            blows: 0,
            flash: 0,
        };
    }
}

export function clearWolf(): void {
    wolf = null;
    fallen = null;
}

/** The thing of a creature that has just fallen, once, or null. */
/** The blows he can still take, and how many he could at first: null when he is not here. */
export function wolfHealth(): { left: number; of: number } | null {
    return wolf ? { left: wolf.health, of: WOLF_HEALTH } : null;
}

export function wolfFallen(): DithrMapObject | null {
    const thing = fallen;
    fallen = null;
    return thing;
}

function setState(state: State): void {
    if (!wolf) return;
    wolf.state = state;
    wolf.time = 0;
    if (state === 'howl') play('howl');
    else if (state === 'charge') play('charge');
    else if (state === 'stagger') play('reel');
}

/**
 * Whether he cannot stand with his corner at a pixel. What stops him is the middle of his
 * lower half: his muzzle and his tail pass over the edge of a wall.
 */
function blockedAt(x: number, y: number): boolean {
    const room = roomRect();
    if (x < room.x || y < room.y || x + WOLF_W > room.x + room.w || y + WOLF_H > room.y + room.h) {
        return true;
    }
    for (const px of [x + FEET_IN, x + WOLF_W / 2, x + WOLF_W - 1 - FEET_IN]) {
        for (const py of [y + WOLF_H / 2 + 1, y + WOLF_H - 1]) {
            if (solidAt(px, py)) return true;
        }
    }
    return false;
}

/** The way to the apprentice from his middle, one pixel long. */
function toward(): { x: number; y: number } {
    if (!wolf) return { x: 0, y: 0 };
    const dx = player.x + HALF - (wolf.x + WOLF_W / 2);
    const dy = player.y + HALF - (wolf.y + WOLF_H / 2);
    const far = Math.sqrt(dx * dx + dy * dy);
    return far > 0 ? { x: dx / far, y: dy / far } : { x: 0, y: 1 };
}

function touchesPlayer(): boolean {
    if (!wolf) return false;
    const dx = Math.abs(player.x + HALF - (wolf.x + WOLF_W / 2));
    const dy = Math.abs(player.y + HALF - (wolf.y + WOLF_H / 2));
    return dx < WOLF_W / 2 + 1 && dy < WOLF_H / 2;
}

export function updateWolf(dt: number): void {
    if (!wolf) return;
    wolf.time += dt;
    wolf.flash = Math.max(0, wolf.flash - dt);

    switch (wolf.state) {
        case 'prowl':
            prowl(dt);
            break;
        case 'howl':
            if (wolf.time > HOWL_TIME) {
                // He goes for where the apprentice stands as the howl ends, and does not turn
                const way = toward();
                wolf.wayX = way.x;
                wolf.wayY = way.y;
                wolf.left = way.x < 0;
                setState('charge');
            }
            break;
        case 'charge':
            charge(dt);
            break;
        case 'spent':
            if (wolf.time > SPENT_TIME) prowlAgain();
            break;
        case 'stagger':
            if (wolf.time > STAGGER_TIME || wolf.blows >= STAGGER_BLOWS) prowlAgain();
            break;
    }
    if (wolf.state !== 'stagger' && touchesPlayer()) {
        hurtPlayer(wolf.x + WOLF_W / 2, wolf.y + WOLF_H / 2);
    }
}

/** Whether nothing stands in the first of the way from him to the apprentice. */
function clearRun(way: { x: number; y: number }): boolean {
    if (!wolf) return false;
    for (let far = RUN_STEP; far <= RUN_CLEAR; far += RUN_STEP) {
        if (blockedAt(wolf.x + way.x * far, wolf.y + way.y * far)) return false;
    }
    return true;
}

// He comes on until he is near, and where the bell stands between them he circles it
// until he has a clear run. He does not howl until he has one
function prowl(dt: number): void {
    if (!wolf) return;
    const way = toward();
    const far = PROWL_SPEED * dt;
    const clear = clearRun(way);
    const near =
        math.dist(wolf.x + WOLF_W / 2, wolf.y + WOLF_H / 2, player.x + HALF, player.y + HALF) <
        KEEP_OFF;
    wolf.left = way.x < 0;

    let dx = way.x * far;
    let dy = way.y * far;
    if (!clear) {
        dx = -way.y * far * wolf.round;
        dy = way.x * far * wolf.round;
    } else if (near) {
        dx = 0;
        dy = 0;
    }
    const fromX = wolf.x;
    const fromY = wolf.y;
    if (!blockedAt(wolf.x + dx, wolf.y)) wolf.x += dx;
    if (!blockedAt(wolf.x, wolf.y + dy)) wolf.y += dy;
    // A wall in the way round: he tries the other way
    if (!clear && wolf.x === fromX && wolf.y === fromY) wolf.round = -wolf.round;

    wolf.wait -= dt;
    if (wolf.wait <= 0 && clear) setState('howl');
}

function prowlAgain(): void {
    if (!wolf) return;
    wolf.wait = PROWL_LEAST + math.rnd(PROWL_MORE);
    setState('prowl');
}

// A few pixels at a time, so that he does not pass through a wall
function charge(dt: number): void {
    if (!wolf) return;
    let left = CHARGE_SPEED * dt;
    while (left > 0) {
        const step = Math.min(left, 4);
        const x = wolf.x + wolf.wayX * step;
        const y = wolf.y + wolf.wayY * step;
        if (blockedAt(x, y)) {
            // Into the den's bell, and it rings as well for him as for a hammer
            if (atBell(x, y) && ringDen()) showHint(text.wolfHitsBell, 2.5);
            else setState('spent');
            return;
        }
        wolf.x = x;
        wolf.y = y;
        left -= step;
    }
    if (wolf.time > CHARGE_MOST) setState('spent');
}

/** Whether he is up against the den's bell with his corner at a pixel. */
function atBell(x: number, y: number): boolean {
    if (!denBell) return false;
    return (
        x + WOLF_W > denBell.x - 3 &&
        x < denBell.x + denBell.w + 3 &&
        y + WOLF_H > denBell.y - 3 &&
        y < denBell.y + denBell.h + 3
    );
}

/** The den's bell rings. Returns whether it caught the creature in its charge. */
export function ringDen(): boolean {
    if (!wolf || wolf.state !== 'charge') return false;
    wolf.blows = 0;
    setState('stagger');
    return true;
}

/** The spade lands at a pixel of the map: he is struck only while he reels. */
export function strikeWolf(x: number, y: number): Blow {
    if (!wolf) return 'nothing';
    const dx = Math.abs(x - (wolf.x + WOLF_W / 2));
    const dy = Math.abs(y - (wolf.y + WOLF_H / 2));
    if (dx > STRIKE_X || dy > STRIKE_Y) return 'nothing';
    if (wolf.state !== 'stagger') {
        showHint(text.wolfTooFast, 2.5);
        return 'turned';
    }

    wolf.health -= 1;
    wolf.blows += 1;
    play('boss hit');
    wolf.flash = FLASH_TIME;
    if (wolf.health <= 0) {
        for (let i = 0; i < 3; i++) puffAt(wolf.x + i * TILE, wolf.y + (i % 2) * TILE);
        fallen = wolf.thing;
        wolf = null;
    }
    return 'hit';
}

/** Where he is for the view, or null. He is always kept in it if he can be. */
export function wolfAt(): Sighted | null {
    if (!wolf) return null;
    return {
        x: wolf.x + WOLF_W / 2,
        y: wolf.y + WOLF_H / 2,
        leans: true,
        strikes: wolf.state === 'howl' || wolf.state === 'charge',
    };
}

/** How far down the map his feet are, or null when he is not here. */
export function wolfFoot(): number | null {
    return wolf ? wolf.y + WOLF_H : null;
}

export function drawWolf(): void {
    if (!wolf) return;
    let sprite = S_WOLF_PROWL[0];
    let shake = 0;
    switch (wolf.state) {
        case 'prowl':
            sprite = S_WOLF_PROWL[math.flr(wolf.time * 5) % 2];
            break;
        case 'howl':
            sprite = S_WOLF_HOWL;
            shake = math.flr(wolf.time * 24) % 2;
            break;
        case 'charge':
            sprite = S_WOLF_CHARGE[math.flr(wolf.time * 12) % 2];
            break;
        case 'stagger':
            sprite = S_WOLF_STAGGER;
            shake = math.flr(wolf.time * 12) % 2;
            break;
        default:
            break;
    }
    if (wolf.flash > 0) whiten(true);
    // His picture is larger than what of him can be struck: half a sprite to each side, one above
    const x = math.flr(wolf.x) - HALF + shake;
    drawArt(sprite, x, math.flr(wolf.y) - TILE, WOLF_ART_W, WOLF_ART_H, wolf.left);
    if (wolf.flash > 0) whiten(false);
}
