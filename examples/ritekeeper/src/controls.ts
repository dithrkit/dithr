// Which way the player wants to walk, from the keys, a pad or a touch screen, and which keys they are.
//
// Walking is all there is to do in a fight, so the whole touch screen is one stick: it stands
// wherever a finger goes down (see touchstick.ts). Only the corner with the pause button is not of it.

import { keepKeys, readKeys } from './save';
import { COL_BLACK, COL_PALE, COL_STONE } from './sheet';
import { createStick, drawStick, releaseStick, stickHeld, updateStick } from './touchstick';

const stick = createStick(-Infinity, -Infinity, Infinity, Infinity, 22, 0.15);

/** The way to walk. Its length is from 0 to 1: a stick can be pushed only a little. */
export const walk = { x: 0, y: 0 };

/** The four ways, as the actions of cart.json. Each has an arrow, and a key that the player can change. */
export const WAYS = ['up', 'left', 'down', 'right'] as const;
export type Way = (typeof WAYS)[number];
/** The place of the key to change among the bindings of a way. */
const OWN = 1;

/** The corner with the pause button: how far it goes in from the right, and down. */
const CORNER = { w: 36, h: 44 };
/** The button in it, from the right and from the top. */
const BARS = { right: 14, top: 24 };

/** Whether the last thing pressed was a touch screen, and whether the pause button was just touched. */
let touching = false;
let pauseTouched = false;

/** Take the keys that the player chose the last time. */
export function initControls(): void {
    const kept = readKeys();
    for (const way of WAYS) {
        const code = kept[way];
        if (typeof code === 'number') setOwnKey(way, code);
    }
}

/**
 * Read the keys, the pad and the touch screen. Call it first in `_fixedUpdate`. `fights` is whether the
 * stick and the pause button are there.
 */
export function updateControls(fights: boolean): void {
    pauseTouched = false;
    if (WAYS.some((way) => input.btnp(way)) || input.btnp('pause')) touching = false;
    if (touch.pressed()) touching = true;
    if (fights) {
        for (let i = 0; i < touch.MAX_FINGERS; i++) {
            if (!touch.pressed(i)) continue;
            if (touch.x(i) > sys.width() - CORNER.w && touch.y(i) < CORNER.h) pauseTouched = true;
        }
    }
    if (!fights) releaseStick(stick);
    else if (!pauseTouched) updateStick(stick);

    let x = 0;
    let y = 0;
    if (input.btn('left')) x -= 1;
    if (input.btn('right')) x += 1;
    if (input.btn('up')) y -= 1;
    if (input.btn('down')) y += 1;

    if (x === 0 && y === 0 && stickHeld(stick)) {
        x = stick.x;
        y = stick.y;
    } else if (x === 0 && y === 0) {
        x = pad.axis(pad.LX);
        y = pad.axis(pad.LY);
    }

    // Walking at a slant is no faster than walking straight
    const len = Math.sqrt(x * x + y * y);
    walk.x = len > 1 ? x / len : x;
    walk.y = len > 1 ? y / len : y;
}

/** Whether the player plays with a finger, so that what is to be pressed has to be larger. */
export function onTouch(): boolean {
    return touching;
}

/** Whether the player just asked for the pause: Esc, P, START or the button in the corner. */
export function pausePressed(): boolean {
    return input.btnp('pause') || pauseTouched;
}

/** The code of the key of a way that the player can change, and its name. */
export function ownKey(way: Way): number {
    return input.get(way)[OWN]?.code ?? 0;
}
export function ownKeyName(way: Way): string {
    return input.name(input.get(way)[OWN]);
}

function setOwnKey(way: Way, code: number): void {
    const bindings = input.get(way);
    bindings[OWN] = { type: input.KEY, code };
    input.map(way, bindings);
}

/** Give a way another key. If another way has it, that one gets the old key for it. */
export function changeKey(way: Way, code: number): void {
    const other = WAYS.find((one) => one !== way && ownKey(one) === code);
    if (other) setOwnKey(other, ownKey(way));
    setOwnKey(way, code);
    keepKeys(Object.fromEntries(WAYS.map((one) => [one, ownKey(one)])));
}

/** The keys that have another use: the arrows, and what works a menu or opens the pause. */
const TAKEN = [
    key.UP,
    key.DOWN,
    key.LEFT,
    key.RIGHT,
    key.ENTER,
    key.SPACE,
    key.Z,
    key.X,
    key.P,
    key.BACKSPACE,
    key.ESCAPE,
];

/** The key that was just pressed: its code, 'taken' for one with another use, or undefined for none. */
export function anyKey(): number | 'taken' | undefined {
    for (const code of Object.values(key)) {
        if (typeof code !== 'number' || !key.btnp(code)) continue;
        return TAKEN.includes(code) ? 'taken' : code;
    }
    return undefined;
}

/** Draw the stick while a finger holds it, and the pause button. Call it last, with the camera at 0, 0. */
export function drawControls(): void {
    if (!touching) return;
    drawStick(stick, sys.width(), sys.height(), COL_STONE, COL_PALE);
    const x = sys.width() - BARS.right;
    for (const left of [x, x + 5]) {
        gfx.rectfill(left - 1, BARS.top - 1, left + 3, BARS.top + 10, COL_BLACK);
        gfx.rectfill(left, BARS.top, left + 2, BARS.top + 9, COL_PALE);
    }
}
