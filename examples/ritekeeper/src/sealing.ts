// The end of a run that was won. The stag goes to pieces, and then the keeper stands still while the
// camera goes to the seal. The runes send their light along its lines, which pulls the portal shut, and
// then the seal breaks: it cracks from its middle to its rim, its light flies off, and its runes go out.

import { drawLightRing, drawSealIn, fillEllipse, shakeView, view } from './arena';
import { bossPlace } from './boss';
import { rise } from './effects';
import { drawHole, HOLE_HIGH } from './hole';
import { keeper } from './keeper';
import { cameraTime, drawRunningLight, LOOK_UP, PORTAL, SEAL, sealLines } from './portal';
import {
    COL_BLACK,
    COL_CREAM,
    COL_CYAN,
    COL_RUNE,
    COL_RUNE_LIT,
    COL_STONE_DARK,
    COL_VIOLET,
} from './sheet';
import { play } from './sound';

/** Seconds the stag is watched, and seconds until the camera shows it if it lies near an edge. */
const DIES = 1.7;
const SHOWS = 0.5;
/** How far from the edges of the picture it is to be then. */
const EDGE_X = 70;
const EDGE_Y = 75;

/** Seconds the light takes to the middle, and the part of that after which the portal gets smaller. */
const SHUTS = 1.4;
const SHRINKS = 0.55;
/** Seconds the seal takes to break, and the crack from its middle to its rim. Then all is still. */
const BREAKS = 1.9;
const CRACKS = 0.7;
const STILL = 0.7;
/** Seconds of the flash, and how fast the ring of light goes out. */
const FLASHES = 0.16;
const LIGHT_SPEED = 330;
/** Seconds a spark of the lines flies, and one of how many pixels becomes one. */
const SPARKS = 0.8;
const SPARK_OF = 3;
/** The runes go out one after another: when the first does, and seconds from one to the next. */
const RUNES_OUT = 0.5;
const NEXT_RUNE = 0.09;

/** The cracks: how many there are, how long each piece of one is, and how much it can turn. */
const CRACK_COUNT = 9;
const PIECE = 8;
const BENDS = 0.42;

type Phase = 'none' | 'dying' | 'camera' | 'shutting' | 'breaking' | 'still';

const sealing = {
    phase: 'none' as Phase,
    clock: 0,
    /** The middle of the seal. */
    x: 0,
    y: 0,
    /** Where the camera looks, where it came from, and seconds it takes. */
    look: { x: 0, y: 0 },
    from: { x: 0, y: 0 },
    camera: 0,
};

/** A piece of a crack, and how far its end is on the way from the middle to the rim, from 0 to 1. */
interface Crack {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    far: number;
}
let cracks: Crack[] = [];

export function resetSealing(): void {
    sealing.phase = 'none';
}

function start(phase: Phase): void {
    sealing.phase = phase;
    sealing.clock = 0;
}

/** Begin when the stag falls, with the middle of the seal. */
export function startSealing(x: number, y: number): void {
    sealing.x = x;
    sealing.y = y;
    start('dying');
    lookAtStag();
}

/** Whether the player can no longer walk. */
export function keeperStands(): boolean {
    return sealing.phase !== 'none' && sealing.phase !== 'dying';
}

/** Seconds since the seal is broken and all is still, or below 0 before that. */
export function sealedFor(): number {
    return sealing.phase === 'still' ? sealing.clock - STILL : -1;
}

export function updateSealing(dt: number): void {
    const { phase, x, y } = sealing;
    if (phase === 'none') return;
    sealing.clock += dt;
    const { clock } = sealing;
    if (phase === 'dying') {
        lookAtStag();
        if (clock < DIES) return;
        sealing.from = { ...sealing.look };
        sealing.camera = cameraTime(x - sealing.from.x, y - LOOK_UP / 2 - sealing.from.y);
        start('camera');
    } else if (phase === 'camera') {
        const part = sealing.camera > 0 ? smooth(clock / sealing.camera) : 1;
        sealing.look.x = math.lerp(sealing.from.x, x, part);
        sealing.look.y = math.lerp(sealing.from.y, y - LOOK_UP / 2, part);
        if (part < 1) return;
        start('shutting');
        play('lines');
    } else if (phase === 'shutting' && clock >= SHUTS) {
        start('breaking');
        play('seal breaks');
        shakeView(7);
        makeCracks();
        rise(x, y, 24, 'level');
    } else if (phase === 'breaking' && clock >= BREAKS) {
        start('still');
    }
}

/** From 0 to 1, slow at both ends. */
function smooth(part: number): number {
    const at = math.clamp(part, 0, 1);
    return at * at * (3 - 2 * at);
}

/** Look at the keeper, but so that the stag can be seen. */
function lookAtStag(): void {
    const stag = bossPlace();
    const part = smooth(sealing.clock / SHOWS);
    const wide = math.max(0, view.w / 2 - EDGE_X);
    const high = math.max(0, view.h / 2 - EDGE_Y);
    const x = math.clamp(keeper.x, stag.x - wide, stag.x + wide);
    const y = math.clamp(keeper.y, stag.y - LOOK_UP - high, stag.y - LOOK_UP + high);
    sealing.look.x = math.lerp(keeper.x, x, part);
    sealing.look.y = math.lerp(keeper.y, y, part);
}

