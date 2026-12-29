// Lord Mourne, the Vampire, who keeps the dark hall of his manor: see boss.ts for what a
// creature is.
//
// While any of his hall's sconces is cold he is a cloud of bats in the dark. He gathers at
// the edge of the lantern's light, where only his eyes show, and strikes from there; the
// spade meets nothing. With every sconce lit he must stand and fight, and the spade lands.
// Struck twice, he bursts into bats again and puts a sconce out.

import { drawArt } from './art';
import { Blow, puffAt, whiten } from './enemies';
import { showHint } from './hud';
import { hurtPlayer, player } from './player';
import { play } from './sound';
import { roomRect, type Sighted } from './room';
import { COL_RED, HALF, TALL_H, TALL_W, S_BAT, S_MOURNE, S_MOURNE_RAISE, TILE } from './sprites';
import { done, isLit, sconcesHere, snuffSconce, textOf } from './things';
import { solidAt } from './world';
import { text } from './lang';

type State = 'swarm' | 'form' | 'lunge' | 'walk' | 'raise' | 'rest' | 'burst';

interface Mourne {
    /** The thing of the map he rose from. */
    thing: DithrMapObject;
    /** The top-left corner of him, in pixels of the map. As bats, the cloud is about his middle. */
    x: number;
    y: number;
    state: State;
    /** Seconds in this state. */
    time: number;
    /** Seconds left of roaming as bats before he next comes for the apprentice. */
    wait: number;
    /** Where the cloud is bound, and whether it has a place to go. */
    toX: number;
    toY: number;
    bound: boolean;
    /** The way he lunges, one pixel long. */
    wayX: number;
    wayY: number;
    health: number;
    /** Blows taken since he last stood. */
    blows: number;
    /** Seconds of white left after a blow. */
    flash: number;
    /** The sconce he is on his way to put out. */
    snuffs: DithrMapObject | null;
}

/** His size in pixels: two sprites by three. */
const MOURNE_W = 2 * TILE;
const MOURNE_H = 3 * TILE;
const MOURNE_HEALTH = 6;
/** The blows he takes standing before he bursts into bats. */
const BLOWS_A_STAND = 2;
const BATS = 6;
const SWARM_SPEED = 128;
/** How fast the cloud flies to a sconce to put it out. */
const BURST_SPEED = 210;
/** Seconds the cloud roams before it comes for the apprentice. */
const ROAM_LEAST = 0.9;
const ROAM_MORE = 0.9;
/** How far from the apprentice he gathers: just past the lantern's light. */
const FORM_AT = 78;
/** Seconds his eyes show before he strikes, from the dark and standing. */
const FORM_TIME = 0.75;
const RAISE_TIME = 0.5;
const LUNGE_SPEED = 202;
const LUNGE_TIME = 0.42;
const WALK_SPEED = 36;
/** How near he walks before he throws his cloak wide. */
const RAISE_NEAR = 51;
/** Seconds he stands after a strike. */
const REST_TIME = 0.7;
/** How far a lit sconce keeps him from gathering, in pixels. */
const SCONCE_KEEPS_OFF = 87;
/** The frames of a wing's beat. */
const FLAP = [0, 1, 2, 1];
const FLASH_TIME = 0.15;
/** How far from his middle the spade can land and still strike him, each way. */
const STRIKE_X = 18;
const STRIKE_Y = 22;

let mourne: Mourne | null = null;
/** The thing of the creature once fallen, until the game is told of it. */
let fallen: DithrMapObject | null = null;

/** Raise him among a room's things, unless he has fallen already. */
export function raiseVampire(things: DithrMapObject[]): void {
    mourne = null;
    for (const thing of things) {
        if (thing.type !== 'boss' || textOf(thing, 'kind') !== 'vampire' || done(thing)) continue;
        mourne = {
            thing,
            x: thing.x,
            y: thing.y,
            state: 'swarm',
            time: 0,
            wait: ROAM_LEAST + ROAM_MORE,
            toX: 0,
            toY: 0,
            bound: false,
            wayX: 0,
            wayY: 1,
            health: MOURNE_HEALTH,
            blows: 0,
            flash: 0,
            snuffs: null,
        };
    }
}

