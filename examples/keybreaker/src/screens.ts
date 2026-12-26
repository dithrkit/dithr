// The words over the field: the pause and how a flight went.

import { FINGERS, fingerOf, layout } from './layout';
import { accuracy, run, sectorName, weakest, wordsPerMinute } from './run';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, dim, drawStars, printMiddle, view } from './view';

const { cream, cyan, lamp, steel } = RAMP;

/** What a flight brought. */
export interface Ending {
    won: boolean;
    stars: number;
    /** The best speed in this sector before it, or 0. */
    before: number;
    /** The sector that comes next. It is the same one if there is more to learn in it. */
    next: number;
}

export function drawPause(): void {
    dim();
    const middle = math.flr(view.w / 2);
    const y = math.flr(view.field / 2) - 34;
    box(middle - 125, y, 250, 68, INK, 1);
    box(middle - 124, y, 248, 1, steel[3]);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle('Paused', middle, y + 9, WHITE);
    gfx.font('md');
    printMiddle('Esc: go on', middle, y + 31, cream[3]);
    printMiddle('Backspace: back to the title', middle, y + 45, cream[3]);
}

/** Say how the flight went. `ready` is whether the player can go on. */
export function drawEnd(ending: Ending, ready: boolean): void {
    const { won, stars, before, next } = ending;
    dim();
    const middle = math.flr(view.w / 2);
    const x = middle - 180;
    const y = math.flr(view.h / 2) - 108;
    box(x, y, 360, 216, INK, 1);
    box(x + 1, y, 358, 1, won ? cyan[1] : lamp[2]);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle(won ? 'Sector clear' : 'Your shield is gone', middle, y + 10, WHITE);
    gfx.font('md');
    printMiddle(`Sector ${run.sector + 1}: ${sectorName()}`, middle, y + 28, steel[4]);
    if (won) drawStars(middle, y + 44, stars);

    const figures = [
        [`${math.round(wordsPerMinute())}`, 'words a minute'],
        [`${math.flr(accuracy() * 100)}%`, 'right keys'],
        [`${run.bestStreak}`, 'best streak'],
    ];
    figures.forEach(([figure, what], i) => {
        gfx.font('xl', 'mavee', 'bold');
        printMiddle(figure, x + 62 + i * 118, y + 56, NEXT);
        gfx.font('md');
        printMiddle(what, x + 62 + i * 118, y + 78, cream[3]);
    });
    if (before > 0) {
        const more = math.round(wordsPerMinute()) - math.round(before);
        const isBest = won && more > 0;
        const text = isBest
            ? `Your fastest flight here, by ${more}`
            : `Your fastest here: ${math.round(before)} words a minute`;
        printMiddle(text, middle, y + 93, isBest ? cyan[2] : steel[4]);
    }

    const weak = weakest(3);
    if (weak.length > 0) {
        printMiddle('Practice these keys:', middle, y + 112, cream[3]);
        weak.forEach((char, i) => {
            const at = middle + (i - (weak.length - 1) / 2) * 88;
            gfx.font('lg', 'mavee mono', 'bold');
            printMiddle((char === '/' ? '?' : char).toUpperCase(), at, y + 126, WHITE);
            gfx.font('sm');
            printMiddle(FINGERS[fingerOf(char)].replace(' finger', ''), at, y + 144, steel[4]);
        });
    }
    if (!ready) return;
    const isOn = next !== run.sector;
    const on = `Enter: on to sector ${next + 1}, ${layout.lessons[next].name}`;
    gfx.font('md', 'mavee', 'bold');
    printMiddle(isOn ? on : 'Enter: fly again', middle, y + 166, WHITE);
    gfx.font('md');
    if (isOn) printMiddle('Space: fly this one again', middle, y + 181, cream[3]);
    printMiddle('Esc: to the title', middle, y + (isOn ? 195 : 181), cream[3]);
}
