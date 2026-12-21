// Gravebell
//
// The night will not end. Three graves in the lower graveyard stand open, and what rose
// from them keeps the dark. You are the gravekeeper's apprentice: take what each creature
// leaves, bury it in its grave with your spade, and the Gravebell will toll in the dawn.
//
// The village is one map of 48 rooms, each a screen, and the rooms indoors are another:
// see room.ts for the camera that holds on a room and slides to the next, world.ts for
// the layers of a map, and things.ts for the doors between maps and what can be read.
//
// Everything the game shows is in the editor's files beside cart.json, so the whole cart
// can be opened and changed in `dithr-dev --editor`:
//   - sprites.hex, flags.hex: the sprite sheet, and the flags named in cart.json
//   - village.json, indoors.json: the maps, their room size set in MAP SETTINGS

import { clearHint, closeSay, drawHud, HUD_H, say, saying, showHint, updateHud } from './hud';
import {
    drawPlayer,
    placePlayer,
    player,
    resetPlayer,
    standsAt,
    Struck,
    swingSpade,
    updateSwing,
    walkPlayer,
} from './player';
import { drawLayer, leaveRoom, showRoomAt, SLIDE_STEP, sliding, updateView, view } from './room';
import { clearSave, hasSave, readSave, writeSave } from './save';
import {
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_RED,
    COL_SPECTRAL,
    COL_WHITE,
    S_SPADE_STUCK,
    TILE,
} from './sprites';
import {
    countNames,
    doorTaken,
    epitaphFaced,
    facing,
    findName,
    foundBits,
    namesFound,
    namesToFind,
    nameUnder,
    readRoom,
    restoreNames,
    textOf,
} from './things';
import { enterMap, firstMap, hourLayer, readMaps, resetWorld, world } from './world';

const SCREEN_W = 320;
const SCREEN_H = 180;

/** Seconds the screen stays dark on the far side of a door. */
const DOOR_DARK = 0.2;
/** Seconds the screen is pale after the hour bell. */
const TOLL_TIME = 0.5;
/** The tools in hand as the save keeps them: a bit for each. */
const TOOL_SPADE = 1;

/**
 * The colours of the dead hour, each a pair: the colour drawn, and the one the screen
 * shows in its place. The grass goes to ash and violet, and every flame burns green.
 */
const DEAD_HOUR_COLOURS = [
    [13, 2],
    [14, 27],
    [15, 28],
    [16, 29],
    [24, 19],
    [25, COL_SPECTRAL],
    [26, COL_WHITE],
];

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
/** The line of the title the marker is on: 0 is CONTINUE, when there is a game kept. */
let titleLine = 0;
let runTime = 0;
/** Whether the clock runs: it starts at the first step out of the hut. */
let clockRuns = false;
/** How many of the three graves are filled. */
const buried = 0;
/** Where the spade stands on the first map, and whether it is still there. */
let spadeHome = { x: 0, y: 0 };
let spadeWaits = true;
/** Which way the view is sliding. */
let slideWay = { dx: 0, dy: 0 };
/** Seconds of dark left after a door, and of pale after the bell. */
let dark = 0;
let toll = 0;
/** Whether a door that does not open is being walked against, so that it speaks once. */
let pushing = false;
let bits: Bit[] = [];

// =====================================================================
// Setup
// =====================================================================

export function _init(): void {
    readMaps();
    countNames();
    const spade = map.object('spade');
    if (spade) spadeHome = { x: spade.x, y: spade.y };
}

function newGame(): void {
    clearSave();
    resetWorld();
    restoreNames(0);
    enterMap(firstMap);

    const start = map.object('start');
    resetPlayer(start ? start.x : 0, start ? start.y : 0);
    spadeWaits = true;
    runTime = 0;
    clockRuns = false;
    beginPlay();
    showHint('Arrows or WASD to walk', 4);
}

/** Take up the game that was kept, or begin a new one if it cannot be read. */
function continueGame(): void {
    const saved = readSave();
    if (!saved || !map.list().includes(saved.map)) {
        newGame();
        return;
    }
    resetWorld();
    restoreNames(saved.names);
    enterMap(saved.map);

    resetPlayer(saved.x, saved.y);
    player.hasSpade = (saved.tools & TOOL_SPADE) !== 0;
    spadeWaits = !player.hasSpade;
    world.hour = saved.dead ? 'dead' : 'waking';
    runTime = saved.clock;
    clockRuns = true;
    beginPlay();
}

