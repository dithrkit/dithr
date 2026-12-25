// The words over the field: the title, the pause and how a flight went.
//
// Whoever starts has to hold the F and the J key together. It puts the fingers in their place, and it
// is the check for a real keyboard: a phone without one can't get past it.

import { FINGERS, fingerOf, layout } from './layout';
import { accuracy, run, sectorName, weakest, wordsPerMinute } from './run';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, dim, printMiddle, view } from './view';

const { cream, fire, steel, sun } = RAMP;

/** Draw a key with a letter as high as the font that is set. */
function drawCap(char: string, x: number, y: number, size: number, isLit: boolean): void {
    box(x - 1, y - 1, size + 2, size + 4, INK, 1);
    box(x, y + 2, size, size, isLit ? sun[1] : steel[1], 1);
    box(x, y + (isLit ? 1 : 0), size, size, isLit ? NEXT : steel[2], 1);
    box(x + 1, y + (isLit ? 1 : 0), size - 2, 1, isLit ? WHITE : steel[4]);
    printMiddle(char, x + size / 2 + 1, y + size / 2 - 9 + (isLit ? 1 : 0), isLit ? INK : WHITE);
}

/** Which of the two keys with a bump are held. They are the same keys in every layout. */
export function bumpsHeld(): [boolean, boolean] {
    return [key.btn(key.F), key.btn(key.J)];
}

/** Draw the title. `touched` is whether someone has touched the screen, as on a phone. */
export function drawTitle(clock: number, sector: number, touched: boolean): void {
    const middle = math.flr(view.w / 2);
    const top = math.flr((view.h - 210) / 2);
    const name = 'KEYBREAKER';
    const cap = math.min(math.flr((view.w - 24) / name.length), 34);
    gfx.font('xl', 'mavee mono', 'bold');
    const lit = math.flr(clock * 5) % (name.length + 8);
    for (let i = 0; i < name.length; i++) {
        const x = middle - math.flr((cap * name.length) / 2) + i * cap;
        drawCap(name[i], x + 1, top, cap - 3, i === lit);
    }

    if (touched) {
        drawNeedsKeyboard(middle, top + 58);
    } else {
        gfx.font('md', 'mavee', 'bold');
        printMiddle('Type the words to shoot the ships apart', middle, top + 48, cream[3]);
        gfx.font('md');
        printMiddle(`Sector ${sector + 1}: ${layout.lessons[sector].name}`, middle, top + 78, NEXT);
        printMiddle('Left and Right arrow: another sector', middle, top + 92, steel[4]);
    }

    const [left, right] = bumpsHeld();
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Hold F and J together to start', middle, top + 128, WHITE);
    gfx.font('xl', 'mavee mono', 'bold');
    drawCap('F', middle - 46, top + 148, 32, left);
    drawCap('J', middle + 14, top + 148, 32, right);
    box(middle - 34, top + 174, 8, 1, left ? INK : cream[2]);
    box(middle + 26, top + 174, 8, 1, right ? INK : cream[2]);
    gfx.font('md');
    printMiddle('Feel for the bumps on them', middle, top + 192, steel[4]);
}

function drawNeedsKeyboard(middle: number, y: number): void {
    const w = math.min(view.w - 24, 330);
    box(middle - w / 2, y, w, 52, INK, 1);
    box(middle - w / 2 + 1, y, w - 2, 1, fire[3]);
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Keybreaker needs a real keyboard', middle, y + 8, fire[4]);
    gfx.font('md');
    printMiddle('Connect one to this device,', middle, y + 22, cream[3]);
    printMiddle('or open the game on a computer.', middle, y + 35, cream[3]);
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
export function drawEnd(won: boolean, ready: boolean): void {
    dim();
    const middle = math.flr(view.w / 2);
    const x = middle - 170;
    const y = math.flr(view.h / 2) - 92;
    box(x, y, 340, 184, INK, 1);
    box(x + 1, y, 338, 1, won ? RAMP.cyan[1] : RAMP.lamp[2]);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle(won ? 'Sector clear' : 'Your shield is gone', middle, y + 10, WHITE);
    gfx.font('md');
    printMiddle(`Sector ${run.sector + 1}: ${sectorName()}`, middle, y + 28, steel[4]);

    const figures = [
        [`${math.round(wordsPerMinute())}`, 'words a minute'],
        [`${math.flr(accuracy() * 100)}%`, 'right keys'],
        [`${run.bestStreak}`, 'best streak'],
    ];
    figures.forEach(([figure, what], i) => {
        gfx.font('xl', 'mavee', 'bold');
        printMiddle(figure, x + 64 + i * 106, y + 48, NEXT);
        gfx.font('md');
        printMiddle(what, x + 64 + i * 106, y + 70, cream[3]);
    });

    const weak = weakest(3);
    if (weak.length > 0) {
        printMiddle('Practice these keys:', middle, y + 94, cream[3]);
        weak.forEach((char, i) => {
            const at = middle + (i - (weak.length - 1) / 2) * 88;
            gfx.font('lg', 'mavee mono', 'bold');
            printMiddle(char.toUpperCase(), at, y + 108, WHITE);
            gfx.font('sm');
            printMiddle(FINGERS[fingerOf(char)].replace(' finger', ''), at, y + 126, steel[4]);
        });
    }
    if (!ready) return;
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Enter: fly again', middle, y + 148, WHITE);
    gfx.font('md');
    printMiddle('Esc: back to the title', middle, y + 163, cream[3]);
}
