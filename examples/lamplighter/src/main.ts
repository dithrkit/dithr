// Lamplighter
//
// Light every lamp in the cavern before your lantern's oil runs out, then
// leave by the door. Oil burns away as you walk, faster than you would like;
// jars refill it, and standing in a lit lamp's glow stops the burn. Moths
// fly to the nearest light. If that is you, they drink your oil.
//
// Everything the game shows and plays is in the editor's files beside
// cart.json, so the whole cart can be opened and changed in `dithr-dev
// --editor`:
//   - sprites.hex, flags.hex: the sprite sheet, and flag 0 marking solid tiles
//   - map.json: the cavern, with the start and the moths on an object layer
//   - sfx.json, music.json: the sound effects and the looping cave tune
//
// On a touch screen, dragging anywhere walks: see touchstick.ts.
//
// The game pauses itself: P or a pad's START (the `pause` action in cart.json),
// a tap on the pause button at the top right, or the window losing focus. The
// engine has no pause of its own, so this is all there is to it.

import { drawLit, levelAt, Light, setGlitter, setLevel } from './darkness';
import { createStick, drawStick, releaseStick, stickHeld, updateStick } from './touchstick';

// =====================================================================
// Constants
// =====================================================================

const TILE = 16;
const HALF = TILE / 2;
// The screen's size, as in cart.json
const SCREEN_W = 480;
const SCREEN_H = 270;
const HUD_H = 20;

// Sprites on the sheet
const S_FLASK = 12;
const S_LAMP_ICON_LIT = 13;
const S_LAMP_ICON = 14;
const S_LAMP_TOP = 16; // the lamp's head, over the cell behind its foot
const S_LAMP_TOP_LIT = 17; // three frames of its flame
const S_LAMP_FOOT = 32;
const S_LAMP_FOOT_LIT = 33;
const S_DOOR = 22; // three sprites wide and two high, as the open one is
const S_DOOR_OPEN = 25;
const S_JAR = 11;
// The four steps of a walk, each 2 by 2 sprites
const S_PLAYER_DOWN = 48;
const S_PLAYER_SIDE = 56;
const S_PLAYER_UP = 80;
const SHEET_COLS = 16;

// The title's large pieces: x, y, width and height on the sheet
type Piece = readonly [number, number, number, number];
const NAME_LAMP: Piece = [0, 924, 146, 40];
const NAME_LIGHTER: Piece = [0, 964, 230, 40];
const LANTERN: Piece = [232, 964, 24, 34];
// The steps of the lamplighter's run, two to a row, and how far each is above or below the middle
const RUN: Piece = [0, 416, 128, 148];
const RUN_BOB = [-1, 2, -1, -1, 2, -1];
const POLE_H = 112;
// A moth from the side, large and small: its wings up, level and down
const FLIER: Piece = [0, 860, 80, 64];
const SMALL_FLIER: Piece = [128, 80, 40, 32];
const FLAP = [0, 1, 2, 1];
// Those that follow him: where, whether large, and when in its flight each begins
const FOLLOWERS = [
    { x: 146, y: 68, large: true, phase: 0 },
    { x: 82, y: 150, large: true, phase: 2.2 },
    { x: 74, y: 92, large: false, phase: 4.1 },
    { x: 194, y: 200, large: false, phase: 1.2 },
];

const TIPS = [
    'Light every lamp before your oil runs out',
    'Arrows, WASD or drag to walk, P to pause',
    'Moths follow the brightest light',
];

// The map's layers
const L_GROUND = 0; // the floor, the rock and the water
const L_THINGS = 1; // lamps, jars, the door and small things on the floor
const L_ABOVE = 2; // the lamps' heads
const TILE_LAYERS = 3;

// Map cells hold a sprite's number plus one (0 is an empty cell)
const T_LAMP = S_LAMP_FOOT + 1;
const T_OIL = S_JAR + 1;
const T_DOOR = S_DOOR + SHEET_COLS + 2; // the middle of its foot
const FLAG_SOLID = 0;