function beginPlay(): void {
    const stands = standsAt();
    showRoomAt(stands.x, stands.y);
    readRoom();
    showHour();
    closeSay();
    clearHint();
    bits = [];
    dark = 0;
    toll = 0;
    pushing = false;
    setMode('play');
}

function setMode(next: Mode): void {
    mode = next;
    modeTime = 0;
}

function keepGame(): void {
    writeSave({
        map: world.name,
        x: player.x,
        y: player.y,
        tools: player.hasSpade ? TOOL_SPADE : 0,
        names: foundBits(),
        dead: world.hour === 'dead',
        clock: runTime,
    });
}

/** Show the screen in the colours of the hour it is. */
function showHour(): void {
    gfx.pal();
    if (world.hour !== 'dead') return;
    for (const pair of DEAD_HOUR_COLOURS) gfx.pal(pair[0], pair[1], 1);
}

// =====================================================================
// Update
// =====================================================================

export function _update(dt: number): void {
    modeTime += dt;
    if (mode === 'title') updateTitle();
    else updatePlay(dt);
}

function updateTitle(): void {
    const lines = hasSave() ? 2 : 1;
    if (input.btnp('up') || input.btnp('down')) titleLine = (titleLine + 1) % lines;
    if (titleLine >= lines) titleLine = 0;
    if (!input.btnp('start')) return;

    if (lines === 2 && titleLine === 0) continueGame();
    else newGame();
}

function updatePlay(dt: number): void {
    updateHud(dt);
    updateBits(dt);
    if (toll > 0) toll -= dt;

    // The game waits while something is read, and Z closes it
    if (saying()) {
        if (input.btnp('swing')) closeSay();
        return;
    }
    if (dark > 0) {
        dark -= dt;
        return;
    }
    // It waits while the view slides too, and the apprentice is carried into the room
    if (sliding()) {
        const part = updateView(dt);
        player.x += slideWay.dx * SLIDE_STEP * part;
        player.y += slideWay.dy * SLIDE_STEP * part;
        if (!sliding()) {
            readRoom();
            keepGame();
        }
        return;
    }
    if (clockRuns) runTime += dt;

    if (input.btnp('swing')) pressZ();
    updateSwing(dt);
    if (saying()) return;

    walkPlayer(dt);
    pickUp();

    const door = doorTaken();
    if (!door) pushing = false;
    else if (goThrough(door)) return;

    const stands = standsAt();
    const way = leaveRoom(stands.x, stands.y);
    if (way) {
        slideWay = way;
        clearHint();
    }
}

/** Z reads, listens or knocks when something is faced, and swings the spade when not. */
function pressZ(): void {
    const thing = facing();
    if (!thing) {
        const epitaph = epitaphFaced();
        if (epitaph !== '') {
            say(epitaph);
            return;
        }
        const hit = swingSpade();
        if (hit) spadeLanded(hit.struck, hit.cx, hit.cy);
        return;
    }
    switch (thing.type) {
        case 'read':
            say(textOf(thing, 'text'));
            break;
        case 'talk':
            say(world.hour === 'dead' ? textOf(thing, 'dead') : `"${textOf(thing, 'text')}"`);
            break;
        case 'bell':
            ringBell();
            break;
        case 'door':
            pushing = false;
            goThrough(thing);
            break;
        default:
            break;
    }
}

/** The hour bell turns the waking hour to the dead hour, and back. The spade rings it. */
function ringBell(): void {
    if (!swingSpade()) {
        if (!player.hasSpade)
            say('The hour bell. It wants striking, and you have nothing to strike it with.');
        return;
    }
    world.hour = world.hour === 'waking' ? 'dead' : 'waking';
    showHour();
    toll = TOLL_TIME;
    showHint(world.hour === 'dead' ? 'The dead hour' : 'The waking hour', 4);
    keepGame();
}

/**
 * Go through a door to the object it names on another map. Returns whether the
 * apprentice went: a door that does not open says why, once for each time it is tried.
 */
function goThrough(door: DithrMapObject): boolean {
    const to = textOf(door, 'map');
    if (to === '' || !map.list().includes(to)) {
        if (!pushing) say(textOf(door, 'shut') || 'It does not open.');
        pushing = true;
        return false;
    }

    const leavesFirst = world.name === firstMap;
    enterMap(to);
    const far = map.object(textOf(door, 'to'));
    if (far) {
        const x = far.x + far.w / 2 - TILE / 2;
        if (textOf(far, 'out') === 'up') placePlayer(x, far.y - TILE, 'up');
        else placePlayer(x, far.y + far.h, 'down');
    }
    const stands = standsAt();
    showRoomAt(stands.x, stands.y);
    readRoom();
    clearHint();
    dark = DOOR_DARK;
    if (leavesFirst) clockRuns = true;
    keepGame();
    return true;
}

