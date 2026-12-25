// Keybreaker
//
// A game to learn touch typing with. Enemy ships carry words, and each right key shoots a letter off.
// The first letter picks the ship, and Backspace lets go of it. A wrong key ends the streak but
// costs nothing else: only an enemy that reaches the ship takes from its shield.
//
// A sector's words have only the keys that are known by then, and the enemies come as fast as the
// player types. Right keys in a row charge the hyperdrive, which Enter lets go. Esc pauses.
//
// The first start is a typing test, which finds the sector to begin in.

import { drawEffects, resetEffects, updateEffects } from './effects';
import { drawDrive, isDriving, resetDrive, startDrive, updateDrive } from './drive';
import { drawFoes } from './foeart';
import { foeFor, isTyped, nearest, resetFoes, SHIP_X, updateFoes } from './foes';
import { lightKey, updateKeyboard } from './keyboard';
import { layout } from './layout';
import { lock, missLock, setLock, updateLock } from './lock';
import { drawLog } from './log';
import { drawPanel } from './panel';
import { drawTest, startTest, test, updateTest } from './placement';
import {
    accuracy,
    countRight,
    countWrong,
    DRIVE_MOST,
    resetRun,
    run,
    sectorName,
    updateRun,
    wordsPerMinute,
} from './run';
import { addFlight, HINTS, loadAll, saved, savePlayer } from './save';
import { drawEnd, drawPause, type Ending } from './screens';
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
import { loadSkills, saveSkills } from './skill';
import { drawSky, initSky, updateSky } from './sky';
import { play, playKey, updateSound } from './sound';
import { bumpsHeld, drawTitle } from './title';
import { initTyping, readTyped } from './typing';
import { beginField, box, endField, printMiddle, updateView, view } from './view';
import { isOver, NAME_TIME, resetWaves, updateWaves, wave, WAVES } from './waves';

/** Seconds after the end before a key goes on, as the player is still typing. */
const GO_ON_AFTER = 1.2;

/** Whoever clears a sector with this part of the keys right goes on to the next. */
const GO_ON_RIGHT = 0.9;
/** A flight is written in the log from this many right keys on. */
const LOG_KEYS = 20;

let screen: 'title' | 'test' | 'flight' | 'end' | 'log' = 'title';
let paused = false;
/** Seconds since the screen came. */
let since = 0;
let ending: Ending = { won: false, stars: 0, before: 0, next: 0 };
/** Whether the screen was touched, which is how a phone without a keyboard shows itself. */
let touched = false;

export function _init(): void {
    math.seed(Date.now() % 0x7fffffff);
    updateView(0);
    initSky();
    initTyping();
    loadAll();
    loadSkills();
    run.pace = saved.pace;
    // Whoever goes to another window doesn't type here
    evt.on('sys:focus_lost', () => {
        if (screen === 'flight' || screen === 'test') paused = true;
    });
}

function show(next: typeof screen): void {
    screen = next;
    since = 0;
    paused = false;
}

function startFlight(): void {
    setLock(undefined);
    resetRun(saved.sector);
    resetFoes();
    resetWaves();
    resetDrive();
    resetEffects();
    resetShip();
    show('flight');
    play('start');
}

function beginTest(): void {
    startTest();
    show('test');
    play('start');
}

/** Keep what the player has learned, and how fast they are. */
function keep(): void {
    saved.pace = run.pace;
    savePlayer();
    saveSkills();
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
    updateKeyboard(dt);
    if (screen === 'title') updateTitle(typed);
    else if (screen === 'test') updateTesting(dt, typed);
    else if (screen === 'end') updateEnd(dt);
    else if (screen === 'flight') updateFlight(dt, typed);
    else if (key.btnp(key.ESCAPE)) show('title');
}

