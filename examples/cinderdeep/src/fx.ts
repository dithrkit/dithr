// What a fight looks like: numbers that rise from a blow, blood and sparks, the line of
// an arrow, and a shake when the player is hurt. The game sends events (evt.emit), and
// this draws them, so that the rules never wait on an animation.

import * as C from './colours';
import { text } from './lang';
import { print } from './letters';
import { Point, TILE } from './level';

interface Floater {
    x: number;
    y: number;
    text: string;
    col: number;
    age: number;
}

interface Shot {
    from: Point;
    to: Point;
    age: number;
}

/** A staff's bolt: a bright head that runs along its cells, leaving a fading trail. */
interface Bolt {
    cells: Point[];
    colour: number;
    age: number;
}

const BOLT_TIME = 0.25;
// The middle of a cell
const HALF = TILE / 2;

const floaters: Floater[] = [];
const shots: Shot[] = [];
const bolts: Bolt[] = [];
let shake = 0;

// Cells are turned into screen pixels when they are drawn, so effects keep their place
// when the floor scrolls on an upright phone
let originX = 0;
let originY = 0;

export function initFx(): void {
    evt.on('hit', (e: { x: number; y: number; dmg: number; monster: boolean; harm: string }) => {
        // Poison ticks quietly: a green number and nothing more
        if (e.harm === 'poison') {
            floaters.push({ x: e.x, y: e.y, text: String(e.dmg), col: C.LIGHT_GREEN, age: 0 });
            return;
        }
        const fire = e.harm === 'fire';
        floaters.push({
            x: e.x,
            y: e.y,
            text: String(e.dmg),
            col: fire ? C.ORANGE : e.monster ? C.PALE_YELLOW : C.RED,
            age: 0,
        });
        if (fire) {
            embers(e.x, e.y, 6);
            return;
        }
        particles.emit({
            x: originX + e.x * TILE + HALF,
            y: originY + e.y * TILE + HALF,
            count: e.monster ? 6 : 8,
            vx: 0,
            vy: -1,
            spread: Math.PI,
            speedMin: 15,
            speedMax: 45,
            ay: 90,
            drag: 0.5,
            life: 0.45,
            color: C.RED,
            color1: C.DARK_RED,
        });
        if (!e.monster) shake = 0.2;
    });
    evt.on('miss', (e: Point) => {
        floaters.push({ x: e.x, y: e.y, text: text.missed, col: C.STONE, age: 0 });
    });
    evt.on('kill', (e: Point) => {
        particles.emit({
            x: originX + e.x * TILE + HALF,
            y: originY + e.y * TILE + HALF,
            count: 14,
            vx: 0,
            vy: -1,
            spread: Math.PI,
            speedMin: 10,
            speedMax: 60,
            ay: 80,
            drag: 0.6,
            life: 0.7,
            color: C.RED,
            color1: C.DARK_RED,
        });
    });
    evt.on('shot', (e: { x0: number; y0: number; x1: number; y1: number }) => {
        shots.push({ from: { x: e.x0, y: e.y0 }, to: { x: e.x1, y: e.y1 }, age: 0 });
    });
    evt.on('summon', (e: Point) => {
        particles.emit({
            x: originX + e.x * TILE + HALF,
            y: originY + e.y * TILE + HALF,
            count: 16,
            vx: 0,
            vy: -1,
            spread: Math.PI * 2,
            speedMin: 20,
            speedMax: 50,
            drag: 0.8,
            life: 0.6,
            color: C.PALE,
            color1: C.LIGHT_WATER,
        });
    });
    evt.on('bolt', (e: { cells: Point[]; colour: number }) => {
        if (e.cells.length === 0) return;
        bolts.push({ cells: e.cells, colour: e.colour, age: 0 });
        const end = e.cells[e.cells.length - 1];
        particles.emit({
            x: originX + end.x * TILE + HALF,
            y: originY + end.y * TILE + HALF,
            count: 12,
            vx: 0,
            vy: -1,
            spread: Math.PI * 2,
            speedMin: 15,
            speedMax: 50,
            drag: 0.7,
            life: 0.5,
            color: C.PALE_YELLOW,
            color1: e.colour,
        });
    });
    evt.on('throw', (e: { cells: Point[]; colour: number }) => {
        if (e.cells.length > 0) bolts.push({ cells: e.cells, colour: e.colour, age: 0 });
    });
    evt.on('blast', (e: { cells: Point[] }) => {
        for (const c of e.cells.slice(0, 40)) embers(c.x, c.y, 5);
        shake = 0.35;
    });
    evt.on('alert', (e: Point) => {
        floaters.push({ x: e.x, y: e.y, text: '!', col: C.ORANGE, age: 0 });
    });
    // Steam rises where water douses the Warden
    evt.on('douse', (e: Point) => {
        particles.emit({
            x: originX + e.x * TILE + HALF,
            y: originY + e.y * TILE + 4,
            count: 18,
            vx: 0,
            vy: -1,
            spread: 0.9,
            speedMin: 10,
            speedMax: 30,
            drag: 0.4,
            life: 0.9,
            color: C.PALE,
            color1: C.STONE,
        });
    });
    evt.on('freed', (e: Point) => {
        floaters.push({ x: e.x, y: e.y, text: text.free, col: C.LIGHT_GREEN, age: 0 });
    });
}

