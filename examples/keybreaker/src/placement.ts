// The typing test, which finds the sector to start in. It has a line of two words for each sector, with
// the keys that the sector adds, and it ends at the first line that is slow or has many mistakes. So it
// is over in seconds for a beginner, and in half a minute for someone who types well.

import { drawBoard, fingerLook, lightKey } from './keyboard';
import { keyOf, knownKeys, layout } from './layout';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { learn } from './skill';
import { play, playKey } from './sound';
import { box, printMiddle, view } from './view';
import { wordsOf } from './words';

const { cream, cyan, lamp, steel } = RAMP;

/** A line is passed with fewer mistakes than this, and keys that take no longer than this. */
const MISSES_MOST = 3;
const SLOWEST = 0.45;
/** Seconds without a right key after which the line is not passed. */
const GIVE_UP_AFTER = 12;
/** Seconds without one after which the key is shown. */
const SHOW_AFTER = 2.5;
/** Seconds before the first line, as the keys that started the test are still held. */
const READY_TIME = 0.5;
const SHAKE_TIME = 0.3;

export const test = {
    /** The line that is typed, which is that of this sector, and how many keys of it are done. */
    sector: 0,
    line: '',
    typed: 0,
    misses: 0,
    /** Seconds since the last right key, and until the test starts. */
    gap: 0,
    pause: 0,
    /** Seconds that the last wrong key still shows. */
    shake: 0,
    done: false,
    /** How it went: the sector to start in, right keys a second, and the part that were right. */
    start: 0,
    pace: 1,
    right: 0,
};

/** Seconds that the keys of this line took, without the first: that one is for reading. */
let times: number[] = [];
/** Of all lines. */
let allTimes: number[] = [];
let allMisses = 0;

export function startTest(): void {
    Object.assign(test, { shake: 0, done: false, start: 0, pace: 1, right: 0 });
    allTimes = [];
    allMisses = 0;
    test.pause = READY_TIME;
    startLine(0);
}

function startLine(sector: number): void {
    const first = pickWord(sector, '');
    Object.assign(test, { sector, typed: 0, misses: 0, gap: 0 });
    test.line = `${first} ${pickWord(sector, first)}`;
    times = [];
}

/** The keys that type a word. */
function keysIn(word: string): string {
    return [...word].map((char) => keyOf(char).key).join('');
}

/** A word with as many of the sector's new keys as can be, apart from those that another one has. */
function pickWord(sector: number, other: string): string {
    const wanted = [...layout.lessons[sector].keys].filter((char) => !keysIn(other).includes(char));
    const value = (word: string): number =>
        wanted.filter((char) => keysIn(word).includes(char)).length + math.rnd() * 0.9;
    return wordsOf(sector)
        .filter((word) => word.length >= 4 && word.length <= 7 && word !== other)
        .map((word) => ({ word, value: value(word) }))
        .reduce((best, next) => (next.value > best.value ? next : best)).word;
}

export function updateTest(dt: number, typed: string[]): void {
    test.shake = math.max(test.shake - dt, 0);
    if (test.done) return;
    if (test.pause > 0) {
        test.pause -= dt;
        return;
    }
    test.gap += dt;
    for (const char of typed)
        type(layout.lessons[test.sector].capitals ? char : char.toLowerCase());
    if (test.typed >= test.line.length) endLine();
    else if (test.gap > GIVE_UP_AFTER) finish();
}

function type(char: string): void {
    const wanted = test.line[test.typed];
    if (wanted === undefined) return;
    const isRight = char === wanted;
    lightKey(char, isRight);
    if (!isRight) {
        test.misses++;
        allMisses++;
        test.shake = SHAKE_TIME;
        if (wanted !== ' ') learn(keyOf(wanted).key, false);
        play('wrong');
        return;
    }
    if (test.typed > 0) times.push(test.gap);
    if (wanted !== ' ') learn(keyOf(char).key, true, test.typed > 0 ? test.gap : undefined);
    test.typed++;
    test.gap = 0;
    playKey();
}

