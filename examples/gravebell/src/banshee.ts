// The Banshee, who sings in the belfry of the tower: see boss.ts for what a creature is.
//
// She drifts after the apprentice, then goes to the middle of the belfry, draws breath and
// wails: the wail throws the apprentice back and, sung to its end, costs a flame. A peal of
// either of the belfry's bells while she wails drowns it, turns the hour, and leaves her
// bent with her hands to her ears. What reaches her then depends on the hour it has become:
// in the waking hour she is flesh, and the spade lands; in the dead hour she is a spirit
// that the spade goes through, and it is the hammer's peal, rung beside her, that lands.

import { drawArt } from './art';
import { Blow, puffAt, whiten } from './enemies';
import { showHint } from './hud';
import { hurtPlayer, player, pushPlayer, throwPlayer } from './player';
import { play } from './sound';
import { roomRect, type Sighted } from './room';
import {
    COL_PALE,
    COL_WHITE,
    HALF,
    S_BANSHEE,
    S_BANSHEE_HUSH,
    S_BANSHEE_WAIL,
    TALL_H,
    TALL_W,
    TILE,
} from './sprites';
import { SPIRIT_SHADES } from './shades';
import { done, textOf } from './things';
import { world } from './world';
import { swingKey, text } from './lang';

type State = 'drift' | 'gather' | 'draw' | 'wail' | 'hush';

interface Banshee {
    /** The thing of the map she rose from. */
    thing: DithrMapObject;
    /** The top-left corner of her, in pixels of the map. */
    x: number;
    y: number;
    state: State;
    /** Seconds in this state, and since she rose. */
    time: number;
    age: number;
    health: number;
    /** Blows taken since her wail was last drowned. */
    blows: number;
    /** Seconds of white left after a blow. */
    flash: number;
    /** Whether she has wailed before: the first wail says what to do. */
    sung: boolean;
}

/** Her size in pixels: two sprites by three. */
const BANSHEE_W = 2 * TILE;
const BANSHEE_H = 3 * TILE;
const BANSHEE_HEALTH = 6;
/** The blows she takes before she gathers herself. */
const BLOWS_A_HUSH = 2;
/** Seconds she drifts after the apprentice before she sings, the first time and after. */
const FIRST_DRIFT = 2.2;
const DRIFT_TIME = 3;
/** How fast she drifts, in each hour, and how fast she goes to the middle of the belfry. */
const DRIFT_WAKING = 42;
const DRIFT_DEAD = 57;
const GATHER_SPEED = 105;
/** Seconds she draws breath, sings, and is bent once her song is drowned. */
const DRAW_TIME = 0.9;
const WAIL_TIME = 3.6;
const HUSH_TIME = 3.5;
/** How the wail carries the apprentice: a throw as it starts, then a steady wind. */
const WAIL_THROW = 0.28;
const WAIL_PUSH = 45;
const FLASH_TIME = 0.15;
/** How far from her middle the spade can land and still strike her, each way. */
const STRIKE_X = 18;
const STRIKE_Y = 22;
let banshee: Banshee | null = null;
/** The thing of the creature once fallen, until the game is told of it. */
let fallen: DithrMapObject | null = null;
/** The channel her wail is heard on, or -1 when she is not wailing. */
let wailOn = -1;

/** Raise her among a room's things, unless she has fallen already. */
export function raiseBanshee(things: DithrMapObject[]): void {
    banshee = null;
    endWail();
    for (const thing of things) {
        if (thing.type !== 'boss' || textOf(thing, 'kind') !== 'banshee' || done(thing)) continue;
        banshee = {
            thing,
            x: thing.x,
            y: thing.y,
            state: 'drift',
            time: DRIFT_TIME - FIRST_DRIFT,
            age: 0,
            health: BANSHEE_HEALTH,
            blows: 0,
            flash: 0,
            sung: false,
        };
    }
}

export function clearBanshee(): void {
    banshee = null;
    fallen = null;
    endWail();
}

/** Her wail is heard no more: cut it off, if it is still sounding. */
function endWail(): void {
    if (wailOn >= 0) sfx.stop(wailOn);
    wailOn = -1;
}

