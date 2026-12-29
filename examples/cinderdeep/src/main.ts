// Cinderdeep
//
// A small roguelike in the manner of Brogue. Go down eight floors for the Eternal
// Ember, then climb back out with it. Every floor is made from the run's seed, so a
// seed always gives the same dungeon, and each floor is kept as you left it.
//
// The game moves in turns: nothing happens until you act. Walk with the arrows or
// WASD (Q, E, Z and C for diagonals), click a cell to travel there, X to explore,
// . or Enter to take the stairs, I for the pack, M to turn the music off or on.
//
//   level.ts   tiles, and the flags in flags.hex that say what they do
//   gen.ts     making a floor: rooms grown out of one another, loops, stairs, vaults,
//              and the last floor, drawn by hand
//   fov.ts     what the player can see
//   path.ts    which steps are allowed, and distance maps to travel by
//   game.ts    the run and its turns
//   monsters.ts  the creatures, fights, captives and allies, and the Warden
//   items.ts   potions, scrolls, weapons, armour and staffs, and what they do
//   terrain.ts fire, gas and water, and what they do to whoever is in them
//   pack.ts    the list of what the player carries, made of the SDK's uikit as the title is
//   fx.ts      what a fight looks like
//   ground.ts  which sprites show the ground, by what is round each cell
//   figures.ts how the creatures stand, turn and strike
//   light.ts   drawing it bright near a light, and dimmer in steps further off
//   sound.ts   the sounds and the music, from sfx.json and music.json
//   view.ts    the layout, and drawing the floor, the sidebar and the log
//   touch.ts   the d-pad and buttons of a touch screen
//   letters.ts the fonts, and breaking a text into lines
//   lang.ts    the language in use. The texts of each are in text/, where facts.ts is what a
//              text is told of the creature or the thing it is about
//
// On a touch screen a tap on a cell travels there. Holding a finger on the floor shows
// what is under it, larger, above the finger, with the route; lifting it travels there,
// and sliding it off the floor does not.

import * as uikit from '@dithrkit/sdk/uikit';
import * as C from './colours';
import { clearFigures, initFigures, updateFigures } from './figures';
import { clearFx, initFx, updateFx } from './fx';
import {
    endTurn,
    floor,
    game,
    monstersInView,
    newGame,
    prepareFloor,
    prepareNextFloor,
    rest,
    say,
    step,
} from './game';
import {
    boltReach,
    canCarry,
    drink,
    drop,
    hasEmber,
    enchant,
    equip,
    identify,
    Item,
    read,
    thingOf,
    throwPath,
    throwPotion,
    zap,
} from './items';
import { initGround, lookOf } from './ground';
import { nextLang, startLang, text } from './lang';
import { initLetters, largeHeading, largeHeadingWidth, LINE, print, wrap } from './letters';
import { foe, Monster } from './monsters';
import { initSound, musicIsOn, setScene, toggleMusic, Tune } from './sound';
import { drawPack, openPack, Pack, PackAction, updatePack } from './pack';
import { initShades } from './light';
import { F_SOLID, F_STAIRS, ground, idx, inside, Point, readTileFlags, TILE } from './level';
import { distanceMap, downhill, frontier, route, UNREACHED } from './path';
import { drawTitlePicture, titleHeight } from './title';
import {
    AIM_BUTTONS,
    ButtonId,
    buttonRects,
    drawButtons,
    drawPad,
    hit,
    PadCell,
    padCells,
    PLAY_BUTTONS,
} from './touch';
import {
    describe,
    dragLog,
    drawAim,
    drawFade,
    drawFloor,
    drawLog,
    drawLoupe,
    drawOverview,
    drawSide,
    drawStatus,
    Layout,
    layout,
    resetCamera,
    updateStanding,
} from './view';

type Mode = 'title' | 'play' | 'dead' | 'won';

const DIRECTIONS: [string, number, number][] = [
    ['left', -1, 0],
    ['right', 1, 0],
    ['up', 0, -1],
    ['down', 0, 1],
    ['upleft', -1, -1],
    ['upright', 1, -1],
    ['downleft', -1, 1],
    ['downright', 1, 1],
];
const REPEAT_FIRST = 0.22;
const REPEAT_NEXT = 0.08;
const TRAVEL_STEP = 0.045;
const STEP_TIME = 0.07;

let mode: Mode = 'title';
let screenW = 480;
let screenH = 270;
let lay: Layout;

