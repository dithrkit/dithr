// What the night raises: the enemies of a room, what they spit and what they leave.
//
// An enemy is an object of the map with the type `enemy`. `kind` says which it is, `stage`
// how deep the night must be before it rises (0 when absent), `hour` the one hour it is
// about in (either when absent), and `dir` which way a grotesque faces. A room's enemies
// rise when the room comes into view, and again each time it does.
//
//   risen       waits under a mound, claws out when the apprentice is near, shambles after
//   pallbearer  a skeleton behind a coffin lid: a blow from the front is turned
//   bat         swoops across the room, or down or up it, from off the screen, now and
//               then: not every room that has one has it every time
//   shade       drifts through walls; its touch chills, and the chilled walk slowly
//   grotesque   a stone face on a wall that spits along a line. The spade cannot hurt it
//   grasper     a hand in a hole that lunges straight out, and can be struck while it is out
//   bellhead    walks under a bell that turns every blow, until a peal of the hammer rings it
//   gloom       a piece of the dark that closes in. The spade goes through it; it will not
//               come near the lantern or a lit sconce, and lighting a sconce beside it ends it
//
// A peal stuns what carries iron or a lid: a bellhead and a pallbearer stand rung for a
// few seconds, and a blow lands on them from any side.

import { drawArt, Figure } from './art';
import { litAt, wardAt } from './light';
import { Dir, hurtPlayer, player } from './player';
import { play } from './sound';
import { roomRect, type Sighted } from './room';
import {
    COL_LAST,
    COL_WHITE,
    FIGURE,
    HALF,
    S_ARM_H,
    S_ARM_V,
    S_BAT,
    S_BELLHEAD,
    S_BELLHEAD_RUNG,
    S_FLAME,
    S_GLOOM,
    S_GROTESQUE,
    S_GROTESQUE_OPEN,
    S_HAND_H,
    S_HAND_V,
    S_HOLE,
    S_PALL_BACK,
    S_PALL_FRONT,
    S_PALL_SIDE,
    S_POOF,
    S_RISEN,
    S_RISEN_HOLE,
    S_RISEN_MOUND,
    S_RISEN_RISE,
    S_SHADOW,
    S_SHADE,
    S_SPIT,
    TILE,
} from './sprites';
import { darkInSight, textOf } from './things';
import { feetBlocked, outdoors, solidAt, world } from './world';

type Kind =
    | 'risen'
    | 'pallbearer'
    | 'bat'
    | 'shade'
    | 'grotesque'
    | 'grasper'
    | 'bellhead'
    | 'gloom';
type State = 'wait' | 'rise' | 'hunt' | 'warn' | 'lunge' | 'hold' | 'back' | 'gone';

/**
 * What a swing of the spade did to the enemies in front of it: `turned` by a pallbearer's
 * lid, `rang` off a bellhead's bell.
 */
export type Blow = 'nothing' | 'hit' | 'turned' | 'rang';

interface Enemy {
    kind: Kind;
    /** The top-left corner of its sprite, in pixels of the map. */
    x: number;
    y: number;
    /** The line a bat flies about: a height when it crosses the room, and else a place across. */
    level: number;
    dir: Dir;
    state: State;
    /** Seconds in this state. */
    time: number;
    /** Seconds until it next does what its kind does at times: turn, or swoop. */
    wait: number;
    health: number;
    /** Seconds of white left after a blow. */
    flash: number;
    /** Seconds left of being shoved by a blow, and how fast in each direction. */
    shove: number;
    shoveX: number;
    shoveY: number;
    /** Seconds left of standing rung by a peal. */
    stun: number;
    /** Where it lay when the room was entered: a risen leaves its hole there. */
    homeX: number;
    homeY: number;
    /** How far a grasper's hand is out of its hole, in pixels. */
    out: number;
    dead: boolean;
}

/** What a grotesque spits. */
interface Spit {
    x: number;
    y: number;
    vx: number;
    vy: number;
}

