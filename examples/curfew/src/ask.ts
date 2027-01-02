// What the player asks for in this frame: with keys, a gamepad, the mouse or fingers
import { W } from './view';

export const ask = {
    /** Where to walk, as seen on the screen: -1 to 1, right and down. */
    x: 0,
    y: 0,
    /** How far to turn the camera, in radians: to the left, and up. */
    turn: 0,
    tilt: 0,
    act: false,
    pause: false,
};

/** The finger that steers, and where it came down. */
export const stick = { finger: -1, x: 0, y: 0, atX: 0, atY: 0 };
/** Whether the last thing used was a finger, for what the prompts say. */
export let touching = false;

const SLOW = 0.15;
const REACH = 26;
// A finger or a click that lifts this soon and this near to where it came down is a tap
const TAP_TIME = 0.25;
const TAP_SPACE = 6;
const taps = new Map<number, { time: number; moved: number }>();
const MOUSE = -1;

function press(id: number): void {
    taps.set(id, { time: 0, moved: 0 });
}

function follow(id: number, dx: number, dy: number, dt: number): void {
    const tap = taps.get(id);
    if (!tap) return;
    tap.time += dt;
    tap.moved += Math.abs(dx) + Math.abs(dy);
}

function lift(id: number): void {
    const tap = taps.get(id);
    if (tap && tap.time < TAP_TIME && tap.moved < TAP_SPACE) ask.act = true;
    taps.delete(id);
}

function readFingers(dt: number): void {
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i)) {
            touching = true;
            press(i);
            if (touch.x(i) < W * 0.45 && stick.finger < 0) {
                stick.finger = i;
                stick.x = stick.atX = touch.x(i);
                stick.y = stick.atY = touch.y(i);
            }
        }
        if (touch.active(i)) {
            follow(i, touch.dx(i), touch.dy(i), dt);
            if (i === stick.finger) {
                stick.atX = touch.x(i);
                stick.atY = touch.y(i);
            } else {
                ask.turn -= touch.dx(i) * 0.012;
                ask.tilt -= touch.dy(i) * 0.008;
            }
        } else if (taps.has(i)) {
            lift(i);
            if (i === stick.finger) stick.finger = -1;
        }
    }
    if (stick.finger < 0) return;
    const dx = stick.atX - stick.x;
    const dy = stick.atY - stick.y;
    const far = Math.hypot(dx, dy);
    if (far < TAP_SPACE) return;
    const k = Math.min(1, far / REACH) / far;
    ask.x = dx * k;
    ask.y = dy * k;
}

function readMouse(dt: number): void {
    if (touching) return;
    if (mouse.btnp()) press(MOUSE);
    if (mouse.btn()) {
        follow(MOUSE, mouse.dx(), mouse.dy(), dt);
        ask.turn -= mouse.dx() * 0.01;
        ask.tilt -= mouse.dy() * 0.006;
    } else if (taps.has(MOUSE)) lift(MOUSE);
}

const both = (more: string, less: string, axis: string): number => {
    const held = (input.btn(more) ? 1 : 0) - (input.btn(less) ? 1 : 0);
    const moved = held || input.axis(axis);
    return Math.abs(moved) < SLOW ? 0 : moved;
};

export function read(dt: number): void {
    ask.x = both('right', 'left', 'movex');
    ask.y = both('down', 'up', 'movey');
    ask.act = input.btnp('act');
    ask.pause = input.btnp('pause');
    const turn = both('turnleft', 'turnright', 'turnx');
    // The stick goes to the right, which is the other way from the key that turns to the left
    const sign = input.btn('turnleft') || input.btn('turnright') ? 1 : -1;
    ask.turn = turn * sign * 2.2 * dt;
    ask.tilt = -input.axis('turny') * 1.4 * dt;
    if (ask.x || ask.y || ask.act) touching = false;
    readFingers(dt);
    readMouse(dt);
}
