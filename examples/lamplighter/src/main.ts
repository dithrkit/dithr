// Lamplighter
//
// Light every lamp in the cavern before your lantern's oil runs out, then
// leave by the gate. Oil burns away as you walk, faster than you would like;
// jars refill it, and standing in a lit lamp's glow stops the burn. Moths
// fly to the nearest light. If that is you, they drink your oil. There are
// four caverns, dug anew for every game, and then the lair of the Moth Queen.
//
// The files:
//   - main.ts: the game: its modes, the lamplighter, the moths, the screens
//   - cavern.ts: digs a cavern, and chooses its tiles
//   - queen.ts: the Moth Queen
//   - darkness.ts, colours.ts: light, and the colours of the ground
//   - screen.ts: the screen's size, which follows the window or the phone, and texts on it
//   - touchstick.ts: dragging anywhere on a touch screen walks
//   - lang.ts, text/: the texts, in five languages, and which one the game is in
//
// What the game shows and plays is in the editor's files beside cart.json:
//   - sprites.hex, flags.hex: the sprite sheet, and flag 0 marking solid tiles
//   - map.json: the lair, with where she and the lamplighter begin as objects
//   - sfx.json, music.json: the sound effects and the tunes
//   - fonts/: dithr's own letters, with the accents that those languages need
//
// The game pauses itself: P or a pad's START (the `pause` action in cart.json),
// a tap on the pause button at the top right, or the window losing focus. The
// engine has no pause of its own, so this is all there is to it.

import { Cavern, Cell, dig, Digging, Plan, solidRock } from './cavern';
import { Tint, tintGround } from './colours';
import {
    drawLit,
    initShades,
    LEVEL_BRIGHT,
    LEVEL_DARK,
    levelAt,
    Light,
    lightCavern,
    setGlitter,
    setLevel,
    View,
} from './darkness';
import { startLang, stepLang, text } from './lang';
import {
    createQueen,
    drawQueen,
    drawQueenShadow,
    Queen,
    QUEEN_LIFE,
    QueenEvents,
    QueenLamp,
    updateQueen,
} from './queen';
import {
    LINE,
    print,
    printCentred,
    printLines,
    screen,
    updateScreen,
    widest,
    wrap,
} from './screen';
import { createStick, drawStick, releaseStick, stickHeld, updateStick } from './touchstick';

// =====================================================================
// Constants
// =====================================================================

const TILE = 16;
const HALF = TILE / 2;

// Sprites on the sheet, which is 32 of them wide
const SHEET_COLS = 32;
const S_JAR = 11;
const S_FLASK = 12;
const S_LAMP_ICON_LIT = 13;
const S_LAMP_ICON = 14;
const S_JAR_RIM = 15;
const S_LAMP_TOP = 32; // the lamp, two cells high; after it, three frames of it lit
const S_LAMP_FOOT = 64;
const S_LAMP_FOOT_LIT = 65;
const S_DOOR = 38; // three sprites wide and two high, as the open one is
const S_DOOR_OPEN = 41;
// The four steps of a walk, each 2 by 2 sprites
const S_PLAYER_DOWN = 96;
const S_PLAYER_SIDE = 104;
const S_PLAYER_UP = 160;
const S_EYE = 228;
const S_EYE_SHUT = 229;

// Larger pieces: x, y, width and height on the sheet
type Piece = readonly [number, number, number, number];
const NAME_LAMP: Piece = [256, 480, 146, 40];
const NAME_LIGHTER: Piece = [256, 520, 230, 40];
const LANTERN: Piece = [488, 520, 24, 34];
// The steps of the lamplighter's run on the title, and how far each is above or below the middle
const RUN: readonly Piece[] = [
    [256, 112, 128, 148],
    [384, 112, 128, 148],
    [256, 260, 128, 148],
    [384, 260, 128, 148],
    [0, 416, 128, 148],
    [128, 416, 128, 148],
];
const RUN_BOB = [-1, 2, -1, -1, 2, -1];
const POLE_H = 112;
// A moth from the side, large and small: its wings up, level and down
const FLIER: Piece = [256, 416, 80, 64];
const SMALL_FLIER: Piece = [128, 80, 40, 32];
const FLAP = [0, 1, 2, 1];

// Where all is on the title, in a block in the middle of the screen: one for a wide screen, and one
// for a phone held upright. Those that follow him have a place, whether they are large, and when in
// its flight each begins
const TITLE_WIDE = {
    w: 480,
    h: 270,
    lamp: { x: 55, y: 6 },
    lighter: { x: 195, y: 6 },
    best: 50,
    runner: { x: 256, y: 95 },
    followers: [
        { x: 146, y: 68, large: true, phase: 0 },
        { x: 82, y: 150, large: true, phase: 2.2 },
        { x: 74, y: 92, large: false, phase: 4.1 },
        { x: 194, y: 200, large: false, phase: 1.2 },
    ],
    tips: 242,
    start: 255,
    language: { x: 430, y: 255 }, // the middle of its name
};
const TITLE_NARROW: typeof TITLE_WIDE = {
    w: 270,
    h: 480,
    lamp: { x: 62, y: 14 },
    lighter: { x: 20, y: 54 },
    best: 104,
    runner: { x: 100, y: 214 },
    followers: [
        { x: 34, y: 142, large: true, phase: 0 },
        { x: 6, y: 236, large: true, phase: 2.2 },
        { x: 112, y: 176, large: false, phase: 4.1 },
        { x: 52, y: 336, large: false, phase: 1.2 },
    ],
    tips: 394,
    start: 428,
    language: { x: 135, y: 460 },
};