// Colours (palette indices, from the bright bank: see darkness.ts)
const COL_INK = 1;
const COL_DARK = 193; // the ink of the dark bank, which all but what glows has there
const COL_FLOOR_SHADE = 2;
const COL_BRASS_DARK = 28;
const COL_BRASS = 29;
const COL_GOLD = 30;
const COL_IRON = 33;
const COL_STEEL = 35;
const COL_ORANGE = 54;
const COL_YELLOW = 55;
const COL_FLAME = 56;
const COL_GREY = 60;
const COL_WHITE = 61;
const COL_HALO = [126, 127, 190, 191]; // a glow on black, from faint to warm
const HALO_R = [84, 58, 38, 22];

// Tuning
const PLAYER_SPEED = 104; // px per second
const OIL_MAX = 100;
const OIL_BURN = 2.0; // per second
const OIL_JAR = 32;
const OIL_LAMP_COST = 6;
const OIL_MOTH_BITE = 12;
const LOW_OIL = 25;
const PLAYER_LIGHT_MIN = 36;
const PLAYER_LIGHT_PER_OIL = 0.84;
const LAMP_LIGHT = 108;
const GLOW_TIME = 0.7; // how long a lamp's light takes to spread
const LAMP_REACH = 24; // how close to a lamp's centre lights it
const MOTH_SPEED = 54;
const MOTH_FLEE_SPEED = 96;
const MOTH_SENSE = 1.9; // senses a light this many radii away
const MOTH_COOLDOWN = 2.2;
const BEST_KEY = 'best';
// The pause button, drawn at the right of the status strip on a touch screen. A
// finger anywhere in the strip's right part presses it, the bars beside the game
// included: a strip 20 pixels high is a small mark for a finger
const PAUSE_BUTTON_X = 414;
const PAUSE_TAP_LEFT = SCREEN_W - 96;
const PAUSE_TAP_BOTTOM = 36;

// =====================================================================
// State
// =====================================================================

type Mode = 'title' | 'play' | 'won' | 'lost';

interface Lamp {
    cx: number;
    cy: number;
    lit: boolean;
    glow: number; // how far its light has spread, from 0 to 1
}

interface Moth {
    x: number;
    y: number;
    homeX: number;
    homeY: number;
    angle: number;
    cooldown: number;
    left: boolean; // which way it flies
}

interface Player {
    x: number;
    y: number;
    dir: 'down' | 'up' | 'left' | 'right';
    walk: number;
    moving: boolean;
}

let mode: Mode = 'title';
let modeTime = 0;
let mapW = 0;
let mapH = 0;
let startX = 0;
let startY = 0;
let doorCx = 0;
let doorCy = 0;
let lamps: Lamp[] = [];
let moths: Moth[] = [];
let player: Player = { x: 0, y: 0, dir: 'down', walk: 0, moving: false };
let oil = OIL_MAX;
let litCount = 0;
let runTime = 0;
let best = 0;
let newBest = false;
let camX = 0;
let camY = 0;
let shake = 0;
let lowOilTimer = 0;
let hint = '';
let hintTime = 0;
let originalThings: number[] = [];
// Paused, play stands still: nothing moves, the oil does not burn and the clock stops
let paused = false;

// A finger anywhere, the black bars around the game included, takes the stick
const stick = createStick(-Infinity, -Infinity, Infinity, Infinity);
// Whether the last input was a touch, to word the end screen's prompt for it
let touchInput = false;

// =====================================================================
// Setup
// =====================================================================

export function _init(): void {
    mapW = map.width();
    mapH = map.height();

    // Keep the map as drawn, to put back on every new game
    originalThings = [];
    for (let cy = 0; cy < mapH; cy++) {
        for (let cx = 0; cx < mapW; cx++) {
            originalThings.push(map.get(cx, cy, L_THINGS) ?? 0);
        }
    }

    const spawn = map.objects('start')[0];
    startX = spawn ? spawn.x : TILE * 2;
    startY = spawn ? spawn.y : TILE * 2;

    const saved = cart.load(BEST_KEY);
    best = saved ? Number(saved) || 0 : 0;

    // Going to another window or tab pauses a game in play
    evt.on('sys:focus_lost', () => {
        if (mode === 'play') pause();
    });
}

