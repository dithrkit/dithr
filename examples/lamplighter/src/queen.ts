// The Moth Queen, who keeps the last gate. She flies round the lamplighter, stops, and dives at
// the light. A lit lamp in the way of a dive burns her and goes out, so the way to beat her is to
// stand with a lamp between. She learns too: once hurt she beats her wings, and the wind puts
// lamps out, and later she calls moths.
//
// This file is how she moves and looks. What her attacks do to the lamplighter is in main.ts,
// which gives updateQueen() the functions for it.

import { drawLit, Light, View } from './darkness';

export const QUEEN_LIFE = 5;

type State =
    'asleep' | 'waking' | 'circling' | 'aiming' | 'diving' | 'burnt' | 'gust' | 'dying' | 'gone';

export interface Queen {
    x: number; // the place on the floor she is over
    y: number;
    height: number; // how high over it
    life: number;
    state: State;
    time: number; // in this state
    beat: number; // of her wings
    turn: number; // where in her circle she is
    aimX: number; // which way she dives
    aimY: number;
    left: number; // how far she has yet to dive
    attacks: number;
    bitten: boolean; // whether this dive has hit already
    ring: number; // how far the wind of her wings has come, or 0
}

export interface QueenLamp {
    x: number; // its flame
    y: number;
    lit: boolean;
}

/** What happens to others. */
export interface QueenEvents {
    wakes(): void;
    dives(): void;
    bites(): void;
    burns(lamp: number): void;
    blows(): void;
    snuffs(lamp: number): void;
    calls(): void;
    dies(): void;
}

const CIRCLE_X = 130;
const CIRCLE_Y = 84;
const DIVE_SPEED = 330;
const DIVE_PAST = 110; // how far she goes on past where the light was
const HIT_LAMP = 30;
const HIT_PLAYER = 19;
const HIGH = 44;
const LOW = 14;
const GUST_SPEED = 260;
const GUST_REACH = 230;
// Where she can go: the lair's floor
const EDGE = { left: 60, right: 420, top: 74, bottom: 214 };

export function createQueen(x: number, y: number): Queen {
    return {
        x,
        y,
        height: HIGH,
        life: QUEEN_LIFE,
        state: 'asleep',
        time: 0,
        beat: 0,
        turn: -Math.PI / 2,
        aimX: 0,
        aimY: 1,
        left: 0,
        attacks: 0,
        bitten: false,
        ring: 0,
    };
}

function enter(queen: Queen, state: State): void {
    queen.state = state;
    queen.time = 0;
}