/** A flame an enemy leaves, and a puff where one fell. */
interface Left {
    x: number;
    y: number;
    time: number;
    /** A candle of the map: it does not go out, and waits until a flame is wanting. */
    lasting?: boolean;
}

const KINDS: Record<Kind, { health: number; speed: number; flies: boolean }> = {
    risen: { health: 2, speed: 24, flies: false },
    pallbearer: { health: 2, speed: 16, flies: false },
    bat: { health: 1, speed: 93, flies: true },
    shade: { health: 2, speed: 13, flies: true },
    grotesque: { health: 1, speed: 0, flies: false },
    grasper: { health: 2, speed: 0, flies: false },
    bellhead: { health: 2, speed: 13, flies: false },
    gloom: { health: 1, speed: 20, flies: true },
};

const STEP: Record<Dir, { x: number; y: number }> = {
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
};
const BEHIND: Record<Dir, Dir> = { left: 'right', right: 'left', up: 'down', down: 'up' };

/** How near the apprentice comes before a risen claws out, and how long that takes. */
const RISE_NEAR = 60;
const RISE_TIME = 1;
/** Seconds between a pallbearer's turns to face the apprentice: the time to get round it. */
const TURN_EVERY = 0.9;
/** Seconds between a grotesque's spits, how long its mouth is open first, and the spit's speed. */
const SPIT_EVERY = 2.2;
const SPIT_WARN = 0.45;
const SPIT_SPEED = 84;
/** A grasper: how near it feels a step, how far it reaches, and how long each part takes. */
const GRASP_NEAR = 45;
const GRASP_REACH = 30;
const GRASP_REST = 0.9;
const GRASP_WARN = 0.45;
const GRASP_LUNGE = 0.12;
const GRASP_HOLD = 0.55;
const GRASP_BACK = 0.2;
/** How far from where the spade lands the middle of an enemy can be and still be struck. */
const STRIKE = 19;
/** How fast and for how long a blow shoves an enemy back. */
const SHOVE_SPEED = 135;
const SHOVE_TIME = 0.12;
const FLASH_TIME = 0.15;
/**
 * A room's bat is not there every time. How often it comes at all when the room is entered,
 * the seconds before its first pass and between one pass and the next, each from a least to
 * a most, and how far to either side of the apprentice it comes in, in pixels.
 */
const BAT_CHANCE = 0.4;
const BAT_FIRST = [1.5, 6];
const BAT_AGAIN = [4, 10];
const BAT_SPREAD = 60;
/** How fast a bat leans toward the apprentice across its way, in pixels a second. */
const BAT_LEANS = 18;
/** How often a fallen enemy leaves a flame, how long it lies, and how near picks it up. */
const FLAME_CHANCE = 0.45;
const FLAME_LIES = 8;
const FLAME_NEAR = 10;
const PUFF_TIME = 0.3;
/** How fast a gloom goes back from a light. */
const GLOOM_FLEES = 69;
/** Seconds a peal leaves a bellhead or a pallbearer rung. */
const STUN_TIME = 3;

let enemies: Enemy[] = [];
/** The enemies of the room the view is sliding away from: drawn, and no more. */
let leaving: Enemy[] = [];
let spits: Spit[] = [];
let flames: Left[] = [];
let puffs: Left[] = [];

// =====================================================================
// Rising
// =====================================================================

function isKind(kind: string): kind is Kind {
    return kind in KINDS;
}

function isDir(dir: string): dir is Dir {
    return dir in STEP;
}

/**
 * Raise the enemies among a room's things, for the stage of the night and the hour it is.
 * With `sliding`, those of the room before stay in sight until `settleEnemies`.
 */
