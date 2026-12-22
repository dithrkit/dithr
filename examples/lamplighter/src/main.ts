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

import { drawDarkness, Light } from './darkness';
import { createStick, drawStick, releaseStick, stickHeld, updateStick } from './touchstick';

// =====================================================================
// Constants
// =====================================================================

const TILE = 8;
// The screen's size, as in cart.json
const SCREEN_W = 320;
const SCREEN_H = 180;
const HUD_H = 11;

// Sprites on the sheet
const S_LAMP_LIT = 7;
const S_PLAYER_DOWN = 16;
const S_PLAYER_UP = 18;
const S_PLAYER_SIDE = 20;
const S_MOTH = 24;
const S_OIL_ICON = 26;

// Map cells hold a sprite's number plus one (0 is an empty cell)
const T_FLOOR = 3 + 1;
const T_LAMP = 6 + 1;
const T_LAMP_LIT = S_LAMP_LIT + 1;
const T_OIL = 8 + 1;
const T_DOOR = 9 + 1;
const T_DOOR_OPEN = 10 + 1;
const FLAG_SOLID = 0;

// Colours (palette indices)
const COL_BLACK = 0;
const COL_DARK_BLUE = 1;
const COL_GREY = 5;
const COL_LIGHT_GREY = 6;
const COL_WHITE = 7;
const COL_ORANGE = 9;
const COL_YELLOW = 10;
const COL_LAVENDER = 13;

// Tuning
const PLAYER_SPEED = 52; // px per second
const OIL_MAX = 100;
const OIL_BURN = 2.0; // per second
const OIL_JAR = 32;
const OIL_LAMP_COST = 6;
const OIL_MOTH_BITE = 12;
const LOW_OIL = 25;
const PLAYER_LIGHT_MIN = 18;
const PLAYER_LIGHT_PER_OIL = 0.42;
const LAMP_LIGHT = 54;
const LAMP_REACH = 12; // how close to a lamp's centre lights it
const MOTH_SPEED = 27;
const MOTH_FLEE_SPEED = 48;
const MOTH_SENSE = 1.9; // senses a light this many radii away
const MOTH_COOLDOWN = 2.2;
const BEST_KEY = 'best';
// The pause button, drawn at the right of the status strip on a touch screen. A
// finger anywhere in the strip's right part presses it, the bars beside the game
// included: a strip 11 pixels high is a small mark for a finger
const PAUSE_BUTTON_X = 276;
const PAUSE_TAP_LEFT = SCREEN_W - 64;
const PAUSE_TAP_BOTTOM = 24;

// =====================================================================
// State
// =====================================================================

type Mode = 'title' | 'play' | 'won' | 'lost';

interface Lamp {
    cx: number;
    cy: number;
    lit: boolean;
}

