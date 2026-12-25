// Keybreaker
//
// A game to learn touch typing with. Enemy ships carry words, and each right key shoots a letter off.
// The first letter picks the ship, and Backspace lets go of it. A wrong key ends the streak but
// costs nothing else: only an enemy that reaches the ship takes from its shield.
//
// A sector's words have only the keys that are known by then, and the enemies come as fast as the
// player types. Esc pauses.

import { drawEffects, resetEffects, updateEffects } from './effects';
import { drawFoes, foeFor, foes, isTyped, nearest, resetFoes, updateFoes, type Foe } from './foes';
import { layout } from './layout';
import { drawPanel, lightKey, updatePanel } from './panel';
import { countRight, countWrong, FLIGHT_TIME, resetRun, run, sectorName, updateRun } from './run';
import { bumpsHeld, drawEnd, drawPause, drawTitle } from './screens';
import { RAMP, WHITE } from './sheet';
import { drawShip, dropShots, fizzle, resetShip, shoot, updateShip } from './ship';
import { drawSky, initSky, updateSky } from './sky';
import { play, playKey, updateSound } from './sound';
import { initTyping, readTyped } from './typing';
import { beginField, endField, updateView } from './view';

/** Seconds after the end before a key goes on, as the player is still typing. */
const GO_ON_AFTER = 1.2;
/** Seconds the sector's name is there. */
const NAME_TIME = 4;

let screen: 'title' | 'flight' | 'end' = 'title';
let paused = false;
/** Seconds since the screen came. */
let since = 0;
let sector = 0;
/** The enemy whose word is being typed. */
let target: Foe | undefined;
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
    target = undefined;
    resetRun(sector);
    resetFoes();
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
    for (const char of typed) type(char.toLowerCase());
    updateRun(dt, nearest() !== undefined);
    updateFoes(dt, run.time < FLIGHT_TIME);
    // It may have reached the ship
    if (target && isTyped(target)) target = undefined;
    updateShip(dt, target);
    updateEffects(dt);
    const over = run.time >= FLIGHT_TIME && foes.length === 0;
    if (run.shield > 0 && !over) return;
    show('end');
    play('end');
}

/** Leave a word, which is then whole again. */
function letGo(): void {
    if (target) {
        target.typed = target.landed = 0;
        dropShots(target);
    }
    target = undefined;
}

function type(char: string): void {
    const foe = target ?? foeFor(char);
    if (!foe || foe.word[foe.typed] !== char) {
        countWrong(target?.word[target.typed]);
        lightKey(char, false);
        fizzle();
        play('wrong');
        return;
    }
    countRight(char);
    lightKey(char, true);
    playKey();
    foe.typed++;
    shoot(foe);
    target = isTyped(foe) ? undefined : foe;
}

export function _draw(): void {
    drawSky();
    if (screen === 'title') {
        drawTitle(since, sector, touched);
        return;
    }
    beginField();
    drawFoes(target);
    drawShip();
    drawEffects();
    endField();
    if (since < NAME_TIME && screen === 'flight') drawName();
    drawPanel(screen === 'flight' ? nextKey() : undefined);
    if (paused) drawPause();
    if (screen === 'end') drawEnd(run.shield > 0, since >= GO_ON_AFTER);
}

/** The next key: of the word that is being typed, or else the first one of the nearest enemy. */
function nextKey(): string | undefined {
    const foe = target ?? nearest();
    return foe?.word[foe.typed];
}

function drawName(): void {
    gfx.font('md', 'mavee', 'bold');
    gfx.print(`Sector ${sector + 1}`, 10, 7, WHITE);
    gfx.font('md');
    gfx.print(sectorName(), 10, 21, RAMP.cream[2]);
}
