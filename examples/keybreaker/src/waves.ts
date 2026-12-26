// What comes when. A sector is three waves with a breath between them, and each brings something new:
// scouts and mines, then freighters, then scouts in groups. A patrol is one long wave that ends with
// its time, and the flagship comes alone.

import { addFoe, foes, isRowFree, isTyped, lettersLeft, rowCount } from './foes';
import { keyOf, layout } from './layout';
import { run } from './run';
import { weakKeys } from './skill';
import { play } from './sound';
import { wordsOf } from './words';

interface Wave {
    /** Seconds that enemies come for. */
    time: number;
    /** Seconds of typing that should be in sight, at the player's speed. */
    backlog: number;
    /** The time an enemy takes, as a part of what the player needs for all words in sight. */
    slack: number;
    /** How many of ten enemies are mines. */
    mines: number;
    /** Seconds into the wave at which a freighter comes. */
    freighters: readonly number[];
    /** Seconds into the wave at which three scouts come at once. */
    groups: readonly number[];
}

const SECTOR: readonly Wave[] = [
    { time: 32, backlog: 4, slack: 1.5, mines: 2.2, freighters: [], groups: [] },
    { time: 38, backlog: 5, slack: 1.45, mines: 2, freighters: [3, 24], groups: [] },
    { time: 42, backlog: 6, slack: 1.4, mines: 2, freighters: [15, 32], groups: [2, 25] },
];
/** Seconds of a patrol. */
export const PATROL_TIME = 180;
const PATROL: readonly Wave[] = [
    {
        time: PATROL_TIME,
        backlog: 5.5,
        slack: 1.45,
        mines: 2,
        freighters: [14, 40, 64, 90, 114, 138, 162],
        groups: [26, 52, 78, 102, 126, 150, 172],
    },
];
/** Seconds between two waves. */
const BREAK = 3;
/** Seconds that a wave's name is there. */
export const NAME_TIME = 2.4;
const FOES_MOST = 6;
/** Scouts carry words up to this long. */
const SCOUT_WORD = 7;

/** The waves of this flight. */
export let waves: readonly Wave[] = SECTOR;

export const wave = {
    /** Which one it is, from 0. */
    number: 0,
    /** Seconds into it, below 0 in the breath before it. */
    time: 0,
};

let scoutWords: string[] = [];
let newWords: string[] = [];
let longWords: string[] = [];
/** The last words, which don't come again soon. */
let lately: string[] = [];
/** Seconds to the next enemy. */
let wait = 0;
/** What waits for a free row. */
let freighters = 0;
let grouped = 0;

export function resetWaves(): void {
    lately = [];
    waves = { sector: SECTOR, patrol: PATROL, flagship: [] }[run.mode];
    wave.number = 0;
    wave.time = -1.2;
    wait = 0;
    freighters = grouped = 0;
    const { keys, capitals } = layout.lessons[run.sector];
    // On a patrol all that is known comes, and in a sector mostly what it teaches
    const isPatrol = run.mode === 'patrol';
    const words = wordsOf(run.sector);
    if (isPatrol && capitals) words.push(...wordsOf(run.sector - 1));
    const hasNew = (word: string): boolean =>
        isPatrol || capitals === true || [...keys].some((char) => word.includes(char));
    scoutWords = words.filter((word) => word.length <= SCOUT_WORD);
    newWords = scoutWords.filter(hasNew);
    longWords = words.filter((word) => word.length > SCOUT_WORD && hasNew(word));
    // With only the home row there are few long ones
    if (longWords.length < 5) longWords = newWords.filter((word) => word.length >= 5);
}

/** Whether all waves have come and nothing is left of them: time for the mothership. */
export function isOver(): boolean {
    if (run.mode === 'patrol') return false;
    return wave.number >= waves.length - 1 && !isComing() && foes.length === 0;
}

/** Seconds that a patrol still has. */
export function timeLeft(): number {
    return math.clamp(PATROL_TIME - wave.time, 0, PATROL_TIME);
}

function isComing(): boolean {
    return waves.length > 0 && (wave.time < waves[wave.number].time || freighters > 0);
}