function endLine(): void {
    allTimes.push(...times);
    const middle = [...times].sort((a, b) => a - b)[math.flr(times.length / 2)];
    const isPassed = test.misses < MISSES_MOST && middle <= SLOWEST;
    if (isPassed) test.start = test.sector + 1;
    if (isPassed && test.sector < layout.lessons.length - 1) startLine(test.sector + 1);
    else finish();
}

function finish(): void {
    // The keys of a line that was given up count too
    if (test.typed < test.line.length) allTimes.push(...times);
    const seconds = allTimes.reduce((sum, time) => sum + time, 0);
    if (seconds > 0) test.pace = math.clamp(allTimes.length / seconds, 0.3, 12);
    test.right = allTimes.length / math.max(allTimes.length + allMisses, 1);
    test.start = math.min(test.start, layout.lessons.length - 1);
    test.done = true;
    play('end');
}

export function drawTest(): void {
    const middle = math.flr(view.w / 2);
    const next = test.done || test.pause > 0 ? undefined : test.line[test.typed];
    const isStuck = test.gap > SHOW_AFTER || test.misses >= MISSES_MOST;
    drawBoard((char) => fingerLook(char, knownKeys(test.sector)), next, isStuck ? 'full' : 'none');
    gfx.font('lg', 'mavee', 'bold');
    printMiddle('Typing test', middle, 14, WHITE);
    if (test.done) {
        drawResult(middle);
        return;
    }
    gfx.font('md', 'mavee');
    printMiddle('Type as you always do. It stops where it gets hard.', middle, 34, cream[3]);
    layout.lessons.forEach((_, i) => {
        const x = middle - layout.lessons.length * 12 + i * 24;
        box(x, 54, 20, 5, i < test.sector ? cyan[1] : i === test.sector ? NEXT : steel[1]);
    });
    drawLine(middle, math.flr(view.field / 2) - 4);
    gfx.font('md', 'mavee');
    printMiddle('Esc: skip the test', middle, view.field - 24, steel[4]);
}

function drawLine(middle: number, y: number): void {
    gfx.font('xl', 'mavee mono', 'bold');
    const step = gfx.textWidth('mm') - gfx.textWidth('m');
    const wide = step * test.line.length;
    const x = math.flr(middle - wide / 2);
    const isWrong = test.shake > 0;
    box(x - 14, y - 10, wide + 28, 38, INK, 1);
    box(x - 13, y - 10, wide + 26, 1, isWrong ? lamp[2] : steel[3]);
    [...test.line].forEach((char, i) => {
        const isNext = i === test.typed;
        const by = isNext && isWrong ? math.round(math.sin(test.shake * 70) * 2) : 0;
        const colour = i < test.typed ? steel[2] : isNext ? NEXT : WHITE;
        gfx.print(char, x + i * step + by, y, isNext && isWrong ? lamp[3] : colour);
        if (isNext) box(x + i * step, y + 20, step - 2, 2, isWrong ? lamp[2] : NEXT);
    });
}

function drawResult(middle: number): void {
    const x = middle - 150;
    box(x, 44, 300, 136, INK, 1);
    box(x + 1, 44, 298, 1, cyan[1]);
    const figures = [
        [`${math.round(test.pace * 12)}`, 'words a minute'],
        [`${math.flr(test.right * 100)}%`, 'right keys'],
    ];
    figures.forEach(([figure, what], i) => {
        gfx.font('xl', 'mavee', 'bold');
        printMiddle(figure, x + 90 + i * 120, 54, NEXT);
        gfx.font('md', 'mavee');
        printMiddle(what, x + 90 + i * 120, 76, cream[3]);
    });
    printMiddle('The best place for you to start is', middle, 102, cream[3]);
    gfx.font('md', 'mavee', 'bold');
    const { name } = layout.lessons[test.start];
    printMiddle(`Sector ${test.start + 1}: ${name}`, middle, 116, WHITE);
    printMiddle('Enter: fly there', middle, 142, WHITE);
    gfx.font('md', 'mavee');
    printMiddle('Esc: to the star map', middle, 157, cream[3]);
}