function newGame(): void {
    lamps = [];
    for (let cy = 0; cy < mapH; cy++) {
        for (let cx = 0; cx < mapW; cx++) {
            const tile = originalThings[cy * mapW + cx];
            map.set(cx, cy, tile, L_THINGS);
            if (tile === T_LAMP) {
                lamps.push({ cx, cy, lit: false, glow: 0 });
                map.set(cx, cy - 1, S_LAMP_TOP + 1, L_ABOVE);
            }
            if (tile === T_DOOR) {
                doorCx = cx;
                doorCy = cy;
            }
        }
    }

    moths = map.objects('moth').map((o) => ({
        x: o.x,
        y: o.y,
        homeX: o.x,
        homeY: o.y,
        angle: math.rnd(Math.PI * 2),
        cooldown: 0,
        left: false,
    }));

    player = { x: startX, y: startY, dir: 'down', walk: 0, moving: false };
    oil = OIL_MAX;
    litCount = 0;
    runTime = 0;
    shake = 0;
    lowOilTimer = 0;
    hint = '';
    newBest = false;
    centreCamera(true);
}

function setMode(next: Mode): void {
    mode = next;
    modeTime = 0;
    paused = false;
    releaseStick(stick);
}

function pause(): void {
    paused = true;
    releaseStick(stick);
}

function startPressed(): boolean {
    return input.btnp('start') || mouse.btnp(0) || touch.pressed(0);
}

// =====================================================================
// Update
// =====================================================================

export function _update(dt: number): void {
    modeTime += dt;
    noteInputKind();

    switch (mode) {
        case 'title':
            if (startPressed()) {
                newGame();
                setMode('play');
                sfx.play('start');
                mus.play('a');
            }
            break;
        case 'play':
            if (paused) {
                // P or START again, a tap anywhere or a click goes on
                if (input.btnp('pause') || anyTouchPressed() || mouse.btnp(0)) {
                    paused = false;
                }
            } else if (input.btnp('pause') || pauseButtonPressed()) {
                pause();
            } else {
                updatePlay(dt);
            }
            break;
        case 'won':
        case 'lost':
            if (modeTime > 1 && startPressed()) setMode('title');
            break;
    }
}

function noteInputKind(): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i)) touchInput = true;
    }
    for (const action of ['left', 'right', 'up', 'down', 'start', 'pause']) {
        if (input.btnp(action)) touchInput = false;
    }
}

function anyTouchPressed(): boolean {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i)) return true;
    }
    return false;
}

/** Whether a finger or a click went down on the pause button this frame. */
function pauseButtonPressed(): boolean {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i) && inPauseButton(touch.x(i), touch.y(i))) return true;
    }
    return touchInput && mouse.btnp(0) && inPauseButton(mouse.x(), mouse.y());
}

function inPauseButton(x: number, y: number): boolean {
    return touchInput && x >= PAUSE_TAP_LEFT && y < PAUSE_TAP_BOTTOM;
}

function updatePlay(dt: number): void {
    runTime += dt;
    if (shake > 0) shake -= dt;
    if (hintTime > 0) hintTime -= dt;
    for (const lamp of lamps) {
        if (lamp.lit) lamp.glow = Math.min(1, lamp.glow + dt / GLOW_TIME);
    }

    updateStick(stick);
    movePlayer(dt);
    touchTiles();
    updateMoths(dt);
    burnOil(dt);
    centreCamera(false);

    if (oil <= 0) {
        oil = 0;
        mus.stop();
        sfx.play('lose');
        setMode('lost');
    }
}