// Holding a direction walks on, after a pause
let heldDir = '';
let heldTime = 0;

// Travelling, one step each TRAVEL_STEP: to a cell, to the stairs, or exploring
type Travel = { kind: 'cell'; to: Point } | { kind: 'explore' };
let travel: Travel | null = null;
let travelTimer = 0;

// The player's sprite slides from the last cell to the new one
let fromPx: Point = { x: 0, y: 0 };
let slide: DithrTweenHandle | null = null;

// The floor fades in when the player arrives
let fade: DithrTweenHandle | null = null;

// Touch: on from a touch, off from a key. What each finger began on, by its index.
let touching = false;
type Finger =
    | { kind: 'pad'; cell: PadCell; held: number }
    | { kind: 'map'; cell: Point | null; x: number; y: number }
    | { kind: 'log'; moved: number }
    | { kind: 'button'; id: ButtonId }
    | { kind: 'none' };
const fingers: (Finger | undefined)[] = [];
// The journal, open over the floor
let logOpen = false;
// The map of the whole floor is open over the screen
let overview = false;

// The pack, while it is open, and a staff or a potion being aimed
let pack: Pack | null = null;
let aim: { item: Item; how: 'zap' | 'throw'; target: Point } | null = null;

// The title screen: the seed, whether it is being typed, and whether BEGIN was pressed
// as it was drawn
let seedText = '';
let seedTyped = false;
let begins = false;
// Whether the title is laid out for a finger. It changes only while nothing is pressed, so
// that a press meets the buttons as they were drawn
let largeTitle = false;
let titleTime = 0;

// Monsters slide from their last cells in each turn, as the player does
let monsterSlide: DithrTweenHandle | null = null;
let lastTurn = -1;
// The run ends a moment after the killing blow, so that it can be seen
let deathTime = 0;
const BEST_KEY = 'deepest';
const WINS_KEY = 'escapes';
let deepestEver = 0;
let wins = 0;

export function _init(): void {
    // Without this the first run after loading would always be in the same dungeon
    math.seed(Date.now() % 0x7fffffff);
    startLang();
    initLetters();
    readTileFlags();
    initShades();
    initFx();
    initFigures();
    initSound();
    initMenus();
    deepestEver = Number(cart.load(BEST_KEY)) || 0;
    wins = Number(cart.load(WINS_KEY)) || 0;
    map.create(50, 28, 'floor');
    initGround();
    evt.on('floor', () => {
        resetCamera();
        overview = false;
        fade = tween.start(1, 0, 0.35, 'easeOutQuad');
        slide = null;
    });
}

// The seed of the next run, if none is typed
let drawnSeed = '';

function nextSeed(): string {
    if (seedText !== '') return seedText;
    if (drawnSeed === '') drawnSeed = String(100000 + math.rndInt(900000));
    return drawnSeed;
}

function startRun(): void {
    const seed = nextSeed();
    drawnSeed = '';
    typeSeed(false);
    clearFx();
    clearFigures();
    resetCamera();
    overview = false;
    newGame(seed);
    travel = null;
    pack = null;
    aim = null;
    lastTurn = game.turn;
    deathTime = 0;
    mode = 'play';
}

// =====================================================================
// Update
// =====================================================================

// How far the palette is to be warmed, for the Ember
let warmth = 0;
// The look and the warmth it has now
let paletteLook = C.FORTRESS;
let paletteWarmth = 0;

function updateWarmth(dt: number): void {
    const target = mode !== 'title' && game !== undefined && hasEmber() ? 1 : 0;
    if (target > warmth) warmth = Math.min(target, warmth + dt / 2);
    else warmth = Math.max(target, warmth - dt);
}

/** Set the palette for what is about to be drawn, if it is not the one there is. */
function wearPalette(): void {
    const look = mode === 'title' ? C.FORTRESS : lookOf(game.depth);
    if (look === paletteLook && warmth === paletteWarmth) return;
    paletteLook = look;
    paletteWarmth = warmth;
    C.setPalette(look, warmth);
}

/** The music for where the game is: none once a run is over. */
function sceneTune(): Tune | null {
    if (mode === 'title') return 'title';
    if (mode !== 'play' || game.hp <= 0 || game.won) return null;
    return hasEmber() ? 'escape' : 'deep';
}

