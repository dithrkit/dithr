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
// p.fixedUpdateMs — time in _fixedUpdate (sum of all ticks)
// p.updateMs      — time in _update
// p.drawMs        — time in _draw
// p.cpu           — 0.0–1.0 total budget usage
// p.markers       — custom perfBegin/perfEnd sections
```

## Fixed vs Variable Update

The engine provides two update callbacks with different timing
characteristics:

| Callback           | Delta                   | When to use                           |
| ------------------ | ----------------------- | ------------------------------------- |
| `_fixedUpdate(dt)` | Constant (1 / `ups`)    | Physics, collision, deterministic sim |
| `_update(dt)`      | Variable (real elapsed) | Input handling, camera, animations    |

`_fixedUpdate` fires 0–N times per frame at a fixed rate set by
`timing.ups` in `cart.json` (default 60). Each frame runs the nearest
whole number of ticks, so with `ups` equal to `fps` it is one a frame on
any display. A frame runs at most 8 ticks to prevent a spiral of death
after long pauses.

```js
// cart.json: { "timing": { "fps": 60, "ups": 50 } }

export function _fixedUpdate(dt) {
    // dt is always 1/50 = 0.02 seconds
    vy += GRAVITY * dt;
    py += vy * dt;
    resolveCollisions();
}

export function _update(dt) {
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

| Scenario                                          | Approximate cost                                        |
| ------------------------------------------------- | ------------------------------------------------------- |
| 1×1 tile, no fill pattern, default palette state  | fastest: rows copied 16 or 8 pixels at once             |
| 1×1 tile, no fill pattern, `pal` or `palt` in use | one 8-wide unrolled loop per row, two lookups a pixel   |
| Several tiles, or a fill pattern active           | scalar per-pixel                                        |
| Rotated (`sprRot`) or affine                      | scalar per-pixel                                        |
| Large `sspr` region                               | proportional to pixel count                             |
| `tline`                                           | proportional to its pixels on the screen                |
| `tline` from a map (`texMap`)                     | about 2 times that                                      |
| `tline` with light from a light map               | about 3.5 times that                                    |
| `relight`                                         | proportional to the pixels in the clip, about 1 ns each |

The default palette state is the one a cart starts in and `gfx.pal()` and
`gfx.palt()` with no arguments return to: no colour remapped in the draw
palette, and colour 0 the only transparent one (or none at all, after
`gfx.palt(0, false)`). In it a sprite row needs no table lookup, and 1024
scattered 8×8 sprites take about half the time they take with a colour
remapped (18 against 35 µs in `tests/perf/perf_blit.c` on an Apple M-series
core). Flipping costs nothing extra in either state, and a sprite with
nothing transparent is a little faster still.

**Tips:**

- Draw single-tile sprites with no `gfx.fillp` pattern when you can. They
  take the fast path, and flipping them costs nothing extra. A sprite
  of several tiles (`w` or `h` above 1) draws pixel by pixel.
- Map a colour back (`gfx.pal(c, c)`) once the recoloured sprites are
  drawn, so that the rest of the frame is back on the straight row copy.
  `gfx.pal()` does it for every colour, and resets the screen palette too.
  The screen palette (`gfx.pal(c0, c1, 1)`) does not count: it is applied
  when the frame is shown.
- For hundreds of single-tile sprites, use `gfx.sprBatch` with a
  persistent `Int32Array` (5 ints per sprite). It costs one JS→C call per
  batch and remaps each tile through the palette once per call, so every
  sprite row is a masked copy of 16 or 8 pixels at once (flipped or not).
  Keep sprite positions in the batch array itself so `_draw` doesn't repack
  it.
  With a `gfx.fillp` pattern set, a batch draws each sprite as `gfx.spr`
  does, pixel by pixel.
- A sprite wholly outside the clip rectangle is rejected before any pixel
  is touched, so you don't need to cull single sprites. A partly visible
  one is clipped to its visible rows and columns. With thousands of
  sprites, skipping the call yourself still saves the JS-to-C crossing.

### Tilemap rendering — `map.draw`

The map renderer walks the cells it is given, skips empty ones and those
outside the clip rectangle, and blits the rest row by row. In the default
palette state (see `gfx.spr` above) a tile row is copied straight from the
sheet, 16 or 8 pixels at once. With a colour remapped or another colour made
transparent, a tile that comes up a second time in the call is remapped once
and copied from then on; a tile used once is drawn through the tables.

`tw` and `th` default to the whole map. Columns are narrowed to the ones
that can reach the clip rectangle, and a row of cells above or below it is
skipped at once, so a map far larger than the screen costs one test per
row, not per cell. Passing the size of the screen in cells, with `sx, sy`
at the first visible cell and `dx, dy` at that cell's place in pixels, saves
those row tests on a very tall map.

| Factor                | Impact                                                                     |
| --------------------- | -------------------------------------------------------------------------- |
| Cells on screen       | Linear cost                                                                |
| Layer count           | Each layer is a full pass                                                  |
| `pal` / `palt` in use | Up to twice the default (a 320×180 screen of 16×16 tiles: 6 against 12 µs) |
| Fill pattern active   | Falls back to scalar per-pixel                                             |

**Tips:**

- Limit the number of visible map layers. Combine decorative layers
  where possible.
- Avoid `gfx.fillp` unless needed — it turns off every row copy above.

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

- `gfx.spr` (single tile) and `map.draw` in the default palette state —
  16 pixels of a row at once: compared with 0, and the rest stored
- `gfx.sprBatch`, and `map.draw` with `pal` or `palt` in use — 16-pixel
  masked copies of tiles remapped beforehand

Rows narrower than 16 pixels (an 8×8 tile) go 8 at a time through plain
64-bit arithmetic, which the scalar build uses for every width. The palette
flip is not SIMD: no backend has a 256-entry table lookup, so it reads the
framebuffer 8 pixels at a time and looks each one up.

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

- The WASM build uses `-Oz -flto` for minimal binary size, except for QuickJS,
  which is built at `-O2`, and the renderer (`src/graphics.c`), at `-O3`.
- Initial memory is 64 MB with `ALLOW_MEMORY_GROWTH`, capped at **512 MB**
  via `-sMAXIMUM_MEMORY` to prevent runaway allocations from crashing the
  browser tab.
- The largest PNG sprite sheet the engine takes, 1024×1024, needs 8 MiB while
  it is read, and 14 MiB when it is interlaced: SDL's decoder reads each pass
  into a picture of its own before it copies it in. `test_cart_import` fails if
  either passes 16 MiB. The limit was 4096×4096 up to 0.14, which took 224 MiB.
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

| Hotspot                          | Source                                                        |
| -------------------------------- | ------------------------------------------------------------- |
| Sprite blit, default state       | `src/graphics.c` `prv_blit_key0` — 16 / 8 pixels at once      |
| Sprite blit, `pal` / `palt` used | `src/graphics.c` `prv_blit_span` — 8-wide unrolled            |
| Palette flip (`dtr_gfx_flip_to`) | `src/graphics.c` `prv_flip_plain` — 8 lookups per 64-bit load |
| Tilemap iteration                | `src/graphics.c` `dtr_gfx_map_draw`                           |

`prv_blit_kind` picks the sprite path from two counts the graphics state
keeps (`pal_remapped`, `transp_count`). Code that writes `draw_pal` or
`transparent` directly, and not through `dtr_gfx_pal` / `dtr_gfx_palt`, must
call `dtr_gfx_pal_sync` afterwards.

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