export function clearVampire(): void {
    mourne = null;
    fallen = null;
}

/** His thing once he has fallen, once, or null. */
/** The blows he can still take, and how many he could at first: null when he is not here. */
export function vampireHealth(): { left: number; of: number } | null {
    return mourne ? { left: mourne.health, of: MOURNE_HEALTH } : null;
}

export function vampireFallen(): DithrMapObject | null {
    const thing = fallen;
    fallen = null;
    return thing;
}

function setState(state: State): void {
    if (!mourne) return;
    mourne.state = state;
    mourne.time = 0;
    if (state === 'form') play('form');
    else if (state === 'lunge') play('lunge');
    else if (state === 'burst') play('bats');
}

function middle(): { x: number; y: number } {
    return mourne ? { x: mourne.x + MOURNE_W / 2, y: mourne.y + MOURNE_H / 2 } : { x: 0, y: 0 };
}

/** The way to the apprentice from his middle, one pixel long, and how far it is. */
function toward(): { x: number; y: number; far: number } {
    const at = middle();
    const dx = player.x + HALF - at.x;
    const dy = player.y + HALF - at.y;
    const far = Math.sqrt(dx * dx + dy * dy);
    return far > 0 ? { x: dx / far, y: dy / far, far } : { x: 0, y: 1, far: 0 };
}

function allLit(): boolean {
    return sconcesHere().every((sconce) => isLit(sconce));
}

/** Whether a lit sconce stands near a pixel of the map. */
function sconceLights(x: number, y: number): boolean {
    return sconcesHere().some(
        (sconce) =>
            isLit(sconce) && math.dist(x, y, sconce.x + HALF, sconce.y + HALF) < SCONCE_KEEPS_OFF,
    );
}

/** Keep a place for his middle inside the room, clear of its walls. */
function inRoom(x: number, y: number): { x: number; y: number } {
    const room = roomRect();
    return {
        x: math.clamp(x, room.x + 30, room.x + room.w - 30),
        y: math.clamp(y, room.y + 45, room.y + room.h - 33),
    };
}

/** Where to gather for a strike: in the dark at the edge of the apprentice's light, nearest him. */
function gatherAt(): { x: number; y: number } {
    const at = middle();
    let best = inRoom(player.x + HALF, player.y + HALF - FORM_AT);
    let bestCost = Infinity;
    for (let turn = 0; turn < 8; turn++) {
        const angle = (turn * Math.PI) / 4;
        const want = {
            x: player.x + HALF + Math.cos(angle) * FORM_AT,
            y: player.y + HALF + Math.sin(angle) * FORM_AT,
        };
        const spot = inRoom(want.x, want.y);
        // A place the walls push him out of is too near the apprentice, and a lit one is no place
        const pushed = math.dist(spot.x, spot.y, want.x, want.y);
        const cost =
            math.dist(spot.x, spot.y, at.x, at.y) +
            pushed * 4 +
            (sconceLights(spot.x, spot.y) ? 1000 : 0);
        if (cost < bestCost) {
            best = spot;
            bestCost = cost;
        }
    }
    return best;
}

/** Fly the cloud toward where it is bound. Returns whether it is there. */
function fly(dt: number, speed = SWARM_SPEED): boolean {
    if (!mourne) return true;
    const at = middle();
    const dx = mourne.toX - at.x;
    const dy = mourne.toY - at.y;
    const far = Math.sqrt(dx * dx + dy * dy);
    const step = speed * dt;
    if (far <= step) {
        mourne.x = mourne.toX - MOURNE_W / 2;
        mourne.y = mourne.toY - MOURNE_H / 2;
        return true;
    }
    mourne.x += (dx / far) * step;
    mourne.y += (dy / far) * step;
    return false;
}

function bindTo(x: number, y: number): void {
    if (!mourne) return;
    mourne.toX = x;
    mourne.toY = y;
    mourne.bound = true;
}

