// The mothership at the end of a sector. Its windows spell a sentence, and there are three of them, one
// after the other. It stays where it is, but its gun charges all the time: each word that is typed to
// its end, with the space after it, sets the gun back. So a steady typist is never hit.
//
// The flagship is the last of them, with twice as many sentences from all sectors.

import { addBurst, addChips, addPlate, addRing, addSmoke, flashField } from './effects';
import { FIRST_WINDOW, foes, resetFoes, SHIP_X, WINDOW, type Foe } from './foes';
import { layout } from './layout';
import { lock, setLock } from './lock';
import { cool, hurt, mend, run } from './run';
import { sentencesFrom } from './sentences';
import { play } from './sound';
import { shake, view } from './view';

/** Sentences of one mothership, and of the flagship. */
const DECKS = 3;
const FLAGSHIP_DECKS = 6;
/** Where its nose stops, from the right edge. */
const LENGTH = 348;
/** Seconds it takes to come, to light the next sentence, and to break apart. */
const COME_TIME = 3;
const CHANGE_TIME = 1.5;
export const BREAK_TIME = 3.2;
/** Seconds that the beam is there. */
export const BEAM_TIME = 0.4;
/** What the beam takes off the shield. */
const HARM = 2;
/** The gun gives this many times what the word takes, and some seconds more to read. */
const SLACK = 1.45;
const TO_READ = 2.5;
/** That of the flagship charges faster with each sentence: this is what the last one gives. */
const LAST_SLACK = 1.05;
const LAST_TO_READ = 0.9;
/** What the ship gets back before the fight. */
const MENDED = 4;

export const mothership = {
    state: 'none' as 'none' | 'coming' | 'fight' | 'change' | 'breaking' | 'gone',
    /** Its windows are a word like that of the other enemies. x is its nose. */
    foe: undefined as Foe | undefined,
    /** Which sentence it is, from 0. */
    deck: 0,
    /** Seconds since the state began. */
    since: 0,
    /** How far the gun is, 0 to 1, and seconds that the beam still shows. */
    charge: 0,
    beam: 0,
};

/** Seconds the gun needs for the word that is being typed. */
let gunTime = 10;
/** The sentences of the last fights, which don't come again soon. */
let lately: string[] = [];
let nextBurst = 0;

export function resetMothership(): void {
    Object.assign(mothership, { state: 'none', foe: undefined, deck: 0, since: 0 });
    Object.assign(mothership, { charge: 0, beam: 0 });
}

/** How many sentences this one has. */
export function decks(): number {
    return run.mode === 'flagship' ? FLAGSHIP_DECKS : DECKS;
}

function enter(state: typeof mothership.state): void {
    mothership.state = state;
    mothership.since = 0;
}

export function startMothership(): void {
    resetMothership();
    enter('coming');
    mothership.foe = {
        kind: 'mothership',
        word: pickSentence(),
        typed: 0,
        landed: 0,
        x: view.w + 20,
        y: view.field / 2,
        row: 0,
        speed: 0,
        age: 0,
    };
    mend(MENDED);
    play('alarm');
}

function pickSentence(): string {
    const { keys, capitals } = layout.lessons[run.sector];
    const isLast = run.mode === 'flagship';
    const all = sentencesFrom(run.keys, capitals === true);
    if (isLast) all.push(...sentencesFrom(run.keys, false));
    const isNew = (line: string): boolean =>
        isLast || capitals === true || [...keys].some((char) => line.includes(char));
    const fresh = all.filter((line) => !lately.includes(line));
    const best = fresh.filter(isNew);
    // Another layout may have none for a sector: then its words have to do
    const from = [best, fresh, all].find((lines) => lines.length > 0) ?? ['fff jjj'];
    const line = from[math.rndInt(from.length)];
    lately = [...lately, line].slice(-decks() * 2);
    return line;
}

/** The left edge of a window. */
export function windowX(foe: Foe, letter: number): number {
    return math.flr(foe.x) + FIRST_WINDOW + letter * WINDOW;
}

function chargeAnew(foe: Foe): void {
    const end = foe.word.indexOf(' ', foe.typed);
    const left = (end < 0 ? foe.word.length : end + 1) - foe.typed;
    const part = run.mode === 'flagship' ? mothership.deck / (FLAGSHIP_DECKS - 1) : 0;
    const slack = math.lerp(SLACK, LAST_SLACK, part);
    gunTime = (left / run.pace) * slack + math.lerp(TO_READ, LAST_TO_READ, part);
    mothership.charge = 0;
}