function movePlayer(dt: number): void {
    let dx = 0;
    let dy = 0;
    if (input.btn('left')) dx -= 1;
    if (input.btn('right')) dx += 1;
    if (input.btn('up')) dy -= 1;
    if (input.btn('down')) dy += 1;

    if (dx !== 0 && dy !== 0) {
        dx *= Math.SQRT1_2;
        dy *= Math.SQRT1_2;
    }
    if (dx === 0 && dy === 0 && stickHeld(stick)) {
        // The stick's push is already at most 1 long, and partway is slower
        dx = stick.x;
        dy = stick.y;
    }

    // Face along the larger part of the move, sideways on a tie
    if (dx !== 0 && Math.abs(dx) >= Math.abs(dy)) player.dir = dx < 0 ? 'left' : 'right';
    else if (dy !== 0) player.dir = dy < 0 ? 'up' : 'down';

    player.moving = dx !== 0 || dy !== 0;
    if (player.moving) player.walk += dt;

    const step = PLAYER_SPEED * dt;
    if (!blocked(player.x + dx * step, player.y)) player.x += dx * step;
    if (!blocked(player.x, player.y + dy * step)) player.y += dy * step;
}

// The player's feet: a 12x10 box at the bottom of the sprite
function blocked(x: number, y: number): boolean {
    return (
        map.hits(x + 2, y + 6, 12, 10, FLAG_SOLID, L_GROUND) ||
        map.hits(x + 2, y + 6, 12, 10, FLAG_SOLID, L_THINGS)
    );
}

function touchTiles(): void {
    const px = player.x + HALF;
    const py = player.y + 10;

    // Oil jars
    const cx = math.flr(px / TILE);
    const cy = math.flr(py / TILE);
    if (map.get(cx, cy, L_THINGS) === T_OIL) {
        map.set(cx, cy, 0, L_THINGS);
        oil = Math.min(OIL_MAX, oil + OIL_JAR);
        sfx.play('oil');
    }

    // Lamps within reach
    for (const lamp of lamps) {
        if (lamp.lit) continue;
        const lx = lamp.cx * TILE + HALF;
        const ly = lamp.cy * TILE + HALF;
        if (math.dist(px, py, lx, ly) > LAMP_REACH) continue;
        if (oil <= OIL_LAMP_COST) {
            showHint('Not enough oil to share');
            continue;
        }
        lamp.lit = true;
        oil -= OIL_LAMP_COST;
        litCount++;
        map.set(lamp.cx, lamp.cy, S_LAMP_FOOT_LIT + 1, L_THINGS);
        map.set(lamp.cx, lamp.cy - 1, S_LAMP_TOP_LIT + 1, L_ABOVE);
        if (litCount === lamps.length) {
            openDoor();
            sfx.play('door');
            showHint('The door is open!');
        } else {
            sfx.play('lamp');
        }
    }

    // The open door
    if (
        litCount === lamps.length &&
        math.dist(px, py, doorCx * TILE + HALF, doorCy * TILE + HALF) < 20
    ) {
        win();
    }
}

// The door is three cells wide and two high, and `doorCx`, `doorCy` the middle of its foot
function openDoor(): void {
    for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 3; x++) {
            const tile = S_DOOR_OPEN + y * SHEET_COLS + x + 1;
            map.set(doorCx - 1 + x, doorCy - 1 + y, tile, L_THINGS);
        }
    }
}

function win(): void {
    mus.stop();
    sfx.play('win');
    if (best === 0 || runTime < best) {
        best = runTime;
        newBest = true;
        cart.save(BEST_KEY, best.toFixed(2));
    }
    setMode('won');
}

function showHint(text: string): void {
    if (hint === text && hintTime > 0) return;
    hint = text;
    hintTime = 2;
}

function burnOil(dt: number): void {
    // A lit lamp's glow keeps the lantern from burning
    const px = player.x + HALF;
    const py = player.y + HALF;
    const warm = lamps.some(
        (l) =>
            l.lit && math.dist(px, py, l.cx * TILE + HALF, l.cy * TILE + HALF) < LAMP_LIGHT * 0.6,
    );
    if (!warm) oil -= OIL_BURN * dt;

    if (oil < LOW_OIL) {
        lowOilTimer -= dt;
        if (lowOilTimer <= 0) {
            sfx.play('low oil');
            lowOilTimer = 1.5;
        }
    }
}

function playerLight(): number {
    return PLAYER_LIGHT_MIN + oil * PLAYER_LIGHT_PER_OIL;
}