// The caverns, one after the other. The last is the queen's lair, which is not dug but drawn, in
// map.json
interface Stage {
    name: keyof typeof text.stages;
    tint: Tint;
    plan: Plan | null;
}
const STAGES: readonly Stage[] = [
    {
        name: 'workings',
        tint: [1, 1, 1],
        plan: { w: 40, h: 24, lamps: 4, jars: 3, moths: 2, pools: 1, growth: 1 },
    },
    {
        name: 'moss',
        tint: [0.7, 0.92, 0.76],
        plan: { w: 48, h: 28, lamps: 5, jars: 4, moths: 3, pools: 2, growth: 2.4 },
    },
    {
        name: 'drowned',
        tint: [0.66, 0.9, 1.2],
        plan: { w: 56, h: 32, lamps: 6, jars: 5, moths: 4, pools: 9, growth: 1.2 },
    },
    {
        name: 'ember',
        tint: [1.04, 0.72, 0.72],
        plan: { w: 64, h: 36, lamps: 8, jars: 7, moths: 7, pools: 0, growth: 0.2 },
    },
    { name: 'lair', tint: [0.86, 0.76, 1.22], plan: null },
];
const LAIR = 'lair';
const DUG = 'cavern';
// Rock without end, for a screen that shows past the edges of a cavern: as large as one can be
const ROCK = 'rock';
const ROCK_COLS = 66;
const ROCK_ROWS = 62;

// The map's layers
const L_GROUND = 0; // the floor, the rock and the water
const L_THINGS = 1; // lamps, the gate and small things on the floor
const DRAWN_LAYERS = 2; // the lair has one more, with the lamps' heads: they show only in the editor

// Map cells hold a sprite's number plus one (0 is an empty cell)
const T_LAMP = S_LAMP_FOOT + 1;
const T_JAR = S_JAR + 1;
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
const COL_DUST = 51;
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
const CORNER = 6; // how far into a corner he still slips past it
const LAMP_BEHIND = 8; // how far a lamp keeps one who stands behind it, so that it hides only his boots
const GLOW_TIME = 0.7; // how long a lamp's light takes to spread
const LAMP_REACH = 24; // how close to a lamp's centre lights it
const MOTH_SPEED = 54;
const MOTH_FLEE_SPEED = 96;
const MOTH_SENSE = 1.9; // senses a light this many radii away
const MOTH_COOLDOWN = 2.2;
const QUEEN_BITE = 18;
const HURT_TIME = 0.35; // how long he is thrown back for
const CARD_TIME = 2.2;
const DIGS_A_FRAME = 2; // steps of digging. A cavern takes about 20 of them, and rarely more than 60
const BEST_KEY = 'best run';
// The pause button is in the status strip's right part on a touch screen. A finger near it presses it
// too, as the strip is a small mark for one
const PAUSE_TAP = { w: 96, below: 16 };
// The language on the title screen. A finger's place is larger there too
const LANG_ARROW = 38; // how far the arrows' tips are from the middle of its name
const LANG_TAP = { w: 70, above: 27 };
// How much of the way to the queen the camera looks, where the screen does not show all of the lair
const QUEEN_LEAN = 0.4;

// =====================================================================
// State
// =====================================================================

type Mode = 'title' | 'card' | 'play' | 'won' | 'lost';

interface Lamp {
    cx: number;
    cy: number;
    lit: boolean;
    glow: number; // how far its light has spread, from 0 to 1
}

interface Jar {
    x: number; // the middle of its foot
    y: number;
    fall: number; // how high over the floor it still is
}

// Dust, sparks and drops
interface Speck {
    x: number;
    y: number;
    vx: number;
    vy: number;
    left: number; // seconds
    col: number;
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
    pushX: number; // thrown back, in pixels a second
    pushY: number;
    hurt: number; // seconds he is thrown back for yet
}

let mode: Mode = 'title';
let modeTime = 0;
let stage = 0;
let digging: Digging | null = null; // the cavern to come, while the card before it shows
let mapName = DUG;
let mapW = 0;
let mapH = 0;
let doorCx = 0;
let doorCy = 0;
let lamps: Lamp[] = [];
let jars: Jar[] = [];
let moths: Moth[] = [];
let specks: Speck[] = [];
let queen: Queen | null = null;
let player: Player = createPlayer(0, 0);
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
let lairThings: number[] = [];
// Paused, play stands still: nothing moves, the oil does not burn and the clock stops
let paused = false;

// A finger anywhere takes the stick
const stick = createStick(-Infinity, -Infinity, Infinity, Infinity);
// Whether the last input was a touch, to word the end screen's prompt for it
let touchInput = false;

// =====================================================================
// Setup
// =====================================================================

