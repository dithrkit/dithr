// The words over the field: the pause, and how a flight went.

import { FINGERS, fingerOf, layout } from './layout';
import { accuracy, run, sectorName, speedPoints, weakest, wordsPerMinute } from './run';
import { FLAGSHIP, saved, type Patrol } from './save';
import { campaign, grouped, rankAfter, rankFor, STARS_MOST } from './score';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, dim, drawStars, printMiddle, view } from './view';

const { cream, cyan, lamp, steel } = RAMP;

const BOX_W = 372;
const BOX_H = 222;

/** What a flight brought. */
export interface Ending {
    won: boolean;
    stars: number;
    /** The best speed and points in this sector before it, or 0. */
    before: number;
    pointsBefore: number;
    /** The place on the star map that comes next. It is the same one if there is more to learn. */
    next: number;
    /** Where a patrol is among the best ones, from 0, or -1. */
    at: number;
    /** The name that is typed for it, or nothing once it is written there. */
    name?: string;
}

export function drawPause(): void {
    dim();
    const middle = math.flr(view.w / 2);
    const y = math.flr(view.field / 2) - 34;
    box(middle - 125, y, 250, 68, INK, 1);
    box(middle - 124, y, 248, 1, steel[3]);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle('Paused', middle, y + 9, WHITE);
    gfx.font('md', 'mavee');
    printMiddle('Esc: go on', middle, y + 31, cream[3]);
    printMiddle('Backspace: to the star map', middle, y + 45, cream[3]);
}

/** Draw a large figure with what it is below it. */
function drawFigure(figure: string, what: string, x: number, y: number): void {
    gfx.font('xl', 'mavee', 'bold');
    printMiddle(figure, x, y, NEXT);
    gfx.font('md', 'mavee');
    printMiddle(what, x, y + 22, cream[3]);
}

/** Say how the flight went. `ready` is whether the player can go on. */
export function drawEnd(ending: Ending, ready: boolean): void {
    dim();
    const middle = math.flr(view.w / 2);
    const x = middle - BOX_W / 2;
    const y = math.flr((view.h - BOX_H) / 2);
    box(x, y, BOX_W, BOX_H, INK, 1);
    box(x + 1, y, BOX_W - 2, 1, ending.won ? cyan[1] : lamp[2]);
    if (run.mode === 'patrol') drawPatrol(ending, middle, y, ready);
    else if (run.mode === 'flagship' && ending.won) drawFinal(middle, y, ready);
    else drawSector(ending, middle, y, ready);
}

function drawFlown(middle: number, y: number): void {
    const figures = [
        [`${math.round(wordsPerMinute())}`, 'words/min'],
        [`${math.flr(accuracy() * 100)}%`, 'right keys'],
        [`${run.bestStreak}`, 'best streak'],
    ];
    if (!run.calm) figures.push([grouped(run.points), 'points']);
    figures.forEach(([figure, what], i) => {
        drawFigure(figure, what, middle + (i - (figures.length - 1) / 2) * 90, y);
    });
}

function drawSector(ending: Ending, middle: number, y: number, ready: boolean): void {
    const { won, stars, next } = ending;
    const isLast = run.mode === 'flagship';
    gfx.font('lg', 'mavee', 'bold');
    printMiddle(won ? 'Sector clear' : 'Your shield is gone', middle, y + 9, WHITE);
    gfx.font('md', 'mavee');
    const name = isLast ? 'The flagship' : `Sector ${run.sector + 1}: ${sectorName()}`;
    printMiddle(name, middle, y + 26, steel[4]);
    if (won) drawStars(middle, y + 42, stars);
    drawFlown(middle, y + 54);
    drawCompared(ending, middle, y + 93);
    drawPractice(middle, y + 112);
    if (!ready) return;
    const isOn = next !== saved.place;
    const place =
        next === FLAGSHIP ? 'the flagship' : `sector ${next + 1}, ${layout.lessons[next]?.name}`;
    gfx.font('md', 'mavee', 'bold');
    printMiddle(isOn ? `Enter: on to ${place}` : 'Enter: fly again', middle, y + 170, WHITE);
    gfx.font('md', 'mavee');
    if (isOn) printMiddle('Space: fly this one again', middle, y + 185, cream[3]);
    if (!won) {
        const text = 'Too hard? C on the star map is cruise mode, with no danger';
        printMiddle(text, middle, y + 200, steel[4]);
    }
    printMiddle('Esc: to the star map', middle, y + (isOn ? 199 : 185), cream[3]);
}

/** Compare a flight with the best ones before it in the same place. */
function drawCompared(ending: Ending, middle: number, y: number): void {
    const { won, before, pointsBefore } = ending;
    if (before <= 0) {
        if (won && speedPoints() > 0) {
            printMiddle(`With ${speedPoints()} points for your speed`, middle, y, steel[4]);
        }
        return;
    }
    const faster = math.round(wordsPerMinute()) - math.round(before);
    let text = `Your best here: ${math.round(before)} words a minute`;
    if (pointsBefore > 0) text += `, ${grouped(pointsBefore)} points`;
    const isFaster = won && faster > 0;
    const isMore = won && !run.calm && run.points > pointsBefore;
    if (isMore) text = `Your best score here, by ${grouped(run.points - pointsBefore)}`;
    if (isFaster) text = `Your fastest flight here, by ${faster} words a minute`;
    if (isMore && isFaster) text = 'Your fastest flight here, and your best score';
    printMiddle(text, middle, y, isMore || isFaster ? cyan[2] : steel[4]);
}

