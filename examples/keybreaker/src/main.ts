// Keybreaker
//
// A game to learn touch typing with. Enemy ships carry words, and each right key shoots a letter off.
// The first letter picks the ship, and Backspace lets go of it. A wrong key ends the streak but
// costs nothing else: only an enemy that reaches the ship takes from its shield.
//
// A sector's words have only the keys that are known by then, and the enemies come as fast as the
// player types. Right keys in a row charge the hyperdrive, which Enter lets go. Esc pauses.
//
// After three waves comes a mothership with sentences in its windows, and after eight sectors the
// flagship. A patrol is three minutes for points. The first start is a typing test, which finds the
// sector to begin in.
//
// This file has the screens, and what leads from one to the next.

import { updateEffects } from './effects';
import { drawFlight, startFlight, updateFlight } from './flight';
import { updateKeyboard } from './keyboard';
import { drawLog } from './log';
import { drawMap, moveOnMap, resetMap, updateMap } from './map';
import { drawTest, startTest, test, updateTest } from './placement';
import { accuracy, run, speedPoints, wordsPerMinute, type Mode } from './run';
import {
    addFlight,
    addPatrol,
    cleanName,
    eraseFlights,
    FLAGSHIP,
    isOpen,
    loadAll,
    namePatrol,
    saved,
    savePlayer,
} from './save';
import { drawEnd, drawPause, type Ending } from './screens';
import { drawSettings, openSettings, updateSettings } from './settings';
import { eraseSkills, loadSkills, saveSkills } from './skill';
import { drawSky, initSky, updateSky } from './sky';
import { play, setQuiet, setTune, setVolumes, updateSound } from './sound';
import { bumpsHeld, drawTitle } from './title';
import { initTyping, readTyped } from './typing';
import { updateView } from './view';

/** Seconds after the end before a key goes on, as the player is still typing. */
const GO_ON_AFTER = 1.2;
/** Whoever clears a sector with this part of the keys right goes on to the next. */
const GO_ON_RIGHT = 0.9;
/** A flight is written in the log from this many right keys on. */
const LOG_KEYS = 20;

let screen: 'title' | 'map' | 'settings' | 'log' | 'test' | 'flight' | 'end' = 'title';
let paused = false;
/** Seconds since the screen came. */
let since = 0;
let ending: Ending = { won: false, stars: 0, before: 0, pointsBefore: 0, next: 0, at: -1 };
/** Whether the screen was touched, which is how a phone without a keyboard shows itself. */
let touched = false;

export function _init(): void {
    math.seed(Date.now() % 0x7fffffff);
    updateView(0);
    initSky();
    initTyping();
    loadAll();
    loadSkills();
    setVolumes();
    setTune('title');
    run.pace = saved.pace;
    // Whoever goes to another window doesn't type here
    evt.on('sys:focus_lost', () => {
        if (screen === 'flight' || screen === 'test') pause(true);
    });
}

function pause(on: boolean): void {
    paused = on;
    setQuiet(on);
}

function show(next: typeof screen): void {
    screen = next;
    since = 0;
    pause(false);
}

function showMap(): void {
    resetMap();
    setTune('title');
    show('map');
}

function fly(mode: Mode): void {
    startFlight(mode);
    show('flight');
}

/** Fly to the chosen place on the star map. */
function flyThere(): void {
    fly(saved.place === FLAGSHIP ? 'flagship' : 'sector');
}

function beginTest(): void {
    startTest();
    // The keys are heard better with nothing behind them
    setTune();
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
    if (screen === 'title') updateTitle();
    else if (screen === 'map') updateChoice(dt, typed);
    else if (screen === 'settings') updateSet(typed);
    else if (screen === 'test') updateTesting(dt, typed);
    else if (screen === 'end') updateEnd(dt, typed);
    else if (screen === 'log') updateLog();
    else if (key.btnp(key.ESCAPE)) pause(true);
    else if (updateFlight(dt, typed)) endFlight();
}

function updateTitle(): void {
    if (touch.pressed(0)) touched = true;
    const [left, right] = bumpsHeld();
    if (!left || !right) return;
    if (saved.tested) showMap();
    else beginTest();
}

