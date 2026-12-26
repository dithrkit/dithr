// The star map: the way from the first sector to the flagship, with a world for each place, and what
// else can be flown or looked at. All of it is chosen with keys, as the hands are on the keyboard.

import { layout } from './layout';
import { useFlagshipHull } from './mothershipart';
import { FLAGSHIP, isOpen, saved } from './save';
import { campaign, grouped, rankFor, STARS_MOST } from './score';
import { drawPiece, INK, NEXT, PIECES, RAMP, WHITE } from './sheet';
import { box, drawStars, printMiddle, view } from './view';

const { cream, cyan, steel } = RAMP;

/** The room beside the first and the last world, and how far the way goes up and down. */
const SIDE = 38;
const SWAY = 18;
/** Pixels between two dots of the way. */
const DOTS = 7;
const BOX_W = 372;
const BOX_H = 66;

/** Where the ship is, on its way to the chosen world. */
const ship = { x: -20, y: 100 };
let clock = 0;

/** The middle of a world. */
function worldAt(place: number): [number, number] {
    const x = SIDE + (place * (view.w - SIDE * 2 - 10)) / FLAGSHIP;
    return [x, view.h * 0.34 + math.sin(place * 1.25 + 0.6) * SWAY];
}

/** Put the ship at the left edge, from where it flies in. */
export function resetMap(): void {
    [ship.x, ship.y] = [-20, view.h * 0.34];
}

/** Go to the place before or after the chosen one, if it is open. */
export function moveOnMap(by: number): boolean {
    const place = math.clamp(saved.place + by, 0, FLAGSHIP);
    if (place === saved.place || !isOpen(place)) return false;
    saved.place = place;
    return true;
}

export function updateMap(dt: number): void {
    clock += dt;
    const [x, y] = worldAt(saved.place);
    const part = 1 - math.pow(0.004, dt);
    ship.x = math.lerp(ship.x, x - 4, part);
    ship.y = math.lerp(ship.y, y - 31, part);
}

export function drawMap(): void {
    drawWay();
    for (let place = 0; place <= FLAGSHIP; place++) drawWorld(place);
    const frame = math.flr(clock * 16) % PIECES.heroFire.frames;
    const y = ship.y + math.sin(clock * 3);
    drawPiece(PIECES.heroFire, ship.x - 9, y, frame);
    drawPiece(PIECES.heroSmall, ship.x, y);
    drawHead();
    drawChosen();
    drawChoices();
}

function drawWay(): void {
    for (let place = 0; place < FLAGSHIP; place++) {
        const [x, y] = worldAt(place);
        const [toX, toY] = worldAt(place + 1);
        const far = math.sqrt((toX - x) * (toX - x) + (toY - y) * (toY - y));
        const isClear = saved.best[place].stars > 0;
        for (let at = 0; at < far; at += DOTS) {
            const left = math.flr(math.lerp(x, toX, at / far));
            box(left, math.flr(math.lerp(y, toY, at / far)), 2, 2, isClear ? cyan[1] : steel[3]);
        }
    }
}

function drawWorld(place: number): void {
    const [x, y] = worldAt(place);
    const isChosen = place === saved.place;
    if (place === FLAGSHIP) {
        // It is only a shadow until the way to it is clear
        if (isOpen(place)) useFlagshipHull();
        else for (const colour of steel) gfx.pal(colour, RAMP.space[1]);
        drawPiece(PIECES.flagship, x, y);
        gfx.pal();
    } else {
        drawPiece(PIECES.world, x, y, place);
    }
    if (isChosen) {
        const r = 21 + math.round(math.sin(clock * 4));
        if (place !== FLAGSHIP) gfx.circ(math.flr(x), math.flr(y), r, NEXT);
        else box(x - 26, y + 20, 52, 1, NEXT);
    }
    if (place < FLAGSHIP) {
        gfx.font('md', 'mavee', 'bold');
        printMiddle(`${place + 1}`, x + 1, y + 23, isChosen ? NEXT : cream[2]);
    }
    if (saved.best[place].stars > 0) drawStars(x, y + 36, saved.best[place].stars);
}

