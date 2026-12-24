// The shade of the stag. It rises when the last rune lights and holds the seal open, and when it falls
// the seal can be shut. It charges, raises rings of spikes, and calls walkers, and shows each before it
// comes. With half its health gone it also pulls the keeper in, and then burns all that is near it, and
// its fire hunts the keeper (see ghostfire.ts). Then more brutes come, out of the ground round it.
//
// To the weapons it is one of the crowd, so they hit it like any other. How it moves and looks is here.

import { drawDanger, drawLane, drawRing } from './bombs';
import {
    drawLightRing,
    fillEllipse,
    fillRing,
    inForest,
    shakeView,
    SLANT,
    view,
    walkBy,
} from './arena';
import { addClimber, addMonster, banish, crowd, makeMonster, type Monster } from './crowd';
import { rise } from './effects';
import {
    drawGhostfire,
    drawGhostfireMarks,
    queueFlame,
    resetGhostfire,
    startGhostfire,
    updateGhostfire,
} from './ghostfire';
import { hurtKeeper, keeper } from './keeper';
import { BOSS, BRUTES, HURLERS, WALKERS } from './kinds';
import { run } from './run';
import {
    BLUES,
    COL_CREAM,
    COL_RED,
    COL_RUNE,
    COL_SHADOW,
    COL_SHADE,
    COL_VIOLET,
    lastFrame,
    loopFrame,
    STAG,
    THORN,
    type Frames,
} from './sheet';
import { play } from './sound';

// Its frames, by their number in its part of the sheet
const PROWL: Frames = { first: 0, count: 4, time: 0.18 };
const LOWERED = 4;
const GALLOP: Frames = { first: 5, count: 4, time: 0.07 };
const REARS = 9;
const COMES_DOWN = 10;
const CALLS = 11;
/** It goes to pieces. */
const PIECES: Frames = { first: 12, count: 3, time: 0.3 };

/** It climbs out of the portal in so many heaves, lands, and roars: seconds for each. */
const HEAVES = 3;
const HEAVE = 0.7;
const CLIMBS = HEAVES * HEAVE;
const LANDS = 0.5;
const ROARS = 1.3;
/** How hard each of them shakes the picture, in pixels. */
const HEAVE_SHAKE = 3;
const LAND_SHAKE = 6;
const ROAR_SHAKE = 2.5;

/** Seconds from one attack to the next. The second number of a pair is for when it has lost half its health. */
const BETWEEN = [1.2, 0.7];
/** Seconds more before the first of them. */
const FIRST_WAIT = 1;
/** When the keeper is further away than this, it only charges, until it is near again. */
const FAR = 240;
/** The order of its attacks, and the one when it has lost half its health. */
const ATTACKS: Act[][] = [
    ['aim', 'call', 'rear', 'aim', 'rear'],
    ['hunt', 'pull', 'call', 'aim', 'hunt', 'rear'],
];
const PROWL_SPEED = 38;
/** How near it walks, how near it hurts, and what that costs. */
const STOPS = 34;
const TOUCH = 24;
const TOUCH_DAMAGE = 10;

/** Seconds it shows where it will charge. For the first of them it still turns with the keeper. */
const AIMS = [0.85, 0.65];
const TURNS = 0.3;
const CHARGE_SPEED = 290;
const CHARGE_LONG = 310;
/** Half the width of the lane, how near the charge hits, and what it costs. */
const LANE = 17;
const CHARGE_HITS = 22;
const CHARGE_DAMAGE = 25;
/** How often it charges in a row. */
const CHARGES = [2, 3];

/** Seconds it rears up before its hooves come down, and until it goes on. */
const REAR = 0.8;
const REAR_OVER = 1.3;
/** The rings of spikes, by their radius. Between two of them there is room to stand. */
const SPIKE_RINGS = [40, 76, 112, 148];
/** With half its health gone, others follow so many seconds later, just where that room was. */
const MORE_RINGS = [58, 94, 130];
const MORE_AFTER = 0.95;
/** Seconds from one ring to the next, pixels from one spike to the next, and seconds they stand. */
const NEXT_RING = 0.07;
const SPIKE_STEP = 13;
const SPIKES_STAND = 0.5;
/** Half the width of what a ring hits, and what it costs. */
const SPIKE_HITS = 8;
const SPIKE_DAMAGE = 20;