function updateChoice(dt: number, typed: string[]): void {
    updateMap(dt);
    const by = (key.btnr(key.RIGHT) ? 1 : 0) - (key.btnr(key.LEFT) ? 1 : 0);
    if (by !== 0 && moveOnMap(by)) play('move');
    // By letter and not by key, as the letters are elsewhere in another layout
    const letters = typed.map((char) => char.toLowerCase());
    if (key.btnp(key.ENTER)) {
        flyThere();
    } else if (letters.includes('p')) {
        fly('patrol');
    } else if (letters.includes('c')) {
        saved.cruise = !saved.cruise;
        savePlayer();
        play('move');
    } else if (letters.includes('l')) {
        show('log');
    } else if (letters.includes('s')) {
        openSettings();
        show('settings');
    } else if (key.btnp(key.ESCAPE)) {
        show('title');
    }
}

function updateSet(typed: string[]): void {
    const chosen = updateSettings(typed);
    if (chosen === 'test') {
        beginTest();
    } else if (chosen === 'erase') {
        eraseFlights();
        eraseSkills();
        run.pace = saved.pace;
        play('end');
        show('title');
    } else if (key.btnp(key.ESCAPE)) {
        show('map');
    }
}

function updateLog(): void {
    if (key.btnp(key.ESCAPE)) show('map');
}

function updatePaused(): void {
    if (key.btnp(key.ESCAPE)) {
        pause(false);
    } else if (key.btnp(key.BACKSPACE)) {
        keep();
        showMap();
    }
}

function updateTesting(dt: number, typed: string[]): void {
    const wasDone = test.done;
    updateTest(dt, typed);
    if (test.done && !wasDone) {
        since = 0;
        run.pace = test.pace;
        saved.place = test.start;
        saved.tested = true;
        keep();
    }
    if (key.btnp(key.ESCAPE)) {
        saved.tested = true;
        keep();
        showMap();
    } else if (wasDone && since > GO_ON_AFTER && key.btnp(key.ENTER)) {
        flyThere();
    }
}

function updateEnd(dt: number, typed: string[]): void {
    updateEffects(dt);
    if (since < GO_ON_AFTER) return;
    if (ending.name !== undefined) {
        updateName(ending.name, typed);
        return;
    }
    if (key.btnp(key.ESCAPE)) {
        showMap();
        return;
    }
    const isOn = key.btnp(key.ENTER);
    // After the flagship there is nothing to go on to
    const isFinal = run.mode === 'flagship' && ending.won;
    if (isFinal || (!isOn && !key.btnp(key.SPACE))) return;
    if (isOn) saved.place = ending.next;
    if (run.mode === 'patrol') fly('patrol');
    else flyThere();
}

/** Take the name for one of the best patrols. */
function updateName(name: string, typed: string[]): void {
    ending.name = cleanName(name + typed.join(''));
    if (key.btnp(key.BACKSPACE)) ending.name = name.slice(0, -1);
    if (!key.btnp(key.ENTER) && !key.btnp(key.ESCAPE)) return;
    namePatrol(ending.at, ending.name);
    ending.name = undefined;
    since = 0;
    play('full');
}

/** End the flight, and write it in the log. */
function endFlight(): void {
    const won = run.shield > 0;
    if (won) run.points += speedPoints();
    const { mode, points, sector } = run;
    const right = accuracy();
    const speed = wordsPerMinute();
    const { place } = saved;
    ending = { won, stars: 0, before: 0, pointsBefore: 0, next: place, at: -1 };
    // Someone who only looked on has no place in the log
    if (run.right >= LOG_KEYS) {
        const at = mode === 'patrol' ? undefined : place;
        Object.assign(ending, addFlight({ sector, speed, right, won }, points, at));
        if (mode === 'patrol') ending.at = addPatrol({ name: saved.name, points, speed, right });
        if (ending.at >= 0) ending.name = saved.name;
    }
    const goesOn = won && mode === 'sector' && right >= GO_ON_RIGHT;
    if (goesOn && isOpen(place + 1)) ending.next = place + 1;
    keep();
    show('end');
    setTune();
    play('end');
}

export function _draw(): void {
    drawSky(!['map', 'settings', 'log', 'test'].includes(screen));
    if (screen === 'title') drawTitle(since, touched);
    else if (screen === 'map') drawMap();
    else if (screen === 'settings') drawSettings();
    else if (screen === 'test') drawTest();
    else if (screen === 'log') drawLog();
    else drawFlight(screen === 'flight');
    if (paused) drawPause();
    if (screen === 'end') drawEnd(ending, since >= GO_ON_AFTER);
}
