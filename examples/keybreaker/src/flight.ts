// A flight, from the first enemy to the last: what is typed, and all that is drawn while it goes on.

import { drawDrive, isDriving, resetDrive, startDrive, updateDrive } from './drive';
import { addGain, drawEffects, drawSmoke, resetEffects, updateEffects } from './effects';
import { drawFoes } from './foeart';
import { foeFor, isTyped, nearest, resetFoes, SHIP_X, updateFoes, type Foe } from './foes';
import { lightKey } from './keyboard';
import { layout } from './layout';
import { lock, missLock, setLock, updateLock } from './lock';
import {
    mothership,
    resetMothership,
    startMothership,
    typedOn,
    updateMothership,
    windowX,
} from './mothership';
import { drawGunHelp, drawMothership } from './mothershipart';
import { drawPanel } from './panel';
import {
    countRight,
    countWrong,
    DRIVE_MOST,
    resetRun,
    run,
    scoreWord,
    sectorName,
    times,
    updateRun,
    type Mode,
} from './run';
import { FLAGSHIP, saved } from './save';
import { grouped } from './score';
import { INK, NEXT, RAMP, WHITE } from './sheet';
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
import { play, playKey, setTune, startTune } from './sound';
import { beginField, box, endField, printMiddle, view } from './view';
import { isOver, NAME_TIME, resetWaves, timeLeft, updateWaves, wave, waves } from './waves';

/** Seconds after the mothership is gone until the flight ends. */
const END_TIME = 1.3;
/** Seconds that a patrol still has when its clock turns red. */
const HURRY = 15;

/** The sector whose keys a patrol has: the furthest one that is clear, or the one that is chosen. */
export function patrolSector(): number {
    let sector = math.min(saved.place, FLAGSHIP - 1);
    for (let i = 0; i < FLAGSHIP; i++) if (saved.best[i].stars > 0) sector = math.max(sector, i);
    return sector;
}

export function startFlight(mode: Mode): void {
    const sector = mode === 'patrol' ? patrolSector() : math.min(saved.place, FLAGSHIP - 1);
    setLock(undefined);
    resetRun(sector, mode, saved.cruise);
    resetFoes();
    resetWaves();
    resetMothership();
    resetDrive();
    resetEffects();
    resetShip();
    startTune(sector);
    setTune(run.calm ? 'calm' : mode === 'patrol' || sector % 2 === 1 ? 'chase' : 'drift');
    play('start');
}

/** Fly on, and say whether the flight is over. */
export function updateFlight(dt: number, typed: string[]): boolean {
    if (key.btnp(key.BACKSPACE)) letGo();
    if (key.btnp(key.ENTER)) startDrive(SHIP_X, ship.y);
    const { capitals } = layout.lessons[run.sector];
    for (const char of typed) type(capitals ? char : char.toLowerCase());
    updateRun(dt, nearest() !== undefined);
    updateWaves(dt);
    updateFoes(dt);
    if (isOver() && mothership.state === 'none' && wave.time >= 0) {
        startMothership();
        if (!run.calm) setTune('mothership');
    }
    updateMothership(dt);
    updateDrive(dt);
    // It may have reached the ship
    if (lock.foe && isTyped(lock.foe)) setLock(undefined);
    updateLock(dt);
    updateShip(dt);
    updateEffects(dt);
    if (run.shield <= 0) return true;
    if (run.mode === 'patrol') return timeLeft() <= 0;
    return mothership.state === 'gone' && mothership.since > END_TIME;
}

/** Leave a word, which is then whole again. A mothership can't be left. */
function letGo(): void {
    if (lock.foe?.kind === 'mothership') return;
    if (lock.foe) {
        lock.foe.typed = lock.foe.landed = 0;
        dropShots(lock.foe);
    }
    setLock(undefined);
}

