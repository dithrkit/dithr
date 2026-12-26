// What flies about and is soon gone: bursts, rings, smoke and pieces of ships.

import type { Foe } from './foes';
import { drawPiece, PIECES, RAMP, WHITE } from './sheet';
import { box, printMiddle, view } from './view';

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

/** A ring that grows and fades. */
interface Ring {
    x: number;
    y: number;
    most: number;
    age: number;
}

/** A large piece of a hull, which tumbles away. */
interface Plate {
    x: number;
    y: number;
    vx: number;
    vy: number;
    frame: number;
    left: number;
}

/** Points that rise from where they were won. */
interface Gain {
    x: number;
    y: number;
    text: string;
    colour: number;
    age: number;
}

interface Puff {
    x: number;
    y: number;
    age: number;
    size: number;
}

const FRAME = 0.05;
const RING_TIME = 0.45;
const PUFF_TIME = 1.1;
const FLASH_TIME = 0.5;
const GAIN_TIME = 0.8;
/** The most pieces of each kind at a time. */
const PIECES_MOST = 260;
/** Where a mothership burns after each lost sentence, from its nose. */
const FIRES = [
    [116, -40],
    [236, 38],
    [66, 26],
    [296, -34],
];
let bursts: Burst[] = [];
let chips: Chip[] = [];
let rings: Ring[] = [];
let plates: Plate[] = [];
let puffs: Puff[] = [];
let gains: Gain[] = [];
/** Seconds that the field is still bright. */
let flash = 0;

export function resetEffects(): void {
    bursts = [];
    chips = [];
    rings = [];
    plates = [];
    puffs = [];
    gains = [];
    flash = 0;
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

export function addRing(x: number, y: number, most: number): void {
    rings.push({ x, y, most, age: 0 });
}

export function addPlate(x: number, y: number): void {
    plates.push({
        x,
        y,
        vx: math.rndRange(-60, 30),
        vy: math.rndRange(-55, 55),
        frame: math.rndInt(PIECES.plate.frames),
        left: math.rndRange(0.9, 1.8),
    });
}

/** Show the points for a word. They are brighter the more often its letters counted. */
export function addGain(x: number, y: number, points: number, times: number): void {
    const colour = [RAMP.steel[4], RAMP.cream[3], RAMP.sun[2], RAMP.cyan[2]][times - 1];
    gains.push({ x, y, text: `+${points}`, colour, age: 0 });
}

/** Smoke and sparks from the first fires of a mothership. */
export function addSmoke(foe: Foe, fires: number, dt: number): void {
    for (const [x, y] of FIRES.slice(0, fires * 2)) {
        if (math.rnd() > dt * 14) continue;
        const at = { x: foe.x + x + math.rndRange(-4, 4), y: foe.y + y };
        puffs.push({ ...at, age: 0, size: math.rndRange(3, 7) });
        if (math.rnd() < 0.3) addChips(at.x, at.y, 1);
    }
}

/** Make the field bright for a moment, once: it must never flicker. */
export function flashField(): void {
    flash = FLASH_TIME;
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
    chips = chips.filter((chip) => chip.left > 0).slice(-PIECES_MOST);
    for (const ring of rings) ring.age += dt;
    rings = rings.filter((ring) => ring.age < RING_TIME);
    for (const plate of plates) {
        plate.x += plate.vx * dt;
        plate.y += plate.vy * dt;
        plate.left -= dt;
    }
    plates = plates.filter((plate) => plate.left > 0);
    for (const puff of puffs) {
        puff.age += dt;
        puff.x += 26 * dt;
        puff.y -= 9 * dt;
    }
    puffs = puffs.filter((puff) => puff.age < PUFF_TIME);
    for (const gain of gains) {
        gain.age += dt;
        gain.y -= 22 * dt;
    }
    gains = gains.filter((gain) => gain.age < GAIN_TIME);
    flash = math.max(flash - dt, 0);
}

/** Draw the smoke, which is behind the shots. */
export function drawSmoke(): void {
    for (const { x, y, age, size } of puffs) {
        const old = age / PUFF_TIME;
        const colour = old < 0.15 ? RAMP.fire[3] : old < 0.35 ? RAMP.fire[1] : RAMP.steel[2];
        const r = math.round(size * (old < 0.5 ? 0.5 + old : 1.5 - old));
        gfx.circfill(math.flr(x), math.flr(y), r, colour);
    }
}

export function drawEffects(): void {
    for (const { x, y, frame, left } of plates) {
        // The last moment it blinks away
        if (left > 0.3 || math.flr(left * 20) % 2 === 0) drawPiece(PIECES.plate, x, y, frame);
    }
    for (const { x, y, most, age } of rings) {
        const part = age / RING_TIME;
        const r = math.round(most * (1 - (1 - part) * (1 - part)));
        const colour = part < 0.4 ? WHITE : part < 0.7 ? RAMP.cyan[1] : RAMP.cyan[0];
        gfx.circ(math.flr(x), math.flr(y), r, colour);
        if (part < 0.6) gfx.circ(math.flr(x), math.flr(y), r + 1, colour);
    }
    for (const { x, y, size, colour } of chips) {
        const left = math.flr(x);
        const top = math.flr(y);
        gfx.rectfill(left, top, left + size - 1, top + size - 1, colour);
    }
    for (const { piece, x, y, age } of bursts) {
        if (age >= 0) drawPiece(piece, x, y, math.flr(age / FRAME));
    }
    gfx.font('md', 'mavee', 'bold');
    for (const { x, y, text, colour } of gains) {
        const at = math.min(x, view.w - 24);
        printMiddle(text, at + 1, y + 1, RAMP.space[0]);
        printMiddle(text, at, y, colour);
    }
    if (flash <= 0) return;
    // Fewer and fewer pixels are bright, so that it fades
    const part = flash / FLASH_TIME;
    gfx.fillp(part > 0.6 ? 0x5a5a : part > 0.3 ? 0x8228 : 0x8020);
    box(0, 0, view.w, view.field, WHITE);
    gfx.fillp();
}