/** Seconds it pulls the keeper in before it burns, how fast, and seconds until it goes on after that. */
const PULL = 1.75;
const PULL_SPEED = 22;
const PULL_OVER = 0.9;
/** How far it burns all round it, how much further it pulls, and what the fire costs. */
const FIRE_FAR = 124;
const PULL_FAR = 60;
const FIRE_DAMAGE = 40;
/** How many flames stand in the fire, and seconds they do. */
const FIRE_FLAMES = 34;
const FIRE_STANDS = 0.55;
/** Out of the fire fly so many flames, at so many pixels a second, for so many seconds. */
const BOLTS = 14;
const BOLT_SPEED = 120;
const BOLT_TIME = 1.7;
/** How near one hits, and what it costs. */
const BOLT_HITS = 9;
const BOLT_DAMAGE = 15;

/** Seconds it stands while it sends its fire after the keeper. The fire burns on while it goes on. */
const HUNT = 0.9;

/** Seconds a call lasts, when they come, and how many of each do. */
const CALL = 1.1;
const COME_AT = 0.6;
const CALLED = [
    { walkers: 8, hurlers: 3, brutes: 2 },
    { walkers: 8, hurlers: 3, brutes: 4 },
];
/** How far from it the brutes come out, and how many there are at most. */
const COME_OUT = 74;
const BRUTES_MOST = 6;
/** It calls no more while so many are there. */
const ENOUGH = 34;

/** Seconds until all others are banished once it has fallen, and how fast the light goes out from it. */
const BANISHES = 0.7;
const LIGHT_SPEED = 420;

type Act = 'rise' | 'prowl' | 'aim' | 'charge' | 'rear' | 'call' | 'pull' | 'hunt' | 'fall';

/** What it does, and since when. `one` is it in the crowd. */
const boss = {
    one: undefined as Monster | undefined,
    act: 'rise' as Act,
    clock: 0,
    left: false,
    /** How many attacks there were since its last stage began, that stage, and how often it still charges. */
    attacks: 0,
    stage: 0,
    charges: 0,
    /** The way it charges, 1 long, how far it went, and whether it hit the keeper. */
    wayX: 1,
    wayY: 0,
    went: 0,
    hit: false,
    /** Seconds until a hit is shown again. */
    glints: 0,
};

interface Ring {
    x: number;
    y: number;
    radius: number;
    /** Seconds until it breaks out: below 0 it is out. */
    wait: number;
}
let rings: Ring[] = [];

/** A flame that flies away from it, and seconds it did. */
interface Bolt {
    x: number;
    y: number;
    wayX: number;
    wayY: number;
    clock: number;
}
let bolts: Bolt[] = [];
/** The fire round it: where it burns, and since when. */
const fire = { x: 0, y: 0, clock: Infinity };

export function resetBoss(): void {
    boss.one = undefined;
    quench();
}

/** Put out all that it threw. */
function quench(): void {
    rings = [];
    bolts = [];
    fire.clock = Infinity;
    resetGhostfire();
}

/** Whether it is there, or has fallen. */
export function bossCame(): boolean {
    return boss.one !== undefined;
}

export function bossFell(): boolean {
    return boss.one !== undefined && boss.one.health <= 0;
}

/** Its health, from 1 to 0. */
export function bossHealth(): number {
    return boss.one ? math.max(0, boss.one.health / boss.one.full) : 0;
}

/** Whether it has climbed out of the portal, and roars before the fight. */
export function bossRoars(): boolean {
    return boss.one !== undefined && boss.act === 'rise' && boss.clock >= CLIMBS + LANDS;
}

/** Whether it is out of the portal. */
export function bossOut(): boolean {
    return boss.one !== undefined && (boss.act !== 'rise' || boss.clock >= CLIMBS);
}

function start(act: Act): void {
    boss.act = act;
    boss.clock = 0;
}

/** Which of two numbers holds now: the second one when half its health is gone. */
function stage(): number {
    return bossHealth() > 0.5 ? 0 : 1;
}

/** Where it is, or was when it fell. */
export function bossPlace(): { x: number; y: number } {
    return boss.one ?? keeper;
}

