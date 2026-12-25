// What flies about and is soon gone: bursts, and pieces of ships.

import { drawPiece, PIECES, RAMP } from './sheet';

interface Burst {
    piece: (typeof PIECES)['spark'] | (typeof PIECES)['burst'] | (typeof PIECES)['hit'];
    x: number;
    y: number;
    age: number;
}

interface Chip {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    left: number;
    colour: number;
}

const FRAME = 0.05;
let bursts: Burst[] = [];
let chips: Chip[] = [];

export function resetEffects(): void {
    bursts = [];
    chips = [];
}

/** Add a burst, now or some seconds later. */
export function addBurst(kind: 'spark' | 'burst' | 'hit', x: number, y: number, later = 0): void {
    bursts.push({ piece: PIECES[kind], x, y, age: -later });
}

/** Throw pieces of a dark hull about. */
export function addChips(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
        const turn = math.rnd(math.TAU);
        const speed = math.rndRange(20, 95);
        chips.push({
            x,
            y,
            vx: math.cos(turn) * speed - 12,
            vy: math.sin(turn) * speed,
            size: 1 + math.rndInt(3),
            left: math.rndRange(0.4, 0.9),
            colour: i % 4 === 0 ? RAMP.lamp[2] : i % 2 === 0 ? RAMP.steel[3] : RAMP.steel[1],
        });
    }
}

/** A wrong key: a little smoke at the ship's nose. */
export function addFizzle(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
        chips.push({
            x,
            y,
            vx: math.rndRange(8, 40),
            vy: math.rndRange(-22, 22),
            size: 1 + math.rndInt(2),
            left: 0.3,
            colour: RAMP.steel[4],
        });
    }
}

export function updateEffects(dt: number): void {
    for (const burst of bursts) burst.age += dt;
    bursts = bursts.filter((burst) => burst.age < burst.piece.frames * FRAME);
    for (const chip of chips) {
        chip.x += chip.vx * dt;
        chip.y += chip.vy * dt;
        chip.left -= dt;
    }
    chips = chips.filter((chip) => chip.left > 0);
}

export function drawEffects(): void {
    for (const { x, y, size, colour } of chips) {
        const left = math.flr(x);
        const top = math.flr(y);
        gfx.rectfill(left, top, left + size - 1, top + size - 1, colour);
    }
    for (const { piece, x, y, age } of bursts) {
        if (age >= 0) drawPiece(piece, x, y, math.flr(age / FRAME));
    }
}
