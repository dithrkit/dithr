// The title.
//
// Whoever starts has to hold the F and the J key together. It puts the fingers in their place, and it
// is the check for a real keyboard: a phone without one can't get past it.

import { useFlagshipHull } from './mothershipart';
import { saved } from './save';
import { campaign, grouped, rankFor } from './score';
import { drawPiece, INK, NEXT, PIECES, RAMP, WHITE } from './sheet';
import { box, printMiddle, view } from './view';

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
    else drawShips(middle, top + 78, clock);

    const [left, right] = bumpsHeld();
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Hold F and J together to start', middle, top + 140, WHITE);
    gfx.font('xl', 'mavee mono', 'bold');
    drawCap('F', middle - 46, top + 158, 32, left);
    drawCap('J', middle + 14, top + 158, 32, right);
    box(middle - 34, top + 184, 8, 1, left ? INK : cream[2]);
    box(middle + 26, top + 184, 8, 1, right ? INK : cream[2]);
    gfx.font('md', 'mavee');
    printMiddle('Feel for the bumps on them', middle, top + 201, steel[4]);
    if (touched) return;
    const { points, cleared, right: rate } = campaign();
    const text = !saved.tested
        ? 'First comes a short typing test, to find where you start'
        : cleared > 0
          ? `${rankFor(rate)}, with a score of ${grouped(points)}`
          : 'Type the words to shoot the ships apart';
    printMiddle(text, middle, top + 226, cream[3]);
}

/** Draw the ship on its way, with the flagship far ahead of it. */
function drawShips(middle: number, y: number, clock: number): void {
    const { flagship, hero, heroFire } = PIECES;
    useFlagshipHull();
    drawPiece(flagship, middle + 120 + math.sin(clock * 0.4) * 5, y - 8);
    gfx.pal();
    const at = y + math.sin(clock * 1.7) * 2.5;
    const frame = math.flr(clock * 16) % heroFire.frames;
    drawPiece(heroFire, middle - 94, at - 9, frame);
    drawPiece(heroFire, middle - 94, at + 9, (frame + 1) % heroFire.frames);
    drawPiece(hero, middle - 70, at);
}

function drawNeedsKeyboard(middle: number, y: number): void {
    const w = math.min(view.w - 24, 330);
    box(middle - w / 2, y, w, 52, INK, 1);
    box(middle - w / 2 + 1, y, w - 2, 1, fire[3]);
    gfx.font('md', 'mavee', 'bold');
    printMiddle('Keybreaker needs a real keyboard', middle, y + 8, fire[4]);
    gfx.font('md', 'mavee');
    printMiddle('Connect one to this device,', middle, y + 22, cream[3]);
    printMiddle('or open the game on a computer.', middle, y + 35, cream[3]);
}
