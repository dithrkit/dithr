// Keybreaker
//
// A game to learn touch typing with. Enemy ships carry words, and each right key shoots a letter off.
// The first letter picks the ship, and Backspace lets go of it. A wrong key ends the streak but
// costs nothing else: only an enemy that reaches the ship takes from its shield.
//
// A sector's words have only the keys that are known by then, and the enemies come as fast as the
// player types. Right keys in a row charge the hyperdrive, which Enter lets go. Esc pauses.

import { drawEffects, resetEffects, updateEffects } from './effects';
import { drawDrive, isDriving, resetDrive, startDrive, updateDrive } from './drive';
import { drawFoes } from './foeart';
import { foeFor, isTyped, nearest, resetFoes, SHIP_X, updateFoes } from './foes';
import { layout } from './layout';
import { lock, missLock, setLock, updateLock } from './lock';
import { drawPanel, lightKey, updatePanel } from './panel';
import { countRight, countWrong, DRIVE_MOST, resetRun, run, sectorName, updateRun } from './run';
import { bumpsHeld, drawEnd, drawPause, drawTitle } from './screens';
import { INK, RAMP, WHITE } from './sheet';
import {
    drawShip,
    drawShipAim,
    dropShots,
    fizzle,
    resetShip,
    ship,
    shoot,
    updateShip,
} from './ship';
import { drawSky, initSky, updateSky } from './sky';
import { play, playKey, updateSound } from './sound';
import { initTyping, readTyped } from './typing';
import { beginField, box, endField, printMiddle, updateView, view } from './view';
import { isOver, NAME_TIME, resetWaves, updateWaves, wave, WAVES } from './waves';

/** Seconds after the end before a key goes on, as the player is still typing. */
const GO_ON_AFTER = 1.2;

let screen: 'title' | 'flight' | 'end' = 'title';
let paused = false;
/** Seconds since the screen came. */
let since = 0;
let sector = 0;
/** Whether the screen was touched, which is how a phone without a keyboard shows itself. */
let touched = false;

export function _init(): void {
    math.seed(Date.now() % 0x7fffffff);
    updateView(0);
    initSky();
    initTyping();
    // Whoever goes to another window doesn't type here
    evt.on('sys:focus_lost', () => {
        if (screen === 'flight') paused = true;
    });
}

function show(next: typeof screen): void {
    screen = next;
    since = 0;
    paused = false;
}

function startFlight(): void {
    setLock(undefined);
    resetRun(sector);
    resetFoes();
    resetWaves();
    resetDrive();
    resetEffects();
    resetShip();
    show('flight');
    play('start');
}

export function _update(dt: number): void {
    const typed = readTyped();
    updateView(dt);
    updateSound(dt);
    if (paused) {
        updatePaused();
        return;
    }
    since += dt;
    updateSky(dt);
    updatePanel(dt);
    if (screen === 'title') updateTitle();
    else if (screen === 'end') updateEnd(dt);
    else updateFlight(dt, typed);
}

function updateTitle(): void {
    if (touch.pressed(0)) touched = true;
    const last = layout.lessons.length - 1;
    if (key.btnr(key.RIGHT)) sector = math.min(sector + 1, last);
    if (key.btnr(key.LEFT)) sector = math.max(sector - 1, 0);
    const [left, right] = bumpsHeld();
    if (left && right) startFlight();
}

function updatePaused(): void {
    if (key.btnp(key.ESCAPE)) paused = false;
    else if (key.btnp(key.BACKSPACE)) show('title');
}

function updateEnd(dt: number): void {
    updateEffects(dt);
    if (since < GO_ON_AFTER) return;
    if (key.btnp(key.ENTER)) startFlight();
    else if (key.btnp(key.ESCAPE)) show('title');
}

function updateFlight(dt: number, typed: string[]): void {
    if (key.btnp(key.ESCAPE)) {
        paused = true;
        return;
    }
    if (key.btnp(key.BACKSPACE)) letGo();
    if (key.btnp(key.ENTER)) startDrive(SHIP_X, ship.y);
    for (const char of typed) type(char.toLowerCase());
    updateRun(dt, nearest() !== undefined);
    updateWaves(dt);
    updateFoes(dt);
    updateDrive(dt);
    // It may have reached the ship
    if (lock.foe && isTyped(lock.foe)) setLock(undefined);
    updateLock(dt);
    updateShip(dt);
    updateEffects(dt);
    if (run.shield > 0 && !isOver()) return;
    show('end');
    play('end');
}

/** Leave a word, which is then whole again. */
function letGo(): void {
    if (lock.foe) {
        lock.foe.typed = lock.foe.landed = 0;
        dropShots(lock.foe);
    }
    setLock(undefined);
}

function type(char: string): void {
    const foe = lock.foe ?? foeFor(char);
    if (!foe || foe.word[foe.typed] !== char) {
        countWrong(lock.foe?.word[lock.foe.typed]);
        if (lock.foe) missLock();
        lightKey(char, false);
        fizzle();
        play('wrong');
        return;
    }
    const wasFull = run.drive >= DRIVE_MOST;
    countRight(char);
    if (!wasFull && run.drive >= DRIVE_MOST) play('full');
    lightKey(char, true);
    playKey();
    shoot(foe, foe.typed);
    foe.typed++;
    setLock(isTyped(foe) ? undefined : foe);
}

export function _draw(): void {
    drawSky();
    if (screen === 'title') {
        drawTitle(since, sector, touched);
        return;
    }
    beginField();
    drawShipAim();
    drawFoes();
    drawShip();
    drawEffects();
    drawDrive();
    endField();
    if (screen === 'flight') drawWords();
    drawPanel(screen === 'flight' ? nextKey() : undefined);
    if (paused) drawPause();
    if (screen === 'end') drawEnd(run.shield > 0, since >= GO_ON_AFTER);
}

/** The next key: of the word that is being typed, or else the first one of the nearest enemy. */
function nextKey(): string | undefined {
    const foe = lock.foe ?? nearest();
    return foe?.word[foe.typed];
}

/** Draw what is said over the field: where the flight is, a new wave, and a full hyperdrive. */
function drawWords(): void {
    const name = `Wave ${wave.number + 1} of ${WAVES.length}`;
    gfx.font('md', 'mavee', 'bold');
    gfx.print(`Sector ${sector + 1}`, 10, 7, WHITE);
    gfx.font('md');
    gfx.print(wave.time < NAME_TIME ? sectorName() : name, 10, 21, RAMP.cream[2]);
    const middle = math.flr(view.w / 2);
    if (wave.time < NAME_TIME - 1.4 && wave.time > -1.2) {
        gfx.font('xl', 'mavee', 'bold');
        printMiddle(name, middle + 1, math.flr(view.field / 2) - 9, INK);
        printMiddle(name, middle, math.flr(view.field / 2) - 10, WHITE);
    }
    if (run.drive >= DRIVE_MOST && !isDriving()) drawDriveSign();
}

/** Say below the ship, where no enemy is, that the hyperdrive can go. */
function drawDriveSign(): void {
    const colour = math.flr(run.time * 4) % 2 === 0 ? RAMP.cyan[2] : RAMP.cyan[1];
    const y = math.flr(ship.y) + 32;
    box(SHIP_X - 44, y, 88, 30, INK, 1);
    box(SHIP_X - 43, y, 86, 1, colour);
    gfx.font('md');
    printMiddle('Hyperdrive', SHIP_X, y + 3, RAMP.cream[3]);
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Press Enter', SHIP_X, y + 15, colour);
}