/** The blows she can still take, and how many she could at first: null when she is not here. */
export function bansheeHealth(): { left: number; of: number } | null {
    return banshee ? { left: banshee.health, of: BANSHEE_HEALTH } : null;
}

/** Her thing once she has fallen, once, or null. */
export function bansheeFallen(): DithrMapObject | null {
    const thing = fallen;
    fallen = null;
    return thing;
}

function setState(state: State): void {
    if (!banshee) return;
    banshee.state = state;
    banshee.time = 0;
    if (state === 'draw') play('draw');
    else if (state === 'wail') wailOn = play('wail');
    else if (state === 'hush') {
        // What breaks her song is heard where the song was
        play('hush', wailOn);
        wailOn = -1;
    } else endWail();
}

function middle(): { x: number; y: number } {
    return banshee
        ? { x: banshee.x + BANSHEE_W / 2, y: banshee.y + BANSHEE_H / 2 }
        : { x: 0, y: 0 };
}

/** The way from her middle to a pixel of the map, one pixel long, and how far it is. */
function wayTo(x: number, y: number): { x: number; y: number; far: number } {
    const at = middle();
    const dx = x - at.x;
    const dy = y - at.y;
    const far = Math.sqrt(dx * dx + dy * dy);
    return far > 0 ? { x: dx / far, y: dy / far, far } : { x: 0, y: 1, far: 0 };
}

/** Move her middle, kept inside the room's walls. */
function move(dx: number, dy: number): void {
    if (!banshee) return;
    const room = roomRect();
    const at = middle();
    const x = math.clamp(at.x + dx, room.x + 27, room.x + room.w - 27);
    const y = math.clamp(at.y + dy, room.y + 45, room.y + room.h - 30);
    banshee.x = x - BANSHEE_W / 2;
    banshee.y = y - BANSHEE_H / 2;
}

export function updateBanshee(dt: number): void {
    if (!banshee) return;
    banshee.time += dt;
    banshee.age += dt;
    banshee.flash = Math.max(0, banshee.flash - dt);

    switch (banshee.state) {
        case 'drift': {
            // Straight at the apprentice in the waking hour; in the dead hour she weaves
            const way = wayTo(player.x + HALF, player.y + HALF);
            const dead = world.hour === 'dead';
            const speed = dead ? DRIFT_DEAD : DRIFT_WAKING;
            const weave = dead ? Math.sin(banshee.age * 3) * 0.8 : 0;
            move((way.x - way.y * weave) * speed * dt, (way.y + way.x * weave) * speed * dt);
            if (way.far < 16) hurtPlayer(middle().x, middle().y, dead);
            if (banshee.time > DRIFT_TIME) setState('gather');
            break;
        }
        case 'gather': {
            // To the middle of the belfry, where her song reaches every wall
            const room = roomRect();
            const way = wayTo(room.x + room.w / 2, room.y + room.h / 2 + HALF);
            const step = GATHER_SPEED * dt;
            if (way.far <= step) setState('draw');
            else move(way.x * step, way.y * step);
            break;
        }
        case 'draw':
            if (banshee.time > DRAW_TIME) {
                setState('wail');
                throwPlayer(middle().x, middle().y, WAIL_THROW);
                showHint(banshee.sung ? text.wails : text.wailThrows, 3);
                banshee.sung = true;
            }
            break;
        case 'wail': {
            const way = wayTo(player.x + HALF, player.y + HALF);
            pushPlayer(way.x * WAIL_PUSH * dt, way.y * WAIL_PUSH * dt);
            // Her song fills the belfry and stops at its walls: it throws nobody out of the door
            const room = roomRect();
            player.x = math.clamp(player.x, room.x + TILE, room.x + room.w - 2 * TILE);
            player.y = math.clamp(player.y, room.y + TILE, room.y + room.h - 2 * TILE);
            if (banshee.time > WAIL_TIME) {
                // Sung to its end, it goes through whoever heard it
                player.spared = 0;
                if (hurtPlayer(middle().x, middle().y)) showHint(text.wailThrough, 2.5);
                setState('drift');
            }
            break;
        }
        case 'hush':
            if (banshee.time > HUSH_TIME) recover();
            break;
    }
}