export function updateWaves(dt: number): void {
    const before = wave.time;
    wave.time += dt;
    if (wave.time < 0 || waves.length === 0) return;
    const now = waves[wave.number];
    if (before < 0) play('wave');
    if (!isComing()) {
        if (foes.length === 0 && wave.number < waves.length - 1) {
            wave.number++;
            wave.time = -BREAK;
        }
        return;
    }
    const starts = (at: number): boolean => before < at && wave.time >= at;
    if (now.freighters.some(starts)) freighters++;
    if (now.groups.some(starts)) grouped = 3;

    // After a hit no more come for a while
    if (run.relief > 0) return;
    wait -= dt;
    // The next one comes in its time, or sooner if there is little left to type
    if (lettersLeft() < run.pace * now.backlog) wait = math.min(wait, 0.35);
    if (grouped > 0) wait = math.min(wait, 0.12);
    if (wait > 0) return;
    wait = 0.3;
    if (freighters > 0 && sendFreighter()) return;
    if (wave.time < now.time) sendSmall(now);
}

/** Seconds an enemy gets to the ship: enough for all in sight, less when the player does well. */
function secondsFor(word: string): number {
    const { slack } = waves[wave.number];
    const needed = ((lettersLeft() + word.length) / run.pace) * slack;
    // Whoever types fast finds words fast too, and so gets a little less
    const least = math.clamp(math.remap(run.pace, 1.5, 5, 0.6, 0.5), 0.5, 0.6);
    return math.clamp((needed + 5) * math.lerp(1, least, run.heat), 6, 60);
}

function freeRow(): number {
    const free: number[] = [];
    for (let row = 0; row < rowCount(); row++) if (isRowFree(row)) free.push(row);
    return free.length > 0 ? free[math.rndInt(free.length)] : -1;
}

function sendFreighter(): boolean {
    const row = freeRow();
    const word = pickWord(longWords);
    if (row < 0 || !word || foes.some((foe) => foe.kind === 'freighter')) return false;
    addFoe('freighter', word, row, secondsFor(word) * 1.1);
    freighters--;
    wait = 1.5;
    return true;
}

function sendSmall(now: Wave): void {
    const row = freeRow();
    if (row < 0 || foes.length >= FOES_MOST) return;
    const isMine = grouped === 0 && math.rnd() < now.mines / 10;
    const word = isMine ? pickLetter() : pickWord(math.rnd() < 0.7 ? newWords : scoutWords);
    if (!word) return;
    addFoe(isMine ? 'mine' : 'scout', word, row, secondsFor(word));
    if (grouped > 0) grouped--;
    wait = (word.length + 1.2) / (run.pace * math.lerp(0.9, 1.15, run.heat));
}

/** The keys of the first letters on the screen. No two words may start with the same one. */
function takenLetters(): string[] {
    return foes.filter((foe) => !isTyped(foe)).map((foe) => keyOf(foe.word[0]).key);
}

function pickWord(from: string[]): string | undefined {
    const taken = takenLetters();
    const free = from.filter(
        (word) => !taken.includes(keyOf(word[0]).key) && !lately.includes(word),
    );
    if (free.length === 0) return undefined;
    // Of a few the one with the most weak keys is taken
    const weak = weakKeys(run.keys, 3);
    const weakIn = (word: string): number =>
        [...word].filter((c) => weak.includes(keyOf(c).key)).length;
    let best = free[math.rndInt(free.length)];
    for (let i = 0; i < 2; i++) {
        const other = free[math.rndInt(free.length)];
        if (weakIn(other) > weakIn(best)) best = other;
    }
    lately = [...lately, best].slice(-8);
    return best;
}

/** A letter for a mine: often a weak one. */
function pickLetter(): string | undefined {
    const taken = takenLetters();
    const weak = weakKeys(run.keys, 3).filter((char) => !taken.includes(char));
    if (weak.length > 0 && math.rnd() < 0.7) return onMine(weak[math.rndInt(weak.length)]);
    const free = [...run.keys].filter((char) => !taken.includes(char));
    return free.length > 0 ? onMine(free[math.rndInt(free.length)]) : undefined;
}

/** What a key writes on a mine: the slash has a question mark, which is what is learned. */
function onMine(char: string): string {
    if (char === '/') return '?';
    return layout.lessons[run.sector].capitals ? char.toUpperCase() : char;
}