function drawPractice(middle: number, y: number): void {
    const weak = weakest(3);
    if (weak.length === 0) return;
    printMiddle('Practice these keys:', middle, y, cream[3]);
    weak.forEach((char, i) => {
        const at = middle + (i - (weak.length - 1) / 2) * 88;
        gfx.font('lg', 'mavee mono', 'bold');
        printMiddle((char === '/' ? '?' : char).toUpperCase(), at, y + 14, WHITE);
        gfx.font('sm');
        printMiddle(FINGERS[fingerOf(char)].replace(' finger', ''), at, y + 32, steel[4]);
    });
    gfx.font('md', 'mavee');
}

function drawPatrol(ending: Ending, middle: number, y: number, ready: boolean): void {
    const { at, name, won } = ending;
    gfx.font('lg', 'mavee', 'bold');
    printMiddle(won ? 'Patrol complete' : 'Your shield is gone', middle, y + 9, WHITE);
    const rank = rankFor(accuracy());
    const after = rankAfter(accuracy());
    gfx.font('md', 'mavee');
    const goal = after ? `.  ${after[0]} from ${math.round(after[1] * 100)}% right keys` : '';
    if (run.right > 0) printMiddle(`Rank: ${rank}${goal}`, middle, y + 27, steel[4]);
    drawFlown(middle, y + 44);
    drawBest(at, name, middle - 150, y + 88);
    if (!ready) return;
    gfx.font('md', 'mavee', 'bold');
    if (name !== undefined) {
        printMiddle('One of your best! Type your name, then Enter', middle, y + 188, NEXT);
        return;
    }
    printMiddle('Enter: fly another patrol', middle, y + 186, WHITE);
    gfx.font('md', 'mavee');
    printMiddle('Esc: to the star map', middle, y + 200, cream[3]);
}

/** Draw the best patrols, with the name that is typed for the one at a place. */
function drawBest(at: number, name: string | undefined, x: number, y: number): void {
    gfx.font('md', 'mavee');
    if (saved.patrols.length === 0) {
        const text = run.calm ? 'A cruise has no points' : 'No patrol has points yet';
        printMiddle(text, x + 150, y + 30, steel[4]);
        return;
    }
    const right = (text: string, end: number, top: number, colour: number): void => {
        gfx.print(text, end - gfx.textWidth(text), top, colour);
    };
    gfx.print('Best patrols', x + 20, y, steel[4]);
    right('points', x + 174, y, steel[4]);
    right('speed', x + 224, y, steel[4]);
    right('right', x + 288, y, steel[4]);
    saved.patrols.forEach((patrol: Patrol, i) => {
        const top = y + 16 + i * 15;
        const isNew = i === at;
        const colour = isNew ? NEXT : cream[3];
        if (isNew) box(x - 4, top - 1, 308, 15, steel[1], 1);
        gfx.print(`${i + 1}`, x + 4, top, steel[4]);
        const isTyped = isNew && name !== undefined;
        gfx.print(
            (isTyped ? name : patrol.name) || (isTyped ? '' : 'No name'),
            x + 20,
            top,
            colour,
        );
        if (isTyped && math.flr(sys.time() * 2.5) % 2 === 0) {
            box(x + 20 + gfx.textWidth(name), top + 11, 7, 1, NEXT);
        }
        right(grouped(patrol.points), x + 174, top, colour);
        right(`${math.round(patrol.speed)}`, x + 224, top, colour);
        right(`${math.flr(patrol.right * 100)}%`, x + 288, top, colour);
    });
}

/** The end of the way: the final score, from all places together. */
function drawFinal(middle: number, y: number, ready: boolean): void {
    const { points, stars, cleared, speed, right } = campaign();
    gfx.font('lg', 'mavee', 'bold');
    printMiddle('The flagship is broken', middle, y + 10, WHITE);
    const left = saved.best.length - cleared;
    gfx.font('md', 'mavee');
    const all = 'Every sector is free';
    const some = `${left} ${left === 1 ? 'sector is' : 'sectors are'} still to be cleared`;
    printMiddle(left > 0 ? some : all, middle, y + 28, left > 0 ? cream[3] : cyan[2]);
    gfx.font('md', 'mavee');
    printMiddle('Final score', middle, y + 52, cream[3]);
    gfx.font('xl', 'mavee', 'bold');
    printMiddle(grouped(points), middle, y + 66, NEXT);
    printMiddle(rankFor(right), middle, y + 92, WHITE);
    drawFigure(`${math.round(speed)}`, 'words/min', middle - 110, y + 124);
    drawFigure(`${math.flr(right * 100)}%`, 'right keys', middle, y + 124);
    drawFigure(`${stars}/${STARS_MOST}`, 'stars', middle + 110, y + 124);
    if (!ready) return;
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Esc: to the star map', middle, y + 186, WHITE);
    gfx.font('md', 'mavee');
    printMiddle('A better flight in any sector raises it', middle, y + 200, steel[4]);
}
