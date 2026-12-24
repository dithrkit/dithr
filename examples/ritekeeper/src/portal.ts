// What happens to the seal when all its runes are lit. The fight stops, a light goes out from the keeper
// that banishes all monsters, and for a moment nothing is there. Then the camera goes to the seal, light
// runs from the runes along its lines, and in its middle a portal opens that the stag climbs out of. The
// portal stays open until the seal is shut: see sealing.ts.

import { drawLightRing, drawSealIn, readSeal, shakeView, SLANT, view, walkBy } from './arena';
import { bossOut, riseBoss, wakeBoss } from './boss';
import { banishNear, updateResting } from './crowd';
import { rise } from './effects';
import { drawHole, HOLE_HIGH } from './hole';
import { keeper } from './keeper';
import { run } from './run';
import { COL_BLACK, COL_CREAM, COL_RUNE, COL_VIOLET } from './sheet';
import { play } from './sound';

/** Seconds that all stands still before the light goes out, and that the arena is empty after it. */
const HOLDS = 0.7;
const EMPTY = 1;
/** How far the light goes at least, at so many pixels a second. */
const LIGHT_FAR = 460;
const LIGHT_SPEED = 330;

/** How fast the camera goes to the seal, in pixels a second, and seconds it takes at least and at most. */
const CAMERA_SPEED = 420;
const CAMERA_LEAST = 0.5;
const CAMERA_MOST = 1.3;
/** Nearer than this it is there already. */
const THERE = 10;
/** It looks at a place over the middle of the seal, as the stag is high. */
export const LOOK_UP = 26;

/** Seconds the light takes along the lines, and the portal to open. */
const LIGHTS = 1.3;
const OPENS = 0.7;
/** Half the width of the portal: it fills the innermost circle of the seal. */
export const PORTAL = 45;
/** Half the width of the seal. */
export const SEAL = 112;
/** Whoever stands so near is pushed out of it, at so many pixels a second. */
const PUSHES = 105;
const PUSH_SPEED = 120;

type Phase =
    'shut' | 'holds' | 'light' | 'empty' | 'camera' | 'lines' | 'opens' | 'stag' | 'back' | 'open';

const portal = {
    phase: 'shut' as Phase,
    clock: 0,
    /** The middle of the seal. */
    x: 0,
    y: 0,
    /** Seconds the camera takes. */
    camera: 0,
};

export function resetPortal(): void {
    portal.phase = 'shut';
}

function start(phase: Phase): void {
    portal.phase = phase;
    portal.clock = 0;
}

/** Begin, with the middle of the seal. */
export function openPortal(x: number, y: number): void {
    portal.x = x;
    portal.y = y;
    start('holds');
}

/** Let the camera go from the keeper to the seal, or back. */
function moveCamera(phase: 'camera' | 'back'): void {
    const dx = portal.x - keeper.x;
    const dy = portal.y - LOOK_UP - keeper.y;
    portal.camera = cameraTime(dx, dy);
    start(phase);
}

/** Seconds the camera takes for a way, or 0 when it is as good as there. */
export function cameraTime(dx: number, dy: number): number {
    const far = Math.sqrt(dx * dx + dy * dy);
    return far < THERE ? 0 : math.clamp(far / CAMERA_SPEED, CAMERA_LEAST, CAMERA_MOST);
}

/** Whether the fight stands still, as the stag comes. */
export function isWaking(): boolean {
    const { phase } = portal;
    return phase !== 'shut' && phase !== 'open';
}

/** Whether the light goes out that takes all monsters, or has just done so. */
function isBanishing(): boolean {
    const { phase } = portal;
    return phase === 'holds' || phase === 'light' || phase === 'empty';
}

/** How far the light goes: past the corner of the picture that is furthest from the keeper. */
function lightFar(): number {
    const across = math.max(keeper.x - view.x, view.x + view.w - keeper.x);
    const down = math.max(keeper.y - view.y, view.y + view.h - keeper.y) * SLANT;
    return math.max(LIGHT_FAR, Math.sqrt(across * across + down * down));
}

