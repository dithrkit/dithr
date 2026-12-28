// What the player asks for, from the keys, a pad or a touch screen.
//
// On a touch screen a finger that goes down on the left half walks: see touchstick.ts.
// Two buttons stand at the right, Z and X as the keys are, and a finger that goes down on
// the right half presses the nearer of them, wherever it is. Where the game fills the
// screen with bars beside it, as in fullscreen, a finger in a bar counts as well: it has a
// place past the screen's edge. Until the bell hammer is found there is only Z. On
// the pages before a game and at its end any tap is the start key, and menus.ts has its own.
//
// A finger on the right half of the status strip pauses the game instead, where a pause
// button is drawn. P and a pad's START are the `pause` action of cart.json.

import { HUD_H } from './hud';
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

const SCREEN_W = 480;
const SCREEN_H = 270;

export type Way = 'left' | 'right' | 'up' | 'down';
export type Button = 'swing' | 'tool';

/** How far the stick is pushed along a way before it counts, from 0 to 1. */
const STICK_PUSH = 0.35;
/** A button of a touch screen: its middle and its size, and seconds it stays lit when pressed. */
const BUTTON_R = 18;
const BUTTON_LIT = 0.12;
const BUTTONS: { id: Button; label: string; x: number; y: number }[] = [
    { id: 'swing', label: 'Z', x: 438, y: 201 },
    { id: 'tool', label: 'X', x: 393, y: 222 },
];
/** The pause button's left edge, between the keys in hand and the clock. */
const PAUSE_X = 384;
/** The actions of cart.json that a key or a pad presses. */
const ACTIONS = ['left', 'right', 'up', 'down', 'swing', 'tool', 'start', 'pause'];

const stick = createStick(-Infinity, -Infinity, SCREEN_W / 2, Infinity, 21, 0.2);
/** Whether the last thing pressed was a touch screen. */
let touching = false;
/** Whether the game is being played, so the stick and the buttons are live. */
let playing = false;
let toolShown = false;
/** Where a finger went down this frame, other than on the stick. */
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
    if (play) updateStick(stick);
    else releaseStick(stick);

    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (!touch.pressed(i)) continue;
        touching = true;
        if (play && i === stick.slot) continue;
        const x = touch.x(i);
        const y = touch.y(i);
        if (!tapped) tapped = { x, y };
        if (play && x >= SCREEN_W / 2 && y < HUD_H) pauseTouched = true;
        else if (play && x >= SCREEN_W / 2) touched = hasTool ? nearest(x, y) : 'swing';
    }
    if (touched) lit[touched] = BUTTON_LIT;
}

function nearest(x: number, y: number): Button {
    let best = BUTTONS[0];
    let bestFar = Infinity;
    for (const button of BUTTONS) {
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

/** Where the screen was tapped this frame, in screen pixels, or null. */
export function tap(): { x: number; y: number } | null {
    return tapped;
}

/** Draw the stick and the buttons of a touch screen. Call it last, with the camera at 0, 0. */
export function drawControls(): void {
    if (!touching || !playing) return;
    drawStick(stick, SCREEN_W, SCREEN_H, COL_GREY_BLUE, COL_PALE);
    gfx.rectfill(PAUSE_X, 9, PAUSE_X + 2, 20, COL_LIGHT_SLATE);
    gfx.rectfill(PAUSE_X + 6, 9, PAUSE_X + 8, 20, COL_LIGHT_SLATE);
    for (const button of BUTTONS) {
        if (button.id === 'tool' && !toolShown) continue;
        const down = lit[button.id] > 0;
        gfx.circfill(button.x, button.y, BUTTON_R, down ? COL_SLATE : COL_NIGHT);
        gfx.circ(button.x, button.y, BUTTON_R, down ? COL_WHITE : COL_GREY_BLUE);
        const w = gfx.textWidth(button.label);
        print(button.label, button.x - math.flr(w / 2) + 1, button.y - 3, COL_WHITE);
    }
}
