// The enemies. Each carries a word, and each right key breaks a letter off it. They come from the right
// in rows of their own, so that no word covers another, and turn to the ship at the end.

import { addBurst, addChips } from './effects';
import { layout } from './layout';
import { hurt, run, weakest } from './run';
import { drawPiece, INK, NEXT, PIECES, RAMP, WHITE } from './sheet';
import { play } from './sound';
import { shake, view } from './view';
import { wordsFrom } from './words';

export interface Foe {
    kind: 'scout' | 'mine';
    word: string;
    /** Letters typed, and letters that a shot has reached. */
    typed: number;
    landed: number;
    x: number;
    y: number;
    row: number;
    speed: number;
    age: number;
}

/** What an enemy takes off the shield. */
const HARM = { scout: 3, mine: 2 };
const FOES_MOST = 6;
/** The height of a ship with its word below it. */
const ROW = 46;
/** The least room between two enemies of a row. */
const ROOM = 92;
/** Where the ship is, from the left edge. */
export const SHIP_X = 54;
/** An enemy this near to the ship has reached it. */
const REACH = 36;
/** From this far on an enemy turns to the ship. */
const TURN = 150;

export let foes: Foe[] = [];
let words: string[] = [];
let newWords: string[] = [];
/** The last words, which don't come again soon. */
let lately: string[] = [];
/** Seconds of typing that should be in sight, at the player's speed. */
const BACKLOG = 5;
/** An enemy flies in this much faster, until its word is in the picture. */
const FLY_IN = 5;
/** Seconds to the next enemy. */
let wait = 0;

