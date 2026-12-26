// How the mothership looks: its hull, the windows with the sentence, its gun and the beam.

import { SHIP_X, WINDOW, type Foe } from './foes';
import { lock, lockShake } from './lock';
import { BEAM_TIME, BREAK_TIME, decks, mothership, windowX } from './mothership';
import { run } from './run';
import { SENTENCE_MOST } from './sentences';
import { drawPiece, INK, NEXT, PIECES, RAMP, WHITE } from './sheet';
import { box, printMiddle, view } from './view';

const { cream, fire, lamp, sea, space, steel, sun } = RAMP;

/** The frame round the windows has another colour in each sector: its light and its dark edge. */
const FRAMES = [
    [fire[3], fire[2], fire[1]],
    [sea[4], sea[3], sea[2]],
    [lamp[3], lamp[2], lamp[1]],
    [sun[2], sun[1], sun[0]],
];
/** The flagship's hull has these colours in place of the steel ones. */
const FLAGSHIP_HULL = [steel[0], lamp[0], space[4], space[6], cream[2]];
/** Seconds between two windows that light up. */
const LIGHT_EACH = 0.025;
/** Parts of the bar that shows the gun. */
const GUN_PARTS = 8;

/** Draw all that is steel in the colours of the flagship, until the next `gfx.pal()`. */
export function useFlagshipHull(): void {
    FLAGSHIP_HULL.forEach((to, i) => gfx.pal(steel[i], to));
}

/** The part of the hull that is still there, as it breaks apart from its nose. */
function drawHull(foe: Foe, y: number): void {
    const { mothership: hull } = PIECES;
    const { state, since } = mothership;
    if (state !== 'breaking') {
        drawPiece(hull, foe.x, y);
        return;
    }
    // Strips of it slide apart, further and further
    const apart = (since / BREAK_TIME) * (since / BREAK_TIME) * 10;
    const strip = 26;
    for (let at = 0, i = 0; at < hull.h; at += strip, i++) {
        const h = math.min(strip, hull.h - at);
        const by = math.round(apart * (i - 2.5));
        const x = math.flr(foe.x) - hull.midX + math.round((i % 2 === 0 ? 1 : -1) * apart * 0.6);
        gfx.sspr(hull.x, hull.y + at, hull.w, h, x, y - hull.midY + at + by, hull.w, h);
    }
}

export function drawMothership(): void {
    const { foe, state } = mothership;
    if (!foe || state === 'gone') return;
    const y = math.flr(foe.y);
    if (run.mode === 'flagship') useFlagshipHull();
    drawHull(foe, y);
    gfx.pal();
    if (state === 'breaking') return;
    drawWindows(foe, y);
    if (state === 'fight' && !run.calm) drawGun(foe, y);
    if (mothership.beam > 0) drawBeam(foe, y);
}

function drawWindows(foe: Foe, y: number): void {
    const [light, middle, dark] = FRAMES[run.mode === 'flagship' ? 2 : run.sector % FRAMES.length];
    const left = windowX(foe, 0) - 8;
    const w = SENTENCE_MOST * WINDOW + 16;
    box(left, y - 15, w, 31, INK, 1);
    box(left + 1, y - 14, w - 2, 29, middle, 1);
    box(left + 2, y - 14, w - 4, 1, light);
    box(left + 2, y + 14, w - 4, 1, dark);
    box(left + 3, y - 12, w - 6, 25, steel[0]);
    const isFight = mothership.state === 'fight';
    gfx.font('lg', 'mavee mono', 'bold');
    for (let i = 0; i < SENTENCE_MOST; i++) {
        const isLit = isFight && mothership.since > i * LIGHT_EACH;
        drawWindow(foe, i, windowX(foe, i), y - 10, isLit);
    }
    // A lamp for each sentence that is left
    for (let i = 0; i < decks(); i++) {
        const isOut = i < mothership.deck;
        box(left + 4 + i * 8, y - 19, 6, 3, INK);
        box(left + 5 + i * 8, y - 19, 4, 2, isOut ? steel[2] : lamp[2]);
    }
}

