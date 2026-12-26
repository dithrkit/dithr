// The hyperdrive. Right keys in a row charge it, and Enter lets it go: a ring of light runs from the ship
// over the field and takes every small enemy with it. A freighter is too heavy: it is thrown back. A
// mothership loses the word that is being typed.

import { destroy, endOf, foes, isTyped } from './foes';
import { lock, setLock } from './lock';
import { stunMothership } from './mothership';
import { run, DRIVE_MOST } from './run';
import { RAMP } from './sheet';
import { play } from './sound';
import { shake, view } from './view';

/** How fast the ring runs, in pixels a second, and seconds until all is over. */
const RING_SPEED = 520;
const DRIVE_TIME = 1.1;
/** How far a freighter is thrown back. */
const PUSH = 150;

const drive = { age: DRIVE_TIME, x: 0, y: 0 };
/** The freighters that this ring has met. */
let pushed = new Set<object>();

export function resetDrive(): void {
    drive.age = DRIVE_TIME;
}

export function isDriving(): boolean {
    return drive.age < DRIVE_TIME;
}

/** How much faster the stars go by. */
export function starSpeed(): number {
    return isDriving() ? 1 + 26 * math.sin((drive.age / DRIVE_TIME) * math.PI) : 1;
}

/** Let the drive go from a place, if it is full. */
export function startDrive(x: number, y: number): void {
    if (run.drive < DRIVE_MOST || isDriving()) return;
    run.drive = 0;
    Object.assign(drive, { age: 0, x, y });
    pushed = new Set();
    shake(0.5);
    play('drive');
}

export function updateDrive(dt: number): void {
    if (!isDriving()) return;
    drive.age += dt;
    const reach = drive.x + drive.age * RING_SPEED;
    for (const foe of foes) {
        if (foe.x > reach || foe.x > view.w || isTyped(foe)) continue;
        if (foe.kind === 'mothership') {
            if (!pushed.has(foe)) stunMothership();
            pushed.add(foe);
        } else if (foe.kind !== 'freighter') {
            if (foe === lock.foe) setLock(undefined);
            destroy(foe);
        } else if (!pushed.has(foe)) {
            pushed.add(foe);
            // But never so far that its letters are out of the picture
            const most = view.w - (endOf(foe) - foe.x) - 4;
            foe.x = math.max(foe.x, math.min(foe.x + PUSH, most));
        }
    }
}

export function drawDrive(): void {
    if (!isDriving()) return;
    const radius = math.flr(drive.age * RING_SPEED);
    const { cyan, cream } = RAMP;
    const x = math.flr(drive.x);
    const y = math.flr(drive.y);
    [cream[4], cream[4], cyan[2], cyan[2], cyan[1], cyan[1], cyan[0]].forEach((colour, i) => {
        for (let r = radius - i * 3; r > math.max(radius - i * 3 - 3, 0); r--) {
            gfx.circ(x, y, r, colour);
            // One more to the right, as rings of one pixel leave gaps between them
            gfx.circ(x + 1, y, r, colour);
        }
    });
}