function updateMoths(dt: number): void {
    const px = player.x + HALF;
    const py = player.y + HALF;
    const playerR = playerLight();

    for (const moth of moths) {
        moth.angle += dt * 3;
        const wobbleX = Math.cos(moth.angle * 1.7) * 20;
        const wobbleY = Math.sin(moth.angle * 2.3) * 20;

        if (moth.cooldown > 0) {
            // Flee from the player for a while after a bite
            moth.cooldown -= dt;
            moveToward(moth, 2 * moth.x - px, 2 * moth.y - py, MOTH_FLEE_SPEED, dt);
            continue;
        }

        // The nearest light it can sense: the player, or a lit lamp
        let tx = moth.homeX + wobbleX;
        let ty = moth.homeY + wobbleY;
        let nearest = math.dist(moth.x, moth.y, px, py);
        let chasing = nearest < playerR * MOTH_SENSE;
        if (chasing) {
            tx = px + wobbleX * 0.3;
            ty = py + wobbleY * 0.3;
        }
        for (const lamp of lamps) {
            if (!lamp.lit) continue;
            const lx = lamp.cx * TILE + HALF;
            const ly = lamp.cy * TILE + HALF;
            const d = math.dist(moth.x, moth.y, lx, ly);
            if (d < LAMP_LIGHT * MOTH_SENSE && (!chasing || d < nearest)) {
                // Circle the lamp
                tx = lx + Math.cos(moth.angle) * 24;
                ty = ly + Math.sin(moth.angle) * 18;
                nearest = d;
                chasing = false;
            }
        }
        moveToward(moth, tx, ty, MOTH_SPEED, dt);

        if (math.dist(moth.x, moth.y, px, py) < 12) {
            oil -= OIL_MOTH_BITE;
            moth.cooldown = MOTH_COOLDOWN;
            shake = 0.25;
            sfx.play('hurt');
        }
    }
}

function moveToward(moth: Moth, tx: number, ty: number, speed: number, dt: number): void {
    const d = math.dist(moth.x, moth.y, tx, ty);
    if (d < 1) return;
    const step = Math.min(d, speed * dt);
    if (Math.abs(tx - moth.x) > 3) moth.left = tx < moth.x;
    moth.x += ((tx - moth.x) / d) * step;
    moth.y += ((ty - moth.y) / d) * step;
}

function centreCamera(snap: boolean): void {
    // Follow the player, but keep the cavern's edges at the view's
    const worldW = mapW * TILE;
    const worldH = mapH * TILE;
    const tx = math.clamp(player.x + HALF - SCREEN_W / 2, 0, worldW - SCREEN_W);
    const ty = math.clamp(player.y + HALF - (SCREEN_H + HUD_H) / 2, -HUD_H, worldH - SCREEN_H);
    if (snap) {
        camX = tx;
        camY = ty;
    } else {
        camX += (tx - camX) * 0.15;
        camY += (ty - camY) * 0.15;
    }
}

// =====================================================================
// Draw
// =====================================================================

export function _draw(): void {
    gfx.cls(COL_DARK);
    gfx.font('sm');
    if (mode === 'title') {
        drawTitle();
        return;
    }

    drawWorld();
    if (paused) dimCavern();
    drawHud();
    drawStick(stick, SCREEN_W, SCREEN_H, COL_IRON, COL_GREY);
    if (paused) drawPaused();
    if (mode === 'won') drawEnd('The cavern is lit', COL_YELLOW);
    if (mode === 'lost') drawEnd('Your lantern went out', COL_GREY);
}

