// Gravebell
//
// The night will not end. Three graves in the lower graveyard stand open, and what rose
// from them keeps the dark. You are the gravekeeper's apprentice: take what each creature
// leaves, bury it in its grave with your spade, and the Gravebell will toll in the dawn.
//
// The village is one map of rooms, each a screen: see room.ts for the camera that holds
// on a room and slides to the next, and world.ts for the map's six layers.
//
// Everything the game shows is in the editor's files beside cart.json, so the whole cart
// can be opened and changed in `dithr-dev --editor`:
//   - sprites.hex, flags.hex: the sprite sheet, and the flags named in cart.json
//   - village.json: the village, its room size set in MAP SETTINGS

import { clearHint, drawHud, HUD_H, showHint, updateHud } from './hud';
import {
    drawPlayer,
    player,
    resetPlayer,
    standsAt,
    Struck,
    swingSpade,
    updateSwing,
    walkPlayer,
} from './player';
import { drawLayer, leaveRoom, showRoomAt, SLIDE_STEP, sliding, updateView, view } from './room';
import {
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_RED,
    COL_WHITE,
    S_SPADE_STUCK,
    TILE,
} from './sprites';
import { hourLayer, readWorld, resetWorld, world } from './world';

const SCREEN_W = 320;
const SCREEN_H = 180;

type Mode = 'title' | 'play';

/** A bit of leaf or earth thrown up by the spade. */
interface Bit {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    colour: number;
}

let mode: Mode = 'title';
let modeTime = 0;
let runTime = 0;
/** Whether the clock runs: it starts at the first step. */
let clockRuns = false;
/** How many of the three graves are filled. */
const buried = 0;
/** The spade, until it is picked up. */
let spadeAt: { x: number; y: number } | null = null;
/** Which way the view is sliding. */
let slideWay = { dx: 0, dy: 0 };
let bits: Bit[] = [];

// =====================================================================
// Setup
// =====================================================================

export function _init(): void {
    readWorld();
}

function newGame(): void {
    resetWorld();

    const start = map.object('start');
    resetPlayer(start ? start.x : 0, start ? start.y : 0);
    const stands = standsAt();
    showRoomAt(stands.x, stands.y);

    const spade = map.object('spade');
    spadeAt = spade ? { x: spade.x, y: spade.y } : null;

    runTime = 0;
    clockRuns = false;
    bits = [];
    showHint('Arrows or WASD to walk', 4);
}

function setMode(next: Mode): void {
    mode = next;
    modeTime = 0;
}

// =====================================================================
// Update
// =====================================================================

export function _update(dt: number): void {
    modeTime += dt;
    if (mode === 'title') {
        if (input.btnp('start')) {
            newGame();
            setMode('play');
        }
        return;
    }
    updatePlay(dt);
}

function updatePlay(dt: number): void {
    updateHud(dt);
    updateBits(dt);

    // The game waits while the view slides, and the apprentice is carried into the room
    if (sliding()) {
        const part = updateView(dt);
        player.x += slideWay.dx * SLIDE_STEP * part;
        player.y += slideWay.dy * SLIDE_STEP * part;
        return;
    }
    if (clockRuns) runTime += dt;

    if (input.btnp('swing')) {
        const hit = swingSpade();
        if (hit) spadeLanded(hit.struck, hit.cx, hit.cy);
    }
    updateSwing(dt);

    if (walkPlayer(dt)) clockRuns = true;
    pickUp();

    const stands = standsAt();
    const way = leaveRoom(stands.x, stands.y);
    if (way) {
        slideWay = way;
        clearHint();
    }
}

function pickUp(): void {
    if (!spadeAt) return;
    const stands = standsAt();
    if (math.dist(stands.x, stands.y, spadeAt.x + 8, spadeAt.y + 10) > 11) return;
    spadeAt = null;
    player.hasSpade = true;
    showHint('The spade. Z swings it', 4);
}

function spadeLanded(struck: Struck, cx: number, cy: number): void {
    const x = cx * TILE + 8;
    const y = cy * TILE + 9;
    switch (struck) {
        case 'cut':
            throwBits(x, y, 9, [15, 16, 14]);
            break;
        case 'dug':
            throwBits(x, y, 7, [10, 11, 9]);
            showHint('Nothing but earth');
            break;
        case 'grave':
            showHint('An open grave. Nothing lies in it');
            break;
        default:
            break;
    }
}

function throwBits(x: number, y: number, count: number, colours: number[]): void {
    for (let i = 0; i < count; i++) {
        bits.push({
            x: x + math.rnd(10) - 5,
            y: y + math.rnd(6) - 3,
            vx: math.rnd(60) - 30,
            vy: -20 - math.rnd(40),
            life: 0.3 + math.rnd(0.25),
            colour: colours[math.rndInt(colours.length)],
        });
    }
}

function updateBits(dt: number): void {
    for (const bit of bits) {
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.vy += 220 * dt;
        bit.life -= dt;
    }
    bits = bits.filter((bit) => bit.life > 0);
}

// =====================================================================
// Draw
// =====================================================================

export function _draw(): void {
    gfx.cls(COL_NIGHT);
    if (mode === 'title') {
        drawTitle();
        return;
    }
    drawWorld();
    drawHud(runTime, buried);
}

function drawWorld(): void {
    // The room is drawn under the status strip
    gfx.camera(math.flr(view.x), math.flr(view.y) - HUD_H);

    drawLayer(world.ground);
    drawLayer(world.props);
    drawLayer(hourLayer());
    if (spadeAt) gfx.spr(S_SPADE_STUCK, spadeAt.x, spadeAt.y);
    drawPlayer();
    for (const bit of bits) gfx.pset(math.flr(bit.x), math.flr(bit.y), bit.colour);
    drawLayer(world.over);

    gfx.camera(0, 0);
}

function drawTitle(): void {
    // A red moon over the graveyard wall
    gfx.rectfill(0, 0, SCREEN_W - 1, SCREEN_H - 1, COL_DEEP_NAVY);
    gfx.circfill(272, 40, 22, COL_RED);
    gfx.circfill(263, 35, 20, COL_DEEP_NAVY);
    gfx.rectfill(0, 132, SCREEN_W - 1, SCREEN_H - 1, COL_NIGHT);
    for (let x = 6; x < SCREEN_W; x += 22) {
        gfx.rectfill(x, 122, x + 9, 132, COL_NIGHT);
        gfx.rectfill(x + 2, 119, x + 7, 121, COL_NIGHT);
    }
    gfx.line(0, 132, SCREEN_W - 1, 132, COL_NAVY);

    printCentred('GRAVEBELL', 58, COL_PALE, 3);
    printCentred('The night will not end', 88, COL_LIGHT_SLATE, 1);
    printCentred('Arrows or WASD to walk, Z to swing the spade', 144, COL_GREY_BLUE, 1);
    if (math.flr(modeTime * 2) % 2 === 0) printCentred('Press Z to start', 160, COL_WHITE, 1);
}

function printCentred(text: string, y: number, colour: number, scale: number): void {
    const w = gfx.textWidth(text) * scale;
    gfx.print(text, math.flr(SCREEN_W / 2 - w / 2), y, colour, scale);
}