function drawWindow(foe: Foe, i: number, x: number, y: number, isLit: boolean): void {
    const char = foe.word[i];
    const isNext = isLit && i === foe.typed && lock.foe === foe;
    if (char === undefined || !isLit) {
        box(x, y, WINDOW - 1, 21, steel[1], 1);
        return;
    }
    if (i < foe.landed) {
        // Shot out: dark, with something glowing in it
        box(x, y, WINDOW - 1, 21, steel[1]);
        if (char === ' ') return;
        box(x + 2, y + 3, 1, 6, fire[1]);
        box(x + 7, y + 12, 3, 2, fire[(i + math.flr(foe.age * 5)) % 5 === 0 ? 3 : 2]);
        return;
    }
    if (isNext) {
        const isWrong = lock.miss > 0;
        const at = x + lockShake();
        box(at - 1, y - 1, WINDOW + 1, 23, WHITE, 1);
        box(at, y, WINDOW - 1, 21, isWrong ? lamp[2] : NEXT, 1);
        if (char === ' ') drawSpace(at, y, INK);
        else gfx.print(char, at + 2, y + 2, INK);
        return;
    }
    if (char === ' ') {
        drawSpace(x, y, i < foe.typed ? steel[1] : steel[3]);
        return;
    }
    box(x, y, WINDOW - 1, 21, i < foe.typed ? steel[2] : steel[3], 1);
    box(x + 1, y + 1, WINDOW - 3, 19, INK);
    gfx.print(char, x + 2, y + 2, i < foe.typed ? steel[3] : WHITE);
}

/** The mark for a space: a bar with its ends turned up. */
function drawSpace(x: number, y: number, colour: number): void {
    box(x + 2, y + 15, WINDOW - 5, 1, colour);
    box(x + 2, y + 13, 1, 2, colour);
    box(x + WINDOW - 4, y + 13, 1, 2, colour);
}

/** The gun glows at the nose, more the further it is, with a bar above it. */
function drawGun(foe: Foe, y: number): void {
    const { charge } = mothership;
    const x = math.flr(foe.x) + 14;
    const beat = math.sin(foe.age * (4 + charge * 14));
    const r = math.round(3 + charge * 6 + beat * charge);
    gfx.circfill(x, y, r + 1, lamp[1]);
    gfx.circfill(x, y, r, lamp[2]);
    gfx.circfill(x, y, math.max(r - 3, 1), lamp[3]);
    // Close to the shot a line shows where it goes
    if (charge > 0.7) {
        for (let at = SHIP_X + 36; at < x - r - 2; at += 6) box(at, y, 3, 1, lamp[2]);
    }
    const left = x - 34;
    const lit = math.ceil(charge * GUN_PARTS);
    gfx.font('sm', 'mavee', 'bold');
    box(left - 3, y - 49, GUN_PARTS * 5 + 5, 20, INK, 1);
    gfx.print('Gun', left, y - 48, charge > 0.7 ? lamp[3] : cream[2]);
    for (let i = 0; i < GUN_PARTS; i++) {
        box(left + i * 5, y - 37, 4, 5, i < lit ? (charge > 0.7 ? lamp[3] : lamp[2]) : steel[1]);
    }
}

function drawBeam(foe: Foe, y: number): void {
    const half = math.ceil((mothership.beam / BEAM_TIME) * 7);
    const from = SHIP_X + 22;
    const w = math.flr(foe.x) + 14 - from;
    box(from, y - half, w, half * 2 + 1, lamp[1]);
    box(from, y - half + 1, w, math.max(half * 2 - 1, 1), lamp[2]);
    box(from, y - math.flr(half / 2), w, math.flr(half / 2) * 2 + 1, WHITE);
}

/** Say once in each fight how the gun is held back. */
export function drawGunHelp(): void {
    if (mothership.state !== 'fight' || run.calm) return;
    if (mothership.deck > 0 || mothership.since > 9) return;
    gfx.font('md', 'mavee', 'bold');
    const text = 'Finish a word, and the space after it, to set the gun back';
    const w = gfx.textWidth(text);
    const x = math.flr(view.w / 2);
    box(x - w / 2 - 6, view.field - 24, w + 12, 16, INK, 1);
    printMiddle(text, x, view.field - 23, WHITE);
}