function pickUp(): void {
    if (!spadeWaits || world.name !== firstMap) return;
    const stands = standsAt();
    if (math.dist(stands.x, stands.y, spadeHome.x + 4, spadeHome.y + 5) > 7) return;
    spadeWaits = false;
    player.hasSpade = true;
    showHint('The spade. Z swings it', 4);
}

function spadeLanded(struck: Struck, cx: number, cy: number): void {
    const x = cx * TILE + 4;
    const y = cy * TILE + 5;
    switch (struck) {
        case 'cut':
            throwBits(x, y, 7, [15, 16, 14]);
            break;
        case 'dug':
            throwBits(x, y, 6, [10, 11, 9]);
            dug(cx, cy);
            break;
        case 'grave':
            showHint('An open grave. Nothing lies in it');
            break;
        default:
            break;
    }
}

/** Soft earth was dug: a lost name may lie under it. */
function dug(cx: number, cy: number): void {
    const name = nameUnder(cx, cy);
    if (!name) {
        showHint('Nothing but earth');
        return;
    }
    findName(name);
    say(
        `A plate in the earth: ${textOf(name, 'text')}. ` +
            `That is ${namesFound()} of the ${namesToFind()} the village lost.`,
    );
    keepGame();
}

function throwBits(x: number, y: number, count: number, colours: number[]): void {
    for (let i = 0; i < count; i++) {
        bits.push({
            x: x + math.rnd(6) - 3,
            y: y + math.rnd(4) - 2,
            vx: math.rnd(40) - 20,
            vy: -15 - math.rnd(30),
            life: 0.3 + math.rnd(0.25),
            colour: colours[math.rndInt(colours.length)],
        });
    }
}

function updateBits(dt: number): void {
    for (const bit of bits) {
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.vy += 160 * dt;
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
    if (dark <= 0) drawWorld();
    drawHud(runTime, buried, namesFound(), namesToFind());
}

function drawWorld(): void {
    // The room is drawn under the status strip
    gfx.camera(math.flr(view.x), math.flr(view.y) - HUD_H);

    drawLayer(world.ground);
    drawLayer(world.props);
    drawLayer(hourLayer());
    if (spadeWaits && world.name === firstMap) gfx.spr(S_SPADE_STUCK, spadeHome.x, spadeHome.y);
    drawPlayer();
    for (const bit of bits) gfx.pset(math.flr(bit.x), math.flr(bit.y), bit.colour);
    drawLayer(world.over);
    if (!sliding() && !saying() && (facing() || epitaphFaced() !== '')) drawZ();

    gfx.camera(0, 0);

    // The bell's toll washes the room pale, in bars that thin out
    if (toll > 0) {
        const gap = 1 + math.flr((1 - toll / TOLL_TIME) * 6);
        for (let y = HUD_H; y < SCREEN_H; y += gap) gfx.line(0, y, SCREEN_W - 1, y, COL_PALE);
    }
}

// A mark over the apprentice's head: Z does something here other than swing
function drawZ(): void {
    const x = math.flr(player.x) + 1;
    const y = math.flr(player.y) - 9;
    gfx.rectfill(x - 1, y - 1, x + gfx.textWidth('Z'), y + 7, COL_NIGHT);
    gfx.print('Z', x, y, COL_WHITE);
}

function drawTitle(): void {
    gfx.pal();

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

    if (!hasSave()) {
        printCentred('Arrows or WASD to walk, Z to swing the spade', 144, COL_GREY_BLUE, 1);
        if (math.flr(modeTime * 2) % 2 === 0) printCentred('Press Z to start', 160, COL_WHITE, 1);
        return;
    }
    const lines = ['CONTINUE', 'NEW GAME'];
    for (let i = 0; i < lines.length; i++) {
        const chosen = i === titleLine;
        const text = chosen ? `> ${lines[i]} <` : lines[i];
        printCentred(text, 144 + i * 14, chosen ? COL_WHITE : COL_GREY_BLUE, 1);
    }
}

function printCentred(text: string, y: number, colour: number, scale: number): void {
    const w = gfx.textWidth(text) * scale;
    gfx.print(text, math.flr(SCREEN_W / 2 - w / 2), y, colour, scale);
}