export function resetFoes(): void {
    foes = [];
    lately = [];
    wait = 1;
    words = wordsFrom(run.keys);
    const { keys } = layout.lessons[run.sector];
    newWords = words.filter((word) => [...keys].some((char) => word.includes(char)));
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
function lettersLeft(): number {
    return foes.reduce((sum, foe) => sum + foe.word.length - foe.typed, 0);
}

/** A row whose last enemy is far enough in, or -1. */
function freeRow(): number {
    const rows = math.max(math.flr((view.field - 12) / ROW), 1);
    const free: number[] = [];
    for (let row = 0; row < rows; row++) {
        if (foes.every((foe) => foe.row !== row || foe.x < view.w - ROOM + 20)) free.push(row);
    }
    return free.length > 0 ? free[math.rndInt(free.length)] : -1;
}

/** A word that starts with none of the letters on the screen, or undefined. */
function pickWord(): string | undefined {
    const taken = foes.filter((foe) => !isTyped(foe)).map((foe) => foe.word[0]);
    const isFree = (word: string): boolean => !taken.includes(word[0]) && !lately.includes(word);
    // Most words have a new key in them, and of a few the one with the most weak keys is taken
    const free = (math.rnd() < 0.7 ? newWords : words).filter(isFree);
    if (free.length === 0) return undefined;
    const weak = weakest(3);
    const weakIn = (word: string): number => [...word].filter((c) => weak.includes(c)).length;
    let best = free[math.rndInt(free.length)];
    for (let i = 0; i < 2; i++) {
        const other = free[math.rndInt(free.length)];
        if (weakIn(other) > weakIn(best)) best = other;
    }
    return best;
}

/** A letter for a mine: often a weak one. */
function pickLetter(): string | undefined {
    const taken = foes.filter((foe) => !isTyped(foe)).map((foe) => foe.word[0]);
    const weak = weakest(3).filter((char) => !taken.includes(char));
    if (weak.length > 0 && math.rnd() < 0.7) return weak[math.rndInt(weak.length)];
    const free = [...run.keys].filter((char) => !taken.includes(char));
    return free[math.rndInt(free.length)];
}

function addFoe(): void {
    const row = freeRow();
    if (row < 0 || foes.length >= FOES_MOST) return;
    const kind = math.rnd() < 0.22 ? 'mine' : 'scout';
    const word = kind === 'mine' ? pickLetter() : pickWord();
    if (!word) return;
    if (kind === 'scout') lately = [...lately, word].slice(-8);
    // Enough time for all that is there, at the player's own speed, and some to spare
    const seconds = math.clamp(((lettersLeft() + word.length) / run.pace) * 1.5 + 5, 8, 60);
    const speed = (view.w - SHIP_X) / seconds;
    foes.push({
        kind,
        word,
        typed: 0,
        landed: 0,
        x: view.w + 34,
        y: rowY(row),
        row,
        speed,
        age: 0,
    });
    wait = (word.length + 1.2) / (run.pace * (0.8 + math.min(run.time / 400, 0.25)));
}

function rowY(row: number): number {
    const rows = math.max(math.flr((view.field - 12) / ROW), 1);
    return ((view.field - 12) / rows) * (row + 0.5) - 5;
}

export function updateFoes(dt: number, more: boolean): void {
    wait -= dt;
    // The next one comes in its time, or sooner if there is little left to type
    if (lettersLeft() < run.pace * BACKLOG && run.time > 1.5) wait = math.min(wait, 0.35);
    if (more && wait <= 0) {
        wait = 0.35;
        addFoe();
    }
    const shipY = view.field / 2;
    for (const foe of foes) {
        foe.age += dt;
        // One that is typed only waits for the shots
        if (isTyped(foe)) continue;
        const ahead = foes.some(
            (other) => other.row === foe.row && other.x < foe.x && foe.x - other.x < ROOM,
        );
        const comesIn = foe.x > view.w - 44;
        foe.x -= foe.speed * (ahead ? 0.5 : comesIn ? FLY_IN : 1) * dt;
        const near = math.clamp(1 - (foe.x - SHIP_X - REACH) / (TURN - REACH), 0, 1);
        foe.y = math.lerp(rowY(foe.row), shipY, near * near);
        if (foe.x < SHIP_X + REACH) {
            foe.landed = foe.word.length;
            foe.typed = foe.word.length;
            hurt(HARM[foe.kind]);
            addBurst('hit', foe.x, foe.y);
            addChips(foe.x, foe.y, 10);
            shake(0.35);
            play('hurt');
        }
    }
    foes = foes.filter((foe) => foe.landed < foe.word.length);
}

/** A shot has reached an enemy. */
export function land(foe: Foe): void {
    if (foe.landed >= foe.word.length) return;
    foe.landed++;
    if (foe.landed < foe.word.length) {
        addBurst('spark', foe.x - 12, foe.y);
        foe.x = math.min(foe.x + 2, view.w);
        return;
    }
    run.broken++;
    addBurst('burst', foe.x, foe.y);
    addChips(foe.x, foe.y, foe.kind === 'mine' ? 8 : 14);
    play('break');
}

export function drawFoes(target: Foe | undefined): void {
    for (const foe of foes) {
        const bob = math.round(math.sin(foe.age * 2 + foe.row));
        if (foe.kind === 'mine') drawMine(foe, foe.y + bob, foe === target);
        else drawScout(foe, foe.y + bob, foe === target);
    }
}

function drawMine(foe: Foe, y: number, isTarget: boolean): void {
    drawPiece(PIECES.mine, foe.x, y);
    if (isTyped(foe)) return;
    gfx.font('lg', 'mavee mono', 'bold');
    gfx.print(foe.word, math.flr(foe.x) - 3, math.flr(y) - 8, isTarget ? NEXT : WHITE);
}

function drawScout(foe: Foe, y: number, isTarget: boolean): void {
    const { foeFire, scout } = PIECES;
    drawPiece(foeFire, foe.x + 14, y, math.flr(foe.age * 14) % foeFire.frames);
    drawPiece(scout, foe.x, y);
    if (!isTyped(foe)) drawWord(foe, math.flr(foe.x), math.flr(y) + 18, isTarget);
}

function drawWord(foe: Foe, x: number, y: number, isTarget: boolean): void {
    gfx.font('lg', 'mavee mono', 'bold');
    const w = gfx.textWidth(foe.word);
    const left = x - math.flr(w / 2);
    const letter = w / foe.word.length;
    gfx.rectfill(left - 5, y, left + w + 3, y + 14, INK);
    gfx.rectfill(left - 4, y - 1, left + w + 2, y + 15, INK);
    gfx.line(left - 3, y - 1, left + w + 1, y - 1, isTarget ? NEXT : RAMP.steel[3]);
    if (isTarget) {
        // The next letter is dark on a bright key, as on the panel's keyboard
        const next = left + foe.typed * letter;
        gfx.rectfill(next - 1, y + 1, next + letter - 1, y + 14, NEXT);
    }
    for (let i = 0; i < foe.word.length; i++) {
        const isNext = isTarget && i === foe.typed;
        const colour = i < foe.typed ? RAMP.steel[2] : isNext ? INK : WHITE;
        gfx.print(foe.word[i], left + i * letter, y, colour);
    }
}