export function _update(dt: number): void {
    tween.update(dt);
    updateWarmth(dt);
    // M is a letter in the pack, and typed in the seed's field does nothing
    if (key.btnp(key.M) && !seedTyped && pack === null) toggleMusic();
    setScene(sceneTune());
    noteInputKind();
    screenW = sys.width();
    screenH = sys.height();
    if (mode === 'title') {
        titleTime += dt;
        if (begins) startRun();
        begins = false;
        // A run that starts now is laid out for its first frame, and takes input from the next
        if (playing()) lay = layout(screenW, screenH, playerPx(), touching);
        else prepareFloor(nextSeed(), 1);
        return;
    }
    lay = layout(screenW, screenH, playerPx(), touching);
    updateFx(dt);
    updateFigures(dt);
    updateStanding(dt);
    if (mode === 'dead' || mode === 'won') {
        deathTime += dt;
        if (
            deathTime > 1 &&
            (input.btnp('stairs') ||
                input.btnp('rest') ||
                anyFingerDown() ||
                mouse.btnp(mouse.LEFT))
        ) {
            mode = 'title';
            titleTime = 0;
        }
        return;
    }
    if (game.hp <= 0) {
        travel = null;
        pack = null;
        aim = null;
        deathTime += dt;
        if (deathTime > 1.2) endRun();
        return;
    }
    updatePlay(dt);
    prepareNextFloor();
    if (game.won) {
        travel = null;
        endRun();
        mode = 'won';
        return;
    }
    if (game.turn !== lastTurn) {
        lastTurn = game.turn;
        monsterSlide = tween.start(0, 1, STEP_TIME, 'easeOutQuad');
    }
}

function endRun(): void {
    mode = 'dead';
    deathTime = 0;
    if (game.deepest > deepestEver) {
        deepestEver = game.deepest;
        cart.save(BEST_KEY, String(deepestEver));
    }
    if (game.won) {
        wins++;
        cart.save(WINS_KEY, String(wins));
    }
}

/** The monsters in view that fight the player, nearest first. */
function foesInView(): Monster[] {
    return monstersInView().filter(foe);
}

/** An awake monster the player can see, which explore and travel will not walk past. */
function threat(): Monster | undefined {
    return foesInView().find((m) => m.state !== 'sleep');
}

function playing(): boolean {
    return mode === 'play';
}

function noteInputKind(): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) if (touch.pressed(i)) touching = true;
    const actions = [
        'rest',
        'explore',
        'stairs',
        'cancel',
        'items',
        'map',
        ...DIRECTIONS.map(([d]) => d),
    ];
    for (const a of actions) {
        if (input.btnp(a)) touching = false;
    }
}

function anyFingerDown(): boolean {
    for (let i = 0; i < touch.MAX_FINGERS; i++) if (touch.pressed(i)) return true;
    return false;
}

function updatePlay(dt: number): void {
    // The map of the floor closes on its key, Escape, a click or a tap, and takes nothing else
    if (overview) {
        if (input.btnp('map') || input.btnp('cancel') || mouse.btnp(mouse.LEFT) || anyFingerDown())
            overview = false;
        return;
    }
    // Any key, click or tap stops a journey
    const pressedDir = DIRECTIONS.find(([a]) => input.btnp(a));
    const anyPress =
        pressedDir !== undefined ||
        input.btnp('rest') ||
        input.btnp('explore') ||
        input.btnp('stairs') ||
        input.btnp('cancel') ||
        input.btnp('items') ||
        input.btnp('map') ||
        (!touching && mouse.btnp(mouse.LEFT)) ||
        anyFingerDown();
    if (travel !== null && anyPress) {
        travel = null;
        // A finger that stopped the journey does nothing else
        for (let i = 0; i < touch.MAX_FINGERS; i++)
            if (touch.pressed(i)) fingers[i] = { kind: 'none' };
        return;
    }

    if (travel !== null) {
        // Fingers lifted while travelling let go of what they held
        for (let i = 0; i < touch.MAX_FINGERS; i++) if (touch.released(i)) fingers[i] = undefined;
        travelTimer -= dt;
        if (travelTimer <= 0) {
            travelTimer = TRAVEL_STEP;
            travelOnce();
        }
        return;
    }

    if (pack !== null) {
        updatePackMode();
        return;
    }
    if (aim !== null) {
        updateAim();
        return;
    }

    // Walking
    if (pressedDir !== undefined) {
        heldDir = pressedDir[0];
        heldTime = 0;
        walk(pressedDir[1], pressedDir[2]);
    } else if (heldDir !== '' && input.btn(heldDir)) {
        heldTime += dt;
        if (heldTime >= REPEAT_FIRST) {
            heldTime -= REPEAT_NEXT;
            const d = DIRECTIONS.find(([a]) => a === heldDir);
            walk(d[1], d[2]);
        }
    } else {
        heldDir = '';
    }

    if (input.btnp('rest')) rest();
    if (input.btnp('explore')) startExplore();
    if (input.btnp('stairs')) goToStairs();
    if (input.btnp('items')) pack = openPack({ kind: 'browse' });
    if (input.btnp('map')) overview = true;

    // Click a cell to travel there
    if (!touching) {
        const cell = pointerCell();
        if (mouse.btnp(mouse.LEFT) && cell !== null) travelTo(cell);
    }
    updateFingers(dt);
}