export function raiseEnemies(things: DithrMapObject[], sliding = false): void {
    leaving = sliding ? enemies : [];
    enemies = [];
    spits = [];
    flames = [];

    for (const thing of things) {
        if (thing.type === 'candle') {
            flames.push({ x: thing.x, y: thing.y, time: 0, lasting: true });
            continue;
        }
        const kind = textOf(thing, 'kind');
        if (thing.type !== 'enemy' || !isKind(kind)) continue;
        const stage = typeof thing.props.stage === 'number' ? thing.props.stage : 0;
        const hour = textOf(thing, 'hour');
        if (stage > world.stage || (hour !== '' && hour !== world.hour)) continue;
        if (kind === 'bat' && math.rnd(1) >= BAT_CHANCE) continue;

        const dir = textOf(thing, 'dir');
        enemies.push({
            kind,
            x: thing.x,
            y: thing.y,
            level: thing.y,
            dir: isDir(dir) ? dir : 'down',
            state: kind === 'risen' || kind === 'bat' || kind === 'grotesque' ? 'wait' : 'hunt',
            time: math.rnd(1),
            wait: kind === 'bat' ? between(BAT_FIRST) : 0,
            health: KINDS[kind].health,
            flash: 0,
            shove: 0,
            shoveX: 0,
            shoveY: 0,
            stun: 0,
            homeX: thing.x,
            homeY: thing.y,
            out: 0,
            dead: false,
        });
    }
}

/** The slide is over: the room before is out of sight. */
export function settleEnemies(): void {
    leaving = [];
}

export function clearEnemies(): void {
    enemies = [];
    leaving = [];
    spits = [];
    flames = [];
    puffs = [];
}

// =====================================================================
// Update
// =====================================================================

function setState(enemy: Enemy, state: State): void {
    enemy.state = state;
    enemy.time = 0;
}

/** Whether something with its sprite's corner at a pixel touches the apprentice. */
function touches(x: number, y: number): boolean {
    return Math.abs(x - player.x) < 9 && Math.abs(y - player.y) < 9;
}

/** The way to the apprentice from an enemy, one pixel long. */
function toward(enemy: Enemy): { x: number; y: number } {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const far = Math.sqrt(dx * dx + dy * dy);
    return far > 0 ? { x: dx / far, y: dy / far } : { x: 0, y: 0 };
}

/** Which of the four ways the apprentice is from an enemy. */
function facing(enemy: Enemy): Dir {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
}

/** Move an enemy, kept inside the room. One that walks is stopped by what is solid. */
function move(enemy: Enemy, dx: number, dy: number): void {
    const room = roomRect();
    const walks = !KINDS[enemy.kind].flies;
    const x = math.clamp(enemy.x + dx, room.x + 3, room.x + room.w - TILE - 3);
    const y = math.clamp(enemy.y + dy, room.y + 3, room.y + room.h - TILE - 3);
    if (!walks || !feetBlocked(x, enemy.y)) enemy.x = x;
    if (!walks || !feetBlocked(enemy.x, y)) enemy.y = y;
}

/** Where a grasper's hand is. */
function handOf(enemy: Enemy): { x: number; y: number } {
    return {
        x: enemy.x + STEP[enemy.dir].x * enemy.out,
        y: enemy.y + STEP[enemy.dir].y * enemy.out,
    };
}

function hurtBy(enemy: Enemy, x: number, y: number): void {
    if (touches(x, y)) hurtPlayer(x + HALF, y + HALF, enemy.kind === 'shade');
}

export function updateEnemies(dt: number): void {
    for (const enemy of enemies) {
        enemy.time += dt;
        enemy.flash = Math.max(0, enemy.flash - dt);
        enemy.stun = Math.max(0, enemy.stun - dt);
        if (enemy.shove > 0) {
            enemy.shove -= dt;
            move(enemy, enemy.shoveX * dt, enemy.shoveY * dt);
            continue;
        }
        if (enemy.stun > 0) continue;
        switch (enemy.kind) {
            case 'risen':
                updateRisen(enemy, dt);
                break;
            case 'pallbearer':
                updatePallbearer(enemy, dt);
                break;
            case 'bat':
                updateBat(enemy, dt);
                break;
            case 'shade':
            case 'bellhead':
                comeOn(enemy, dt);
                break;
            case 'grotesque':
                updateGrotesque(enemy);
                break;
            case 'grasper':
                updateGrasper(enemy);
                break;
            case 'gloom':
                updateGloom(enemy, dt);
                break;
        }
    }
    enemies = enemies.filter((enemy) => !enemy.dead);
    updateSpits(dt);
    updateLeft(dt);
}