/** Move her on by a frame. (px, py) is the middle of the lamplighter. */
export function updateQueen(
    queen: Queen,
    dt: number,
    px: number,
    py: number,
    lamps: QueenLamp[],
    events: QueenEvents,
): void {
    const hurt = QUEEN_LIFE - queen.life;
    queen.time += dt;
    queen.beat += dt * (queen.state === 'burnt' || queen.state === 'dying' ? 14 : 7);

    // The wind goes on by itself once she has made it
    if (queen.ring > 0) {
        const before = queen.ring;
        queen.ring += GUST_SPEED * dt;
        lamps.forEach((lamp, i) => {
            const d = math.dist(queen.x, queen.y, lamp.x, lamp.y);
            if (lamp.lit && d >= before && d < queen.ring) events.snuffs(i);
        });
        if (queen.ring > GUST_REACH) queen.ring = 0;
    }

    switch (queen.state) {
        case 'asleep':
            // A lamp wakes her, or company that stays too long
            if (queen.time > 7 || lamps.some((l) => l.lit)) {
                enter(queen, 'waking');
                events.wakes();
            }
            break;
        case 'waking':
            if (queen.time > 1.8) enter(queen, 'circling');
            break;
        case 'circling':
            circle(queen, dt, px, py, hurt);
            if (queen.time > 2.3 - hurt * 0.22) attack(queen, hurt, lamps, events);
            break;
        case 'aiming': {
            // She follows the light until just before she goes, which leaves time to step aside
            const wait = 0.85 - hurt * 0.05;
            if (queen.time < wait - 0.22) aim(queen, px, py);
            queen.height = math.lerp(queen.height, HIGH + 10, 0.1);
            if (queen.time > wait) {
                queen.left = math.dist(queen.x, queen.y, px, py) + DIVE_PAST;
                queen.bitten = false;
                enter(queen, 'diving');
                events.dives();
            }
            break;
        }
        case 'diving':
            dive(queen, dt, px, py, lamps, events);
            break;
        case 'burnt':
            queen.height = math.lerp(queen.height, HIGH + 20, 0.06);
            queen.x += Math.sin(queen.time * 23) * 90 * dt;
            queen.y += (math.clamp(queen.y, 100, 150) - queen.y) * dt * 2;
            if (queen.time > 1.5) enter(queen, 'circling');
            break;
        case 'gust':
            if (queen.time > 0.9 && queen.ring === 0 && !queen.bitten) {
                queen.ring = 8;
                queen.bitten = true;
                events.blows();
            }
            if (queen.time > 1.7) enter(queen, 'circling');
            break;
        case 'dying':
            queen.height = Math.max(0, HIGH - queen.time * 16);
            queen.x += Math.sin(queen.time * 19) * 60 * dt;
            if (queen.time > 3) {
                enter(queen, 'gone');
                events.dies();
            }
            break;
        case 'gone':
            break;
    }
    queen.x = math.clamp(queen.x, EDGE.left, EDGE.right);
    queen.y = math.clamp(queen.y, EDGE.top, EDGE.bottom);
}

function circle(queen: Queen, dt: number, px: number, py: number, hurt: number): void {
    queen.turn += dt * (0.9 + hurt * 0.12) * (queen.attacks % 2 === 0 ? 1 : -1);
    const tx = px + Math.cos(queen.turn) * CIRCLE_X;
    const ty = py + Math.sin(queen.turn) * CIRCLE_Y;
    const ease = 1 - Math.exp(-dt * 2.2);
    queen.x += (tx - queen.x) * ease;
    queen.y += (ty - queen.y) * ease;
    queen.height = math.lerp(queen.height, HIGH + Math.sin(queen.beat * 0.6) * 5, 0.08);
}

function attack(queen: Queen, hurt: number, lamps: QueenLamp[], events: QueenEvents): void {
    queen.attacks++;
    const lit = lamps.filter((l) => l.lit).length;
    if (hurt >= 3 && queen.attacks % 4 === 0) events.calls();
    if (hurt >= 1 && lit >= 2 && queen.attacks % 3 === 0) {
        queen.bitten = false;
        enter(queen, 'gust');
    } else enter(queen, 'aiming');
}

function aim(queen: Queen, px: number, py: number): void {
    const d = Math.max(1, math.dist(queen.x, queen.y, px, py));
    queen.aimX = (px - queen.x) / d;
    queen.aimY = (py - queen.y) / d;
}

function dive(
    queen: Queen,
    dt: number,
    px: number,
    py: number,
    lamps: QueenLamp[],
    events: QueenEvents,
): void {
    const step = Math.min(queen.left, DIVE_SPEED * dt);
    queen.left -= step;
    queen.x += queen.aimX * step;
    queen.y += queen.aimY * step;
    queen.height = math.lerp(queen.height, LOW, 0.2);

    const burning = lamps.findIndex(
        (l) => l.lit && math.dist(queen.x, queen.y, l.x, l.y) < HIT_LAMP,
    );
    if (burning >= 0) {
        queen.life--;
        enter(queen, queen.life > 0 ? 'burnt' : 'dying');
        events.burns(burning);
        return;
    }
    if (!queen.bitten && math.dist(queen.x, queen.y, px, py) < HIT_PLAYER) {
        queen.bitten = true;
        events.bites();
    }
    if (queen.left <= 0) enter(queen, 'circling');
}