function drawWorld(): void {
    let ox = math.flr(camX);
    let oy = math.flr(camY);
    if (shake > 0) {
        ox += math.rndInt(5) - 2;
        oy += math.rndInt(5) - 2;
    }
    gfx.camera(ox, oy);

    const flicker = Math.sin(runTime * 13) * 1.6 + Math.sin(runTime * 7.3) * 1.2;
    const lights: Light[] = [
        { x: player.x + HALF, y: player.y + HALF, r: playerLight() + flicker },
    ];
    for (const lamp of lamps) {
        if (!lamp.lit) continue;
        // It spreads fast at first
        const spread = 1 - (1 - lamp.glow) * (1 - lamp.glow);
        lights.push({
            x: lamp.cx * TILE + HALF,
            y: lamp.cy * TILE + 6,
            r: LAMP_LIGHT * spread + flicker,
        });
    }

    setGlitter(math.flr(runTime * 3));
    drawLit(lights, ox, oy, SCREEN_W, SCREEN_H, drawMapRows);
    drawLampFlames(lights);
    drawPlayer();
    drawMoths(lights);

    setLevel(0);
    gfx.camera(0, 0);
}

/** Draw the rows of the map that are at least partly between y and y + h. */
function drawMapRows(y: number, h: number): void {
    const row = math.flr(y / TILE);
    const rows = math.flr((y + h - 1) / TILE) - row + 1;
    for (let layer = 0; layer < TILE_LAYERS; layer++) {
        map.draw(0, row, 0, row * TILE, mapW, rows, layer);
    }
}

// The flames of the lamps that are lit
function drawLampFlames(lights: Light[]): void {
    for (const lamp of lamps) {
        const x = lamp.cx * TILE;
        const y = lamp.cy * TILE;
        if (!lamp.lit) continue;
        setLevel(levelAt(lights, x + HALF, y));
        gfx.spr(S_LAMP_TOP_LIT + (math.flr(runTime * 9 + lamp.cx) % 3), x, y - TILE);
    }
}

function drawPlayer(): void {
    const frame = player.moving ? math.flr(player.walk * 8) % 4 : 0;
    // The sprite is 32 by 32, its feet at the middle of its foot
    const x = math.flr(player.x) - 8;
    const y = math.flr(player.y) - 15;
    setLevel(0);
    gfx.fillp(0);
    gfx.rectfill(x + 10, y + 29, x + 21, y + 31, COL_FLOOR_SHADE);
    gfx.rectfill(x + 8, y + 30, x + 23, y + 30, COL_FLOOR_SHADE);

    let first = S_PLAYER_SIDE;
    if (player.dir === 'up') first = S_PLAYER_UP;
    else if (player.dir === 'down') first = S_PLAYER_DOWN;
    gfx.spr(first + frame * 2, x, y, 2, 2, player.dir === 'left');
}

// Moths are as bright as the place they fly in, but for their eyes, which show in the dark
function drawMoths(lights: Light[]): void {
    for (const moth of moths) {
        const bob = math.flr(Math.sin(moth.angle * 4) * 2);
        setLevel(levelAt(lights, moth.x + HALF, moth.y + HALF));
        const frame = FLAP[math.flr(moth.angle * 4) % FLAP.length];
        drawFrame(SMALL_FLIER, frame, math.flr(moth.x) - 11, math.flr(moth.y) - 9 + bob, moth.left);
    }
}

function drawHud(): void {
    gfx.rectfill(0, 0, SCREEN_W - 1, HUD_H - 1, COL_INK);
    gfx.line(0, HUD_H - 1, SCREEN_W - 1, HUD_H - 1, COL_BRASS_DARK);

    // Oil, in a tube of brass
    gfx.spr(S_FLASK, 5, 2);
    gfx.rect(22, 5, 125, 13, COL_BRASS_DARK);
    gfx.line(22, 5, 125, 5, COL_BRASS);
    const fill = math.flr((oil / OIL_MAX) * 100);
    const low = oil < LOW_OIL && math.flr(runTime * 4) % 2 === 0;
    if (fill > 0) {
        gfx.rectfill(24, 7, 23 + fill, 11, low ? COL_WHITE : COL_ORANGE);
        gfx.line(24, 7, 23 + fill, 7, low ? COL_WHITE : COL_YELLOW);
        gfx.line(23 + fill, 7, 23 + fill, 11, COL_FLAME);
    }

    // A lantern for each lamp
    const left = SCREEN_W / 2 - lamps.length * 6;
    for (let i = 0; i < lamps.length; i++) {
        gfx.spr(i < litCount ? S_LAMP_ICON_LIT : S_LAMP_ICON, left + i * 12, 4);
    }

    // Time
    const time = formatTime(runTime);
    gfx.print(time, SCREEN_W - 8 - gfx.textWidth(time), 5, COL_GREY);

    // The pause button: two bars, for a touch screen, where there is no P key
    if (touchInput && mode === 'play' && !paused) {
        gfx.rectfill(PAUSE_BUTTON_X, 5, PAUSE_BUTTON_X + 2, 13, COL_GREY);
        gfx.rectfill(PAUSE_BUTTON_X + 6, 5, PAUSE_BUTTON_X + 8, 13, COL_GREY);
    }

    if (hintTime > 0 && hint !== '') {
        const w = gfx.textWidth(hint);
        gfx.rectfill(SCREEN_W / 2 - w / 2 - 6, 26, SCREEN_W / 2 + w / 2 + 5, 41, COL_INK);
        gfx.print(hint, SCREEN_W / 2 - w / 2, 30, COL_WHITE);
    }
}

