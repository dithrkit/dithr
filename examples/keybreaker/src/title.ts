// The title: the sectors with what was done in them, and what can be chosen.
//
// Whoever starts has to hold the F and the J key together. It puts the fingers in their place, and it
// is the check for a real keyboard: a phone without one can't get past it.

import { layout } from './layout';
import { HINTS, saved } from './save';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { box, drawStars, printMiddle, view } from './view';

const { cream, fire, sea, steel, sun } = RAMP;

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
export function drawTitle(clock: number, touched: boolean): void {
    const middle = math.flr(view.w / 2);
    const top = math.flr((view.h - 246) / 2);
    const name = 'KEYBREAKER';
    const cap = math.min(math.flr((view.w - 24) / name.length), 34);
    gfx.font('xl', 'mavee mono', 'bold');
    const lit = math.flr(clock * 5) % (name.length + 8);
    for (let i = 0; i < name.length; i++) {
        const x = middle - math.flr((cap * name.length) / 2) + i * cap;
        drawCap(name[i], x + 1, top, cap - 3, i === lit);
    }

    if (touched) drawNeedsKeyboard(middle, top + 58);
    else if (saved.tested) drawSectors(middle, top + 46);
    else drawWelcome(middle, top + 58);

    const [left, right] = bumpsHeld();
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Hold F and J together to start', middle, top + 140, WHITE);
    gfx.font('xl', 'mavee mono', 'bold');
    drawCap('F', middle - 46, top + 158, 32, left);
    drawCap('J', middle + 14, top + 158, 32, right);
    box(middle - 34, top + 184, 8, 1, left ? INK : cream[2]);
    box(middle + 26, top + 184, 8, 1, right ? INK : cream[2]);
    gfx.font('md');
    printMiddle('Feel for the bumps on them', middle, top + 201, steel[4]);
    if (touched || !saved.tested) return;
    const choices = [`H: key hints (${HINTS[saved.hints]})`, 'T: typing test', "L: ship's log"];
    choices.forEach((text, i) => {
        printMiddle(text, middle + [0, -160, 160][i], top + 226, cream[3]);
    });
}

function drawWelcome(middle: number, y: number): void {
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Type the words to shoot the ships apart', middle, y, WHITE);
    gfx.font('md');
    printMiddle('First comes a short typing test,', middle, y + 24, cream[3]);
    printMiddle('to find the best place for you to start.', middle, y + 37, cream[3]);
}

/** Draw the sectors in a row, each with its stars, and what the chosen one is about. */
function drawSectors(middle: number, y: number): void {
    const { lessons } = layout;
    const step = 40;
    lessons.forEach((_, i) => {
        const x = math.flr(middle + (i - (lessons.length - 1) / 2) * step);
        const { stars } = saved.best[i];
        const isChosen = i === saved.sector;
        const face = isChosen ? NEXT : stars > 0 ? sea[2] : steel[1];
        box(x - 14, y, 28, 22, isChosen ? WHITE : stars > 0 ? sea[4] : steel[3], 1);
        box(x - 13, y + 1, 26, 20, face, 1);
        gfx.font('lg', 'mavee', 'bold');
        printMiddle(`${i + 1}`, x + 1, y + 3, isChosen ? INK : WHITE);
        drawStars(x, y + 26, stars);
    });
    const best = saved.best[saved.sector];
    gfx.font('md', 'mavee', 'bold');
    printMiddle(`Sector ${saved.sector + 1}: ${lessons[saved.sector].name}`, middle, y + 40, NEXT);
    gfx.font('md');
    const done = `Best: ${math.round(best.speed)} words a minute, ${math.flr(best.right * 100)}% right`;
    printMiddle(best.stars > 0 ? done : 'Not cleared yet', middle, y + 54, cream[3]);
    printMiddle('Left and Right arrow: another sector', middle, y + 68, steel[4]);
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
