// The settings, one in a line. Up and Down go from line to line, and Left and Right change it.

import { HINTS, saved, savePlayer, VOLUME_MOST } from './save';
import { INK, NEXT, RAMP, WHITE } from './sheet';
import { play, setVolumes } from './sound';
import { box, printMiddle, view } from './view';

const { cream, fire, lamp, sea, steel } = RAMP;

/** What was chosen that the settings can't do themselves. */
export type Chosen = 'test' | 'erase' | undefined;

/** The word that has to be typed to erase all flights. */
const ERASE = 'erase';

interface Line {
    name: string;
    /** What it is set to. A number is drawn as a bar. */
    value: () => string | number;
    /** What it does, below all lines. */
    help: () => string;
    change?: (by: number) => void;
}

const HINT_HELP = {
    auto: 'The keyboard shows the next key until you know it',
    always: 'The keyboard always shows the next key',
    never: 'The keyboard never shows the next key',
};

function onOff(value: boolean): string {
    return value ? 'On' : 'Off';
}

const LINES: readonly Line[] = [
    {
        name: 'Key hints',
        value: () =>
            ({ auto: 'Until learned', always: 'Always', never: 'Never' })[HINTS[saved.hints]],
        help: () => HINT_HELP[HINTS[saved.hints]],
        change: (by) => (saved.hints = (saved.hints + by + HINTS.length) % HINTS.length),
    },
    {
        name: 'Cruise mode',
        value: () => onOff(saved.cruise),
        help: () => 'Enemies wait for you and nothing hurts. Stars count, but no points',
        change: () => (saved.cruise = !saved.cruise),
    },
    {
        name: 'Music',
        value: () => saved.music,
        help: () => 'The music behind your typing',
        change: (by) => (saved.music = math.clamp(saved.music + by, 0, VOLUME_MOST)),
    },
    {
        name: 'Sounds',
        value: () => saved.sound,
        help: () => 'The notes of your keys, the shots and the bursts',
        change: (by) => (saved.sound = math.clamp(saved.sound + by, 0, VOLUME_MOST)),
    },
    {
        name: 'Screen shake',
        value: () => onOff(saved.shake),
        help: () => 'Whether a hit shakes the picture',
        change: () => (saved.shake = !saved.shake),
    },
    {
        name: 'Typing test',
        value: () => 'Enter',
        help: () => 'Take the test again, to find the best sector for you',
    },
    {
        name: 'Start over',
        value: () => (chosen === LINES.length - 1 && letters ? letters : `Type "${ERASE}"`),
        help: () => `Type "${ERASE}" to erase all flights, points and learned keys`,
    },
];
const TEST_LINE = LINES.length - 2;
const STEP = 19;

let chosen = 0;
/** What was typed of the word that erases. */
let letters = '';

export function openSettings(): void {
    chosen = 0;
    letters = '';
}

export function updateSettings(typed: string[]): Chosen {
    const by = (key.btnr(key.DOWN) ? 1 : 0) - (key.btnr(key.UP) ? 1 : 0);
    if (by !== 0) {
        chosen = (chosen + by + LINES.length) % LINES.length;
        letters = '';
        play('move');
    }
    const more = (key.btnr(key.RIGHT) ? 1 : 0) - (key.btnr(key.LEFT) ? 1 : 0);
    const { change } = LINES[chosen];
    if (more !== 0 && change) {
        change(more);
        setVolumes();
        savePlayer();
        play('move');
    }
    if (chosen === TEST_LINE) return key.btnp(key.ENTER) ? 'test' : undefined;
    if (chosen < TEST_LINE) return undefined;
    for (const char of typed) {
        const next = letters + char.toLowerCase();
        letters = ERASE.startsWith(next) ? next : '';
    }
    return letters === ERASE ? 'erase' : undefined;
}

export function drawSettings(): void {
    const middle = math.flr(view.w / 2);
    const top = math.flr((view.h - 250) / 2);
    gfx.font('lg', 'mavee', 'bold');
    printMiddle('Settings', middle, top + 6, WHITE);
    const x = middle - 150;
    const y = top + 34;
    box(x, y, 300, LINES.length * STEP + 10, INK, 1);
    box(x + 1, y, 298, 1, steel[3]);
    LINES.forEach((line, i) => {
        const at = y + 6 + i * STEP;
        const isChosen = i === chosen;
        const isErase = i === LINES.length - 1;
        if (isChosen) {
            box(x + 6, at, 288, STEP - 1, steel[1], 1);
            box(x + 6, at + 2, 2, STEP - 5, isErase ? lamp[2] : NEXT);
        }
        gfx.font('md', 'mavee', isChosen ? 'bold' : 'regular');
        gfx.print(line.name, x + 16, at + 3, isChosen ? WHITE : cream[3]);
        const value = line.value();
        if (typeof value === 'number') drawBar(x + 160, at + 6, value);
        else gfx.print(value, x + 160, at + 3, !isChosen ? cream[2] : isErase ? lamp[3] : NEXT);
        if (isChosen && line.change) {
            gfx.print('<', x + 146, at + 3, steel[4]);
            gfx.print('>', x + 280, at + 3, steel[4]);
        }
    });
    gfx.font('md');
    const below = y + LINES.length * STEP + 20;
    printMiddle(LINES[chosen].help(), middle, below, chosen === LINES.length - 1 ? fire[4] : WHITE);
    printMiddle(
        'Up and Down: another line.  Left and Right: change it',
        middle,
        below + 18,
        steel[4],
    );
    printMiddle('Esc: to the star map', middle, below + 32, steel[4]);
}

function drawBar(x: number, y: number, value: number): void {
    for (let i = 0; i < VOLUME_MOST; i++) {
        const isLit = i < value;
        box(x + i * 11, y, 9, 7, isLit ? sea[3] : steel[2]);
        if (isLit) box(x + i * 11, y, 9, 1, sea[5]);
    }
}