function updateRisen(enemy: Enemy, dt: number): void {
    if (enemy.state === 'wait') {
        if (math.dist(enemy.x, enemy.y, player.x, player.y) < RISE_NEAR) {
            setState(enemy, 'rise');
            play('rise');
        }
    } else if (enemy.state === 'rise') {
        if (enemy.time > RISE_TIME) setState(enemy, 'hunt');
    } else {
        const way = toward(enemy);
        const far = KINDS.risen.speed * dt;
        move(enemy, way.x * far, way.y * far);
        hurtBy(enemy, enemy.x, enemy.y);
    }
}

function updatePallbearer(enemy: Enemy, dt: number): void {
    enemy.wait -= dt;
    if (enemy.wait <= 0) {
        enemy.dir = facing(enemy);
        enemy.wait = TURN_EVERY;
    }
    const way = toward(enemy);
    const far = KINDS.pallbearer.speed * dt;
    move(enemy, way.x * far, way.y * far);
    hurtBy(enemy, enemy.x, enemy.y);
}

/** A number of seconds somewhere from the least to the most of a pair. */
function between(pair: number[]): number {
    return pair[0] + math.rnd(pair[1] - pair[0]);
}

function updateBat(enemy: Enemy, dt: number): void {
    const room = roomRect();
    if (enemy.state === 'wait') {
        enemy.wait -= dt;
        if (enemy.wait > 0) return;
        // In from a side of the room, or from its top or its foot, about where the
        // apprentice is along the other way
        const first = math.rnd(1) < 0.5;
        const spread = math.rnd(BAT_SPREAD * 2) - BAT_SPREAD;
        if (math.rnd(1) < 0.5) {
            enemy.dir = first ? 'right' : 'left';
            enemy.x = first ? room.x - TILE : room.x + room.w;
            enemy.level = math.clamp(player.y + spread, room.y + 6, room.y + room.h - TILE - 6);
        } else {
            enemy.dir = first ? 'down' : 'up';
            enemy.y = first ? room.y - TILE : room.y + room.h;
            enemy.level = math.clamp(player.x + spread, room.x + 6, room.x + room.w - TILE - 6);
        }
        setState(enemy, 'hunt');
        return;
    }
    // It flies straight along its way, and weaves and leans toward the apprentice across it
    const far = KINDS.bat.speed * dt;
    const weave = Math.sin(enemy.time * 9) * 12;
    if (enemy.dir === 'left' || enemy.dir === 'right') {
        enemy.x += STEP[enemy.dir].x * far;
        enemy.level += Math.sign(player.y - enemy.level) * BAT_LEANS * dt;
        enemy.y = enemy.level + weave;
    } else {
        enemy.y += STEP[enemy.dir].y * far;
        enemy.level += Math.sign(player.x - enemy.level) * BAT_LEANS * dt;
        enemy.x = enemy.level + weave;
    }
    hurtBy(enemy, enemy.x, enemy.y);

    const out =
        enemy.x < room.x - TILE ||
        enemy.x > room.x + room.w ||
        enemy.y < room.y - TILE ||
        enemy.y > room.y + room.h;
    if (out) {
        setState(enemy, 'wait');
        enemy.wait = between(BAT_AGAIN);
    }
}

// A shade and a bellhead only come on, straight at the apprentice
function comeOn(enemy: Enemy, dt: number): void {
    const way = toward(enemy);
    const far = KINDS[enemy.kind].speed * dt;
    move(enemy, way.x * far, way.y * far);
    hurtBy(enemy, enemy.x, enemy.y);
}