export function updateVampire(dt: number): void {
    if (!mourne) return;
    mourne.time += dt;
    mourne.flash = Math.max(0, mourne.flash - dt);

    switch (mourne.state) {
        case 'swarm':
            swarm(dt);
            break;
        case 'form':
            if (mourne.time > FORM_TIME) lunge();
            break;
        case 'raise':
            if (mourne.time > RAISE_TIME) lunge();
            break;
        case 'lunge': {
            const step = LUNGE_SPEED * dt;
            const spot = inRoom(
                mourne.x + MOURNE_W / 2 + mourne.wayX * step,
                mourne.y + MOURNE_H / 2 + mourne.wayY * step,
            );
            mourne.x = spot.x - MOURNE_W / 2;
            mourne.y = spot.y - MOURNE_H / 2;
            if (touchesPlayer()) hurtPlayer(spot.x, spot.y);
            if (mourne.time > LUNGE_TIME) {
                if (allLit()) setState('rest');
                else roam();
            }
            break;
        }
        case 'rest':
            if (!allLit()) roam();
            else if (mourne.time > REST_TIME) setState('walk');
            break;
        case 'walk':
            walk(dt);
            break;
        case 'burst':
            // To the sconce he means to put out, and it is out when he is there
            if (fly(dt, BURST_SPEED)) {
                if (mourne.snuffs) {
                    snuffSconce(mourne.snuffs);
                    play('snuff');
                    puffAt(mourne.snuffs.x, mourne.snuffs.y - HALF);
                    showHint(text.sconceOut, 3);
                }
                mourne.snuffs = null;
                roam();
            }
            break;
    }
}

/** Be bats again, roaming a while before the next strike. */
function roam(): void {
    if (!mourne) return;
    mourne.wait = ROAM_LEAST + math.rnd(ROAM_MORE);
    mourne.bound = false;
    setState('swarm');
}

function swarm(dt: number): void {
    if (!mourne) return;
    // Every sconce is lit: there is no dark left to be bats in
    if (allLit()) {
        const at = middle();
        puffAt(at.x - HALF, at.y - HALF);
        setState('rest');
        return;
    }
    mourne.wait -= dt;
    if (mourne.wait > 0) {
        // Roaming: from one dark place to another
        if (!mourne.bound) {
            const room = roomRect();
            let spot = inRoom(room.x + math.rnd(room.w), room.y + math.rnd(room.h));
            // He keeps to the dark where he can: a place a sconce lights is tried again
            for (let tries = 0; tries < 6 && sconceLights(spot.x, spot.y); tries++) {
                spot = inRoom(room.x + math.rnd(room.w), room.y + math.rnd(room.h));
            }
            bindTo(spot.x, spot.y);
        }
        if (fly(dt)) mourne.bound = false;
        return;
    }
    const spot = gatherAt();
    bindTo(spot.x, spot.y);
    if (fly(dt)) setState('form');
}

function lunge(): void {
    if (!mourne) return;
    const way = toward();
    mourne.wayX = way.x;
    mourne.wayY = way.y;
    setState('lunge');
}

/** Whether he cannot stand with his corner at a pixel: his feet are the foot of his cloak. */
function blockedAt(x: number, y: number): boolean {
    for (const px of [x + 4, x + MOURNE_W - 5]) {
        for (const py of [y + MOURNE_H - 9, y + MOURNE_H - 1]) {
            if (solidAt(px, py)) return true;
        }
    }
    return false;
}

function walk(dt: number): void {
    if (!mourne) return;
    if (!allLit()) {
        roam();
        return;
    }
    const way = toward();
    if (way.far < RAISE_NEAR) {
        setState('raise');
        return;
    }
    const step = WALK_SPEED * dt;
    if (!blockedAt(mourne.x + way.x * step, mourne.y)) mourne.x += way.x * step;
    if (!blockedAt(mourne.x, mourne.y + way.y * step)) mourne.y += way.y * step;
}

function touchesPlayer(): boolean {
    const at = middle();
    return Math.abs(player.x + HALF - at.x) < 15 && Math.abs(player.y + HALF - at.y) < 20;
}

