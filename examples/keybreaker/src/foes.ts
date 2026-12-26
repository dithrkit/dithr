// The enemies. Each carries a word, and each right key breaks a letter off it. They come from the right
// in rows of their own, so that no word covers another, and turn to the ship at the end.
//
// Scouts carry short words and mines a single letter. A freighter carries a long word with a container
// for each letter, and its first container left is where it is: every shot makes it shorter, and so
// takes it further from the ship.

import { addBurst, addChips, addPlate, addRing } from './effects';
import { cool, hurt, run } from './run';
import { play } from './sound';
import { shake, view } from './view';

export interface Foe {
    kind: 'scout' | 'mine' | 'freighter' | 'mothership';
    word: string;
    /** Letters typed, and letters that a shot has reached. */
    typed: number;
    landed: number;
    /** The middle of a scout or a mine, and the front of a freighter. */
    x: number;
    y: number;
    row: number;
    speed: number;
    age: number;
}

/** What an enemy takes off the shield. */
const HARM = { scout: 3, mine: 2, freighter: 4, mothership: 0 };
/** The height of a ship with its word below it. */
const ROW = 46;
/** The least room between two enemies of a row. */
const GAP = 10;
/** The width of a letter below a scout. */
const LETTER = 9;
/** Where the ship is, from the left edge. */
export const SHIP_X = 54;
/** An enemy this near to the ship has reached it. */
const REACH = 36;
/** From this far on an enemy turns to the ship. */
const TURN = 150;
/** After a hit all others come at this part of their speed for a while. */
const HOLD_BACK = 0.25;
/** In cruise mode the enemies wait at this part of the picture until they are typed. */
const WAIT_AT = 0.42;
/** An enemy flies in this much faster, until its word is in the picture. */
const FLY_IN = 5;
/** The width of a container, and of the tug behind them. */
export const CONTAINER = 16;
const TUG = 34;
/** Where a mothership's first window is, from its nose, and the width of each. */
export const FIRST_WINDOW = 32;
export const WINDOW = 13;

export let foes: Foe[] = [];

export function resetFoes(): void {
    foes = [];
}

export function addFoe(
    kind: 'scout' | 'mine' | 'freighter',
    word: string,
    row: number,
    seconds: number,
): void {
    const x = view.w + (kind === 'freighter' ? 6 : 34);
    const width = kind === 'freighter' ? word.length * CONTAINER + TUG : 44;
    const speed = math.max(view.w - width - SHIP_X - REACH, 60) / seconds;
    foes.push({ kind, word, typed: 0, landed: 0, x, y: rowY(row), row, speed, age: 0 });
}

export function rowCount(): number {
    return math.max(math.flr((view.field - 12) / ROW), 1);
}

export function rowY(row: number): number {
    return ((view.field - 12) / rowCount()) * (row + 0.5) - 5;
}

/** Whether another enemy can come into a row. */
export function isRowFree(row: number): boolean {
    return foes.every((foe) => foe.row !== row || endOf(foe) < view.w - 24);
}

/** Half the width of a scout or a mine, with its word. */
function halfOf(foe: Foe): number {
    return foe.kind === 'scout' ? math.max(foe.word.length * LETTER * 0.5 + 6, 20) : 18;
}

/** The right end of an enemy with its word. */
export function endOf(foe: Foe): number {
    if (foe.kind !== 'freighter') return foe.x + halfOf(foe);
    return foe.x + (foe.word.length - foe.landed) * CONTAINER + TUG;
}

function startOf(foe: Foe): number {
    return foe.kind === 'freighter' ? foe.x : foe.x - halfOf(foe);
}

/** Where a shot at a letter of an enemy goes. */
export function hitX(foe: Foe, letter: number): number {
    if (foe.kind === 'mothership') return foe.x + FIRST_WINDOW + (letter + 0.5) * WINDOW;
    if (foe.kind !== 'freighter') return foe.x - 14;
    return foe.x + math.max(letter - foe.landed, 0) * CONTAINER;
}

/** How far an enemy is above or below its place, as it flies. */
export function bobOf(foe: Foe): number {
    return math.round(math.sin(foe.age * 2 + foe.row));
}

export function isTyped(foe: Foe): boolean {
    return foe.typed >= foe.word.length;
}