// It closes in through the dark, and goes back from a light that wards
function updateGloom(enemy: Enemy, dt: number): void {
    const ward = wardAt(enemy.x + HALF, enemy.y + HALF);
    if (!ward) {
        comeOn(enemy, dt);
        return;
    }
    const dx = enemy.x + HALF - ward.x;
    const dy = enemy.y + HALF - ward.y;
    const far = Math.sqrt(dx * dx + dy * dy) || 1;
    move(enemy, (dx / far) * GLOOM_FLEES * dt, (dy / far) * GLOOM_FLEES * dt);
}

function updateGrotesque(enemy: Enemy): void {
    if (enemy.state === 'wait') {
        if (enemy.time > SPIT_EVERY) setState(enemy, 'warn');
    } else if (enemy.time > SPIT_WARN) {
        const way = STEP[enemy.dir];
        spits.push({
            x: enemy.x + way.x * TILE,
            y: enemy.y + way.y * TILE,
            vx: way.x * SPIT_SPEED,
            vy: way.y * SPIT_SPEED,
        });
        play('spit');
        setState(enemy, 'wait');
    }
}

function updateGrasper(enemy: Enemy): void {
    switch (enemy.state) {
        case 'hunt': {
            // It lunges only along a line: at one that stands level with it, or above or below
            const dx = Math.abs(player.x - enemy.x);
            const dy = Math.abs(player.y - enemy.y);
            const near = dx <= GRASP_NEAR && dy <= GRASP_NEAR;
            if (enemy.time > GRASP_REST && near && (dx < 10 || dy < 10)) {
                enemy.dir = facing(enemy);
                enemy.out = 4;
                setState(enemy, 'warn');
            }
            break;
        }
        case 'warn':
            if (enemy.time > GRASP_WARN) {
                setState(enemy, 'lunge');
                play('grasp');
            }
            break;
        case 'lunge':
            enemy.out = Math.min(GRASP_REACH, (enemy.time / GRASP_LUNGE) * GRASP_REACH);
            if (enemy.time >= GRASP_LUNGE) setState(enemy, 'hold');
            break;
        case 'hold':
            if (enemy.time > GRASP_HOLD) setState(enemy, 'back');
            break;
        case 'back':
            enemy.out = GRASP_REACH * Math.max(0, 1 - enemy.time / GRASP_BACK);
            if (enemy.time >= GRASP_BACK) {
                enemy.out = 0;
                setState(enemy, 'hunt');
            }
            break;
        default:
            break;
    }
    if (enemy.state === 'lunge' || enemy.state === 'hold') {
        const hand = handOf(enemy);
        hurtBy(enemy, hand.x, hand.y);
    }
}

function updateSpits(dt: number): void {
    const room = roomRect();
    spits = spits.filter((spit) => {
        spit.x += spit.vx * dt;
        spit.y += spit.vy * dt;
        const x = spit.x + HALF;
        const y = spit.y + HALF;
        const inRoom = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
        if (!inRoom || solidAt(x, y)) return false;
        if (!touches(spit.x, spit.y)) return true;
        hurtPlayer(x, y);
        return false;
    });
}

function updateLeft(dt: number): void {
    for (const puff of puffs) puff.time += dt;
    puffs = puffs.filter((puff) => puff.time < PUFF_TIME);

    flames = flames.filter((flame) => {
        flame.time += dt;
        const near = math.dist(flame.x, flame.y, player.x, player.y) <= FLAME_NEAR;
        if (flame.lasting) {
            if (!near || player.health >= player.healthMax) return true;
        } else if (!near) {
            return flame.time < FLAME_LIES;
        }
        player.health = Math.min(player.healthMax, player.health + 1);
        play('candle');
        return false;
    });
}

// =====================================================================
// The spade
// =====================================================================