/** Let it come out of the portal, whose middle this is. */
export function wakeBoss(x: number, y: number): void {
    const one = makeMonster(BOSS);
    one.x = x;
    one.y = y;
    boss.one = one;
    boss.left = keeper.x < x;
    boss.attacks = 0;
    boss.stage = 0;
    boss.charges = 0;
    boss.glints = 0;
    start('rise');
}

/** Let it climb out, and return whether it is ready to fight. */
export function riseBoss(dt: number): boolean {
    const { one, clock } = boss;
    if (!one) return true;
    boss.clock += dt;
    const now = boss.clock;
    if (now < CLIMBS) {
        const heave = math.flr(now / HEAVE);
        if (clock === 0 || heave !== math.flr(clock / HEAVE)) {
            shakeView(HEAVE_SHAKE);
            play('heave');
        }
        rise(one.x + math.rndRange(-26, 26), one.y + 6, 1, 'death');
    } else if (clock < CLIMBS) {
        shakeView(LAND_SHAKE);
        play('land');
        rise(one.x - 14, one.y, 14, 'dust');
        rise(one.x + 14, one.y, 14, 'dust');
    } else if (now >= CLIMBS + LANDS && now < CLIMBS + LANDS + ROARS * 0.7) {
        shakeView(ROAR_SHAKE);
        if (clock < CLIMBS + LANDS) play('roar');
    }
    if (now < CLIMBS + LANDS + ROARS) return false;
    // From now on the weapons find it
    crowd.push(one);
    start('prowl');
    boss.clock = -FIRST_WAIT;
    return true;
}

/** How much of it is out of the portal, from 0 to 1: each heave is fast at first, and then it rests. */
function partOut(): number {
    if (boss.act !== 'rise') return 1;
    const heaves = boss.clock / HEAVE;
    if (heaves >= HEAVES) return 1;
    const part = math.min(1, (heaves % 1) / 0.6);
    return (math.flr(heaves) + 1 - (1 - part) ** 3) / HEAVES;
}

/** Call it before `updateCrowd`, which notes where everyone is. */
export function updateBoss(dt: number): void {
    const { one } = boss;
    if (!one) return;
    boss.clock += dt;
    boss.glints -= dt;
    updateRings(dt);
    updateBolts(dt);
    updateGhostfire(dt);
    fire.clock += dt;

    const dx = keeper.x - one.x;
    const dy = keeper.y - one.y;
    if (boss.act !== 'charge' && math.abs(dx) > 4) boss.left = dx < 0;
    const near = Math.sqrt(dx * dx + dy * dy * SLANT * SLANT);
    if (near < TOUCH) hurtKeeper(TOUCH_DAMAGE);

    if (boss.act === 'prowl') {
        const len = math.max(1, Math.sqrt(dx * dx + dy * dy));
        if (near > STOPS) move(one, (dx / len) * PROWL_SPEED * dt, (dy / len) * PROWL_SPEED * dt);
        if (boss.clock >= BETWEEN[stage()]) attack(near);
    } else if (boss.act === 'aim') {
        if (boss.clock < TURNS) aim(dx, dy);
        if (boss.clock >= AIMS[stage()]) {
            boss.went = 0;
            boss.hit = false;
            start('charge');
            play('charge');
        }
    } else if (boss.act === 'charge') {
        charge(one, dt);
    } else if (boss.act === 'rear') {
        const down = boss.clock >= REAR && boss.clock - dt < REAR;
        if (down) rise(one.x + (boss.left ? -14 : 14), one.y, 12, 'dust');
        if (boss.clock >= REAR_OVER) start('prowl');
    } else if (boss.act === 'call') {
        if (boss.clock >= COME_AT && boss.clock - dt < COME_AT) callOthers();
        if (boss.clock >= CALL) start('prowl');
    } else if (boss.act === 'pull') {
        pull(one, dt, dx, dy, near);
    } else if (boss.act === 'hunt') {
        if (boss.clock >= HUNT) start('prowl');
    }
}