export function _init(): void {
    initShades();
    // Keep the lair as it is drawn, to put back whenever one comes there
    map.load(LAIR);
    lairThings = [];
    for (let cy = 0; cy < map.height(); cy++) {
        for (let cx = 0; cx < map.width(); cx++) {
            lairThings.push(map.get(cx, cy, L_THINGS) ?? 0);
        }
    }
    // The map that caverns are dug in
    map.create(1, 1, DUG);
    map.addLayer('Things');
    map.create(ROCK_COLS, ROCK_ROWS, ROCK);
    for (let cy = 0; cy < ROCK_ROWS; cy++) {
        for (let cx = 0; cx < ROCK_COLS; cx++) map.set(cx, cy, solidRock(cx), L_GROUND);
    }

    startLang();
    const saved = cart.load(BEST_KEY);
    best = saved ? Number(saved) || 0 : 0;

    // Going to another window or tab pauses a game in play
    evt.on('sys:focus_lost', () => {
        if (mode === 'play') pause();
    });
}

function createPlayer(x: number, y: number): Player {
    return { x, y, dir: 'down', walk: 0, moving: false, pushX: 0, pushY: 0, hurt: 0 };
}

/** Come into a cavern: the next, or the same again, dug anew. */
function enterStage(next: number): void {
    stage = next;
    lamps = [];
    jars = [];
    moths = [];
    specks = [];
    queen = null;
    oil = OIL_MAX;
    litCount = 0;
    shake = 0;
    lowOilTimer = 0;
    hint = '';

    const { plan, tint } = STAGES[stage];
    tintGround(tint);
    if (plan) digging = dig(plan, () => math.rnd());
    else openLair();
    setMode('card');
}

/** Dig a little more of the cavern to come, and open it when it is done. */
function digOn(cavern: Digging): void {
    for (let i = 0; i < DIGS_A_FRAME; i++) {
        const step = cavern.next();
        if (!step.done) continue;
        digging = null;
        openCavern(step.value);
        return;
    }
}

function useMap(name: string): void {
    mapName = name;
    map.load(name);
}

/** Put a cavern in the map. */
function openCavern(cavern: Cavern): void {
    useMap(DUG);
    map.resize(cavern.w, cavern.h);
    mapW = cavern.w;
    mapH = cavern.h;
    for (let cy = 0; cy < mapH; cy++) {
        for (let cx = 0; cx < mapW; cx++) {
            map.set(cx, cy, cavern.ground[cy * mapW + cx], L_GROUND);
            map.set(cx, cy, cavern.things[cy * mapW + cx], L_THINGS);
        }
    }
    for (const { cx, cy } of cavern.lamps) addLamp(cx, cy);
    for (const { cx, cy } of cavern.jars) addJar(cx, cy);
    for (const { cx, cy } of cavern.moths) addMoth(cx * TILE, cy * TILE);
    doorCx = cavern.gate.cx;
    doorCy = cavern.gate.cy;
    setDoor(S_DOOR);
    placePlayer(cavern.start);
    centreCamera(true);
}

/** Read the lair from the map that is drawn in the editor. */
function openLair(): void {
    useMap(LAIR);
    mapW = map.width();
    mapH = map.height();
    for (let cy = 0; cy < mapH; cy++) {
        for (let cx = 0; cx < mapW; cx++) {
            const tile = lairThings[cy * mapW + cx];
            map.set(cx, cy, tile === T_JAR ? 0 : tile, L_THINGS);
            if (tile === T_LAMP) addLamp(cx, cy);
            if (tile === T_JAR) addJar(cx, cy);
            if (tile === T_DOOR) {
                doorCx = cx;
                doorCy = cy;
            }
        }
    }
    const start = map.object('start');
    placePlayer({ cx: (start?.x ?? 0) / TILE, cy: (start?.y ?? 0) / TILE });
    const at = map.object('queen');
    queen = createQueen((at?.x ?? 0) + HALF, (at?.y ?? 0) + HALF);
    centreCamera(true);
}

function placePlayer(cell: Cell): void {
    player = createPlayer(cell.cx * TILE, cell.cy * TILE);
}

function addLamp(cx: number, cy: number): void {
    lamps.push({ cx, cy, lit: false, glow: 0 });
    map.set(cx, cy, S_LAMP_FOOT + 1, L_THINGS);
}

function addJar(cx: number, cy: number): void {
    jars.push({ x: cx * TILE + HALF, y: cy * TILE + TILE, fall: 0 });
}

function addMoth(x: number, y: number): void {
    const angle = math.rnd(math.TAU);
    moths.push({ x, y, homeX: x, homeY: y, angle, cooldown: 0, left: false });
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
    if (updateScreen() && mode !== 'title') centreCamera(true);
    noteInputKind();

    switch (mode) {
        case 'title':
            if (input.btnp('left')) stepLang(-1);
            else if (input.btnp('right') || pressedIn(inLanguage)) stepLang(1);
            else if (startPressed()) {
                runTime = 0;
                newBest = false;
                sfx.play('start');
                enterStage(0);
            }
            break;
        case 'card':
            if (digging) digOn(digging);
            else if (modeTime > CARD_TIME || (modeTime > 0.5 && startPressed())) {
                setMode('play');
                if (queen) mus.stop();
                else if (stage === 0 || !mus.playing()) mus.play('caverns');
            }
            break;
        case 'play':
            if (paused) {
                // P or START again, a tap anywhere or a click goes on
                if (input.btnp('pause') || anyTouchPressed() || mouse.btnp(0)) {
                    paused = false;
                }
            } else if (input.btnp('pause') || pressedIn(inPauseButton)) {
                pause();
            } else {
                updatePlay(dt);
            }
            break;
        case 'won':
            if (modeTime > 1 && startPressed()) {
                tintGround(STAGES[0].tint);
                setMode('title');
            }
            break;
        case 'lost':
            // The same cavern again, dug anew
            if (modeTime > 1 && startPressed()) enterStage(stage);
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

/** Whether a finger or a click went down in a place this frame. */
function pressedIn(inPlace: (x: number, y: number) => boolean): boolean {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i) && inPlace(touch.x(i), touch.y(i))) return true;
    }
    return mouse.btnp(0) && inPlace(mouse.x(), mouse.y());
}