/** Let the stag come. Call it in place of the fight while `isWaking`. */
export function updateWaking(dt: number): void {
    portal.clock += dt;
    updateResting(dt);
    const { phase, clock } = portal;
    if (phase === 'holds' && clock >= HOLDS) {
        start('light');
        play('banish');
        shakeView(3);
    } else if (phase === 'light') {
        run.kills += banishNear(keeper.x, keeper.y, clock * LIGHT_SPEED);
        if (clock * LIGHT_SPEED < lightFar()) return;
        // Nobody sees the others go
        run.kills += banishNear(keeper.x, keeper.y, Infinity);
        start('empty');
    } else if (phase === 'empty' && clock >= EMPTY) {
        moveCamera('camera');
    } else if (phase === 'camera' && clock >= portal.camera) {
        start('lines');
        play('lines');
    } else if (phase === 'lines' && clock >= LIGHTS) {
        start('opens');
        play('portal');
    } else if (phase === 'opens') {
        pushKeeper(dt);
        if (clock < OPENS) return;
        wakeBoss(portal.x, portal.y);
        start('stag');
    } else if (phase === 'stag') {
        pushKeeper(dt);
        if (riseBoss(dt)) moveCamera('back');
    } else if (phase === 'back' && clock >= portal.camera) {
        start('open');
    }
}

/** Let time go on for the portal while the fight does, and after it. */
export function updatePortal(dt: number): void {
    portal.clock += dt;
}

/** Nobody can stand where it opens. */
function pushKeeper(dt: number): void {
    const dx = keeper.x - portal.x;
    const dy = (keeper.y - portal.y) * SLANT;
    const far = Math.sqrt(dx * dx + dy * dy);
    if (far >= PUSHES) return;
    // From the very middle it goes down, where the stag doesn't hide the keeper
    const step = PUSH_SPEED * dt;
    walkBy(keeper, far > 1 ? (dx / far) * step : 0, far > 1 ? (dy / far / SLANT) * step : step, 5);
}

/** Where the camera looks: at the keeper, at the seal, or on its way between them. */
export function cameraAt(): { x: number; y: number } {
    const { phase, clock, camera } = portal;
    let part = isWaking() && !isBanishing() ? 1 : 0;
    if (phase === 'camera') part = camera > 0 ? math.min(1, clock / camera) : 1;
    if (phase === 'back') part = camera > 0 ? 1 - math.min(1, clock / camera) : 0;
    // Slow at both ends
    part = part * part * (3 - 2 * part);
    return {
        x: math.lerp(keeper.x, portal.x, part),
        y: math.lerp(keeper.y, portal.y - LOOK_UP, part),
    };
}

/** Draw the light in the lines of the seal, and the portal. Call it after `drawGround`. */
export function drawPortal(): void {
    const { phase, clock, x, y } = portal;
    if (phase === 'light') drawLightRing(keeper.x, keeper.y, clock * LIGHT_SPEED);
    if (phase === 'shut' || phase === 'camera' || isBanishing()) return;
    if (phase === 'lines') {
        drawRunningLight(clock / LIGHTS, COL_VIOLET, 'death');
        return;
    }

    // Not so bright in the fight, or it would hide the red of what is to come
    drawSealIn(COL_BLACK, phase === 'open' ? COL_RUNE : COL_VIOLET);
    const size = phase === 'opens' ? 1 - (1 - clock / OPENS) ** 3 : 1;
    drawHole(x, y, PORTAL * size, clock, bossOut() ? COL_VIOLET : COL_CREAM);
}

/** The pixels of the lines, with how far each is from the rim to the middle, from 0 to 1. */
let lines: { x: number; y: number; far: number }[] = [];

export function sealLines(): typeof lines {
    if (lines.length === 0) lines = readSeal(COL_BLACK);
    return lines;
}

/**
 * The light runs from the runes at the rim to the middle, and motes rise from it. `part` goes from 0
 * to 1.
 */
export function drawRunningLight(part: number, col: number, motes: 'death' | 'level'): void {
    const to = part * 1.05;
    for (const line of sealLines()) {
        if (line.far > to) continue;
        gfx.pset(line.x, line.y, to - line.far < 0.07 ? COL_CREAM : col);
    }
    if (math.rnd() < 0.3) {
        const at = math.rnd(2 * Math.PI);
        const wide = SEAL * (1 - part * 0.6);
        rise(portal.x + Math.cos(at) * wide, portal.y + Math.sin(at) * wide * HOLE_HIGH, 1, motes);
    }
}