/** Draw the keeper near, and then burn all that is. */
function pull(one: Monster, dt: number, dx: number, dy: number, near: number): void {
    if (boss.clock < PULL) {
        const len = math.max(1, Math.sqrt(dx * dx + dy * dy));
        const step = (PULL_SPEED * dt) / len;
        if (near > TOUCH && near < FIRE_FAR + PULL_FAR) walkBy(keeper, -dx * step, -dy * step, 5);
        return;
    }
    if (boss.clock - dt < PULL) {
        fire.x = one.x;
        fire.y = one.y;
        fire.clock = 0;
        shakeView(LAND_SHAKE);
        play('fire burst');
        if (near < FIRE_FAR) hurtKeeper(FIRE_DAMAGE, true);
        const first = math.rnd(1);
        for (let i = 0; i < BOLTS; i++) {
            const at = ((i + first) / BOLTS) * 2 * Math.PI;
            const wayX = Math.cos(at);
            const wayY = Math.sin(at) / SLANT;
            const x = one.x + wayX * FIRE_FAR * 0.8;
            bolts.push({ x, y: one.y + wayY * FIRE_FAR * 0.8, wayX, wayY, clock: 0 });
        }
    }
    if (boss.clock >= PULL + PULL_OVER) start('prowl');
}

function updateBolts(dt: number): void {
    for (const bolt of bolts) {
        bolt.clock += dt;
        bolt.x += bolt.wayX * BOLT_SPEED * dt;
        bolt.y += bolt.wayY * BOLT_SPEED * dt;
        const dx = keeper.x - bolt.x;
        const dy = (keeper.y - bolt.y) * SLANT;
        if (dx * dx + dy * dy > BOLT_HITS * BOLT_HITS) continue;
        hurtKeeper(BOLT_DAMAGE, true);
        bolt.clock = BOLT_TIME;
    }
    bolts = bolts.filter((bolt) => bolt.clock < BOLT_TIME);
}

function attack(far: number): void {
    let act: Act = 'aim';
    if (boss.stage !== stage()) {
        // It gets worse, and begins with the worst
        boss.stage = stage();
        boss.attacks = 0;
    }
    if (far < FAR) {
        const order = ATTACKS[boss.stage];
        act = order[boss.attacks % order.length];
        boss.attacks++;
    }
    if (act === 'call' && crowd.length > ENOUGH) act = 'aim';
    if (act === 'aim') boss.charges = CHARGES[stage()];
    if (act === 'rear') raiseRings();
    if (act === 'hunt') startGhostfire();
    start(act);
    if (act === 'pull') play('pull');
    else if (act !== 'call') play('warning');
}

/** Move it. A shade goes through stones, but not out of the arena. */
function move(one: Monster, stepX: number, stepY: number): boolean {
    if (inForest(one.x + stepX, one.y + stepY)) return false;
    one.x += stepX;
    one.y += stepY;
    return true;
}

function aim(dx: number, dy: number): void {
    const len = math.max(1, Math.sqrt(dx * dx + dy * dy));
    boss.wayX = dx / len;
    boss.wayY = dy / len;
}

function charge(one: Monster, dt: number): void {
    const step = CHARGE_SPEED * dt;
    const free = move(one, boss.wayX * step, boss.wayY * step);
    boss.went += step;
    if (math.rnd() < 0.6) rise(one.x, one.y, 1, 'dust');

    const dx = keeper.x - one.x;
    const dy = (keeper.y - one.y) * SLANT;
    if (!boss.hit && dx * dx + dy * dy < CHARGE_HITS * CHARGE_HITS) {
        boss.hit = true;
        hurtKeeper(CHARGE_DAMAGE, true);
    }
    if (free && boss.went < CHARGE_LONG) return;
    boss.charges--;
    start(boss.charges > 0 ? 'aim' : 'prowl');
    if (boss.charges > 0) play('warning');
}

function raiseRings(): void {
    const { one } = boss;
    if (!one) return;
    const { x, y } = one;
    SPIKE_RINGS.forEach((radius, i) => rings.push({ x, y, radius, wait: REAR + i * NEXT_RING }));
    if (stage() === 0) return;
    MORE_RINGS.forEach((radius, i) => {
        rings.push({ x, y, radius, wait: REAR + MORE_AFTER + i * NEXT_RING });
    });
}

function updateRings(dt: number): void {
    for (const ring of rings) {
        const hidden = ring.wait > 0;
        ring.wait -= dt;
        if (!hidden || ring.wait > 0) continue;
        play('spikes');
        const dx = keeper.x - ring.x;
        const dy = (keeper.y - ring.y) * SLANT;
        const off = math.abs(Math.sqrt(dx * dx + dy * dy) - ring.radius);
        if (off < SPIKE_HITS) hurtKeeper(SPIKE_DAMAGE, true);
    }
    rings = rings.filter((ring) => ring.wait > -SPIKES_STAND);
}

