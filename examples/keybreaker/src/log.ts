// The ship's log: the last flights as two charts, what became better, and the keyboard coloured by how
// well each key goes.

import { drawBoard, type KeyLook } from './keyboard';
import { knownKeys } from './layout';
import { saved } from './save';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { type Strength, strengthOf, weakKeys } from './skill';
import { box, printMiddle, view } from './view';

const { cream, cyan, lamp, sea, steel, sun } = RAMP;

/** Flights in the charts, and the width of each. */
const SHOWN = 30;
const STEP = 6;
const CHART_W = SHOWN * STEP;
const CHART_H = 72;
/** The chart of the right keys starts at this part of them. */
const RIGHT_FROM = 0.7;
/** So many flights are put together to say what became better. */
const COMPARED = 5;

const LOOKS: Record<Strength, KeyLook> = {
    learned: [sea[3], sea[5], WHITE],
    fair: [sun[1], sun[2], INK],
    weak: [lamp[1], lamp[3], WHITE],
    new: [steel[1], steel[1], steel[3]],
};

function average(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / math.max(values.length, 1);
}

function mostOf(values: number[]): number {
    return values.reduce((most, value) => math.max(most, value), 0);
}

export function drawLog(): void {
    const middle = math.flr(view.w / 2);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle("Ship's log", middle, 8, WHITE);
    if (saved.flights.length === 0) {
        gfx.font('md', 'mavee');
        printMiddle('No flights yet. Fly one, and it is written here.', middle, 90, cream[3]);
    } else {
        drawFigures(middle);
        drawSpeeds(middle - CHART_W - 6, 94);
        drawRights(middle + 32, 94);
    }
    gfx.font('md', 'mavee');
    printMiddle('Esc: to the star map', middle, view.field - 20, steel[4]);
    drawKeys();
}

function drawFigures(middle: number): void {
    const speeds = saved.flights.map((flight) => flight.speed);
    const figures = [
        [`${math.round(mostOf(speeds))}`, 'best speed'],
        [
            `${math.flr(average(saved.flights.slice(-COMPARED).map((f) => f.right)) * 100)}%`,
            'right keys lately',
        ],
    ];
    const gained = average(speeds.slice(-COMPARED)) - average(speeds.slice(0, COMPARED));
    if (speeds.length >= COMPARED * 2 && gained >= 1) {
        figures.push([`+${math.round(gained)}`, 'speed gained']);
    }
    figures.forEach(([figure, what], i) => {
        const x = middle + (i - (figures.length - 1) / 2) * 140;
        gfx.font('xl', 'mavee', 'bold');
        printMiddle(figure, x, 30, NEXT);
        gfx.font('md', 'mavee');
        printMiddle(what, x, 51, cream[3]);
    });
}

/** Draw the back of a chart, with a line and a figure at some heights, 0 to 1. */
function drawGrid(x: number, y: number, name: string, lines: [number, string][]): void {
    gfx.font('md', 'mavee', 'bold');
    gfx.print(name, x, y - 20, WHITE);
    box(x - 2, y - 4, CHART_W + 4, CHART_H + 5, INK);
    gfx.font('sm');
    for (const [at, figure] of lines) {
        const top = y + CHART_H - math.round(at * CHART_H);
        box(x - 2, top, CHART_W + 4, 1, steel[1]);
        gfx.print(figure, x - 5 - gfx.textWidth(figure), top - 4, steel[4]);
    }
}

function drawSpeeds(x: number, y: number): void {
    const flights = saved.flights.slice(-SHOWN);
    const most = mostOf(flights.map((flight) => flight.speed));
    // The scale ends at a round number
    const scale = math.max(math.ceil(most / 20) * 20, 20);
    const lines: [number, string][] = [0, 0.5, 1].map((at) => [at, `${at * scale}`]);
    drawGrid(x, y, 'Words a minute', lines);
    flights.forEach(({ speed, won }, i) => {
        const h = math.max(math.round((speed / scale) * CHART_H), 1);
        box(x + i * STEP, y + CHART_H - h, STEP - 1, h, won ? cyan[0] : steel[2]);
        box(x + i * STEP, y + CHART_H - h, STEP - 1, 1, won ? cyan[2] : steel[4]);
    });
}

function drawRights(x: number, y: number): void {
    const flights = saved.flights.slice(-SHOWN);
    const heightOf = (right: number): number =>
        math.clamp((right - RIGHT_FROM) / (1 - RIGHT_FROM), 0, 1);
    const lines: [number, string][] = [0.7, 0.8, 0.9, 1].map((at) => [
        heightOf(at),
        `${math.round(at * 100)}%`,
    ]);
    drawGrid(x, y, 'Right keys', lines);
    let before: [number, number] | undefined;
    for (let i = 0; i < flights.length; i++) {
        const at: [number, number] = [
            x + i * STEP + 2,
            y + CHART_H - math.round(heightOf(flights[i].right) * CHART_H),
        ];
        if (before) gfx.line(before[0], before[1], at[0], at[1], sun[0]);
        before = at;
        box(at[0] - 1, at[1] - 1, 3, 3, NEXT);
    }
}

/** Draw the keyboard by how well each key goes, and say what the colours mean. */
function drawKeys(): void {
    const sides = drawBoard((char) => LOOKS[strengthOf(char)]);
    if (!sides) return;
    const y = view.field + 6;
    gfx.font('md', 'mavee');
    const words: [Strength, string][] = [
        ['learned', 'You know it'],
        ['fair', 'Nearly there'],
        ['weak', 'Needs practice'],
    ];
    words.forEach(([strength, text], i) => {
        const [face, edge] = LOOKS[strength];
        box(sides.left, y + i * 14 + 1, 9, 9, face, 1);
        box(sides.left + 1, y + i * 14 + 1, 7, 1, edge);
        gfx.print(text, sides.left + 14, y + i * 14, cream[3]);
    });
    const open = [...knownKeys(saved.place)].filter((char) => {
        return !['new', 'learned'].includes(strengthOf(char));
    });
    const weak = weakKeys(open.join(''), 3);
    if (weak.length === 0) return;
    gfx.print('Practice next', sides.right, y, cream[3]);
    gfx.font('xl', 'mavee mono', 'bold');
    gfx.print(weak.join(' ').toUpperCase(), sides.right, y + 16, WHITE);
}
