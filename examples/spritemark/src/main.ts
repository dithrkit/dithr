// Spritemark — Bunnymark-style sprite benchmark
//
// Click or press SPACE to spawn more sprites. Each sprite is a 1-bit
// platformer character that bounces around the screen.
// The counter and FPS are shown in the top-left corner.
//
// Spritesheet: 16x16 tiles. Uses tiles from Kenney's 1-Bit Platformer Pack.
//   Tile 0 = character idle
//   Tile 1 = character walk frame 1
//   Tile 2 = character walk frame 2

// --- Config ----------------------------------------------------------

const SPAWN_COUNT = 1000; // sprites added per click/press
const SPEED = 60; // pixels per second (scaled by dt)
const SCREEN_W = 320;
const SCREEN_H = 180;
const TILE_SIZE = 16;
const NUM_FRAMES = 3; // sprite tiles 0..2 in the first sheet row

// Palette index used by the sprite foreground.  White (0xFFFFFF) from the
// 1-bit PNG quantises to index 30 (0xFEFEFEFF) in the default palette.
const REMAP_FROM = 30;
const NUM_COLORS = 15; // tint colours 1..15

// Positions and velocities are 24.8 fixed-point integers. Integer maths
// stays on the interpreter's fast path; floats fall back to slower paths.
const FP_SHIFT = 8;
const FP_ONE = 1 << FP_SHIFT;
const RIGHT = (SCREEN_W - TILE_SIZE) << FP_SHIFT;
const BOTTOM = (SCREEN_H - TILE_SIZE) << FP_SHIFT;

// --- State -----------------------------------------------------------
//
// Sprites are grouped by tint colour so each group is drawn with one
// gfx.pal() + one gfx.sprBatch() call. Each group owns two Int32Arrays:
//
//   batch: [tile, x, y, flipX, flipY] per sprite. Physics writes the
//          integer screen position straight into it, so _draw just
//          hands it to gfx.sprBatch() without any per-sprite JS work.
//   state: [x, y, vx, vy] per sprite in fixed-point.

const BATCH_STRIDE = 5;
const STATE_STRIDE = 4;
const INITIAL_CAPACITY = 256;

const batches: Int32Array[] = [];
const states: Int32Array[] = [];
const counts: number[] = [];
let total = 0;

for (let c = 0; c < NUM_COLORS; ++c) {
    batches.push(new Int32Array(INITIAL_CAPACITY * BATCH_STRIDE));
    states.push(new Int32Array(INITIAL_CAPACITY * STATE_STRIDE));
    counts.push(0);
}

// --- Helpers ---------------------------------------------------------

function grow(src: Int32Array): Int32Array {
    const dst = new Int32Array(src.length * 2);
    dst.set(src);
    return dst;
}

function spawn(count: number) {
    for (let i = 0; i < count; ++i) {
        const c = math.rndInt(NUM_COLORS);
        const n = counts[c];
        if ((n + 1) * STATE_STRIDE > states[c].length) {
            batches[c] = grow(batches[c]);
            states[c] = grow(states[c]);
        }

        // Spawn in a random corner, moving away from it towards the centre
        const right = math.rndInt(2) === 1;
        const bottom = math.rndInt(2) === 1;
        const x = right ? RIGHT : 0;
        const y = bottom ? BOTTOM : 0;

        const s = n * STATE_STRIDE;
        const st = states[c];
        st[s] = x;
        st[s + 1] = y;
        st[s + 2] = Math.round((right ? -1 : 1) * math.rndRange(0.3, 1) * FP_ONE);
        st[s + 3] = Math.round((bottom ? -1 : 1) * math.rndRange(0.3, 1) * FP_ONE);

        const b = n * BATCH_STRIDE;
        const bt = batches[c];
        bt[b] = math.rndInt(NUM_FRAMES);
        bt[b + 1] = x >> FP_SHIFT;
        bt[b + 2] = y >> FP_SHIFT;
        bt[b + 3] = math.rnd() > 0.5 ? 1 : 0;
        bt[b + 4] = 0; // no flipY

        counts[c] = n + 1;
    }
    total += count;
}

// --- Callbacks -------------------------------------------------------

export function _init(): void {
    gfx.cls(0);
    spawn(SPAWN_COUNT);
}

export function _fixedUpdate(dt: number): void {
    // Pixels moved this tick per unit of velocity, in fixed-point
    const step = Math.round(dt * SPEED * FP_ONE);

    for (let c = 0; c < NUM_COLORS; ++c) {
        const st = states[c];
        const bt = batches[c];
        const n = counts[c];

        for (let j = 0, s = 0, b = 0; j < n; ++j, s += STATE_STRIDE, b += BATCH_STRIDE) {
            let x = st[s] + ((st[s + 2] * step) >> FP_SHIFT);
            let y = st[s + 1] + ((st[s + 3] * step) >> FP_SHIFT);

            // Bounce off edges
            if (x < 0) {
                x = 0;
                st[s + 2] = -st[s + 2];
                bt[b + 3] ^= 1;
            } else if (x > RIGHT) {
                x = RIGHT;
                st[s + 2] = -st[s + 2];
                bt[b + 3] ^= 1;
            }

            if (y > BOTTOM) {
                y = BOTTOM;
                st[s + 3] = -st[s + 3];
                bt[b] = bt[b] === NUM_FRAMES - 1 ? 0 : bt[b] + 1;
            } else if (y < 0) {
                y = 0;
                st[s + 3] = -st[s + 3];
            }

            st[s] = x;
            st[s + 1] = y;
            bt[b + 1] = x >> FP_SHIFT;
            bt[b + 2] = y >> FP_SHIFT;
        }
    }
}

export function _update(_dt: number): void {
    // Spawn more on click or space
    if (mouse.btnp() || key.btnp(key.SPACE)) {
        spawn(SPAWN_COUNT);
    }
}

export function _draw(): void {
    gfx.cls(1);

    // One gfx.pal() + one gfx.sprBatch() per colour group (~30 bridge
    // calls per frame regardless of sprite count).
    for (let c = 0; c < NUM_COLORS; ++c) {
        if (counts[c] === 0) continue;
        gfx.pal(REMAP_FROM, c + 1);
        gfx.sprBatch(batches[c], counts[c]);
    }
    gfx.pal(); // reset palette

    // HUD background
    gfx.rectfill(0, 0, 120, 18, 0);

    // Sprite count
    gfx.print(`sprites: ${total}`, 2, 2, 7);

    // FPS widget
    sys.drawFps();
}