function callOthers(): void {
    play('roar');
    const { one } = boss;
    if (!one) return;
    const { walkers, hurlers, brutes } = CALLED[stage()];
    for (let i = 0; i < walkers; i++) addMonster(WALKERS);
    for (let i = 0; i < hurlers; i++) addMonster(HURLERS);
    const there = crowd.filter(({ kind }) => kind === BRUTES).length;
    const first = math.rnd(1);
    for (let i = 0; i < math.min(brutes, BRUTES_MOST - there); i++) {
        const at = ((i + first) / brutes) * 2 * Math.PI;
        const x = one.x + Math.cos(at) * COME_OUT;
        addClimber(BRUTES, x, one.y + (Math.sin(at) * COME_OUT) / SLANT);
    }
}

/** End its attacks with the run: it falls if the run was won, or else calls out over the keeper. */
export function endBoss(won: boolean): void {
    quench();
    start(won ? 'fall' : 'call');
    if (won) play('stag falls');
}

/** What happens after the end of a run: it goes to pieces if it fell, and takes all others with it. */
export function updateBossEnd(dt: number): void {
    const { one } = boss;
    if (!one) return;
    boss.clock += dt;
    if (boss.act !== 'fall') return;
    if (boss.clock < PIECES.count * PIECES.time) {
        rise(one.x + math.rndRange(-26, 26), one.y - math.rnd(50), 1, 'death');
        rise(one.x + math.rndRange(-26, 26), one.y - math.rnd(50), 1, 'level');
    }
    if (boss.clock >= BANISHES && boss.clock - dt < BANISHES) {
        run.kills += crowd.length;
        banish();
    }
}

/** Draw what is on the ground: its shadow, and where its attacks will come. */
export function drawBossMarks(): void {
    const { one, act, clock } = boss;
    if (!one) return;

    for (const { x, y, radius, wait } of rings) {
        // Later rings show later, so that it is seen which come first
        if (wait <= 0 || wait > REAR) continue;
        gfx.fillp(wait < REAR / 2 ? 0xa5a5 : 0xa0a0);
        fillRing(x, y, radius + SPIKE_HITS, radius - SPIKE_HITS, COL_RED);
        gfx.fillp(0);
        drawRing(x, y, radius + SPIKE_HITS, COL_RED);
        drawRing(x, y, radius - SPIKE_HITS, COL_RED);
    }

    drawGhostfireMarks();

    if (act === 'aim') {
        const way = { x: boss.wayX, y: boss.wayY };
        drawLane(one, way, CHARGE_LONG, LANE, clock / AIMS[stage()]);
    }

    if (act === 'pull' && clock < PULL) {
        drawDanger(one.x, one.y, FIRE_FAR, clock / PULL);
        drawPulled(one, clock);
    }
    if (fire.clock < FIRE_STANDS) {
        gfx.fillp(0xa5a5);
        fillEllipse(fire.x, fire.y, FIRE_FAR, FIRE_FAR / SLANT, BLUES[1]);
        gfx.fillp(0);
    }

    if (act === 'fall') {
        drawLightRing(one.x, one.y, clock * LIGHT_SPEED);
        return;
    }
    if (bossOut()) fillEllipse(one.x, one.y, 28, 7, COL_SHADOW);
}

/** Sparks that it draws in from the edge of what will burn. */
function drawPulled(one: Monster, clock: number): void {
    for (let i = 0; i < 48; i++) {
        const part = (clock * 0.9 + i * 0.618) % 1;
        const far = (FIRE_FAR + PULL_FAR / 2) * (1 - part * part);
        const at = i * 2.4 + part * 0.9;
        const x = one.x + Math.cos(at) * far;
        const y = one.y + (Math.sin(at) * far) / SLANT;
        gfx.pset(x, y, BLUES[4]);
        gfx.pset(x + Math.cos(at) * 2, y + Math.sin(at), BLUES[3]);
        gfx.pset(x + Math.cos(at) * 4, y + Math.sin(at) * 2, BLUES[2]);
    }
}

