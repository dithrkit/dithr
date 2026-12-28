// What the player asks for, from the keys, a pad or a touch screen.
//
// On a touch screen a finger that goes down on the left half walks: see touchstick.ts.
// Two buttons stand at the right, Z and X as the keys are, and a finger that goes down on
// the right half presses the nearer of them, wherever it is, beside the stage too. On a phone
// held upright they are larger, and stand under the room. Until the bell hammer is found there
// is only Z. On the pages before a game and at its end any tap is the start key, and menus.ts
// has its own.
//
// A finger on the right half of the status strip pauses the game instead, where a pause
// button is drawn. P and a pad's START are the `pause` action of cart.json.

import { onStage, stage } from './screen';
import {
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NIGHT,
    COL_PALE,
    COL_SLATE,
    COL_WHITE,
} from './sprites';
import { createStick, drawStick, releaseStick, updateStick } from './touchstick';
import { print } from './letters';

export type Way = 'left' | 'right' | 'up' | 'down';
export type Button = 'swing' | 'tool';

/** How far the stick is pushed along a way before it counts, from 0 to 1. */
const STICK_PUSH = 0.35;
/** A button of a touch screen: its middle and its size, and seconds it stays lit when pressed. */
const BUTTON_R = 18;
const BUTTON_R_UPRIGHT = 25;
const BUTTON_LIT = 0.12;
interface Placed {
    id: Button;
    label: string;
    x: number;
    y: number;
}
const BUTTONS: Placed[] = [
    { id: 'swing', label: 'Z', x: 438, y: 201 },
    { id: 'tool', label: 'X', x: 393, y: 222 },
];
/** Upright, from the stage's right and foot, and no lower than a thumb goes on a tall screen. */
const BUTTONS_UPRIGHT: Placed[] = [
    { id: 'swing', label: 'Z', x: -40, y: -100 },
    { id: 'tool', label: 'X', x: -92, y: -66 },
];
const THUMB_FOOT = 640;
/** The pause button's left edge, between the keys in hand and the clock, and upright at the right. */
const PAUSE_X = 384;
const PAUSE_UPRIGHT = -20;
/** The actions of cart.json that a key or a pad presses. */
const ACTIONS = ['left', 'right', 'up', 'down', 'swing', 'tool', 'start', 'pause'];

const stick = createStick(-Infinity, -Infinity, stage.w / 2, Infinity, 21, 0.2);
/** Whether the last thing pressed was a touch screen. */
let touching = false;
/** Whether the game is being played, so the stick and the buttons are live. */
let playing = false;
let toolShown = false;
/** Where a finger went down this frame, other than on the stick, from the stage's corner. */
let tapped: { x: number; y: number } | null = null;
/** The button a finger pressed this frame. */
let touched: Button | null = null;
/** Whether a finger pressed the pause button this frame. */
let pauseTouched = false;
const lit = { swing: 0, tool: 0 };

/**
 * Read the touch screen. Call it first in `_update`. `play` is whether the apprentice can
 * be walked just now, and `hasTool` whether there is anything for X to do.
 */
export function updateControls(dt: number, play: boolean, hasTool: boolean): void {
    playing = play;
    toolShown = hasTool;
    tapped = null;
    touched = null;
    pauseTouched = false;
    lit.swing -= dt;
    lit.tool -= dt;

    if (ACTIONS.some((action) => input.btnp(action))) touching = false;
    const half = stage.x + stage.w / 2;
    stick.right = half;
    if (play) updateStick(stick);
    else releaseStick(stick);

    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (!touch.pressed(i)) continue;
        touching = true;
        if (play && i === stick.slot) continue;
        const x = touch.x(i) - stage.x;
        const y = touch.y(i) - stage.y;
        if (!tapped) tapped = { x, y };
        if (!play || touch.x(i) < half) continue;
        if (y < stage.hud) pauseTouched = true;
        else touched = hasTool ? nearest(x, y) : 'swing';
    }
    if (touched) lit[touched] = BUTTON_LIT;
}

/** The buttons where they stand on the stage. */
function buttons(): Placed[] {
    if (!stage.upright) return BUTTONS;
    const foot = Math.min(stage.h, THUMB_FOOT);
    return BUTTONS_UPRIGHT.map((at) => ({ ...at, x: stage.w + at.x, y: foot + at.y }));
}

function nearest(x: number, y: number): Button {
    const placed = buttons();
    let best = placed[0];
    let bestFar = Infinity;
    for (const button of placed) {
        const far = (x - button.x) * (x - button.x) + (y - button.y) * (y - button.y);
        if (far < bestFar) {
            best = button;
            bestFar = far;
        }
    }
    return best.id;
}

/** Whether the last thing pressed was a touch screen: what is shown of the keys follows it. */
export function onTouch(): boolean {
    return touching;
}

/** Whether a way is held, by a key or by the stick. */
export function held(way: Way): boolean {
    if (input.btn(way)) return true;
    if (way === 'left') return stick.x < -STICK_PUSH;
    if (way === 'right') return stick.x > STICK_PUSH;
    if (way === 'up') return stick.y < -STICK_PUSH;
    return stick.y > STICK_PUSH;
}

/** Whether Z or X was pressed this frame, as a key or as a button of the touch screen. */
export function pressed(button: Button): boolean {
    return input.btnp(button) || touched === button;
}

/** Whether P or START was pressed this frame, or the pause button of a touch screen. */
export function pausePressed(): boolean {
    return input.btnp('pause') || pauseTouched;
}

/** Whether the start key was pressed this frame, or the screen tapped anywhere. */
export function startPressed(): boolean {
    return input.btnp('start') || tapped !== null;
}

/** Where the screen was tapped this frame, from the stage's corner, or null. */
export function tap(): { x: number; y: number } | null {
    return tapped;
}

/** Draw the stick and the buttons of a touch screen. Call it last. */
export function drawControls(): void {
    if (!touching || !playing) return;
    // The stick is where the finger is, beside the stage too
    gfx.camera(0, 0);
    gfx.clip();
    drawStick(stick, sys.width(), sys.height(), COL_GREY_BLUE, COL_PALE);
    onStage();
    const x = stage.upright ? stage.w + PAUSE_UPRIGHT : PAUSE_X;
    gfx.rectfill(x, 9, x + 2, 20, COL_LIGHT_SLATE);
    gfx.rectfill(x + 6, 9, x + 8, 20, COL_LIGHT_SLATE);
    const r = stage.upright ? BUTTON_R_UPRIGHT : BUTTON_R;
    for (const button of buttons()) {
        if (button.id === 'tool' && !toolShown) continue;
        const down = lit[button.id] > 0;
        gfx.circfill(button.x, button.y, r, down ? COL_SLATE : COL_NIGHT);
        gfx.circ(button.x, button.y, r, down ? COL_WHITE : COL_GREY_BLUE);
        const w = gfx.textWidth(button.label);
        print(button.label, button.x - math.flr(w / 2) + 1, button.y - 3, COL_WHITE);
    }
}