function inPauseButton(x: number, y: number): boolean {
    return touchInput && x >= screen.w - PAUSE_TAP.w && y < screen.hud + PAUSE_TAP.below;
}

function inLanguage(x: number, y: number): boolean {
    const { language } = titleLayout();
    return Math.abs(x - language.x) < LANG_TAP.w && y >= language.y - LANG_TAP.above;
}

function updatePlay(dt: number): void {
    runTime += dt;
    if (shake > 0) shake -= dt;
    if (hintTime > 0) hintTime -= dt;
    for (const lamp of lamps) {
        if (lamp.lit) lamp.glow = Math.min(1, lamp.glow + dt / GLOW_TIME);
        else if (lamp.glow < 0) lamp.glow = Math.min(0, lamp.glow + dt);
    }

    updateStick(stick);
    movePlayer(dt);
    takeJars(dt);
    lightLamps();
    updateMoths(dt);
    updateLair(dt);
    updateSpecks(dt);
    burnOil(dt);
    centreCamera(false);

    if (oil <= 0) {
        oil = 0;
        mus.stop();
        sfx.play('lose');
        setMode('lost');
    } else if (doorOpen() && math.dist(player.x + HALF, player.y + 10, doorX(), doorY()) < 20) {
        leave();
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

    let stepX = dx * PLAYER_SPEED * dt;
    let stepY = dy * PLAYER_SPEED * dt;
    if (player.hurt > 0) {
        player.hurt -= dt;
        stepX = player.pushX * dt;
        stepY = player.pushY * dt;
    }
    const slide = PLAYER_SPEED * dt * 0.7;
    if (!blocked(player.x + stepX, player.y)) player.x += stepX;
    else if (dy === 0)
        player.y += slide * wayRound((off) => blocked(player.x + stepX, player.y + off));
    if (!blocked(player.x, player.y + stepY)) player.y += stepY;
    else if (dx === 0)
        player.x += slide * wayRound((off) => blocked(player.x + off, player.y + stepY));
}

/** Which way to slip past a corner that is only just in the way: -1, 1, or 0 when it is not one. */
function wayRound(shut: (off: number) => boolean): number {
    for (let off = 1; off <= CORNER; off++) {
        if (!shut(-off)) return -1;
        if (!shut(off)) return 1;
    }
    return 0;
}

/** Throw the lamplighter away from a place. */
function throwBack(x: number, y: number, speed: number): void {
    const px = player.x + HALF;
    const py = player.y + HALF;
    const d = Math.max(1, math.dist(x, y, px, py));
    player.pushX = ((px - x) / d) * speed;
    player.pushY = ((py - y) / d) * speed;
    player.hurt = HURT_TIME;
}

// The player's feet: a 12x10 box at the bottom of the sprite
function blocked(x: number, y: number): boolean {
    return (
        map.hits(x + 2, y + 6, 12, 10, FLAG_SOLID, L_GROUND) ||
        map.hits(x + 2, y + 6, 12, 10, FLAG_SOLID, L_THINGS) ||
        behindLamp(x + 2, y + 6, 12, 10)
    );
}

/** Whether a box is too close behind a lamp, where the lamp would hide it. */
function behindLamp(x: number, y: number, w: number, h: number): boolean {
    return lamps.some(
        (l) =>
            x < l.cx * TILE + TILE - 1 &&
            x + w > l.cx * TILE + 1 &&
            y < l.cy * TILE &&
            y + h > l.cy * TILE - LAMP_BEHIND,
    );
}

function takeJars(dt: number): void {
    const px = player.x + HALF;
    const py = player.y + 12;
    jars = jars.filter((jar) => {
        jar.fall = Math.max(0, jar.fall - dt * 90);
        if (jar.fall > 4 || math.dist(px, py, jar.x, jar.y - 6) > 14) return true;
        oil = Math.min(OIL_MAX, oil + OIL_JAR);
        sfx.play('oil');
        burst(jar.x, jar.y - 8, 10, 50, [COL_YELLOW, COL_FLAME]);
        return false;
    });
}

function lightLamps(): void {
    const px = player.x + HALF;
    const py = player.y + 10;
    for (const lamp of lamps) {
        if (lamp.lit || litCount === lamps.length) continue;
        const lx = lamp.cx * TILE + HALF;
        const ly = lamp.cy * TILE + HALF;
        if (math.dist(px, py, lx, ly) > LAMP_REACH) continue;
        // One that the queen put out smokes for a while
        if (lamp.glow < 0) continue;
        if (oil <= OIL_LAMP_COST) {
            showHint(text.noOilToShare);
            continue;
        }
        oil -= OIL_LAMP_COST;
        setLamp(lamp, true);
        burst(lx, ly - TILE, 8, 40, [COL_ORANGE, COL_YELLOW]);
        if (!queen && litCount === lamps.length) {
            setDoor(S_DOOR_OPEN);
            // The caverns' gates take turns
            sfx.play(stage % 2 === 0 ? 'gate latch' : 'gate horn');
            showHint(text.gateOpen);
        } else {
            sfx.play('lamp');
        }
    }
}

function setLamp(lamp: Lamp, lit: boolean): void {
    lamp.lit = lit;
    lamp.glow = 0;
    litCount += lit ? 1 : -1;
    map.set(lamp.cx, lamp.cy, (lit ? S_LAMP_FOOT_LIT : S_LAMP_FOOT) + 1, L_THINGS);
}

function doorOpen(): boolean {
    return queen ? queen.state === 'gone' : litCount === lamps.length;
}

function doorX(): number {
    return doorCx * TILE + HALF;
}

function doorY(): number {
    return doorCy * TILE + HALF;
}

// The gate is three cells wide and two high, and `doorCx`, `doorCy` the middle of its foot
function setDoor(sprite: number): void {
    for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 3; x++) {
            const tile = sprite + y * SHEET_COLS + x + 1;
            map.set(doorCx - 1 + x, doorCy - 1 + y, tile, L_THINGS);
        }
    }
}

