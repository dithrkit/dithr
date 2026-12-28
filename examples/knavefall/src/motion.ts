// What moves on the table: cards on their way, numbers that rise, and the shake after a wound. The rules
// are done at once, and this only shows how they came there, so any press may end it early.

import { headWidth, printHead } from './fonts';
import { settings } from './save';
import { drawTurning, RAMP } from './sheet';

/** A card on its way from one place to another. The places are its middle. */
export interface Flight {
    card: number;
    /** Seconds until it leaves, and seconds that it takes. */
    wait: number;
    time: number;
    from: readonly [x: number, y: number];
    to: readonly [x: number, y: number];
    /** Its size at the start and the end, as a part of a whole card. */
    size: readonly [number, number];
    /** Whether it turns its face up on the way. */
    turns?: boolean;
    /** Whether it lies there to be seen until it leaves. */
    lies?: boolean;
    ease?: string;
}

interface Rising {
    text: string;
    x: number;
    y: number;
    colour: number;
    age: number;
}

interface Slash {
    x: number;
    y: number;
    age: number;
}

const RISE_SECONDS = 0.9;
const SLASH_SECONDS = 0.16;
const SHAKE_SECONDS = 0.22;

let flights: (Flight & { age: number })[] = [];
let rising: Rising[] = [];
let slashes: Slash[] = [];
let tasks: { wait: number; run: () => void }[] = [];
let shaking = 0;

export function fly(flight: Flight): void {
    flights.push({ ...flight, age: 0 });
}

export function rise(text: string, x: number, y: number, colour: number): void {
    rising.push({ text, x, y, colour, age: 0 });
}

export function slash(x: number, y: number): void {
    slashes.push({ x, y, age: 0 });
    particles.emit({
        x,
        y,
        vx: 60,
        vy: -60,
        ay: 160,
        life: 0.4,
        color: RAMP.paper[4],
        color1: RAMP.gold[1],
        count: 14,
        spread: 3,
        speedMin: 30,
        speedMax: 130,
    });
}

export function shake(): void {
    if (settings.shake) shaking = SHAKE_SECONDS;
}

/** Do something after some seconds. */
export function after(wait: number, run: () => void): void {
    tasks.push({ wait, run });
}

export const isMoving = (): boolean => flights.length > 0 || tasks.length > 0;

/** Be done with all that moves, in the order in which it would have been. */
export function finish(): void {
    flights = [];
    slashes = [];
    while (tasks.length) runTasks(tasks.reduce((most, task) => math.max(most, task.wait), 0));
}

function runTasks(dt: number): void {
    for (const task of tasks) task.wait -= dt;
    const due = tasks.filter((task) => task.wait <= 0).sort((a, b) => a.wait - b.wait);
    tasks = tasks.filter((task) => task.wait > 0);
    for (const task of due) task.run();
}

export function updateMotion(dt: number): void {
    for (const flight of flights) flight.age += dt;
    flights = flights.filter((flight) => flight.age < flight.wait + flight.time);
    for (const one of rising) one.age += dt;
    rising = rising.filter((one) => one.age < RISE_SECONDS);
    for (const one of slashes) one.age += dt;
    slashes = slashes.filter((one) => one.age < SLASH_SECONDS);
    shaking = math.max(0, shaking - dt);
    particles.update(dt);
    runTasks(dt);
}

export function beginShake(): void {
    if (shaking > 0) cam.set(math.rndInt(5) - 2, math.rndInt(5) - 2);
}

export function endShake(): void {
    cam.reset();
}

export function drawMotion(): void {
    for (const { card, wait, time, from, to, size, turns, lies, ease, age } of flights) {
        if (age < wait && !lies) continue;
        const at = tween.ease(math.clamp((age - wait) / time, 0, 1), ease ?? 'easeInOutQuad');
        const x = math.lerp(from[0], to[0], at);
        const y = math.lerp(from[1], to[1], at);
        drawTurning(card, x, y, math.lerp(size[0], size[1], at), turns ? at : 1);
    }
    for (const { x, y, age } of slashes) {
        const at = age / SLASH_SECONDS;
        for (let i = -2; i <= 2; i++) {
            const reach = (3 - math.abs(i)) * 16 * math.min(1, at * 2);
            const colour = i === 0 ? RAMP.paper[4] : RAMP.gold[3];
            gfx.line(x - reach, y - reach + i, x + reach, y + reach + i, colour);
        }
    }
    particles.draw();
    for (const { text, x: middle, y, colour, age } of rising) {
        // Whole on the screen, also when it rises near a side
        const half = headWidth(text) / 2 + 2;
        const x = math.clamp(middle, half, sys.width() - half);
        const top = math.flr(y - tween.ease(age / RISE_SECONDS, 'easeOutCubic') * 18);
        for (const [i, j] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
        ]) {
            printHead(text, x + i, top + j, RAMP.ink[0], 0.5);
        }
        printHead(text, x, top, colour, 0.5);
    }
}