/** Sparks that fly up from fire. */
export function embers(x: number, y: number, count: number): void {
    particles.emit({
        x: originX + x * TILE + HALF,
        y: originY + y * TILE + HALF,
        count,
        vx: 0,
        vy: -1,
        spread: Math.PI / 2,
        speedMin: 10,
        speedMax: 40,
        ay: -20,
        drag: 0.6,
        life: 0.6,
        color: C.YELLOW,
        color1: C.ORANGE_RED,
    });
}

export function clearFx(): void {
    floaters.length = 0;
    shots.length = 0;
    bolts.length = 0;
    shake = 0;
    particles.clear();
}

export function updateFx(dt: number): void {
    particles.update(dt);
    for (const f of floaters) f.age += dt;
    for (const s of shots) s.age += dt;
    for (const b of bolts) b.age += dt;
    while (bolts.length > 0 && bolts[0].age > BOLT_TIME + 0.2) bolts.shift();
    while (floaters.length > 0 && floaters[0].age > 0.8) floaters.shift();
    while (shots.length > 0 && shots[0].age > 0.18) shots.shift();
    if (shake > 0) shake -= dt;
}

/** How far to shake the floor this frame. */
export function shakeOffset(): Point {
    if (shake <= 0) return { x: 0, y: 0 };
    return { x: math.rndInt(3) - 1, y: math.rndInt(3) - 1 };
}

/** Draw over the floor, whose cell 0, 0 is at ox, oy. */
export function drawFx(ox: number, oy: number): void {
    originX = ox;
    originY = oy;
    for (const s of shots) {
        // The arrow flies along the line
        const t = s.age / 0.18;
        const x0 = ox + s.from.x * TILE + HALF;
        const y0 = oy + s.from.y * TILE + HALF;
        const x1 = ox + s.to.x * TILE + HALF;
        const y1 = oy + s.to.y * TILE + HALF;
        const hx = math.lerp(x0, x1, t);
        const hy = math.lerp(y0, y1, t);
        const tx = math.lerp(x0, x1, Math.max(0, t - 0.25));
        const ty = math.lerp(y0, y1, Math.max(0, t - 0.25));
        gfx.line(math.round(tx), math.round(ty), math.round(hx), math.round(hy), C.PALE);
    }
    for (const b of bolts) {
        // The head reaches the end in BOLT_TIME; the trail behind it fades
        const head = Math.min(b.cells.length, Math.ceil((b.age / BOLT_TIME) * b.cells.length));
        const fade = Math.max(0, b.age - BOLT_TIME) / 0.2;
        b.cells.slice(0, head).forEach((c, n) => {
            const px = ox + c.x * TILE;
            const py = oy + c.y * TILE;
            const isHead = n === head - 1 && fade === 0;
            gfx.fillp(isHead ? 0 : fade > 0.5 ? 0xa5a5 : 0x5a5a);
            gfx.circfill(px + HALF, py + HALF, isHead ? 5 : 3, b.colour);
            gfx.fillp(0);
            if (isHead) gfx.circfill(px + HALF, py + HALF, 2, C.PALE_YELLOW);
        });
    }
    particles.draw();
    for (const f of floaters) {
        const rise = math.flr(f.age * 14);
        const x = ox + f.x * TILE + HALF - math.flr(gfx.textWidth(f.text) / 2);
        const y = oy + f.y * TILE - 4 - rise;
        print(f.text, x + 1, y + 1, C.BLACK);
        print(f.text, x, y, f.col);
    }
}