function updateFingers(dt: number): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        const x = touch.x(i);
        const y = touch.y(i);
        if (touch.pressed(i)) fingers[i] = fingerDown(x, y);
        const f = fingers[i];
        if (f === undefined) continue;
        if (touch.active(i)) {
            if (f.kind === 'pad') {
                f.held += dt;
                if (f.held >= REPEAT_FIRST) {
                    f.held -= REPEAT_NEXT;
                    padStep(f.cell);
                }
            } else if (f.kind === 'map') {
                f.cell = cellAt(x, y);
                f.x = x;
                f.y = y;
            } else if (f.kind === 'log') {
                f.moved += Math.abs(touch.dy(i));
                if (logOpen) dragLog(touch.dy(i));
            }
        }
        if (touch.released(i)) {
            if (f.kind === 'map' && f.cell !== null) travelTo(f.cell);
            if (f.kind === 'log' && f.moved < 4) logOpen = !logOpen;
            fingers[i] = undefined;
        }
    }
}

function fingerDown(x: number, y: number): Finger {
    const logRect = journalRect();
    if (hit(logRect, x, y)) return { kind: 'log', moved: 0 };
    if (lay.pad !== null) {
        const cell = padCells(lay.pad).find((c) => hit(c.rect, x, y));
        if (cell !== undefined) {
            padStep(cell);
            return { kind: 'pad', cell, held: 0 };
        }
    }
    if (lay.buttons !== null) {
        const b = buttonRects(lay.buttons, PLAY_BUTTONS).find((c) => hit(c.rect, x, y));
        if (b !== undefined) {
            if (b.id === 'explore') startExplore();
            if (b.id === 'stairs') goToStairs();
            if (b.id === 'items') pack = openPack({ kind: 'browse' });
            if (b.id === 'map') overview = true;
            return { kind: 'button', id: b.id };
        }
    }
    const cell = cellAt(x, y);
    if (cell !== null) return { kind: 'map', cell, x, y };
    return { kind: 'none' };
}

// =====================================================================
// The pack and aiming
// =====================================================================

/** The pack covers the floor and the journal. */
function packRect(): DithrRect {
    const a = lay.map;
    const b = lay.log;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return ui.rect(x, y, Math.max(a.x + a.w, b.x + b.w) - x, Math.max(a.y + a.h, b.y + b.h) - y);
}

/**
 * Fingers while the pack is open or a staff aimed: the touch buttons, and the cell of the
 * floor a finger went down on. The pack's own list takes its fingers itself.
 */
function modalFingers(ids: ButtonId[]): { button: ButtonId | ''; cell: Point | null } {
    let button: ButtonId | '' = '';
    let cell: Point | null = null;
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.released(i)) fingers[i] = undefined;
        if (!touch.pressed(i)) continue;
        const x = touch.x(i);
        const y = touch.y(i);
        const b =
            lay.buttons !== null
                ? buttonRects(lay.buttons, ids).find((c) => hit(c.rect, x, y))
                : undefined;
        if (b !== undefined) {
            button = b.id;
            fingers[i] = { kind: 'button', id: b.id };
        } else {
            fingers[i] = { kind: 'none' };
            cell = cellAt(x, y);
        }
    }
    return { button, cell };
}