/** She comes for the apprentice again, before she gathers herself to sing. */
function recover(): void {
    if (!banshee) return;
    banshee.blows = 0;
    setState('drift');
}

/**
 * A bell of the belfry rings. While she wails it drowns her song: returns whether it did,
 * and the hour turns with it.
 */
export function ringBelfry(): boolean {
    if (!banshee || banshee.state !== 'wail') return false;
    banshee.blows = 0;
    setState('hush');
    return true;
}

/** Whether her song is drowned and she is bent, where something can reach her. */
function hushed(): boolean {
    return banshee !== null && banshee.state === 'hush';
}

function land(): void {
    if (!banshee) return;
    banshee.health -= 1;
    banshee.blows += 1;
    play('boss hit');
    banshee.flash = FLASH_TIME;
    if (banshee.health <= 0) {
        for (let i = 0; i < 3; i++) puffAt(banshee.x + (i % 2) * TILE, banshee.y + i * TILE);
        fallen = banshee.thing;
        banshee = null;
    } else if (banshee.blows >= BLOWS_A_HUSH) {
        recover();
    }
}

/** The spade lands at a pixel of the map: it strikes her only bent, and in the waking hour. */
export function strikeBanshee(x: number, y: number): Blow {
    if (!banshee) return 'nothing';
    const at = middle();
    if (Math.abs(x - at.x) > STRIKE_X || Math.abs(y - at.y) > STRIKE_Y) return 'nothing';
    if (!hushed()) {
        showHint(text.sheSings, 3);
        return 'turned';
    }
    if (world.hour === 'dead') {
        showHint(text.spadeThrough, 3);
        return 'turned';
    }
    land();
    return 'hit';
}

/** The hammer peals at a pixel of the map: beside her, bent, in the dead hour, it lands. */
export function pealBanshee(x: number, y: number, reach: number): void {
    if (!banshee || !hushed()) return;
    const at = middle();
    if (math.dist(x, y, at.x, at.y) > reach) return;
    if (world.hour === 'dead') land();
    else showHint(text.noPeal(swingKey()), 3);
}

/**
 * Where she is for the view, or null. While she sings the view does not lean toward her: she is in
 * the middle of the belfry, and it is her bells that are looked for.
 */
export function bansheeAt(): Sighted | null {
    if (!banshee) return null;
    const sings = banshee.state === 'draw' || banshee.state === 'wail';
    return { ...middle(), leans: !sings, strikes: sings };
}

/** How far down the map the hem of her gown is, or null when she is not here. */
export function bansheeFoot(): number | null {
    return banshee ? banshee.y + BANSHEE_H : null;
}

export function drawBanshee(): void {
    if (!banshee) return;
    let x = math.flr(banshee.x);
    // She has no feet: she rises and falls a little where she hangs
    let y = math.flr(banshee.y + Math.sin(banshee.age * 4) * 2);
    let sprite = S_BANSHEE[math.flr(banshee.age * 3) % 2];
    if (banshee.state === 'draw' || banshee.state === 'wail') {
        sprite = S_BANSHEE_WAIL;
        x += math.flr(banshee.age * 30) % 2;
    } else if (banshee.state === 'hush') {
        sprite = S_BANSHEE_HUSH;
        y = math.flr(banshee.y) + 1;
    }

    const spirit = world.hour === 'dead';
    if (banshee.flash > 0) whiten(true);
    else if (spirit) for (const pair of SPIRIT_SHADES) gfx.pal(pair[0], pair[1]);
    // Her picture is larger than what of her can be struck
    drawArt(sprite, x - HALF, y - TILE, TALL_W, TALL_H);
    if (banshee.flash > 0) whiten(false);
    else if (spirit) for (const pair of SPIRIT_SHADES) gfx.pal(pair[0], pair[0]);

    // Her song goes out from her in rings
    if (banshee.state !== 'wail') return;
    const at = middle();
    for (let ring = 0; ring < 3; ring++) {
        const reach = 15 + ((banshee.time * 105 + ring * 48) % 144);
        gfx.circ(
            math.flr(at.x),
            math.flr(at.y) - 9,
            math.flr(reach),
            ring === 0 ? COL_WHITE : COL_PALE,
        );
    }
}