/** Go through the gate: on to the next cavern, or out. */
function leave(): void {
    if (stage === STAGES.length - 1) {
        win();
        return;
    }
    sfx.play('step');
    enterStage(stage + 1);
}

// =====================================================================
// The queen
// =====================================================================

const queenEvents: QueenEvents = {
    wakes() {
        sfx.play('roar');
        mus.play('queen');
        shake = 0.8;
        showHint(text.queenDives, 6);
    },
    dives() {
        sfx.play('dive');
    },
    bites() {
        if (!queen) return;
        oil -= QUEEN_BITE;
        shake = 0.3;
        sfx.play('hurt');
        throwBack(queen.x, queen.y, 210);
        burst(player.x + HALF, player.y, 14, 80, [COL_ORANGE, COL_YELLOW]);
    },
    burns(index) {
        const lamp = lamps[index];
        const x = lamp.cx * TILE + HALF;
        const y = lamp.cy * TILE;
        setLamp(lamp, false);
        lamp.glow = -1;
        shake = 0.5;
        sfx.play('burn');
        burst(x, y - 8, 46, 150, [COL_ORANGE, COL_YELLOW, COL_FLAME]);
        // The oil she drank falls out of her
        jars.push({
            x: math.clamp(x + (x < (mapW * TILE) / 2 ? 34 : -34), 60, 420),
            y: y + 24,
            fall: 60,
        });
        if (queen && queen.life === 0) {
            mus.stop();
            hintTime = 0;
            for (const moth of moths) burst(moth.x, moth.y, 8, 50, [COL_DUST, COL_GREY]);
            moths = [];
        }
    },
    blows() {
        sfx.play('gust');
        shake = 0.3;
        if (queen && math.dist(queen.x, queen.y, player.x + HALF, player.y + HALF) < 170) {
            throwBack(queen.x, queen.y, 150);
        }
    },
    snuffs(index) {
        const lamp = lamps[index];
        setLamp(lamp, false);
        lamp.glow = -1.2;
        sfx.play('snuff');
        burst(lamp.cx * TILE + HALF, lamp.cy * TILE - 6, 10, 40, [COL_GREY, COL_DUST]);
    },
    calls() {
        if (moths.length >= 3) return;
        for (const x of [40, mapW * TILE - 56]) addMoth(x, 120);
    },
    dies() {
        if (!queen) return;
        burst(queen.x, queen.y - 10, 90, 170, [COL_ORANGE, COL_YELLOW, COL_FLAME, COL_DUST]);
        shake = 0.8;
        sfx.play('win');
        for (const lamp of lamps) if (!lamp.lit) setLamp(lamp, true);
        setDoor(S_DOOR_OPEN);
        showHint(text.wayOpen, 5);
    },
};

function updateLair(dt: number): void {
    if (!queen) return;
    const flames: QueenLamp[] = lamps.map((l) => ({
        x: l.cx * TILE + HALF,
        y: l.cy * TILE + 2,
        lit: l.lit,
    }));
    updateQueen(queen, dt, player.x + HALF, player.y + HALF, flames, queenEvents);
    if (queen.state === 'burnt' || queen.state === 'dying') {
        const x = queen.x + math.rndRange(-40, 40);
        const y = queen.y - queen.height + math.rndRange(-20, 20);
        burst(x, y, 1, 30, [COL_ORANGE, COL_YELLOW]);
    }
    // Never leave him without any oil to reach
    if (oil < 30 && jars.length === 0 && queen.state === 'circling') {
        jars.push({ x: math.rndRange(100, 380), y: math.rndRange(110, 210), fall: 90 });
    }
}