function updatePackMode(): void {
    const { button } = modalFingers(PLAY_BUTTONS);
    let a: PackAction = updatePack(pack, packRect(), touching);
    if (button === 'items') a = { kind: 'close' };
    if (a.kind === 'none') return;
    if (a.kind === 'close') {
        if (pack.purpose.kind !== 'browse') say(text.rollUp, C.STONE);
        pack = null;
        return;
    }
    const item = a.item;
    if (a.kind === 'drop') {
        pack = null;
        if (drop(item)) endTurn();
        return;
    }
    if (a.kind === 'throw') {
        pack = null;
        startAim(item, 'throw');
        return;
    }
    if (a.kind === 'choose') {
        const purpose = pack.purpose;
        pack = null;
        if (purpose.kind === 'enchant') enchant(purpose.scroll, item);
        if (purpose.kind === 'identify') identify(purpose.scroll, item);
        endTurn();
        return;
    }
    pack = null;
    switch (item.kind.category) {
        case 'potion':
            drink(item);
            endTurn();
            break;
        case 'scroll': {
            const r = read(item);
            if (r === 'done') endTurn();
            else pack = openPack({ kind: r, scroll: item });
            break;
        }
        case 'staff':
            if (item.charges <= 0) {
                say(text.noCharges(thingOf(item)), C.STONE);
                break;
            }
            startAim(item, 'zap');
            break;
        case 'weapon':
        case 'armour':
            equip(item);
            endTurn();
            break;
    }
}

function startAim(item: Item, how: 'zap' | 'throw'): void {
    aim = { item, how, target: firstTarget() };
    // The mouse aims only once it moves from where it is now
    aimMouseX = mouse.x();
    aimMouseY = mouse.y();
}

/** What is aimed is first aimed at the nearest creature in view. */
function firstTarget(): Point {
    const m = foesInView()[0];
    return m !== undefined ? { x: m.x, y: m.y } : { x: game.x, y: game.y };
}

let aimMouseX = -1;
let aimMouseY = -1;

function updateAim(): void {
    const { button, cell } = modalFingers(AIM_BUTTONS);
    const t = aim.target;
    if (input.btnp('cancel') || button === 'cancel') {
        aim = null;
        return;
    }
    // The arrows move the target, Tab goes to the next creature in view
    for (const [a, dx, dy] of DIRECTIONS) {
        if (input.btnp(a) && inside(t.x + dx, t.y + dy)) aim.target = { x: t.x + dx, y: t.y + dy };
    }
    if (key.btnp(key.TAB) || button === 'next') {
        const list = foesInView();
        if (list.length > 0) {
            const at = list.findIndex((m) => m.x === t.x && m.y === t.y);
            const m = list[(at + 1) % list.length];
            aim.target = { x: m.x, y: m.y };
        }
    }
    // The mouse aims where it points once it moves, and a click fires
    if (!touching) {
        const moved = mouse.x() !== aimMouseX || mouse.y() !== aimMouseY;
        aimMouseX = mouse.x();
        aimMouseY = mouse.y();
        const c = cellAt(mouse.x(), mouse.y());
        if (c !== null && (moved || mouse.btnp(mouse.LEFT))) aim.target = c;
        if (c !== null && mouse.btnp(mouse.LEFT)) {
            fire();
            return;
        }
    }
    // A tap aims, and a tap on the target fires
    if (cell !== null) {
        if (cell.x === aim.target.x && cell.y === aim.target.y) {
            fire();
            return;
        }
        aim.target = cell;
    }
    if (key.btnp(key.ENTER) || input.btnp('rest') || button === 'fire') fire();
}

function fire(): void {
    if (aim.target.x === game.x && aim.target.y === game.y) {
        say(text.chooseAim, C.STONE);
        return;
    }
    const { item, how, target } = aim;
    const path = how === 'zap' ? boltReach(floor(), item, target) : throwPath(floor(), target);
    if (path.length === 0) {
        say(text.wallInWay, C.STONE);
        return;
    }
    aim = null;
    if (how === 'zap') zap(item, target);
    else throwPotion(item, target);
    endTurn();
}

function padStep(cell: PadCell): void {
    if (cell.dx === 0 && cell.dy === 0) rest();
    else walk(cell.dx, cell.dy);
}

/** The journal's place: its own, or over the floor too while it is open. */
function journalRect(): DithrRect {
    const l = lay.log;
    if (!logOpen) return l;
    const top = Math.min(l.y, lay.map.y);
    return ui.rect(l.x, top, l.w, l.y + l.h - top);
}

function walk(dx: number, dy: number): void {
    const before = playerPx();
    const result = step(dx, dy);
    if (result === 'moved') startSlide(before);
}

function startSlide(before: Point): void {
    fromPx = before;
    slide = tween.start(0, 1, STEP_TIME, 'easeOutQuad');
}