function updateTitle(typed: string[]): void {
    if (touch.pressed(0)) touched = true;
    const [left, right] = bumpsHeld();
    if (!saved.tested) {
        if (left && right) beginTest();
        return;
    }
    const last = layout.lessons.length - 1;
    if (key.btnr(key.RIGHT)) saved.sector = math.min(saved.sector + 1, last);
    if (key.btnr(key.LEFT)) saved.sector = math.max(saved.sector - 1, 0);
    if (left && right) {
        startFlight();
        return;
    }
    // By letter and not by key, as the letters are elsewhere in another layout
    const letters = typed.map((char) => char.toLowerCase());
    if (letters.includes('h')) {
        saved.hints = (saved.hints + 1) % HINTS.length;
        savePlayer();
    }
    if (letters.includes('l')) show('log');
    if (letters.includes('t')) beginTest();
}

function updatePaused(): void {
    if (key.btnp(key.ESCAPE)) {
        paused = false;
    } else if (key.btnp(key.BACKSPACE)) {
        keep();
        show('title');
    }
}

function updateTesting(dt: number, typed: string[]): void {
    const wasDone = test.done;
    updateTest(dt, typed);
    if (test.done && !wasDone) {
        since = 0;
        run.pace = test.pace;
        saved.sector = test.start;
        saved.tested = true;
        keep();
    }
    if (key.btnp(key.ESCAPE)) {
        saved.tested = true;
        keep();
        show('title');
    } else if (wasDone && since > GO_ON_AFTER && key.btnp(key.ENTER)) {
        startFlight();
    }
}

function updateEnd(dt: number): void {
    updateEffects(dt);
    if (since < GO_ON_AFTER) return;
    const isOn = key.btnp(key.ENTER);
    if (isOn) saved.sector = ending.next;
    if (isOn || key.btnp(key.SPACE)) startFlight();
    else if (key.btnp(key.ESCAPE)) show('title');
}

/** End the flight, and write it in the log. */
function endFlight(): void {
    const won = run.shield > 0;
    const { sector } = run;
    const right = accuracy();
    const isLast = sector >= layout.lessons.length - 1;
    const flight = { sector, speed: wordsPerMinute(), right, won };
    // Someone who only looked on has no place in the log
    const isLogged = run.right >= LOG_KEYS;
    const { stars, before } = isLogged ? addFlight(flight) : { stars: 0, before: 0 };
    const goesOn = won && right >= GO_ON_RIGHT && !isLast;
    ending = { won, stars, before, next: goesOn ? sector + 1 : sector };
    keep();
    show('end');
    play('end');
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
    endFlight();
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
    countRight(char, foe !== lock.foe);
    if (!wasFull && run.drive >= DRIVE_MOST) play('full');
    lightKey(char, true);
    playKey();
    shoot(foe, foe.typed);
    foe.typed++;
    setLock(isTyped(foe) ? undefined : foe);
}

export function _draw(): void {
    drawSky(screen !== 'test' && screen !== 'log');
    if (screen === 'title') drawTitle(since, touched);
    else if (screen === 'test') drawTest();
    else if (screen === 'log') drawLog();
    else drawFlight();
    if (paused) drawPause();
    if (screen === 'end') drawEnd(ending, since >= GO_ON_AFTER);
}

function drawFlight(): void {
    beginField();
    drawShipAim();
    drawFoes();
    drawShip();
    drawEffects();
    drawDrive();
    endField();
    if (screen === 'flight') drawWords();
    drawPanel(screen === 'flight' ? nextKey() : undefined);
}

/** The next key: of the word that is being typed, or else the first one of the nearest enemy. */
function nextKey(): string | undefined {
    const foe = lock.foe ?? nearest();
    return foe?.word[foe.typed];
}

/** Draw what is said over the field: where the flight is, a new wave, and a full hyperdrive. */
function drawWords(): void {
    const name = `Wave ${wave.number + 1} of ${WAVES.length}`;
    const what = wave.time < NAME_TIME ? sectorName() : name;
    gfx.font('md');
    // Dark below, for when the planet is there
    box(5, 4, math.max(gfx.textWidth(what), 52) + 11, 31, INK, 1);
    gfx.print(what, 10, 20, RAMP.cream[2]);
    gfx.font('md', 'mavee', 'bold');
    gfx.print(`Sector ${run.sector + 1}`, 10, 6, WHITE);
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