// =====================================================================
// Specks
// =====================================================================

function burst(x: number, y: number, count: number, speed: number, cols: number[]): void {
    for (let i = 0; i < count && specks.length < 200; i++) {
        const angle = math.rnd(math.TAU);
        const v = math.rndRange(0.2, 1) * speed;
        specks.push({
            x,
            y,
            vx: Math.cos(angle) * v,
            vy: Math.sin(angle) * v - speed * 0.3,
            left: math.rndRange(0.3, 0.9),
            col: cols[math.rndInt(cols.length)],
        });
    }
}

function updateSpecks(dt: number): void {
    specks = specks.filter((p) => {
        p.left -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - dt * 2;
        p.vy += 60 * dt;
        return p.left > 0;
    });
}

function drawSpecks(): void {
    setLevel(0);
    for (const p of specks) {
        const size = p.left > 0.35 ? 1 : 0;
        gfx.rectfill(p.x, p.y, p.x + size, p.y + size, p.col);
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

function showHint(text: string, seconds = 2): void {
    if (hint === text && hintTime > 0) return;
    hint = text;
    hintTime = seconds;
}

function burnOil(dt: number): void {
    // A lit lamp's glow keeps the lantern from burning
    const px = player.x + HALF;
    const py = player.y + HALF;
    const warm = lamps.some(
        (l) =>
            l.lit && math.dist(px, py, l.cx * TILE + HALF, l.cy * TILE + HALF) < LAMP_LIGHT * 0.6,
    );
    const beaten = queen !== null && queen.life === 0;
    if (!warm && !beaten) oil -= OIL_BURN * dt;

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
    // Follow the player. The strip hides the top of the screen
    const x = player.x + HALF + leanToQueen();
    const tx = along(x, screen.w, mapW * TILE);
    const ty = along(player.y + HALF, screen.h - screen.hud, mapH * TILE) - screen.hud;
    if (snap) {
        camX = tx;
        camY = ty;
    } else {
        camX += (tx - camX) * 0.15;
        camY += (ty - camY) * 0.15;
    }
}

/**
 * Where a view of `view` pixels begins, along one side of a cavern of `size`: round `at`, but with
 * the cavern's edges at the view's. A cavern that is smaller than the view is in its middle.
 */
function along(at: number, view: number, size: number): number {
    if (size <= view) return (size - view) / 2;
    return math.clamp(at - view / 2, 0, size - view);
}

/** How far the camera looks from the lamplighter to the queen, so that a narrow screen shows both. */
function leanToQueen(): number {
    if (!queen || queen.life === 0 || queen.state === 'asleep') return 0;
    const most = screen.w / 2 - 56;
    return math.clamp((queen.x - player.x - HALF) * QUEEN_LEAN, -most, most);
}

// =====================================================================
// Draw
// =====================================================================

export function _draw(): void {
    gfx.cls(COL_DARK);
    gfx.font('lamp');
    if (mode === 'title') {
        drawTitle();
        return;
    }

    if (mode === 'card') {
        drawCard();
        return;
    }

    drawWorld();
    if (paused) dimCavern();
    drawHud();
    drawStick(stick, screen.w, screen.h, COL_IRON, COL_GREY);
    if (paused) drawPaused();
    if (mode === 'won') drawEnd(text.won, COL_YELLOW);
    if (mode === 'lost') drawEnd(text.lost, COL_GREY);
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
    const view: View = { x: ox, y: oy, w: screen.w, h: screen.h };
    setLevel(LEVEL_BRIGHT);
    drawMap(view);
    lightCavern(lights);
    for (const jar of jars) drawJar(jar, lights);
    if (queen) drawQueenShadow(queen);
    // From the back to the front: he passes behind a lamp or before it
    const feet = player.y + TILE;
    drawLamps(lights, (foot) => foot <= feet);
    drawPlayer();
    drawLamps(lights, (foot) => foot > feet);
    drawMoths(lights);
    if (queen) drawQueen(queen, lights, view);
    drawSpecks();

    setLevel(0);
    gfx.camera(0, 0);
}

/** Draw what the view shows of the map. */
function drawMap(view: View): void {
    const col = math.flr(view.x / TILE);
    const row = math.flr(view.y / TILE);
    const cols = math.flr((view.x + view.w - 1) / TILE) - col + 1;
    const rows = math.flr((view.y + view.h - 1) / TILE) - row + 1;
    if (col < 0 || row < 0 || col + cols > mapW || row + rows > mapH) {
        map.load(ROCK);
        map.draw(col & 3, 0, col * TILE, row * TILE, cols, rows, L_GROUND);
        map.load(mapName);
    }
    for (let layer = 0; layer < DRAWN_LAYERS; layer++) {
        map.draw(col, row, col * TILE, row * TILE, cols, rows, layer);
    }
}

/** Draw the lamps whose foot is at a height that `which` says. */
function drawLamps(lights: Light[], which: (foot: number) => boolean): void {
    for (const lamp of lamps) {
        if (!which((lamp.cy + 1) * TILE)) continue;
        const x = lamp.cx * TILE;
        const y = lamp.cy * TILE;
        const frame = lamp.lit ? 1 + (math.flr(runTime * 9 + lamp.cx) % 3) : 0;
        setLevel(levelAt(lights, x + HALF, y));
        gfx.spr(S_LAMP_TOP + frame, x, y - TILE, 1, 2);
    }
}

// A jar floats a little and has a bright rim that comes and goes, as nothing else on the floor
// does: that says it can be taken. In the dark only a glint of it shows, now and then
function drawJar(jar: Jar, lights: Light[]): void {
    const time = runTime + jar.x * 0.37;
    const x = math.flr(jar.x) - HALF;
    const y = math.flr(jar.y - TILE - jar.fall - 2 + Math.sin(time * 4) * 1.5);
    const level = levelAt(lights, jar.x, jar.y - HALF);
    const glint = time % 2.4;
    if (level < LEVEL_DARK) {
        setLevel(0);
        gfx.fillp(0);
        gfx.rectfill(x + 5, jar.y - 3, x + 10, jar.y - 1, COL_FLOOR_SHADE);
        gfx.rectfill(x + 4, jar.y - 2, x + 11, jar.y - 2, COL_FLOOR_SHADE);
        setLevel(level);
        gfx.spr(S_JAR, x, y);
        if (Math.sin(time * 6) > 0) gfx.pal(COL_YELLOW, COL_FLAME);
        gfx.spr(S_JAR_RIM, x, y);
    }
    if (glint < 0.3) {
        setLevel(0);
        const size = glint < 0.1 || glint > 0.2 ? 1 : 2;
        gfx.line(x + 10 - size, y + 5, x + 10 + size, y + 5, COL_FLAME);
        gfx.line(x + 10, y + 5 - size, x + 10, y + 5 + size, COL_FLAME);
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
    const { w, hud, narrow } = screen;
    gfx.rectfill(0, 0, w - 1, hud - 1, COL_INK);
    gfx.line(0, hud - 1, w - 1, hud - 1, COL_BRASS_DARK);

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

    // A lantern for each lamp, or an eye for each burn the queen can still take: in the middle, or
    // in a row of their own under the oil
    const y = narrow ? 20 : 4;
    const middle = w / 2;
    for (let i = 0; queen && i < QUEEN_LIFE; i++) {
        const x = narrow ? 6 + i * 14 : middle - QUEEN_LIFE * 7 + i * 14;
        gfx.spr(i < queen.life ? S_EYE : S_EYE_SHUT, x, y + 1);
    }
    for (let i = 0; !queen && i < lamps.length; i++) {
        const x = narrow ? 5 + i * 12 : middle - lamps.length * 6 + i * 12;
        gfx.spr(i < litCount ? S_LAMP_ICON_LIT : S_LAMP_ICON, x, y);
    }

    // Time
    const time = formatTime(runTime);
    print(time, w - (narrow ? 40 : 8) - gfx.textWidth(time), narrow ? 13 : 5, COL_GREY);

    // The pause button: two bars, for a touch screen, where there is no P key
    if (touchInput && mode === 'play' && !paused) {
        const x = w - (narrow ? 24 : 66);
        const [wide, high] = narrow ? [4, 16] : [3, 9];
        const top = math.flr((hud - high) / 2);
        gfx.rectfill(x, top, x + wide - 1, top + high - 1, COL_GREY);
        gfx.rectfill(x + wide * 2, top, x + wide * 3 - 1, top + high - 1, COL_GREY);
    }

    if (hintTime > 0 && hint !== '') {
        const lines = wrap(hint, 16);
        const half = widest(lines) / 2;
        const foot = hud + 9 + lines.length * LINE;
        gfx.rectfill(middle - half - 6, hud + 6, middle + half + 5, foot - 1, COL_INK);
        printLines(lines, hud + 10, COL_WHITE);
    }
}

// Between the caverns: which one comes, and how many there are
function drawCard(): void {
    const { name } = STAGES[stage];
    const top = math.flr(screen.h / 2) - 22;
    printCentred(text.stageOf(stage + 1, STAGES.length), top, COL_GREY);
    gfx.font('lamp large');
    const colour = stage === STAGES.length - 1 ? COL_ORANGE : COL_YELLOW;
    const foot = printLines(wrap(text.stages[name]), top + 14, colour, 18);
    gfx.font('lamp');
    for (let i = 0; i < STAGES.length; i++) {
        const x = math.flr(screen.w / 2) - 30 + i * 12;
        gfx.spr(i <= stage ? S_LAMP_ICON_LIT : S_LAMP_ICON, x, foot + 12);
    }
}

// Paused, the cavern is dimmed under the status strip and the hint, which stay sharp
function dimCavern(): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, screen.hud, screen.w - 1, screen.h - 1, COL_INK);
    gfx.fillp(0);
}

// The box that says how to go on
function drawPaused(): void {
    const top = math.flr(screen.h / 2) - 23;
    const goOn = wrap(prompt(text.goOn), BOX_MARGIN);
    drawBox(top, 180, 33 + goOn.length * LINE, goOn);
    printCentred(text.paused, top + 11, COL_YELLOW);
    printLines(goOn, top + 27, COL_GREY);
}

function prompt(words: { key: string; touch: string }): string {
    return touchInput ? words.touch : words.key;
}

// What a line in a box leaves free at each side of the screen
const BOX_MARGIN = 20;

// A box in the middle of the screen, with an edge of brass. It is wider where a line needs it
function drawBox(top: number, least: number, h: number, lines: string[]): void {
    const w = Math.max(Math.min(least, screen.w - 16), widest(lines) + 24);
    const left = math.flr((screen.w - w) / 2);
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
    const again = wrap(prompt(mode === 'lost' ? text.again : text.next), BOX_MARGIN);
    let first: string[];
    let second: string[] = [];
    if (mode === 'won') {
        first = [text.time(formatTime(runTime))];
        second = [newBest ? text.newBest : text.best(formatTime(best))];
    } else {
        const line = queen ? text.queenDrank : text.lampsLit(litCount, lamps.length);
        first = wrap(line, BOX_MARGIN);
    }

    const rows = Math.max(2, first.length + second.length);
    const h = 39 + (rows + again.length) * LINE;
    const top = math.flr((screen.h - h) / 2);
    drawBox(top, 260, h, [title, ...first, ...second, ...again]);
    printCentred(title, top + 11, colour);
    const next = printLines(first, top + 29, COL_WHITE);
    printLines(second, next, COL_GREY);
    if (modeTime > 1) printLines(again, top + 34 + rows * LINE, COL_GREY);
}

// The title is made of large pieces of the sheet, and lit like the cavern: the lamplighter runs,
// and the moths come after his light
function drawTitle(): void {
    const at = titleLayout();
    const step = math.flr(modeTime * 10) % RUN_BOB.length;
    const { x, y } = at.runner;
    const bob = RUN_BOB[step];
    const sway = math.flr(Math.sin(modeTime * 10) * 1.5);
    const flicker = Math.sin(modeTime * 13) * 1.6 + Math.sin(modeTime * 7.3) * 1.2;
    const light = { x: x + 135, y: y + 25, r: 384 + flicker };

    drawHalo(light.x, light.y, flicker);
    drawSparks(light.x - 8, light.y);

    // Where each figure is, once for the frame: they are drawn again for each lit row they are in
    const fliers = at.followers.map(({ x: mx, y: my, large, phase }) => {
        const t = modeTime + phase;
        return {
            piece: large ? FLIER : SMALL_FLIER,
            frame: FLAP[math.flr(t * (large ? 9 : 13)) % FLAP.length],
            x: math.flr(mx + Math.sin(t * 0.9) * 9),
            y: math.flr(my + Math.sin(t * 1.7) * 7),
        };
    });
    const run = RUN[step];
    const view: View = { x: 0, y: 0, w: screen.w, h: screen.h };
    drawLit([light], view, view, (top, rows) => {
        const inRows = (from: number, high: number): boolean =>
            from < top + rows && from + high > top;
        for (const f of fliers) {
            if (inRows(f.y, f.piece[3])) drawFrame(f.piece, f.frame, f.x, f.y, false);
        }
        if (inRows(y - 6 + bob, POLE_H)) drawPole(x + 90, y - 6 + bob);
        if (inRows(y, run[3])) drawPiece(run, x, y);
    });
    setLevel(0);
    drawPiece(LANTERN, x + 123 + sway, y + 1 + bob);

    drawPiece(NAME_LAMP, at.lamp.x, at.lamp.y);
    drawPiece(NAME_LIGHTER, at.lighter.x, at.lighter.y);
    drawTitleWords(at);
}

/** Where all is on the title: the block for this screen, moved to its middle. */
function titleLayout(): typeof TITLE_WIDE {
    const from = screen.narrow ? TITLE_NARROW : TITLE_WIDE;
    const dx = math.flr((screen.w - from.w) / 2);
    const dy = math.flr((screen.h - from.h) / 2);
    const moved = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
    return {
        ...from,
        lamp: moved(from.lamp),
        lighter: moved(from.lighter),
        best: from.best + dy,
        runner: moved(from.runner),
        followers: from.followers.map((f) => ({ ...f, ...moved(f) })),
        tips: from.tips + dy,
        start: from.start + dy,
        language: moved(from.language),
    };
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

function drawTitleWords(at: typeof TITLE_WIDE): void {
    if (best > 0) printCentred(text.best(formatTime(best)), at.best, COL_ORANGE);

    // One thing to know at a time. A phone's first tap starts the game, so both ways to play
    // are among them
    const tips = [text.tips.oil, text.tips.keys, text.tips.moths];
    printLines(wrap(tips[math.flr(modeTime / 4) % tips.length]), at.tips, COL_GOLD);
    if (math.flr(modeTime * 2) % 2 === 0) printCentred(text.start, at.start, COL_WHITE);

    const { x, y } = at.language;
    const name = text.language;
    print(name, x - math.flr(gfx.textWidth(name) / 2), y, COL_GREY);
    // An arrow on each side, from its tip inwards
    for (let i = 0; i < 4; i++) {
        for (const tip of [x - LANG_ARROW + i, x + LANG_ARROW - i]) {
            gfx.line(tip, y + 4 - i, tip, y + 4 + i, COL_BRASS);
        }
    }
}

function formatTime(seconds: number): string {
    const whole = math.flr(seconds);
    const m = math.flr(whole / 60);
    const s = whole % 60;
    const tenths = math.flr((seconds - whole) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
}