function travelTo(cell: Point): void {
    const f = floor();
    const i = idx(cell.x, cell.y);
    if (f.seen[i] === 0) {
        say(text.notBeenThere, C.STONE);
        return;
    }
    if (cell.x === game.x && cell.y === game.y) return;
    travel = { kind: 'cell', to: cell };
    travelTimer = 0;
}

function startExplore(): void {
    const m = threat();
    if (m !== undefined) {
        say(text.notInView(m.kind.id), C.STONE);
        return;
    }
    travel = { kind: 'explore' };
    travelTimer = 0;
}

function goToStairs(): void {
    const f = floor();
    // With the Ember, the way is up
    if (hasEmber()) {
        if (f.seen[idx(f.up.x, f.up.y)] === 0) {
            say(text.noStairsUpYet, C.STONE);
            return;
        }
        travel = { kind: 'cell', to: f.up };
        travelTimer = 0;
        return;
    }
    if (f.down === null) {
        say(text.noStairsDown, C.STONE);
        return;
    }
    if (f.seen[idx(f.down.x, f.down.y)] === 0) {
        say(text.noStairsDownYet, C.STONE);
        return;
    }
    travel = { kind: 'cell', to: f.down };
    travelTimer = 0;
}

function travelOnce(): void {
    const f = floor();
    if (threat() !== undefined && travel.kind === 'explore') {
        travel = null;
        return;
    }
    let dist: Uint16Array;
    if (travel.kind === 'explore') {
        // The edge of what is known, and items seen and not yet picked up: not those on
        // altars, nor the Ember, which are the player's to choose
        const goals = frontier(f);
        for (const fi of f.items) {
            const chosen = fi.altar || fi.item.kind.category === 'relic';
            if (fi.spotted && !fi.dropped && !chosen && canCarry(fi.item))
                goals.push(idx(fi.x, fi.y));
        }
        dist = distanceMap(f, goals);
        if (goals.length === 0 || dist[idx(game.x, game.y)] === UNREACHED) {
            say(f.down ? text.exploredStairs : text.explored, C.LIGHT_STONE);
            travel = null;
            return;
        }
    } else {
        dist = distanceMap(f, [idx(travel.to.x, travel.to.y)]);
    }
    const s = downhill(f, dist, game.x, game.y);
    if (s === null) {
        if (travel.kind === 'cell' && !(game.x === travel.to.x && game.y === travel.to.y)) {
            say(text.noWay, C.STONE);
        }
        travel = null;
        return;
    }
    const depth = game.depth;
    const before = playerPx();
    const alertsBefore = game.alerts;
    const result = step(s.x, s.y);
    if (result === 'moved') startSlide(before);
    // Stop on arriving, on reaching another floor, and when something new is seen
    if (result !== 'moved' || game.depth !== depth || game.alerts !== alertsBefore) travel = null;
    else if (travel.kind === 'cell' && game.x === travel.to.x && game.y === travel.to.y)
        travel = null;
}

// =====================================================================
// The pointer
// =====================================================================

function cellAt(px: number, py: number): Point | null {
    const m = lay.map;
    if (px < m.x || py < m.y || px >= m.x + m.w || py >= m.y + m.h) return null;
    const cx = math.flr((px - lay.ox) / TILE);
    const cy = math.flr((py - lay.oy) / TILE);
    return inside(cx, cy) ? { x: cx, y: cy } : null;
}

// The mouse is not shown pointing at anything until it moves
let mouseMoved = false;
let mouseStartX = -1;
let mouseStartY = -1;

function pointerCell(): Point | null {
    if (!mouseMoved) {
        if (mouseStartX < 0) {
            mouseStartX = mouse.x();
            mouseStartY = mouse.y();
        }
        mouseMoved = mouse.x() !== mouseStartX || mouse.y() !== mouseStartY;
        if (!mouseMoved) return null;
    }
    return cellAt(mouse.x(), mouse.y());
}

// The route worked out last, and what it goes by: it is drawn every frame, and changes only with
// the cell pointed at or with what the player knows
let hovered: Point[] = [];
let hoveredCell = -1;
let hoveredGround = -1;
let hoveredTurn = -1;

/** The cells of the route to where the mouse points, while the player is not travelling. */
function hoverRoute(cell: Point | null): Point[] {
    if (cell === null || travel !== null) return [];
    const i = idx(cell.x, cell.y);
    if (i !== hoveredCell || ground.version !== hoveredGround || game.turn !== hoveredTurn) {
        hoveredCell = i;
        hoveredGround = ground.version;
        hoveredTurn = game.turn;
        hovered = routeTo(cell);
    }
    return hovered;
}