/** Where an enemy can be struck just now, or null when it cannot be. */
function struckAt(enemy: Enemy): { x: number; y: number } | null {
    switch (enemy.kind) {
        case 'grotesque':
        case 'gloom':
            return null;
        case 'grasper': {
            const out = enemy.state === 'lunge' || enemy.state === 'hold' || enemy.state === 'back';
            return out ? handOf(enemy) : null;
        }
        default:
            return enemy.state === 'wait' ? null : enemy;
    }
}

/**
 * The spade lands at a pixel of the map: strike what is there. A pallbearer turns a blow
 * that comes at its lid, and a spit is struck out of the air.
 */
export function strikeEnemies(x: number, y: number): Blow {
    let blow: Blow = 'nothing';
    const reach = (at: { x: number; y: number }): boolean =>
        Math.abs(at.x + HALF - x) <= STRIKE && Math.abs(at.y + HALF - y) <= STRIKE;

    for (const enemy of enemies) {
        const at = struckAt(enemy);
        if (!at || !reach(at)) continue;
        if (enemy.stun <= 0 && enemy.kind === 'bellhead') {
            if (blow === 'nothing') blow = 'rang';
            continue;
        }
        if (enemy.stun <= 0 && enemy.kind === 'pallbearer' && player.dir === BEHIND[enemy.dir]) {
            if (blow === 'nothing') blow = 'turned';
            continue;
        }
        blow = 'hit';
        enemy.health -= 1;
        enemy.flash = FLASH_TIME;
        enemy.shove = SHOVE_TIME;
        enemy.shoveX = STEP[player.dir].x * SHOVE_SPEED;
        enemy.shoveY = STEP[player.dir].y * SHOVE_SPEED;
        if (enemy.health <= 0) fall(enemy, at);
    }

    const before = spits.length;
    spits = spits.filter((spit) => {
        if (!reach(spit)) return true;
        puffs.push({ x: spit.x, y: spit.y, time: 0 });
        return false;
    });
    if (spits.length < before) blow = 'hit';
    return blow;
}

/** A peal goes out from a pixel of the map: ring what carries iron or a lid within reach. */
export function pealEnemies(x: number, y: number, reach: number): void {
    for (const enemy of enemies) {
        if (enemy.kind !== 'bellhead' && enemy.kind !== 'pallbearer') continue;
        if (math.dist(enemy.x + HALF, enemy.y + HALF, x, y) > reach) continue;
        enemy.stun = STUN_TIME;
        play('stun');
    }
}

/** A flame is lit at a pixel of the map: the glooms within its reach are no more. */
export function burnEnemies(x: number, y: number, reach: number): void {
    for (const enemy of enemies) {
        if (enemy.kind !== 'gloom' || math.dist(enemy.x + HALF, enemy.y + HALF, x, y) > reach)
            continue;
        puffs.push({ x: enemy.x, y: enemy.y, time: 0 });
        enemy.dead = true;
        play('gloom');
    }
    enemies = enemies.filter((enemy) => !enemy.dead);
}

/** A puff of dust at a pixel of the map. */
export function puffAt(x: number, y: number): void {
    puffs.push({ x, y, time: 0 });
}

function fall(enemy: Enemy, at: { x: number; y: number }): void {
    puffs.push({ x: at.x, y: at.y, time: 0 });
    play('kill');
    if (math.rnd(1) < FLAME_CHANCE) flames.push({ x: at.x, y: at.y, time: 0 });

    // A grasper's hole stays where it was, with nothing in it
    if (enemy.kind === 'grasper') {
        enemy.out = 0;
        enemy.shove = 0;
        setState(enemy, 'gone');
    } else {
        enemy.dead = true;
    }
}

// =====================================================================
// Draw
// =====================================================================

/** Draw every colour as white, or as itself again: an enemy flashes when it is struck. */
export function whiten(on: boolean): void {
    for (let colour = 1; colour <= COL_LAST; colour++) gfx.pal(colour, on ? COL_WHITE : colour);
}