// Paused, the cavern is dimmed under the status strip and the hint, which stay sharp
function dimCavern(): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, HUD_H, SCREEN_W - 1, SCREEN_H - 1, COL_INK);
    gfx.fillp(0);
}

// The box that says how to go on
function drawPaused(): void {
    const top = 112;
    drawBox(top, 180, 46);
    printCentred('PAUSED', top + 11, COL_YELLOW, 1);
    printCentred(touchInput ? 'Tap to go on' : 'Press P to go on', top + 27, COL_GREY, 1);
}

// A box in the middle of the screen, with an edge of brass
function drawBox(top: number, w: number, h: number): void {
    const left = (SCREEN_W - w) / 2;
    gfx.rectfill(left - 1, top - 1, left + w, top + h, COL_INK);
    gfx.rect(left, top, left + w - 1, top + h - 1, COL_BRASS_DARK);
    gfx.rect(left + 2, top + 2, left + w - 3, top + h - 3, COL_BRASS);
    for (const [x, y] of [
        [left, top],
        [left + w - 3, top],
        [left, top + h - 3],
        [left + w - 3, top + h - 3],
    ]) {
        gfx.rectfill(x, y, x + 2, y + 2, COL_GOLD);
    }
}

function drawEnd(title: string, colour: number): void {
    const top = 96;
    drawBox(top, 260, 78);
    printCentred(title, top + 11, colour, 1);
    if (mode === 'won') {
        printCentred(`Time ${formatTime(runTime)}`, top + 29, COL_WHITE, 1);
        printCentred(
            newBest ? 'A new best time!' : `Best ${formatTime(best)}`,
            top + 42,
            COL_GREY,
            1,
        );
    } else {
        printCentred(`${litCount} of ${lamps.length} lamps lit`, top + 29, COL_WHITE, 1);
    }
    const prompt = touchInput ? 'Tap to continue' : 'Press Z to continue';
    if (modeTime > 1) printCentred(prompt, top + 60, COL_GREY, 1);
}