function routeTo(cell: Point): Point[] {
    const f = floor();
    const i = idx(cell.x, cell.y);
    if (f.seen[i] === 0 || map.flag(cell.x, cell.y, F_SOLID)) return [];
    if (map.flag(cell.x, cell.y, F_STAIRS) && cell.x === game.x && cell.y === game.y) return [];
    const dist = distanceMap(f, [i]);
    if (dist[idx(game.x, game.y)] === UNREACHED) return [];
    return route(f, dist, game.x, game.y).slice(0, -1);
}

function playerPx(): Point {
    const x = game.x * TILE;
    const y = game.y * TILE;
    if (slide === null || tween.done(slide)) return { x, y };
    const t = tween.val(slide, 1);
    return { x: math.round(math.lerp(fromPx.x, x, t)), y: math.round(math.lerp(fromPx.y, y, t)) };
}

// =====================================================================
// Draw
// =====================================================================

export function _draw(): void {
    wearPalette();
    gfx.cls(C.BLACK);
    if (mode === 'title') {
        drawTitle();
        return;
    }
    // The cell the mouse, or a finger held on the floor, points at
    const held = fingers.find((f) => f !== undefined && f.kind === 'map');
    const cell = touching ? (held?.kind === 'map' ? held.cell : null) : pointerCell();
    const known = cell !== null && floor().seen[idx(cell.x, cell.y)] !== 0;
    const slideT =
        monsterSlide === null || tween.done(monsterSlide) ? 1 : tween.val(monsterSlide, 1);
    drawFloor(lay, playerPx(), known ? cell : null, hoverRoute(cell), slideT);
    if (fade !== null && !tween.done(fade)) drawFade(lay, tween.val(fade, 0));
    drawSide(lay, known ? describe(cell) : '');
    drawStatus(lay);
    drawLog(journalRect(), touching && !logOpen);
    if (lay.pad !== null) {
        const pad = fingers.find((f) => f !== undefined && f.kind === 'pad');
        drawPad(lay.pad, pad?.kind === 'pad' ? pad.cell : null);
    }
    if (aim !== null) {
        const path =
            aim.how === 'zap'
                ? boltReach(floor(), aim.item, aim.target)
                : throwPath(floor(), aim.target);
        drawAim(lay, path, aim.target, aim.item, aim.how, touching);
    }
    if (pack !== null) drawPack(pack, packRect(), touching);
    if (lay.buttons !== null) {
        const b = fingers.find((f) => f !== undefined && f.kind === 'button');
        const down = pack !== null ? 'items' : b?.kind === 'button' ? b.id : '';
        drawButtons(lay.buttons, down, aim !== null ? AIM_BUTTONS : PLAY_BUTTONS);
    }
    if (held?.kind === 'map' && known) drawLoupe(lay, cell, held.x, held.y, screenW);
    if (overview && mode === 'play') drawOverview(screenW, screenH, touching);
    if (mode === 'dead') drawDeath();
    if (mode === 'won') drawWin();
}

/**
 * The box at the end of a run over the darkened floor: a heading, how the run ended, its numbers
 * and a last line. It is as wide as the longest of them needs, or as the screen allows.
 */
function drawEnd(title: string, how: string, last: string, col: number): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, 0, screenW - 1, screenH - 1, C.BLACK);
    gfx.fillp(0);
    // The title has a flame on either side of it
    const flames = 2 * (8 + 16 + 6);
    const widest = Math.max(220, gfx.textWidth(how) + 24, largeHeadingWidth(title) + flames);
    const w = Math.min(widest, screenW - 8);
    const lines = wrap(how, w - 12);
    const more = (lines.length - 1) * LINE;
    const h = 92 + more;
    const x = math.flr((screenW - w) / 2);
    const y = math.flr((screenH - h) / 2);
    gfx.rectfill(x, y, x + w - 1, y + h - 1, C.NIGHT);
    gfx.rect(x, y, x + w - 1, y + h - 1, col);
    if (game.won) {
        gfx.spr(59, x + 8, y + 6);
        gfx.spr(59, x + w - 24, y + 6);
    }
    largeHeading(title, screenW / 2, y + 2, col);
    lines.forEach((line, n) => centre(line, y + 34 + n * LINE, C.PALE));
    centre(text.turnsAndSeed(game.turn, game.seed), y + more + 45, C.STONE);
    centre(last, y + more + 56, C.ORANGE);
    if (deathTime > 1) centre(touching ? text.tapOn : text.pressOn, y + more + 74, C.LIGHT_STONE);
}