function type(char: string): void {
    // While a mothership comes or changes there is nothing to type
    if (!lock.foe && mothership.state !== 'none') return;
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
    countRight(char, foe.typed === 0);
    if (!wasFull && run.drive >= DRIVE_MOST) play('full');
    lightKey(char, true);
    playKey();
    shoot(foe, foe.typed);
    foe.typed++;
    scoreFor(foe);
    if (foe.kind === 'mothership') typedOn(foe);
    setLock(isTyped(foe) ? undefined : foe);
}

/** Give the points for a word that has just been typed to its end. */
function scoreFor(foe: Foe): void {
    const isEnd = isTyped(foe) || foe.word[foe.typed] === ' ';
    if (!isEnd || foe.word[foe.typed - 1] === ' ') return;
    const letters = foe.typed - 1 - foe.word.lastIndexOf(' ', foe.typed - 1);
    const points = scoreWord(letters);
    if (points === 0) return;
    const x = foe.kind === 'mothership' ? windowX(foe, foe.typed - letters / 2) : foe.x + 8;
    addGain(x, foe.y - 30, points, times());
}

/** Draw the flight. `isOn` is whether it still goes on, and not only its last picture. */
export function drawFlight(isOn: boolean): void {
    beginField();
    drawMothership();
    drawSmoke();
    drawShipAim();
    drawFoes();
    drawShip();
    drawEffects();
    drawDrive();
    endField();
    if (isOn) {
        drawPlace();
        drawName();
        if (run.drive >= DRIVE_MOST && !isDriving()) drawDriveSign();
        drawGunHelp();
    }
    drawPanel(isOn ? nextKey() : undefined);
}

/** The next key: of the word that is being typed, or else the first one of the nearest enemy. */
function nextKey(): string | undefined {
    const foe = lock.foe ?? nearest();
    return foe?.word[foe.typed];
}

/** Whether a mothership is there, or about to be. */
function isBoss(): boolean {
    return mothership.state !== 'none' || run.mode === 'flagship';
}

function minutes(seconds: number): string {
    const whole = math.ceil(seconds);
    return `${math.flr(whole / 60)}:${`${whole % 60}`.padStart(2, '0')}`;
}

/** Say in the corner where the flight is, and the points. */
function drawPlace(): void {
    const isPatrol = run.mode === 'patrol';
    const title = isPatrol
        ? 'Patrol'
        : run.mode === 'flagship'
          ? 'Flagship'
          : `Sector ${run.sector + 1}`;
    let what = `Wave ${wave.number + 1} of ${waves.length}`;
    if (isPatrol) what = `${minutes(timeLeft())} left`;
    else if (run.mode === 'flagship') what = 'The last fight';
    else if (isBoss()) what = 'Mothership';
    else if (wave.time < NAME_TIME) what = sectorName();
    gfx.font('md');
    // Dark below, for when the planet is there
    box(5, 4, math.max(gfx.textWidth(what), 60) + 11, run.calm ? 31 : 45, INK, 1);
    const isHurried = isPatrol && timeLeft() <= HURRY;
    gfx.print(what, 10, 20, isHurried ? RAMP.lamp[3] : RAMP.cream[2]);
    gfx.font('md', 'mavee', 'bold');
    gfx.print(title, 10, 6, WHITE);
    if (!run.calm) gfx.print(grouped(run.points), 10, 34, NEXT);
}

/** Say what comes, large and in the middle. */
function drawName(): void {
    const isComing = isBoss()
        ? ['none', 'coming'].includes(mothership.state)
        : wave.time < NAME_TIME - 1.4 && wave.time > -1.2;
    if (!isComing) return;
    let name = `Wave ${wave.number + 1} of ${waves.length}`;
    if (run.mode === 'patrol') name = 'Three minutes';
    else if (run.mode === 'flagship') name = 'The flagship';
    else if (isBoss()) name = 'Mothership';
    const middle = math.flr(view.w / 2);
    // The mothership fills the middle, so its name is above it
    const y = isBoss() ? 14 : math.flr(view.field / 2) - 10;
    gfx.font('xl', 'mavee', 'bold');
    printMiddle(name, middle + 1, y + 1, INK);
    printMiddle(name, middle, y, WHITE);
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
