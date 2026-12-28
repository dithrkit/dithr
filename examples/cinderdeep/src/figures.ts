// The creatures as they stand on the floor: larger than their cells, turned towards where they
// go, breathing, and with their weight in a blow. The rules know nothing of this. They send
// events, and what a creature is in the middle of is kept here.

import * as C from './colours';
import { Point, SHEET_COLS, TILE } from './level';
import { hashCell } from './rng';

export interface Figure {
    /** Its pictures: standing, breathing in, and striking. They look right. */
    frames: [number, number, number];
    /** Their size, in cells of the sheet. */
    w: number;
    h: number;
    /** Where its feet are in the pictures: the middle, that of the one that strikes, the row. */
    foot: number;
    strikeFoot: number;
    ground: number;
    /** How tall it stands, in pixels. */
    tall: number;
    /** How far its shadow reaches out of its cell to each side, if it does. */
    shadow?: number;
    /** The colours of the arc its weapon draws, and how far out; none for teeth and claws. */
    arc?: [number, number];
    reach?: number;
}

const small = (n: number, tall: number, arc?: [number, number]): Figure => {
    const at = 576 + math.flr(n / 5) * 2 * SHEET_COLS + (n % 5) * 6;
    return {
        frames: [at, at + 2, at + 4],
        w: 2,
        h: 2,
        foot: 15,
        strikeFoot: 15,
        ground: 30,
        tall,
        arc,
    };
};

const STEEL: [number, number] = [C.WHITE, C.LIGHT_STONE];
const warden: Figure = {
    frames: [800, 808, 816],
    w: 8,
    h: 5,
    foot: 55,
    strikeFoot: 35,
    ground: 77,
    tall: 62,
    shadow: 16,
    arc: [C.PALE_YELLOW, C.ORANGE],
    reach: 24,
};

export const PLAYER_FIGURE = small(0, 24, STEEL);
export const HEAP = 713;

/** By the sprite of the species, which is its portrait. */
const FIGURES: Record<number, Figure> = {
    34: small(1, 15),
    35: small(2, 24),
    36: small(3, 22, STEEL),
    37: small(4, 24, STEEL),
    38: small(5, 24),
    39: small(6, 18),
    40: small(7, 26),
    41: small(8, 25, [C.WHITE, C.LIGHT_WATER]),
    43: small(9, 21),
    42: {
        frames: [704, 707, 710],
        w: 3,
        h: 3,
        foot: 23,
        strikeFoot: 23,
        ground: 46,
        tall: 38,
        shadow: 6,
        arc: [C.PALE, C.BROWN],
        reach: 17,
    },
    44: warden,
    // Doused, it stands there dark
    45: { ...warden, frames: [824, 824, 824], strikeFoot: 55, arc: STEEL },
};

export function figureOf(sprite: number): Figure {
    return FIGURES[sprite];
}

/** The player's place among the creatures' numbers, which start at 1. */
export const PLAYER_ID = 0;

const SWING_TIME = 0.2;
const FALL_FLASH = 0.07;
const FALL_TIME = 0.22;

interface Swing {
    dx: number;
    dy: number;
    age: number;
    /** What it strikes is in the next cell: it lunges. */
    near: boolean;
}

interface Fallen {
    figure: Figure;
    x: number;
    y: number;
    left: boolean;
    age: number;
}

let swings: Map<number, Swing>;
let turned: Map<number, boolean>;
let fallen: Fallen[];

export function initFigures(): void {
    clearFigures();
    evt.on('swing', (e: { id: number; from: Point; to: Point }) => {
        const dx = e.to.x - e.from.x;
        const dy = e.to.y - e.from.y;
        const near = Math.max(Math.abs(dx), Math.abs(dy)) === 1;
        swings.set(e.id, { dx, dy, age: 0, near });
        turn(e.id, dx);
    });
    evt.on('fall', (e: { id: number; x: number; y: number; sprite: number }) => {
        const left = isTurned(e.id);
        fallen.push({ figure: figureOf(e.sprite), x: e.x, y: e.y, left, age: 0 });
        swings.delete(e.id);
        turned.delete(e.id);
    });
}

export function clearFigures(): void {
    swings = new Map();
    turned = new Map();
    fallen = [];
}

export function updateFigures(dt: number): void {
    for (const [id, s] of swings) {
        s.age += dt;
        if (s.age >= SWING_TIME) swings.delete(id);
    }
    for (const f of fallen) f.age += dt;
    fallen = fallen.filter((f) => f.age < FALL_TIME);
}

/** Turn a creature to the side it goes or looks, if it is one. */
export function turn(id: number, dx: number): void {
    if (dx !== 0) turned.set(id, dx < 0);
}

/** Whether a creature looks left. Those that have not moved yet look either way. */
function isTurned(id: number): boolean {
    return turned.get(id) ?? (id !== PLAYER_ID && hashCell(id, 0, 3) % 2 === 0);
}

