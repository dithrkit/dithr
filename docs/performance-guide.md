# Performance Guide

This guide covers frame budgets, rendering costs, and optimization
strategies for dithr carts.

## Frame Budget

At the default 60 FPS target the engine has **16.67 ms** per frame split
across four phases:

| Phase        | What runs                                         |
| ------------ | ------------------------------------------------- |
| Fixed Update | `_fixedUpdate(dt)` — physics, deterministic logic |
| Update       | `_update(dt)` — game logic, AI                    |
| Draw         | `_draw()` — all rendering calls                   |
| Flip         | Palette lookup + texture upload                   |

Use `sys.perf()` to inspect per-frame timings:

```js
const p = sys.perf();
// p.fixed_update_ms — time in _fixedUpdate (sum of all ticks)
// p.update_ms       — time in _update
// p.draw_ms         — time in _draw
// p.cpu             — 0.0–1.0 total budget usage
// p.markers         — custom perfBegin/perfEnd sections
```

## Fixed vs Variable Update

The engine provides two update callbacks with different timing
characteristics:

| Callback           | Delta                   | When to use                           |
| ------------------ | ----------------------- | ------------------------------------- |
| `_fixedUpdate(dt)` | Constant (1 / `ups`)    | Physics, collision, deterministic sim |
| `_update(dt)`      | Variable (real elapsed) | Input handling, camera, animations    |

`_fixedUpdate` fires 0–N times per frame at a fixed rate set by
`timing.ups` in `cart.json` (default 60). The accumulator is capped at
8 ticks to prevent a spiral of death after long pauses.

```js
// cart.json: { "timing": { "fps": 60, "ups": 50 } }

function _fixedUpdate(dt) {
    // dt is always 1/50 = 0.02 seconds
    vy += GRAVITY * dt;
    py += vy * dt;
    resolveCollisions();
}

function _update(dt) {
    // dt varies with actual frame time
    if (input.btnp("jump")) vy = JUMP_FORCE;
    cam.set(px, py);
}
```

## Custom Profiling

Mark hot sections with `sys.perfBegin` / `sys.perfEnd` (up to 16
markers per frame):

```js
sys.perfBegin("physics");
stepPhysics();
sys.perfEnd("physics");

sys.perfBegin("ai");
tickEnemies();
sys.perfEnd("ai");
```

Results appear in `sys.perf().markers` as `{ physics: 0.42, ai: 0.15 }`.

## Rendering Costs

### Sprite drawing — `gfx.spr`

| Scenario                                  | Approximate cost                          |
| ----------------------------------------- | ----------------------------------------- |
| 1×1 tile, no fill pattern, flipped or not | fastest: one 8-wide unrolled loop per row |
| Several tiles, or a fill pattern active   | scalar per-pixel                          |
| Rotated (`sprRot`) or affine              | scalar per-pixel                          |
| Large `sspr` region                       | proportional to pixel count               |

**Tips:**

- Draw single-tile sprites with no `gfx.fillp` pattern when you can. They
  take the fast path, and flipping them costs nothing extra. A sprite
  of several tiles (`w` or `h` above 1) draws pixel by pixel.
- For hundreds of single-tile sprites, use `gfx.sprBatch` with a
  persistent `Int32Array` (5 ints per sprite). It costs one JS→C call per
  batch and remaps each tile through the palette once per call, so every
  sprite row is a 16-pixel SIMD masked copy (flipped or not). Keep sprite
  positions in the batch array itself so `_draw` doesn't repack it.
  With a `gfx.fillp` pattern set, a batch draws each sprite as `gfx.spr`
  does, pixel by pixel.
- A sprite wholly outside the clip rectangle is rejected before any pixel
  is touched, so you don't need to cull single sprites. A partly visible
  one is clipped to its visible rows and columns. With thousands of
  sprites, skipping the call yourself still saves the JS-to-C crossing.

### Tilemap rendering — `map.draw`

The map renderer walks the cells it is given, skips empty ones and those
outside the clip rectangle, and blits the rest row by row. Tiles drawn
without a `gfx.fillp` pattern use the same fast row loop as sprites.

`tw` and `th` default to the whole map, so every cell is visited each
call, visible or not. Pass the size of the screen in cells, and offset
`sx, sy` to the first visible cell, so the walk is as long as the screen.

| Factor              | Impact                                   |
| ------------------- | ---------------------------------------- |
| Cells visited       | Linear cost; bound it with `tw` and `th` |
| Layer count         | Each layer is a full pass                |
| Fill pattern active | Falls back to scalar per-pixel           |

**Tips:**

- Limit the number of visible map layers. Combine decorative layers
  where possible.
- Avoid `gfx.fillp` unless needed — it disables the SIMD tile path.

### Primitives

| Primitive           | Notes                        |
| ------------------- | ---------------------------- |
| `rectfill` / `cls`  | `memset`-based, very fast    |
| `line`              | Bresenham, scalar            |
| `circ` / `circfill` | Midpoint algorithm, scalar   |
| `print`             | 1 px per glyph pixel, scalar |

## SIMD

The engine auto-selects the best SIMD backend at compile time:

| Platform     | Backend      |
| ------------ | ------------ |
| x86/x64      | SSE2         |
| ARM/Apple Si | NEON         |
| WASM         | wasm-simd128 |
| Fallback     | Scalar (C)   |

SIMD accelerates:

- `gfx.spr` (non-flipped) — 4-wide palette index processing
- `map.draw` (non-patterned tiles) — same 4-wide path
- Palette flip (`dtr_gfx_flip_to`) — gather-style LUT lookup
- `gfx.sprBatch` — 16-pixel masked copies of pre-remapped tiles

No cart-side code changes are needed to benefit from SIMD.

## Build Optimizations

### LTO (Link-Time Optimization)

Enabled by default in the `release` preset. Allows the compiler to
inline across translation units.

```bash
cmake --preset release
cmake --build build/release
```

### Native architecture tuning

For local benchmarking on a known target machine, opt in to
`-march=native` so the compiler can use the full host instruction set
(AVX2, AVX-512, etc.). Off by default — release artifacts ship with a
portable baseline.

```bash
cmake --preset release -DDTR_NATIVE_ARCH=ON
cmake --build build/release
```

This option is a no-op on MSVC and Emscripten.

## Testing the Scalar Fallbacks

SIMD code in `src/simd.h` has a scalar fallback for every backend. x86-64 and
AArch64 always have SSE2 / NEON, so a normal build never runs the fallbacks.
Configure with `-DDTR_ENABLE_SIMD=OFF` to build them instead (CI does this in
its "GCC Scalar" job):

```bash
cmake --preset debug -B build/scalar -DDTR_ENABLE_SIMD=OFF
cmake --build build/scalar
ctest --test-dir build/scalar --output-on-failure
```

## WASM-Specific Notes

- The WASM build uses `-Oz -flto` for minimal binary size.
- Initial memory is 64 MB with `ALLOW_MEMORY_GROWTH`, capped at **512 MB**
  via `-sMAXIMUM_MEMORY` to prevent runaway allocations from crashing the
  browser tab.
- SIMD is available via `-msimd128` when `DTR_ENABLE_SIMD=ON` (default).
- Minimize the number of JS→C API calls per frame — each crossing has
  overhead in Emscripten.
- Frames are paced with `requestAnimationFrame`, so the FPS readout caps
  at the display refresh rate. Native builds are paced too: to the cart's
  `timing.fps` (15 to 60), or to what the cart passes to `sys.setTargetFps`
  (up to 240).

## Engine Hotspots (for contributors)

If you are profiling the engine itself rather than a cart, the
dominant per-frame costs are usually:

| Hotspot                          | Source                              |
| -------------------------------- | ----------------------------------- |
| Sprite blit (`prv_blit_span`)    | `src/graphics.c` — 8-wide unrolled  |
| Palette flip (`dtr_gfx_flip_to`) | `src/graphics.c` — SIMD LUT gather  |
| Tilemap iteration                | `src/graphics.c` `dtr_gfx_map_draw` |

For a whole-frame comparison, the `spritemark` example draws more sprites
each time you press SPACE (or click), 200 per press, and shows the sprite
count and an FPS readout in the top-left corner. Frames are paced to
`timing.fps`, 60 at most (unless the cart calls `sys.setTargetFps`), so the FPS number stays at 60 until the machine
can no longer keep up and is no use as a benchmark by itself. Compare the
sprite count at which the readout first drops below 60 instead, or time
`_draw` with `sys.perfBegin` and `sys.perfEnd` at a fixed count:

```bash
cmake --preset release -DDTR_NATIVE_ARCH=ON
cmake --build build/release
build/release/dithr examples/spritemark/cart.json   # build/release/Release/dithr with MSVC
```

For repeatable per-primitive numbers, use the micro-benchmarks below.

### Micro-benchmarks (`tests/perf/`)

For tracking individual primitives across builds, an opt-in benchmark
suite lives in `tests/perf/`. It is excluded from the default build
and CTest run; enable it explicitly:

```bash
cmake --preset release -DDTR_BUILD_PERF=ON
cmake --build build/release --config Release
ctest --test-dir build/release -L perf -C Release --output-on-failure
```

Each benchmark prints `name iters=N ns/iter=X.X` lines so results can
be diffed across commits. Add new files to `tests/perf/CMakeLists.txt`
via `dtr_add_perf_test(name source.c)` — they are auto-tagged with the
`perf` CTest label and stay out of the coverage gate.

## General Tips

1. **Measure first.** Use `sys.perf()` and `sys.perfBegin/End` before
   optimising blindly.
2. **Reduce draw calls.** Fewer `gfx.spr` / `gfx.print` calls matter
   more than pixel count.
3. **Limit active map layers.** Each visible layer is a full tile pass.
4. **Avoid per-pixel JS loops.** Operations like flood fill or
   per-pixel colour manipulation should use `gfx.poke` / `gfx.peek`
   sparingly — the C-side rendering is orders of magnitude faster.
5. **Pool objects.** Reuse JS objects and arrays to reduce GC pressure
   in QuickJS.
6. **Cap target FPS.** If your game looks fine at 30 FPS, call
   `sys.setTargetFps(30)` to halve CPU usage.