function drawHead(): void {
    gfx.font('lg', 'mavee', 'bold');
    gfx.print('Star map', 12, 8, WHITE);
    const { points, stars, cleared, right } = campaign();
    if (cleared === 0) return;
    const score = `Score ${grouped(points)}`;
    gfx.font('md', 'mavee', 'bold');
    gfx.print(score, view.w - 12 - gfx.textWidth(score), 8, NEXT);
    gfx.font('md');
    const text = `${rankFor(right)}, ${stars} of ${STARS_MOST} stars`;
    gfx.print(text, view.w - 12 - gfx.textWidth(text), 21, cream[3]);
}

/** Say what is learned in the chosen place, and what was done there. */
function drawChosen(): void {
    const middle = math.flr(view.w / 2);
    const x = middle - BOX_W / 2;
    const y = view.h - 112;
    const { place } = saved;
    const isLast = place === FLAGSHIP;
    const best = saved.best[place];
    box(x, y, BOX_W, BOX_H, INK, 1);
    box(x + 1, y, BOX_W - 2, 1, steel[3]);
    gfx.font('md', 'mavee', 'bold');
    const name = isLast ? 'The flagship' : `Sector ${place + 1}: ${layout.lessons[place].name}`;
    gfx.print(name, x + 12, y + 8, NEXT);
    const go = 'Enter: fly';
    gfx.print(go, x + BOX_W - 12 - gfx.textWidth(go), y + 8, WHITE);
    gfx.font('md', 'mavee');
    if (isLast)
        gfx.print(
            'Six sentences with all you have learned. Points count double',
            x + 12,
            y + 24,
            cream[3],
        );
    else drawNewKeys(place, x + 12, y + 24);
    gfx.font('md', 'mavee');
    const done = [
        `Best: ${grouped(best.points)} points`,
        `${math.round(best.speed)} words a minute`,
        `${math.flr(best.right * 100)}% right`,
    ];
    const text = best.stars > 0 ? done.join(', ') : 'Not cleared yet';
    gfx.print(text, x + 12, y + 46, best.stars > 0 ? cream[3] : steel[4]);
}

/** Draw the keys that a sector adds. */
function drawNewKeys(place: number, x: number, y: number): void {
    const keys = [...layout.lessons[place].keys];
    gfx.font('md');
    gfx.print('New keys', x, y + 2, cream[3]);
    gfx.font('md', 'mavee mono', 'bold');
    let left = x + 72;
    if (layout.lessons[place].capitals) {
        box(left, y, 46, 16, steel[2], 1);
        box(left + 1, y, 44, 1, steel[4]);
        gfx.print('Shift', left + 5, y + 2, WHITE);
        left += 49;
    }
    for (const char of keys) {
        box(left, y, 16, 16, steel[2], 1);
        box(left + 1, y, 14, 1, steel[4]);
        printMiddle(char === '/' ? '?' : char.toUpperCase(), left + 8.5, y + 2, WHITE);
        left += 19;
    }
}

function drawChoices(): void {
    const best = saved.patrols[0];
    const choices: [string, string, string][] = [
        ['P', 'Patrol', best ? `best ${grouped(best.points)}` : '3 minutes'],
        ['C', 'Cruise', saved.cruise ? 'on: no danger' : 'off'],
        ['L', 'Log', 'how you do'],
        ['S', 'Settings', 'sound, hints'],
    ];
    const step = math.min(math.flr((view.w - 16) / choices.length), 112);
    const from = math.flr(view.w / 2 - (step * choices.length) / 2) + 6;
    const y = view.h - 38;
    choices.forEach(([letter, name, what], i) => {
        const x = from + i * step;
        const isOn = letter === 'C' && saved.cruise;
        box(x, y + 1, 20, 22, INK, 1);
        box(x + 1, y + 2, 18, 18, isOn ? NEXT : steel[2], 1);
        box(x + 2, y + 2, 16, 1, isOn ? WHITE : steel[4]);
        gfx.font('lg', 'mavee mono', 'bold');
        printMiddle(letter, x + 11, y + 3, isOn ? INK : WHITE);
        gfx.font('md', 'mavee', 'bold');
        gfx.print(name, x + 25, y - 1, WHITE);
        gfx.font('sm');
        gfx.print(what, x + 25, y + 13, isOn ? NEXT : steel[4]);
    });
}