interface Moth {
    x: number;
    y: number;
    homeX: number;
    homeY: number;
    angle: number;
    cooldown: number;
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
let originalTiles: number[] = [];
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
    originalTiles = [];
    for (let cy = 0; cy < mapH; cy++) {
        for (let cx = 0; cx < mapW; cx++) {
            originalTiles.push(map.get(cx, cy));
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
            const tile = originalTiles[cy * mapW + cx];
            map.set(cx, cy, tile);
            if (tile === T_LAMP) lamps.push({ cx, cy, lit: false });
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

// The player's feet: a 6x5 box at the bottom of the sprite
function blocked(x: number, y: number): boolean {
    const left = x + 1;
    const right = x + 6;
    const top = y + 3;
    const bottom = y + 7;
    return (
        solidAt(left, top) || solidAt(right, top) || solidAt(left, bottom) || solidAt(right, bottom)
    );
}

function solidAt(px: number, py: number): boolean {
    const cx = math.flr(px / TILE);
    const cy = math.flr(py / TILE);
    if (cx < 0 || cy < 0 || cx >= mapW || cy >= mapH) return true;
    return map.flag(cx, cy, FLAG_SOLID);
}

function touchTiles(): void {
    const px = player.x + 4;
    const py = player.y + 5;

    // Oil jars
    const cx = math.flr(px / TILE);
    const cy = math.flr(py / TILE);
    if (map.get(cx, cy) === T_OIL) {
        map.set(cx, cy, T_FLOOR);
        oil = Math.min(OIL_MAX, oil + OIL_JAR);
        sfx.play('oil');
    }

    // Lamps within reach
    for (const lamp of lamps) {
        if (lamp.lit) continue;
        const lx = lamp.cx * TILE + 4;
        const ly = lamp.cy * TILE + 4;
        if (math.dist(px, py, lx, ly) > LAMP_REACH) continue;
        if (oil <= OIL_LAMP_COST) {
            showHint('Not enough oil to share');
            continue;
        }
        lamp.lit = true;
        oil -= OIL_LAMP_COST;
        litCount++;
        map.set(lamp.cx, lamp.cy, T_LAMP_LIT);
        if (litCount === lamps.length) {
            map.set(doorCx, doorCy, T_DOOR_OPEN);
            sfx.play('door');
            showHint('The door is open!');
        } else {
            sfx.play('lamp');
        }
    }

    // The open door
    if (litCount === lamps.length && math.dist(px, py, doorCx * TILE + 4, doorCy * TILE + 4) < 8) {
        win();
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
    const px = player.x + 4;
    const py = player.y + 4;
    const warm = lamps.some(
        (l) => l.lit && math.dist(px, py, l.cx * TILE + 4, l.cy * TILE + 4) < LAMP_LIGHT * 0.6,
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
    const px = player.x + 4;
    const py = player.y + 4;
    const playerR = playerLight();

    for (const moth of moths) {
        moth.angle += dt * 3;
        const wobbleX = Math.cos(moth.angle * 1.7) * 10;
        const wobbleY = Math.sin(moth.angle * 2.3) * 10;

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
            const lx = lamp.cx * TILE + 4;
            const ly = lamp.cy * TILE + 4;
            const d = math.dist(moth.x, moth.y, lx, ly);
            if (d < LAMP_LIGHT * MOTH_SENSE && (!chasing || d < nearest)) {
                // Circle the lamp
                tx = lx + Math.cos(moth.angle) * 12;
                ty = ly + Math.sin(moth.angle) * 9;
                nearest = d;
                chasing = false;
            }
        }
        moveToward(moth, tx, ty, MOTH_SPEED, dt);

        if (math.dist(moth.x, moth.y, px, py) < 6) {
            oil -= OIL_MOTH_BITE;
            moth.cooldown = MOTH_COOLDOWN;
            shake = 0.25;
            sfx.play('hurt');
        }
    }
}

function moveToward(moth: Moth, tx: number, ty: number, speed: number, dt: number): void {
    const d = math.dist(moth.x, moth.y, tx, ty);
    if (d < 0.5) return;
    const step = Math.min(d, speed * dt);
    moth.x += ((tx - moth.x) / d) * step;
    moth.y += ((ty - moth.y) / d) * step;
}

function centreCamera(snap: boolean): void {
    // Follow the player, but keep the cavern's edges at the view's
    const worldW = mapW * TILE;
    const worldH = mapH * TILE;
    const tx = math.clamp(player.x + 4 - SCREEN_W / 2, 0, worldW - SCREEN_W);
    const ty = math.clamp(player.y + 4 - (SCREEN_H + HUD_H) / 2, -HUD_H, worldH - SCREEN_H);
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
    gfx.cls(COL_BLACK);
    if (mode === 'title') {
        drawTitle();
        return;
    }

    drawWorld();
    if (paused) dimCavern();
    drawHud();
    drawStick(stick, SCREEN_W, SCREEN_H, COL_GREY, COL_LIGHT_GREY);
    if (paused) drawPaused();
    if (mode === 'won') drawEnd('The cavern is lit', COL_YELLOW);
    if (mode === 'lost') drawEnd('Your lantern went out', COL_LIGHT_GREY);
}

function drawWorld(): void {
    let ox = math.flr(camX);
    let oy = math.flr(camY);
    if (shake > 0) {
        ox += math.rndInt(3) - 1;
        oy += math.rndInt(3) - 1;
    }
    gfx.camera(ox, oy);

    map.draw(0, 0, 0, 0);

    for (const moth of moths) {
        const frame = math.flr(moth.angle * 2) % 2;
        gfx.spr(S_MOTH + frame, math.flr(moth.x), math.flr(moth.y));
    }
    drawPlayer();

    // Darkness, then the moths' eyes, which show in it
    const lights: Light[] = [];
    const flicker = Math.sin(runTime * 13) * 0.8 + Math.sin(runTime * 7.3) * 0.6;
    lights.push({ x: player.x + 4, y: player.y + 4, r: playerLight() + flicker });
    for (const lamp of lamps) {
        if (lamp.lit) {
            lights.push({ x: lamp.cx * TILE + 4, y: lamp.cy * TILE + 3, r: LAMP_LIGHT + flicker });
        }
    }
    drawDarkness(lights, ox, oy, SCREEN_W, SCREEN_H);

    for (const moth of moths) {
        gfx.pset(math.flr(moth.x) + 3, math.flr(moth.y) + 3, COL_LAVENDER);
        gfx.pset(math.flr(moth.x) + 4, math.flr(moth.y) + 3, COL_LAVENDER);
    }
    gfx.camera(0, 0);
}

function drawPlayer(): void {
    const frame = player.moving ? math.flr(player.walk * 8) % 2 : 0;
    const x = math.flr(player.x);
    const y = math.flr(player.y);
    if (player.dir === 'up') gfx.spr(S_PLAYER_UP + frame, x, y);
    else if (player.dir === 'down') gfx.spr(S_PLAYER_DOWN + frame, x, y);
    else gfx.spr(S_PLAYER_SIDE + frame, x, y, 1, 1, player.dir === 'left');
}

function drawHud(): void {
    gfx.rectfill(0, 0, SCREEN_W - 1, HUD_H - 1, COL_BLACK);
    gfx.line(0, HUD_H - 1, SCREEN_W - 1, HUD_H - 1, COL_GREY);

    // Oil
    gfx.spr(S_OIL_ICON, 3, 1);
    gfx.rect(12, 3, 63, 7, COL_GREY);
    const fill = math.flr((oil / OIL_MAX) * 50);
    const low = oil < LOW_OIL && math.flr(runTime * 4) % 2 === 0;
    if (fill > 0) gfx.rectfill(13, 4, 12 + fill, 6, low ? COL_WHITE : COL_ORANGE);

    // Lamps
    gfx.spr(S_LAMP_LIT, 76, 1);
    gfx.print(`${litCount}/${lamps.length}`, 86, 3, COL_YELLOW);

    // Time
    const time = formatTime(runTime);
    gfx.print(time, SCREEN_W - 4 - gfx.textWidth(time), 3, COL_LIGHT_GREY);

    // The pause button: two bars, for a touch screen, where there is no P key
    if (touchInput && mode === 'play' && !paused) {
        gfx.rectfill(PAUSE_BUTTON_X, 2, PAUSE_BUTTON_X + 1, 8, COL_LIGHT_GREY);
        gfx.rectfill(PAUSE_BUTTON_X + 4, 2, PAUSE_BUTTON_X + 5, 8, COL_LIGHT_GREY);
    }

    if (hintTime > 0 && hint !== '') {
        const w = gfx.textWidth(hint);
        gfx.rectfill(SCREEN_W / 2 - w / 2 - 3, 15, SCREEN_W / 2 + w / 2 + 2, 24, COL_DARK_BLUE);
        gfx.print(hint, SCREEN_W / 2 - w / 2, 17, COL_WHITE);
    }
}

// Paused, the cavern is dimmed under the status strip and the hint, which stay sharp
function dimCavern(): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, HUD_H, SCREEN_W - 1, SCREEN_H - 1, COL_BLACK);
    gfx.fillp(0);
}

// The box that says how to go on
function drawPaused(): void {
    const boxW = 140;
    const left = (SCREEN_W - boxW) / 2;
    const top = 74;
    gfx.rectfill(left, top, left + boxW - 1, top + 32, COL_BLACK);
    gfx.rect(left, top, left + boxW - 1, top + 32, COL_ORANGE);
    printCentred('PAUSED', top + 8, COL_ORANGE, 1);
    printCentred(touchInput ? 'Tap to go on' : 'Press P to go on', top + 20, COL_GREY, 1);
}

function drawEnd(title: string, colour: number): void {
    const boxW = 200;
    const left = (SCREEN_W - boxW) / 2;
    const top = 62;
    gfx.rectfill(left, top, left + boxW - 1, top + 52, COL_BLACK);
    gfx.rect(left, top, left + boxW - 1, top + 52, colour);
    printCentred(title, top + 8, colour, 1);
    if (mode === 'won') {
        printCentred(`Time ${formatTime(runTime)}`, top + 22, COL_WHITE, 1);
        printCentred(
            newBest ? 'A new best time!' : `Best ${formatTime(best)}`,
            top + 32,
            COL_LIGHT_GREY,
            1,
        );
    } else {
        printCentred(`${litCount} of ${lamps.length} lamps lit`, top + 22, COL_WHITE, 1);
    }
    const prompt = touchInput ? 'Tap to continue' : 'Press Z to continue';
    if (modeTime > 1) printCentred(prompt, top + 43, COL_GREY, 1);
}

function drawTitle(): void {
    // A lantern's glow behind the title
    const r = 46 + Math.sin(modeTime * 5) * 1.5;
    gfx.fillp(0x5a5a);
    gfx.circfill(SCREEN_W / 2, 64, r + 14, COL_DARK_BLUE);
    gfx.fillp(0);
    gfx.circfill(SCREEN_W / 2, 64, r, COL_DARK_BLUE);

    printCentred('LAMPLIGHTER', 50, COL_YELLOW, 2);
    printCentred('Light every lamp before your oil runs out', 74, COL_WHITE, 1);

    // A phone's first tap starts the game, so the title names both ways to play
    printCentred('Arrows, WASD or drag to walk, P to pause', 116, COL_LIGHT_GREY, 1);
    printCentred('Moths follow the brightest light', 126, COL_LIGHT_GREY, 1);
    if (best > 0) printCentred(`Best ${formatTime(best)}`, 140, COL_ORANGE, 1);
    if (math.flr(modeTime * 2) % 2 === 0)
        printCentred('Press Z or tap to start', 158, COL_WHITE, 1);
}

function printCentred(text: string, y: number, colour: number, scale: number): void {
    const w = gfx.textWidth(text) * scale;
    gfx.print(text, math.flr(SCREEN_W / 2 - w / 2), y, colour, scale);
}

function formatTime(seconds: number): string {
    const whole = math.flr(seconds);
    const m = math.flr(whole / 60);
    const s = whole % 60;
    const tenths = math.flr((seconds - whole) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}