export function updateMothership(dt: number): void {
    const { foe } = mothership;
    if (!foe) return;
    mothership.since += dt;
    mothership.beam = math.max(mothership.beam - dt, 0);
    foe.age += dt;
    const { since, state } = mothership;
    const goal = view.w - LENGTH;
    if (state === 'coming') {
        const left = 1 - math.min(since / COME_TIME, 1);
        foe.x = goal + (LENGTH + 20) * left * left;
        if (left === 0) openFire(foe);
    } else if (state === 'fight') {
        foe.x = goal;
        updateGun(dt, foe);
        if (foe.landed >= foe.word.length) loseDeck(foe);
    } else if (state === 'change') {
        updateBursts(dt, foe, 0.28);
        if (since >= CHANGE_TIME) openFire(foe);
    } else if (state === 'breaking') {
        foe.x += 9 * dt;
        updateBursts(dt, foe, 0.09);
        if (since >= BREAK_TIME) fallApart(foe);
    }
    if (mothership.deck > 0 && state !== 'gone') addSmoke(foe, mothership.deck, dt);
}

/** Light the windows: from now on the sentence can be typed. */
function openFire(foe: Foe): void {
    enter('fight');
    foes.push(foe);
    setLock(foe);
    chargeAnew(foe);
}

function updateGun(dt: number, foe: Foe): void {
    // It waits for the shots after the last letter, and in cruise mode it never shoots
    if (run.calm || foe.typed >= foe.word.length) return;
    mothership.charge += dt / gunTime;
    if (mothership.charge < 1) return;
    mothership.beam = BEAM_TIME;
    hurt(HARM);
    cool();
    addBurst('hit', SHIP_X + 20, foe.y);
    addChips(SHIP_X + 16, foe.y, 10);
    shake(0.4);
    play('gun');
    chargeAnew(foe);
}

/** A right key was typed on it. The end of a word sets the gun back. */
export function typedOn(foe: Foe): void {
    if (foe.word[foe.typed - 1] === ' ') breakWord(foe);
}

function breakWord(foe: Foe): void {
    chargeAnew(foe);
    const side = math.rndInt(2) === 0 ? -1 : 1;
    const x = windowX(foe, foe.typed) + math.rndRange(-30, 10);
    addBurst('burst', x, foe.y + side * math.rndRange(26, 40), 0.1);
    addChips(x, foe.y + side * 32, 8);
    play('crack');
}

/** The hyperdrive takes the word that is being typed, or what is left of it. */
export function stunMothership(): void {
    const { foe, state } = mothership;
    if (!foe || state !== 'fight' || foe.typed >= foe.word.length) return;
    const from = foe.typed;
    const end = foe.word.indexOf(' ', from + 1);
    foe.typed = foe.landed = end < 0 ? foe.word.length : end + 1;
    for (let i = from; i < foe.typed; i++) {
        addBurst('spark', windowX(foe, i) + 6, foe.y, (i - from) * 0.04);
    }
    breakWord(foe);
}

/** A sentence is shot out: the next one comes, or the ship breaks apart. */
function loseDeck(foe: Foe): void {
    if (lock.foe === foe) setLock(undefined);
    resetFoes();
    mothership.deck++;
    mothership.charge = 0;
    nextBurst = 0;
    shake(0.45);
    addRing(windowX(foe, 12), foe.y, 130);
    for (let i = 0; i < 5; i++) addPlate(windowX(foe, i * 5), foe.y + (i % 2 === 0 ? -34 : 34));
    if (mothership.deck < decks()) {
        enter('change');
        foe.word = pickSentence();
        foe.typed = foe.landed = 0;
        play('boom');
    } else {
        enter('breaking');
        play('boom');
    }
}

/** Bursts all over the hull, one each few seconds. */
function updateBursts(dt: number, foe: Foe, every: number): void {
    nextBurst -= dt;
    if (nextBurst > 0) return;
    nextBurst = every;
    const x = math.min(foe.x + math.rndRange(30, LENGTH - 10), view.w - 6);
    const y = foe.y + math.rndRange(-46, 46);
    addBurst(math.rnd() < 0.3 ? 'hit' : 'burst', x, y);
    addChips(x, y, 5);
    if (math.rnd() < 0.4) addPlate(x, y);
    if (mothership.state !== 'breaking') return;
    shake(0.12);
    play('break');
}

function fallApart(foe: Foe): void {
    enter('gone');
    for (let i = 0; i < 26; i++) {
        const x = foe.x + math.rnd(LENGTH);
        const y = foe.y + math.rndRange(-60, 60);
        addPlate(x, y);
        addChips(x, y, 5);
        if (i % 2 === 0) addBurst('burst', x, y, i * 0.02);
    }
    addRing(foe.x + LENGTH / 2, foe.y, 420);
    flashField();
    shake(0.7);
    run.broken++;
    play('boom');
}