/** Whether there is a word to type in sight. */
export function isInSight(foe: Foe): boolean {
    return !isTyped(foe) && foe.x < view.w;
}

/** The nearest enemy whose word starts with a letter, or undefined. */
export function foeFor(char: string): Foe | undefined {
    return nearest(foes.filter((foe) => isInSight(foe) && foe.word[0] === char));
}

export function nearest(among: Foe[] = foes.filter(isInSight)): Foe | undefined {
    let found: Foe | undefined;
    for (const foe of among) if (!found || foe.x < found.x) found = foe;
    return found;
}

/** The letters that still have to be typed. */
export function lettersLeft(): number {
    return foes.reduce((sum, foe) => sum + foe.word.length - foe.typed, 0);
}

export function updateFoes(dt: number): void {
    const shipY = view.field / 2;
    for (const foe of foes) {
        // The mothership goes its own way
        if (foe.kind === 'mothership') continue;
        foe.age += dt;
        // One that is typed only waits for the shots
        if (isTyped(foe)) continue;
        const isBehind = foes.some(
            (other) =>
                other.row === foe.row && other.x < foe.x && startOf(foe) < endOf(other) + GAP,
        );
        const comesIn = endOf(foe) > view.w - (foe.kind === 'freighter' ? 4 : 24);
        if (run.calm && (isBehind || foe.x < view.w * WAIT_AT)) continue;
        const held = run.relief > 0 && !comesIn ? HOLD_BACK : 1;
        foe.x -= foe.speed * (isBehind ? 0.5 : comesIn ? FLY_IN : 1) * held * dt;
        const near = math.clamp(1 - (foe.x - SHIP_X - REACH) / (TURN - REACH), 0, 1);
        foe.y = math.lerp(rowY(foe.row), shipY, near * near);
        if (foe.x < SHIP_X + REACH) reachShip(foe);
    }
    foes = foes.filter((foe) => foe.kind === 'mothership' || foe.landed < foe.word.length);
}

function reachShip(foe: Foe): void {
    if (foe.kind === 'freighter') addTrail(foe, 'hit');
    foe.landed = foe.word.length;
    foe.typed = foe.word.length;
    hurt(HARM[foe.kind]);
    cool();
    addBurst('hit', foe.x, foe.y);
    addChips(foe.x, foe.y, 10);
    shake(0.35);
    play('hurt');
}

/** A shot has reached an enemy. */
export function land(foe: Foe): void {
    if (foe.landed >= foe.word.length) return;
    if (foe.kind === 'mothership') {
        // The hyperdrive may have taken the letter already
        if (foe.landed >= foe.typed) return;
        addBurst('spark', hitX(foe, foe.landed), foe.y);
        addChips(hitX(foe, foe.landed), foe.y, 3);
        foe.landed++;
        return;
    }
    foe.landed++;
    if (foe.landed === foe.word.length) {
        destroy(foe);
        return;
    }
    addBurst('spark', hitX(foe, 0) + 2, foe.y);
    if (foe.kind === 'freighter') {
        addChips(foe.x + 8, foe.y, 4);
        foe.x += CONTAINER;
        play('crack');
    } else {
        foe.x = math.min(foe.x + 2, view.w);
    }
}

/** Blow an enemy up, whatever is left of its word. */
export function destroy(foe: Foe): void {
    if (foe.kind === 'freighter') {
        addTrail(foe, 'burst');
        addRing(foe.x + 20, foe.y, 60);
        addPlate(foe.x + 10, foe.y);
        addPlate(foe.x + 24, foe.y);
        shake(0.3);
    } else {
        addBurst('burst', foe.x, foe.y);
        addRing(foe.x, foe.y, 34);
        addChips(foe.x, foe.y, foe.kind === 'mine' ? 8 : 14);
    }
    foe.typed = foe.landed = foe.word.length;
    run.broken++;
    play('break');
}

/** Bursts along what is left of a freighter, one after the other. */
function addTrail(foe: Foe, kind: 'burst' | 'hit'): void {
    const end = endOf(foe);
    for (let x = foe.x + 4, i = 0; x < end; x += 26, i++) {
        addBurst(kind, x, foe.y + (i % 2 === 0 ? -5 : 6), i * 0.07);
        addChips(x, foe.y, 8);
    }
}