/** Draw one picture of a figure with its feet in the cell at px, py, which is `scale` as large. */
function drawFrame(
    figure: Figure,
    frame: number,
    px: number,
    py: number,
    left: boolean,
    scale = 1,
    squash = 1,
): void {
    const w = figure.w * TILE;
    const h = figure.h * TILE;
    const foot = frame === 2 ? figure.strikeFoot : figure.foot;
    const sprite = figure.frames[frame];
    const x = px + (TILE / 2 - (left ? w - 1 - foot : foot)) * scale;
    const y = py + (TILE - 1 - math.flr(figure.ground * squash)) * scale;
    if (scale === 1 && squash === 1) {
        gfx.spr(sprite, x, y, figure.w, figure.h, left);
        return;
    }
    const sx = (sprite % SHEET_COLS) * TILE;
    const sy = math.flr(sprite / SHEET_COLS) * TILE;
    gfx.sspr(sx, sy, w, h, x, y, w * scale, math.flr(h * scale * squash), left);
}

/** Draw a creature in the cell at px, py: breathing, or in the middle of a blow. */
export function drawFigure(figure: Figure, id: number, px: number, py: number): void {
    const left = isTurned(id);
    const s = swings.get(id);
    if (s === undefined) {
        const breath = math.flr(sys.time() * 1.7 + id * 0.37) % 2;
        drawFrame(figure, breath, px, py, left);
        return;
    }
    // Out fast and back slowly
    const t = s.age / SWING_TIME;
    const out = s.near ? (t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.7) * 6 : 0;
    drawFrame(
        figure,
        t < 0.8 ? 2 : 0,
        px + math.round(s.dx * out),
        py + math.round(s.dy * out),
        left,
    );
}

/** A creature standing still, larger, for the loupe. */
export function drawFigureLarge(
    figure: Figure,
    id: number,
    px: number,
    py: number,
    scale: number,
): void {
    drawFrame(figure, 0, px, py, isTurned(id), scale);
}

/** The arc a weapon draws in the air, from the one who swings it. */
export function drawArc(figure: Figure, id: number, px: number, py: number): void {
    const s = swings.get(id);
    if (s === undefined || !s.near || figure.arc === undefined) return;
    const t = s.age / (SWING_TIME * 0.8);
    if (t > 1) return;
    const reach = figure.reach ?? 13;
    const towards = Math.atan2(s.dy, s.dx);
    // It comes down on the side the figure looks
    const way = isTurned(id) ? -1 : 1;
    const cx = px + TILE / 2 + s.dx * 4;
    const cy = py + TILE / 2 - math.flr(figure.tall / 6) + s.dy * 4;
    const [bright, trail] = figure.arc;
    const steps = reach * 2;
    for (let k = 0; k <= steps; k++) {
        const along = k / steps;
        // The head runs ahead, and the tail follows it
        if (along > t * 1.6 || along < t * 1.6 - 0.7) continue;
        const a = towards + way * (along * 2.4 - 1.2);
        const thick = Math.sin(along * Math.PI) * (reach / 6);
        const x = cx + Math.cos(a) * reach;
        const y = cy + Math.sin(a) * reach;
        const inX = cx + Math.cos(a) * (reach - thick);
        const inY = cy + Math.sin(a) * (reach - thick);
        gfx.line(math.round(inX), math.round(inY), math.round(x), math.round(y), trail);
        gfx.pset(math.round(x), math.round(y), bright);
    }
}

// Taller than two cells, a figure would hide whoever stands behind it
const BIG = 32;

export function isBig(figure: Figure): boolean {
    return figure.tall > BIG;
}

/**
 * Draw from now on as one who has just been hit: white, or if big only paler, as so much white
 * would hide the fight.
 */
export function flash(figure: Figure): void {
    if (isBig(figure)) {
        for (let c = C.NIGHT; c < C.WHITE; c++) gfx.pal(c, Math.min(c + 2, C.WHITE));
        for (let c = C.BROWN - 1; c < C.BROWN + 2; c++) gfx.pal(c, c + 1);
        return;
    }
    for (let c = 1; c < C.FIGURE_COLOURS; c++) gfx.pal(c, C.WHITE);
}

/** Those that have just been killed: a flash, and they fold up. */
export function drawFallen(ox: number, oy: number): void {
    for (const f of fallen) {
        const px = ox + f.x * TILE;
        const py = oy + f.y * TILE;
        if (f.age < FALL_FLASH) {
            flash(f.figure);
            drawFrame(f.figure, 0, px, py, f.left);
            gfx.pal();
        } else {
            const t = (f.age - FALL_FLASH) / (FALL_TIME - FALL_FLASH);
            drawFrame(f.figure, 0, px, py, f.left, 1, 1 - t * 0.85);
        }
    }
}