function drawEnemy(enemy: Enemy): void {
    // Rung, it shakes where it stands
    const shake = enemy.stun > 0 ? math.flr(enemy.time * 20) % 2 : 0;
    const x = math.flr(enemy.x) + shake;
    const y = math.flr(enemy.y);
    const step = SHAMBLE[math.flr(enemy.time * 5) % SHAMBLE.length];
    if (enemy.flash > 0) whiten(true);

    switch (enemy.kind) {
        case 'risen':
            drawRisen(enemy, x, y, step);
            break;
        case 'pallbearer':
            if (enemy.dir === 'down') drawUpright(S_PALL_FRONT[step], x, y);
            else if (enemy.dir === 'up') drawUpright(S_PALL_BACK[step], x, y);
            else drawUpright(S_PALL_SIDE[step], x, y, enemy.dir === 'left');
            break;
        case 'bat':
            if (enemy.state === 'wait') break;
            drawArt(
                S_BAT[SHAMBLE[math.flr(enemy.time * 14) % SHAMBLE.length]],
                x - HALF,
                y,
                FIGURE,
                1,
            );
            break;
        case 'shade':
            drawUpright(S_SHADE[step], x, y + math.flr(Math.sin(enemy.time * 3) * 2));
            break;
        case 'grotesque':
            gfx.spr(enemy.state === 'warn' ? S_GROTESQUE_OPEN : S_GROTESQUE, x, y);
            break;
        case 'grasper':
            drawGrasper(enemy, x, y);
            break;
        case 'bellhead': {
            const frames = enemy.stun > 0 ? S_BELLHEAD_RUNG : S_BELLHEAD;
            drawUpright(frames[math.flr(enemy.time * 3) % 2], x, y, player.x < enemy.x);
            break;
        }
        case 'gloom':
            drawUpright(S_GLOOM[math.flr(enemy.time * 4) % 2], x, y);
            break;
    }
    if (enemy.flash > 0) whiten(false);
}

/** The frames of a shamble, and of a wing's beat. */
const SHAMBLE = [0, 1, 2, 1];

/** Draw a figure twice as wide and tall as the tile it stands on, with its feet on that. */
function drawUpright(sprite: number, x: number, y: number, flipX = false): void {
    drawArt(sprite, x - HALF, y - TILE, FIGURE, FIGURE, flipX);
}

// A mound, then out of the ground a picture at a time, then on its feet
function drawRisen(enemy: Enemy, x: number, y: number, step: number): void {
    if (enemy.state === 'wait') {
        drawArt(S_RISEN_MOUND, x - HALF, y, FIGURE, 1);
        return;
    }
    let sprite = S_RISEN[step];
    if (enemy.state === 'rise') {
        const out = math.flr((enemy.time / RISE_TIME) * S_RISEN_RISE.length);
        const last = S_RISEN_RISE.length - 1;
        sprite = S_RISEN_RISE[Math.min(out, last)];
        // On its feet at last, with the hole under it
        if (out >= last) drawArt(S_RISEN_HOLE, x - HALF, y, FIGURE, 1);
    }
    drawUpright(sprite, x, y, player.x < enemy.x);
}

// The hole, and the hand on as much arm as is out of it
function drawGrasper(enemy: Enemy, x: number, y: number): void {
    gfx.spr(S_HOLE, x, y);
    if (enemy.out <= 0) return;

    const way = STEP[enemy.dir];
    const upright = way.x === 0;
    const flipX = enemy.dir === 'right';
    const flipY = enemy.dir === 'down';
    for (let along = enemy.out - TILE; along > 0; along -= TILE) {
        const ax = x + math.flr(way.x * along);
        const ay = y + math.flr(way.y * along);
        gfx.spr(upright ? S_ARM_V : S_ARM_H, ax, ay, 1, 1, flipX, flipY);
    }
    const hx = x + math.flr(way.x * enemy.out);
    const hy = y + math.flr(way.y * enemy.out);
    gfx.spr(upright ? S_HAND_V : S_HAND_H, hx, hy, 1, 1, flipX, flipY);
}

