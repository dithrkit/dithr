// How the enemies look, with their words.

import { bobOf, CONTAINER, foes, hitX, isTyped, nearest, type Foe } from './foes';
import { drawBrackets, lock, lockColour, lockShake } from './lock';
import { drawPiece, INK, NEXT, PIECES, RAMP, WHITE } from './sheet';

/** How many shot containers are still there as wrecks in front of a freighter. */
const WRECKS = 3;

/** Draw all enemies, the one whose word is being typed last, and so over the others. */
export function drawFoes(): void {
    // Without a lock the nearest word shows its first letter, which is the key the panel lights
    const hint = lock.foe ? undefined : nearest();
    for (const foe of foes) if (foe !== lock.foe) drawFoe(foe, foe === hint);
    const { foe } = lock;
    if (foe && foe.kind !== 'mothership' && foes.includes(foe)) drawTarget(foe);
}

function drawFoe(foe: Foe, isHint: boolean): void {
    if (foe.kind === 'mothership') return;
    const y = foe.y + bobOf(foe);
    if (foe.kind === 'freighter') {
        drawFreighter(foe, y, isHint);
        return;
    }
    drawBody(foe, y);
    if (isTyped(foe)) return;
    const rest = lock.foe ? RAMP.steel[3] : WHITE;
    drawLetters(foe, y, rest, isHint ? NEXT : rest);
}

/** Draw the locked enemy. It is never a mine, which is gone with its one letter. */
function drawTarget(foe: Foe): void {
    const y = foe.y + bobOf(foe);
    if (foe.kind === 'freighter') {
        drawFreighter(foe, y, true);
        const half = ((foe.word.length - foe.landed) * CONTAINER + 32) / 2;
        drawBrackets(foe.x + half, y, math.flr(half) + 6, 20, 20);
        return;
    }
    drawBody(foe, y);
    gfx.font('lg', 'mavee mono', 'bold');
    const w = gfx.textWidth(foe.word);
    const x = math.flr(foe.x) + lockShake();
    const left = x - math.flr(w / 2);
    drawPlate(left, math.flr(y) + 18, w, lockColour());
    // The next letter is dark on a bright key, as on the panel's keyboard
    const letter = w / foe.word.length;
    const next = left + foe.typed * letter;
    gfx.rectfill(next - 1, math.flr(y) + 19, next + letter - 1, math.flr(y) + 32, lockColour());
    for (let i = foe.typed; i < foe.word.length; i++) {
        const colour = i === foe.typed ? INK : WHITE;
        gfx.print(foe.word[i], left + i * letter, math.flr(y) + 18, colour);
    }
    gfx.print(foe.word.slice(0, foe.typed), left, math.flr(y) + 18, RAMP.steel[2]);
    drawBrackets(foe.x, y, math.max(math.flr(w / 2) + 10, 27), 21, 35);
}

function drawBody(foe: Foe, y: number): void {
    const { foeFire, mine, scout } = PIECES;
    if (foe.kind === 'mine') {
        drawPiece(mine, foe.x, y);
        return;
    }
    drawPiece(foeFire, foe.x + 14, y, math.flr(foe.age * 14) % foeFire.frames);
    drawPiece(scout, foe.x, y);
}

function drawPlate(left: number, y: number, w: number, edge: number): void {
    gfx.rectfill(left - 5, y, left + w + 3, y + 14, INK);
    gfx.rectfill(left - 4, y - 1, left + w + 2, y + 15, INK);
    gfx.line(left - 3, y - 1, left + w + 1, y - 1, edge);
}

/** Draw the word of an enemy, its first letter in a colour of its own. */
function drawLetters(foe: Foe, y: number, colour: number, first: number): void {
    gfx.font('lg', 'mavee mono', 'bold');
    if (foe.kind === 'mine') {
        gfx.print(foe.word, math.flr(foe.x) - 3, math.flr(y) - 8, first);
        return;
    }
    const w = gfx.textWidth(foe.word);
    const left = math.flr(foe.x) - math.flr(w / 2);
    drawPlate(left, math.flr(y) + 18, w, RAMP.steel[3]);
    gfx.print(foe.word, left, math.flr(y) + 18, colour);
    if (first !== colour) gfx.print(foe.word[0], left, math.flr(y) + 18, first);
}

/** Draw a freighter, with its next container lit if it is locked, or its first letter for the hint. */
function drawFreighter(foe: Foe, y: number, isMarked: boolean): void {
    const { container, containerMiss, containerNext, foeFire, tug, wreck } = PIECES;
    const isLocked = foe === lock.foe;
    const top = math.flr(y);
    const end = math.flr(foe.x) + (foe.word.length - foe.landed) * CONTAINER;
    for (let i = 1; i <= math.min(foe.landed, WRECKS); i++) drawPiece(wreck, foe.x - i * 16, y);
    const frame = math.flr(foe.age * 14) % foeFire.frames;
    drawPiece(foeFire, end + 31, y - 8, frame);
    drawPiece(foeFire, end + 31, y + 8, (frame + 1) % foeFire.frames);
    drawPiece(tug, end, y);
    gfx.font('lg', 'mavee mono', 'bold');
    for (let i = foe.landed; i < foe.word.length; i++) {
        const isNext = isLocked && i === foe.typed;
        const x = math.flr(hitX(foe, i)) + (isNext ? lockShake() : 0);
        drawPiece(!isNext ? container : lock.miss > 0 ? containerMiss : containerNext, x, y);
        let colour: number = lock.foe && !isLocked ? RAMP.steel[4] : WHITE;
        if (i < foe.typed) colour = RAMP.steel[2];
        else if (isNext) colour = INK;
        else if (isMarked && !isLocked && i === 0) colour = NEXT;
        gfx.print(foe.word[i], x + 3, top - 7, colour);
    }
}