/** Where the camera looks, or undefined when the run was not won. */
export function sealingCamera(): { x: number; y: number } | undefined {
    return sealing.phase === 'none' ? undefined : sealing.look;
}

/** How many of the runes are still lit. */
export function runesLeft(lit: number): number {
    const { phase, clock } = sealing;
    if (phase === 'still') return 0;
    if (phase !== 'breaking' || clock < RUNES_OUT) return lit;
    return math.max(0, lit - 1 - math.flr((clock - RUNES_OUT) / NEXT_RUNE));
}

function makeCracks(): void {
    cracks = [];
    for (let i = 0; i < CRACK_COUNT; i++) {
        const at = ((i + math.rndRange(-0.25, 0.25)) / CRACK_COUNT) * 2 * Math.PI;
        crack(0, 0, at, 0, 1);
    }
}

/** Let a crack run from a place on the seal, `far` on its way to the rim, and perhaps fork. */
function crack(fromX: number, fromY: number, way: number, far: number, forks: number): void {
    let x = fromX;
    let y = fromY;
    const { x: midX, y: midY } = sealing;
    for (;;) {
        const at = way + math.rndRange(-BENDS, BENDS);
        const nextX = x + Math.cos(at) * PIECE;
        const nextY = y + Math.sin(at) * PIECE;
        const next = Math.sqrt(nextX * nextX + nextY * nextY) / SEAL;
        // As the seal is seen at a slant, so are its cracks
        const piece = { x0: midX + x, y0: midY + y * HOLE_HIGH, x1: 0, y1: 0, far: next };
        piece.x1 = midX + nextX;
        piece.y1 = midY + nextY * HOLE_HIGH;
        if (next > 1 || next < far - 0.1) return;
        cracks.push(piece);
        x = nextX;
        y = nextY;
        if (forks > 0 && next > 0.35 && math.rnd() < 0.3) {
            crack(x, y, way + (math.rnd() < 0.5 ? 0.7 : -0.7), next, forks - 1);
        }
    }
}

/** Draw what happens to the seal, once the camera is there. Call it after `drawPortal`. */
export function drawSealing(): void {
    const { phase, clock } = sealing;
    if (phase === 'shutting') drawShutting(clock);
    if (phase === 'breaking') drawBreaking(clock);
    if (phase === 'still') drawCracks(BREAKS / CRACKS);
}

/** Whether the portal is as it was in the fight. */
export function portalStands(): boolean {
    return sealing.phase === 'none' || sealing.phase === 'dying' || sealing.phase === 'camera';
}

function drawShutting(clock: number): void {
    const { x, y } = sealing;
    const part = clock / SHUTS;
    drawSealIn(COL_BLACK, COL_RUNE);
    drawRunningLight(part, COL_RUNE_LIT, 'level');
    // It holds out for a moment, and is gone all the faster
    const less = math.max(0, (part - SHRINKS) / (1 - SHRINKS));
    const pulls = less > 0 ? Math.sin(clock * 40) * 1.5 : 0;
    drawHole(x, y, PORTAL * (1 - less * less) + pulls, clock * (1 + part * 2), COL_VIOLET);
}

function drawBreaking(clock: number): void {
    const { x, y } = sealing;
    const front = clock / CRACKS;
    drawCracks(front);

    // The lines are lit until the crack comes by, and then their light flies off
    sealLines().forEach((line, i) => {
        const age = clock - (1 - line.far) * CRACKS;
        if (age < 0) {
            gfx.pset(line.x, line.y, COL_RUNE_LIT);
        } else if (age < SPARKS && i % SPARK_OF === 0) {
            const px = line.x + Math.sin(age * 9 + i) * 2;
            const py = line.y - age * (16 + (i % 37));
            gfx.pset(px, py, age < 0.15 ? COL_CREAM : age < 0.5 ? COL_RUNE_LIT : COL_CYAN);
        }
    });

    if (clock < FLASHES) {
        const wide = SEAL * (0.35 + 0.65 * (clock / FLASHES));
        gfx.fillp(0xa5a5);
        fillEllipse(x, y, wide, wide * HOLE_HIGH, COL_RUNE_LIT);
        gfx.fillp(0);
        fillEllipse(x, y, wide * 0.6, wide * 0.6 * HOLE_HIGH, COL_CREAM);
    }
    drawLightRing(x, y, clock * LIGHT_SPEED);
}

/** Draw the cracks as far as they came: `front` is 1 at the rim. They are dark soon after that. */
function drawCracks(front: number): void {
    // A lit edge below makes them deep
    for (const { x0, y0, x1, y1, far } of cracks) {
        if (far <= front) gfx.line(x0, y0 + 2, x1, y1 + 2, COL_STONE_DARK);
    }
    for (const { x0, y0, x1, y1, far } of cracks) {
        if (far > front) continue;
        gfx.line(x0, y0, x1, y1, COL_BLACK);
        gfx.line(x0, y0 + 1, x1, y1 + 1, front - far < 0.35 && front < 1.6 ? COL_CYAN : COL_BLACK);
        if (far < 0.4) gfx.line(x0 + 1, y0, x1 + 1, y1, COL_BLACK);
    }
}