/** Whether an enemy is on its feet: it casts a shadow, and stands before or behind things. */
function onFeet(enemy: Enemy): boolean {
    if (KINDS[enemy.kind].flies || KINDS[enemy.kind].speed === 0) return false;
    return enemy.state !== 'wait' && enemy.state !== 'rise';
}

/** Draw the shadows of what walks: under everyone. */
export function drawEnemyShadows(): void {
    if (!outdoors()) return;
    for (const enemy of leaving.concat(enemies)) {
        if (!onFeet(enemy)) continue;
        drawArt(S_SHADOW, math.flr(enemy.x) - 4, math.flr(enemy.y) + 7, 3, 1);
    }
}

/** Draw what lies on the ground: everyone walks over it. */
export function drawEnemiesUnder(): void {
    for (const enemy of leaving.concat(enemies)) {
        if (enemy.kind === 'risen' && onFeet(enemy)) {
            drawArt(S_RISEN_HOLE, enemy.homeX - HALF, enemy.homeY, FIGURE, 1);
        } else if (!KINDS[enemy.kind].flies && !stands(enemy)) {
            drawEnemy(enemy);
        }
    }
    for (const flame of flames) {
        // About to go out: it flickers
        if (!flame.lasting && flame.time > FLAME_LIES - 2 && math.flr(flame.time * 10) % 2 === 0)
            continue;
        gfx.spr(S_FLAME, math.flr(flame.x), math.flr(flame.y));
    }
    for (const spit of spits) gfx.spr(S_SPIT, math.flr(spit.x), math.flr(spit.y));
}

/** Whether an enemy is tall enough to be seen before or behind what stands. */
function stands(enemy: Enemy): boolean {
    return onFeet(enemy) || enemy.state === 'rise';
}

/**
 * Where the enemies are that are up and about, for the view. One that a dark room hides is not told
 * of, and nor is one that keeps to its place, which is seen before it can reach.
 */
export function enemiesAbout(): Sighted[] {
    const dark = darkInSight().length > 0;
    return enemies
        .filter((enemy) => onFeet(enemy) || (KINDS[enemy.kind].flies && enemy.state !== 'wait'))
        .map((enemy) => ({ enemy, x: enemy.x + HALF, y: enemy.y + HALF }))
        .filter(({ enemy, x, y }) => !dark || inDark(enemy) || litAt(x, y))
        .map(({ enemy, x, y }) => ({ x, y, leans: false, strikes: enemy.kind === 'bat' }));
}

/** What walks, for `drawStanding`. */
export function enemyFigures(): Figure[] {
    return leaving
        .concat(enemies)
        .filter(stands)
        .map((enemy) => ({ foot: enemy.y + TILE, draw: () => drawEnemy(enemy) }));
}

/** What is drawn over the dark of a dark room, where its eyes show. */
function inDark(enemy: Enemy): boolean {
    return enemy.kind === 'gloom';
}

/** Draw what flies: over the apprentice and the tree crowns. */
export function drawEnemiesOver(): void {
    for (const enemy of leaving) if (KINDS[enemy.kind].flies && !inDark(enemy)) drawEnemy(enemy);
    for (const enemy of enemies) if (KINDS[enemy.kind].flies && !inDark(enemy)) drawEnemy(enemy);
    for (const puff of puffs) {
        const frame = puff.time > PUFF_TIME / 2 ? 1 : 0;
        gfx.spr(S_POOF + frame, math.flr(puff.x), math.flr(puff.y));
    }
}

/** Draw the glooms: after the dark is laid, so that they are seen in it. */
export function drawEnemiesInDark(): void {
    for (const enemy of leaving) if (inDark(enemy)) drawEnemy(enemy);
    for (const enemy of enemies) if (inDark(enemy)) drawEnemy(enemy);
}