function drawWin(): void {
    drawEnd(text.escaped, text.cameOut, text.escapes(wins), C.YELLOW);
}

function drawDeath(): void {
    drawEnd(
        text.died,
        text.killedOn(game.killedBy, game.depth, hasEmber()),
        deepestEver > game.deepest ? text.deepestEver(deepestEver) : text.deepestYet,
        C.RED,
    );
}

// =====================================================================
// Title
// =====================================================================

/** Give the kit's controls, which the title and the pack are made of, the game's colours. */
function initMenus(): void {
    uikit.setTheme({
        back: C.BLACK,
        panel: C.NIGHT,
        raised: C.NAVY,
        over: C.DARK_SLATE,
        held: C.SLATE,
        text: C.PALE,
        textDim: C.STONE,
        textOff: C.SLATE,
        edgeStrong: C.SLATE,
        on: C.DARK_SLATE,
        onText: C.PALE_YELLOW,
        focus: C.YELLOW,
        ok: C.ORANGE,
        error: C.RED,
    });
    // Not the kit's own keys for these: Z, X and Backspace do other things in this game
    uikit.navInput({ confirm: 'confirm', back: 'cancel' });
}

/** Have the engine take text, and a phone show its keyboard, while the seed is typed. */
function typeSeed(on: boolean): void {
    if (on !== seedTyped) sys.textInput(on);
    seedTyped = on;
}

// Between the rows of the title's menu, and between the picture and the menu
const MENU_GAP = 6;
const TITLE_GAP = 26;

/** How tall a row of the menu is: for a finger as tall as there is room for, as phones are small. */
function titleRow(): number {
    return largeTitle ? math.clamp(math.flr(screenH / 16), 20, 32) : 14;
}

/** The buttons of the title and the seed's field, from `y` down. */
function drawTitleMenu(y: number): number {
    const h = titleRow();
    const w = largeTitle ? 220 : 150;
    const x = math.flr((screenW - w) / 2);
    const row = (at: number): DithrRect => ({ x, y: y + at * (h + MENU_GAP), w, h });

    uikit.begin({ nav: true });
    if (uikit.button('begin', row(0), text.begin, { kind: 'accent' }).pressed) begins = true;
    const box = uikit.formRow(row(1), text.seed, 50);
    const seed = uikit.textField('seed', box, seedText, {
        hint: text.randomSeed,
        max: 9,
        numeric: true,
    });
    seedText = seed.text;
    if (seed.entered) begins = true;
    // The music and the language share a row, as there is no room for another under the picture
    const half = { ...row(2), w: math.flr((w - 4) / 2) };
    const isOn = `${text.music}${text.colon} ${musicIsOn() ? text.on : text.off}`;
    if (uikit.button('music', half, isOn).pressed) toggleMusic();
    const other = { ...half, x: x + w - half.w };
    if (uikit.button('language', other, text.language).pressed) nextLang();
    uikit.end();
    typeSeed(uikit.typing());
    return row(3).y;
}

function drawTitle(): void {
    // The picture, the menu and one line of text, in the middle of the screen from top to bottom.
    // A keyboard gets a line of help at the foot of it
    if (!mouse.btn(mouse.LEFT)) largeTitle = touching;
    const foot = touching ? 6 : 20;
    const menu = 3 * (titleRow() + MENU_GAP);
    const art = titleHeight(screenW);
    const free = screenH - foot - art - TITLE_GAP - menu - 12;
    const top = Math.max(4, math.flr(free / 2));
    drawTitlePicture(screenW, top, titleTime);

    const y = Math.min(top + art + TITLE_GAP, screenH - foot - 12 - menu);
    const below = drawTitleMenu(y) + 2;
    if (deepestEver > 0) centre(text.deepestSoFar(deepestEver), below, C.ORANGE);
    else centre(text.quest, below, C.PALE);
    if (touching) return;
    centre(text.titleKeys, screenH - 12, C.SLATE);
}

function centre(line: string, y: number, col: number): void {
    print(line, math.flr(screenW / 2 - gfx.textWidth(line) / 2), y, col);
}