/** The number of its picture now, or -1 for none. */
function frameNow(): number {
    const { act, clock } = boss;
    if (act === 'rise') return clock < CLIMBS ? REARS : bossRoars() ? CALLS : COMES_DOWN;
    if (act === 'aim') return LOWERED;
    if (act === 'charge') return loopFrame(GALLOP, clock);
    if (act === 'rear') return clock < REAR ? REARS : COMES_DOWN;
    if (act === 'call' || act === 'hunt') return CALLS;
    if (act === 'pull') return clock < PULL ? REARS : COMES_DOWN;
    if (act === 'fall') return clock < PIECES.count * PIECES.time ? lastFrame(PIECES, clock) : -1;
    // Not by `clock`, which begins below 0 before the first attack
    return loopFrame(PROWL, boss.one?.clock ?? 0);
}

/** Its cell in the sheet, and where that lies in the arena. */
function cell(one: Monster, frame: number): [number, number, number, number, number, number] {
    const { top, w, h, cols, frames, footX, footY } = STAG;
    const number = frame + (boss.left ? frames : 0);
    const left = math.flr(one.x) - (boss.left ? w - 1 - footX : footX);
    const sy = top + math.flr(number / cols) * h;
    return [(number % cols) * w, sy, w, h, left, math.flr(one.y) - footY];
}

/** Queue it and its spikes between `gfx.dlBegin` and `gfx.dlEnd`, sorted by their feet. */
export function drawBoss(): void {
    const { one } = boss;
    if (!one) return;
    const frame = frameNow();
    if (frame >= 0) {
        // What is still in the portal isn't seen
        const [sx, sy, w, , left] = cell(one, frame);
        const high = partOut() < 1 ? math.flr(STAG.footY * partOut()) : STAG.h;
        const foot = math.flr(one.y);
        const top = high < STAG.h ? foot - high : foot - STAG.footY;
        if (high > 0) gfx.dlSspr(foot, sx, sy, w, high, left, top, w, high);
    }

    for (const { x, y, radius, wait } of rings) {
        if (wait > 0) continue;
        const out = -wait;
        const sprite = lastFrame(THORN, math.min(out, SPIKES_STAND - out));
        const count = math.flr((2 * Math.PI * radius) / SPIKE_STEP);
        for (let i = 0; i < count; i++) {
            const at = (i / count) * 2 * Math.PI;
            const px = math.flr(x + Math.cos(at) * radius);
            const py = math.flr(y + (Math.sin(at) * radius) / SLANT);
            if (px < view.x - 8 || px > view.x + view.w + 8) continue;
            gfx.dlSpr(py, sprite, px - 8, py - 14, 1, 1, i % 2 === 0);
        }
    }

    drawGhostfire();
    for (const bolt of bolts) queueFlame(bolt.x, bolt.y, 2, bolt.clock);
    if (fire.clock >= FIRE_STANDS) return;
    for (let i = 0; i < FIRE_FLAMES; i++) {
        // Evenly over all that burns, and first in the middle
        const far = Math.sqrt((i + 0.5) / FIRE_FLAMES);
        if (fire.clock < far * 0.12 || fire.clock > FIRE_STANDS - (1 - far) * 0.2) continue;
        const at = i * 2.4;
        const x = fire.x + Math.cos(at) * far * (FIRE_FAR - 8);
        const y = fire.y + (Math.sin(at) * far * (FIRE_FAR - 8)) / SLANT;
        queueFlame(x, y + 2, i % 3 === 0 ? 0 : 1, fire.clock + i * 0.13);
    }
}

/** Seconds from one glint to the next, and how long each is: weapons hit it nearly all the time. */
const GLINT_EVERY = 0.35;
const GLINT = 0.05;

/** Show that it was hit: it lights up for a moment. Call it after `gfx.dlEnd`. */
export function drawBossGlint(): void {
    const { one, act } = boss;
    if (!one || act === 'rise' || act === 'fall') return;
    if (one.flash > 0 && boss.glints <= 0) boss.glints = GLINT_EVERY;
    if (boss.glints <= GLINT_EVERY - GLINT) return;
    const frame = frameNow();
    if (frame < 0) return;
    gfx.pal(COL_SHADE, COL_RUNE);
    gfx.pal(COL_RUNE, COL_VIOLET);
    gfx.pal(COL_VIOLET, COL_CREAM);
    gfx.sspr(...cell(one, frame), STAG.w, STAG.h);
    gfx.pal();
}