// The title is made of large pieces of the sheet, and lit like the cavern: the lamplighter runs,
// and the moths come after his light
function drawTitle(): void {
    const step = math.flr(modeTime * 10) % RUN_BOB.length;
    const x = 256;
    const y = 95;
    const bob = RUN_BOB[step];
    const sway = math.flr(Math.sin(modeTime * 10) * 1.5);
    const flicker = Math.sin(modeTime * 13) * 1.6 + Math.sin(modeTime * 7.3) * 1.2;
    const light = { x: x + 135, y: y + 25, r: 384 + flicker };

    drawHalo(light.x, light.y, flicker);
    drawSparks(light.x - 8, light.y);

    // Where each figure is, once for the frame: they are drawn again for each lit row they are in
    const fliers = FOLLOWERS.map(({ x: mx, y: my, large, phase }) => {
        const t = modeTime + phase;
        return {
            piece: large ? FLIER : SMALL_FLIER,
            frame: FLAP[math.flr(t * (large ? 9 : 13)) % FLAP.length],
            x: math.flr(mx + Math.sin(t * 0.9) * 9),
            y: math.flr(my + Math.sin(t * 1.7) * 7),
        };
    });
    const [sx, sy, w, h] = RUN;
    const run: Piece = [sx + (step % 2) * w, sy + math.flr(step / 2) * h, w, h];
    drawLit([light], 0, 0, SCREEN_W, SCREEN_H, (top, rows) => {
        const inRows = (from: number, high: number): boolean =>
            from < top + rows && from + high > top;
        for (const f of fliers) {
            if (inRows(f.y, f.piece[3])) drawFrame(f.piece, f.frame, f.x, f.y, false);
        }
        if (inRows(y - 6 + bob, POLE_H)) drawPole(x + 90, y - 6 + bob);
        if (inRows(y, h)) drawPiece(run, x, y);
    });
    setLevel(0);
    drawPiece(LANTERN, x + 123 + sway, y + 1 + bob);

    drawPiece(NAME_LAMP, 55, 6);
    drawPiece(NAME_LIGHTER, 195, 6);
    drawTitleWords();
}

// The lamplighter's pole, with a hook for the lantern
function drawPole(x: number, y: number): void {
    const wood = [COL_BRASS_DARK, COL_BRASS, COL_GOLD];
    for (let i = 0; i < 3; i++) gfx.line(x + 1 + i, y + 109, x + 37 + i, y + 6, wood[i]);
    gfx.rectfill(x + 36, y + 5, x + 40, y + 7, COL_IRON);
    gfx.line(x + 38, y + 4, x + 45, y + 2, COL_STEEL);
    gfx.line(x + 45, y + 2, x + 45, y + 7, COL_STEEL);
}

// The glow round the lantern, in rings from faint to warm
function drawHalo(x: number, y: number, flicker: number): void {
    for (let i = 0; i < COL_HALO.length; i++) {
        gfx.circfill(x, y, HALO_R[i] + flicker * 0.6, COL_HALO[i]);
    }
}

// Sparks from the lantern, left behind as he runs
function drawSparks(x: number, y: number): void {
    for (let i = 0; i < 7; i++) {
        const age = (modeTime * 0.7 + i / 7) % 1;
        const up = Math.sin(age * 5 + i * 2.4) * 7 - age * 22 + (i % 3) * 7;
        const size = age < 0.4 ? 1 : 0;
        const col = age < 0.25 ? COL_FLAME : age < 0.6 ? COL_YELLOW : COL_ORANGE;
        const left = math.flr(x - age * 110);
        gfx.rectfill(left, math.flr(y + up), left + size, math.flr(y + up) + size, col);
    }
}

function drawPiece(piece: Piece, x: number, y: number): void {
    drawFrame(piece, 0, x, y, false);
}

/** Draw one of a row of pieces, side by side on the sheet and of the same size. */
function drawFrame(piece: Piece, frame: number, x: number, y: number, flip: boolean): void {
    const [sx, sy, w, h] = piece;
    gfx.sspr(sx + frame * w, sy, w, h, x, y, w, h, flip);
}

function drawTitleWords(): void {
    if (best > 0) printCentred(`Best ${formatTime(best)}`, 50, COL_ORANGE, 1);

    // One thing to know at a time. A phone's first tap starts the game, so both ways to play
    // are among them
    printCentred(TIPS[math.flr(modeTime / 4) % TIPS.length], 242, COL_GOLD, 1);
    if (math.flr(modeTime * 2) % 2 === 0) {
        printCentred('Press Z or tap to start', 255, COL_WHITE, 1);
    }
}

function printCentred(text: string, y: number, colour: number, scale: number): void {
    const x = math.flr(SCREEN_W / 2 - (gfx.textWidth(text) * scale) / 2);
    gfx.print(text, x + 1, y + 1, COL_INK, scale);
    gfx.print(text, x, y, colour, scale);
}

function formatTime(seconds: number): string {
    const whole = math.flr(seconds);
    const m = math.flr(whole / 60);
    const s = whole % 60;
    const tenths = math.flr((seconds - whole) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}