// =====================================================================
// Draw
// =====================================================================

// Half of her, wings up, level and down, side by side on the sheet; the other half is its mirror
const SHEET_X = 256;
const HALF_W = 80;
const HIGH_PX = 104;
const MIDDLE = 46; // her middle, from the top
const FLAP = [0, 1, 2, 1];
const FUR = [49, 50, 51, 52];
const FIRE = [53, 54, 55, 56];
const COL_SHADE = 2;
const COL_DUST = 51;
const COL_AIM = 60;

/** Her shadow, on the floor: draw it before what stands there. */
export function drawQueenShadow(queen: Queen): void {
    if (queen.state === 'gone' || queen.state === 'asleep') return;
    const r = 30 - queen.height / 4;
    gfx.fillp(0x5a5a);
    for (let y = -7; y <= 7; y++) {
        const half = math.flr(Math.sqrt(1 - (y * y) / 56) * r);
        gfx.line(queen.x - half, queen.y + 12 + y, queen.x + half, queen.y + 12 + y, COL_SHADE);
    }
    gfx.fillp(0);
}

/** Draw her in the light and the dark. In the dark only her eyes and those on her wings show. */
export function drawQueen(queen: Queen, lights: Light[], view: View): void {
    if (queen.state === 'gone') return;
    const still = queen.state === 'asleep' || queen.state === 'aiming';
    let frame = FLAP[math.flr(queen.beat) % FLAP.length];
    if (queen.state === 'diving') frame = 2;
    if (still || (queen.state === 'gust' && queen.time < 0.9)) frame = 0;
    // A tremble says that she is about to go
    const shiver = queen.state === 'aiming' ? math.rndInt(3) - 1 : 0;
    const x = math.flr(queen.x) + shiver;
    const y = math.flr(queen.y - queen.height) - MIDDLE;

    if (queen.state === 'aiming') drawAim(queen);
    if (queen.ring > 0) drawWind(queen);

    const box = { x: x - HALF_W, y, w: HALF_W * 2, h: HIGH_PX };
    const burning =
        (queen.state === 'burnt' || queen.state === 'dying') && math.flr(queen.time * 16) % 2 === 0;
    const sx = SHEET_X + frame * HALF_W;
    drawLit(lights, view, box, (row, rows) => {
        if (burning) FUR.forEach((c, i) => gfx.pal(c, FIRE[i]));
        // Only the rows in hand, as there are many
        const from = Math.max(row, y);
        const h = Math.min(row + rows, y + HIGH_PX) - from;
        gfx.sspr(sx, from - y, HALF_W, h, x - HALF_W, from, HALF_W, h);
        gfx.sspr(sx, from - y, HALF_W, h, x, from, HALF_W, h, true);
    });
}

/** Where she is about to dive, in dots on the floor. */
function drawAim(queen: Queen): void {
    const on = math.flr(queen.time * 20);
    for (let i = 2; i < 14; i++) {
        if ((i + on) % 3 === 0) continue;
        const x = math.flr(queen.x + queen.aimX * i * 14);
        const y = math.flr(queen.y + queen.aimY * i * 14);
        gfx.rectfill(x, y, x + 1, y + 1, COL_AIM);
    }
}

function drawWind(queen: Queen): void {
    for (let i = 0; i < 44; i++) {
        const angle = (i / 44) * math.TAU + queen.ring * 0.01;
        for (const r of [queen.ring, queen.ring - 14]) {
            if (r < 6) continue;
            const x = math.flr(queen.x + Math.cos(angle) * r);
            const y = math.flr(queen.y + Math.sin(angle) * r * 0.8);
            gfx.line(
                x,
                y,
                x + math.round(Math.cos(angle) * 5),
                y + math.round(Math.sin(angle) * 4),
                COL_DUST,
            );
        }
    }
}