/** Whether he stands in his own shape, where a blow can land. */
function stands(): boolean {
    if (!mourne) return false;
    return mourne.state !== 'swarm' && mourne.state !== 'burst' && allLit();
}

/** The spade lands at a pixel of the map: he is struck only when he stands in a lit hall. */
export function strikeVampire(x: number, y: number): Blow {
    if (!mourne) return 'nothing';
    const at = middle();
    if (Math.abs(x - at.x) > STRIKE_X || Math.abs(y - at.y) > STRIKE_Y) return 'nothing';
    if (!stands()) {
        showHint(text.onlyBats, 3);
        return 'turned';
    }

    mourne.health -= 1;
    mourne.blows += 1;
    play('boss hit');
    mourne.flash = FLASH_TIME;
    if (mourne.health <= 0) {
        for (let i = 0; i < 3; i++) puffAt(mourne.x + (i % 2) * TILE, mourne.y + i * TILE);
        fallen = mourne.thing;
        mourne = null;
    } else if (mourne.blows >= BLOWS_A_STAND) {
        burst();
    }
    return 'hit';
}

/** Burst into bats, and make for the sconce farthest from the apprentice to put it out. */
function burst(): void {
    if (!mourne) return;
    let farthest: DithrMapObject | null = null;
    let most = -1;
    for (const sconce of sconcesHere()) {
        const far = math.dist(sconce.x, sconce.y, player.x, player.y);
        if (far > most) {
            farthest = sconce;
            most = far;
        }
    }
    mourne.blows = 0;
    mourne.snuffs = farthest;
    const at = middle();
    puffAt(at.x - HALF, at.y - HALF);
    if (farthest) bindTo(farthest.x + HALF, farthest.y + HALF);
    else bindTo(at.x, at.y);
    setState('burst');
}

/** Where he is for the view, or null while he is bats in the dark. */
export function mourneAt(): Sighted | null {
    if (!mourne || mourne.state === 'swarm' || mourne.state === 'burst') return null;
    const strikes = mourne.state !== 'rest' && mourne.state !== 'walk';
    return { ...middle(), leans: true, strikes };
}

/** How far down the map his feet are, or null when he is not here. */
export function mourneFoot(): number | null {
    return mourne ? mourne.y + MOURNE_H : null;
}

/** Draw him: under the dark, which hides him where no light reaches. */
export function drawVampire(): void {
    if (!mourne) return;
    const x = math.flr(mourne.x);
    const y = math.flr(mourne.y);
    if (mourne.state === 'swarm' || mourne.state === 'burst') {
        const at = middle();
        for (let i = 0; i < BATS; i++) {
            const angle = mourne.time * 5 + (i * Math.PI * 2) / BATS;
            const out = 12 + Math.sin(mourne.time * 7 + i) * 4;
            const frame = FLAP[math.flr(mourne.time * 14 + i) % FLAP.length];
            drawArt(
                S_BAT[frame],
                math.flr(at.x + Math.cos(angle) * out) - TILE,
                math.flr(at.y + Math.sin(angle) * out * 0.7) - HALF,
                2,
                1,
            );
        }
        return;
    }

    let sprite = S_MOURNE[0];
    if (mourne.state === 'walk') sprite = S_MOURNE[math.flr(mourne.time * 4) % 2];
    else if (mourne.state !== 'rest') sprite = S_MOURNE_RAISE;
    if (mourne.flash > 0) whiten(true);
    // His picture is larger than what of him can be struck
    drawArt(sprite, x - HALF, y - TILE, TALL_W, TALL_H);
    if (mourne.flash > 0) whiten(false);
}

/** Draw what of him shows in the dark: his eyes, in the moment before he strikes from it. */
export function drawVampireInDark(): void {
    if (!mourne || mourne.state !== 'form') return;
    const x = math.flr(mourne.x);
    const y = math.flr(mourne.y);
    gfx.rectfill(x + 9, y - 5, x + 10, y - 5, COL_RED);
    gfx.rectfill(x + 14, y - 5, x + 15, y - 5, COL_RED);
}
