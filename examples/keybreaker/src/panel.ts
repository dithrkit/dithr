// The panel below the field: the keyboard with the next key, the shield, the streak, the hyperdrive and
// the finger that the next key is for.
//
// The next key is shown only as long as the player needs it: plainly at first, then with a line round
// it, and no more once it is learned. Whoever gets stuck or misses sees it again.

import { BOARD_W, drawBoard, fingerLook, type Hint } from './keyboard';
import { FINGERS, fingerOf, keyOf } from './layout';
import { DRIVE_MOST, run, SHIELD_MOST, times } from './run';
import { HINTS, saved } from './save';
import { NEXT, RAMP, WHITE } from './sheet';
import { strengthOf } from './skill';
import { box, view } from './view';

const { cream, cyan, lamp, sea, steel } = RAMP;

/** Whoever waits this many seconds is stuck. A slow player gets more, up to the second number. */
const STUCK_AFTER = [1.5, 3];

function hintFor(char: string): Hint {
    const setting = HINTS[saved.hints];
    if (setting !== 'auto') return setting === 'always' ? 'full' : 'none';
    const isStuck = run.gap > math.clamp(2.2 / run.pace, STUCK_AFTER[0], STUCK_AFTER[1]);
    if (run.missed || isStuck) return 'full';
    const strength = strengthOf(keyOf(char).key);
    if (strength === 'learned') return 'none';
    return strength === 'fair' ? 'faint' : 'full';
}

/** Draw the panel, with a key as the next one, or none. */
export function drawPanel(next: string | undefined): void {
    const top = view.field;
    const hint = next === undefined ? 'none' : hintFor(next);
    const sides = drawBoard((char) => fingerLook(char, run.keys), next, hint);
    // A picture too narrow for both sides has the shield above the field
    if (!sides) {
        drawShield(math.flr((view.w - BOARD_W) / 2) + 30, 6);
        return;
    }
    const { left, right } = sides;
    gfx.font('md');
    gfx.print(run.calm ? 'Cruise mode' : 'Shield', left, top + 6, cream[3]);
    gfx.print('Hyperdrive', right, top + 6, cream[3]);
    drawShield(left, top + 21);
    const isFull = run.drive >= DRIVE_MOST;
    const colour = isFull && math.flr(run.time * 4) % 2 === 1 ? cyan[2] : cyan[1];
    drawMeter(right, top + 21, run.drive, DRIVE_MOST, colour, isFull ? WHITE : cyan[2]);
    gfx.font('md', 'mavee', 'bold');
    const streak = `Streak ${run.streak}`;
    gfx.print(streak, left, top + 33, NEXT);
    const count = times();
    if (count > 1 && !run.calm) {
        const x = left + gfx.textWidth(streak) + 8;
        gfx.print(`${count}x points`, x, top + 33, count > 3 ? cyan[2] : WHITE);
    }
    if (next !== undefined && hint === 'full') gfx.print(fingerText(next), right, top + 33, WHITE);
}

/** Say which finger is for a character. */
function fingerText(char: string): string {
    if (char === ' ') return 'Either thumb';
    const finger = FINGERS[fingerOf(char)] ?? '';
    return keyOf(char).shift ? `Shift, ${finger.replace(' finger', '').toLowerCase()}` : finger;
}

function drawShield(x: number, y: number): void {
    const [colour, edge] = run.shield > 4 ? [sea[3], sea[5]] : [lamp[2], lamp[3]];
    drawMeter(x, y, run.shield, SHIELD_MOST, colour, edge);
}

function drawMeter(
    x: number,
    y: number,
    value: number,
    most: number,
    colour: number,
    edge: number,
): void {
    for (let i = 0; i < most; i++) {
        const isLit = i < value;
        box(x + i * 10, y, 8, 6, isLit ? colour : steel[1]);
        if (isLit) box(x + i * 10, y, 8, 1, edge);
    }
}
