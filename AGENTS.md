# AGENTS.md

Guidance for AI coding agents working in this repository. Read this first, then
the linked docs for depth.

## What this is

**dithr** is a fantasy console: a C11 engine (SDL3 + QuickJS-NG) that runs
"carts" — a `cart.json` plus TypeScript game code (bundled to JavaScript) and assets,
either as a project folder or packed into one `.dithr` cart file (a zip).
Rendering is fully **software** into an 8-bit indexed framebuffer (default
320×180, up to 256 colours from the cart's `palette.hex`). It targets Windows (MSVC), Linux (GCC/Clang),
macOS (Clang), and the web (Emscripten/WASM). It ships to npm as `@dithrkit/*`
packages (SDK/CLI, per-platform runtime binaries, wasm, `create`).

**Direction:** dithr was refocused on a narrower goal in 0.10.0. Read
`docs/roadmap.md` before planning work, and do not add to or extend anything it
lists as removed, not planned or deferred.

## Repository map

| Path                  | Contents                                                            |
| --------------------- | ------------------------------------------------------------------- |
| `src/`                | Engine C sources (`dithr_core` library + `main.c`)                  |
| `src/api/*_api.c`     | JS namespace bindings (`gfx`, `map`, `sfx`, `col`, `ui`, …)         |
| `src/simd.h`          | Portable SIMD layer: SSE2 / NEON / wasm-simd128 / scalar fallback   |
| `src/fonts/*.bdf`     | Built-in fonts; `node tools/build-font.js` writes `src/font.h`      |
| `tests/test_*.c`      | C unit tests (CTest), harness in `tests/test_harness.h`             |
| `tests/perf/`         | Opt-in micro-benchmarks (`-DDTR_BUILD_PERF=ON`, CTest label `perf`) |
| `tests/fuzz/`         | libFuzzer harnesses (`fuzz` preset, Clang only)                     |
| `tests/js/`           | Editor-cart JS logic tests, driven by `test_editor_js.c`            |
| `tests/editor_ui/`    | Bundle entry for `test_editor_ui.c`, which drives the real editor   |
| `tests/wasm-browser/` | Playwright smoke tests for the WASM build                           |
| `examples/<name>/`    | Example carts (TS in `src/`, bundled to `dist/main.js`)             |
| `packages/editor/`    | The editor (TS), bundled into the SDK; `dithr-dev --editor` runs it |
| `packages/sdk/`       | `dithrkit` CLI, templates, `types/dithr.d.ts`, node tests           |
| `packages/sdk/uikit/` | The control kit: the editor's, and games' as `@dithrkit/sdk/uikit`  |
| `packages/*`          | npm wrapper packages for runtimes / wasm / `create`                 |
| `tools/`              | Node scripts: cart staging, WASM dev server, Pages index, etc.      |
| `docs/`               | Architecture, API reference, building, testing, style guides        |
| `build/<preset>/`     | Build output (git-ignored). Don't edit or commit anything here.     |

Key docs: `docs/architecture.md` (subsystems, frame lifecycle, memory),
`docs/api-reference.md` (JS API), `docs/cart-format.md`, `docs/building.md`,
`docs/testing.md`, `docs/performance-guide.md`, `docs/code-style.md`,
`docs/ts-code-style.md`.

## Architecture essentials

- **Entry point** uses `SDL_MAIN_USE_CALLBACKS` (`src/main.c`): `SDL_AppInit` /
  `Event` / `Iterate` / `Quit` → `dtr_host_create/event/iterate/destroy`. The
  host (`host.c`) owns the window, renderer and presentation; the console runs
  the cart into its framebuffer and never touches the window.
  Never add `SDL_Init`, `SDL_Quit`, a `main()` loop, or `SDL_Delay` frame caps:
  the host paces frames by each program's target FPS (`dtr_host_iterate`).
- `dtr_console_t` (`console.h`) owns every subsystem of one cart: runtime,
  graphics, audio, synth, input, events, cart. API bindings reach it via
  `JS_GetContextOpaque(ctx)`.
- Frame: flush event bus → input snapshot → fixed-step `_fixedUpdate(dt)`
  0..N times → `_update(dt)` → `_draw()` → palette flip to ARGB texture →
  present.
- **Graphics is SDL-free.** `graphics.c` includes `console_defs.h`, not
  `console.h`, so it can be built/tested without SDL. Keep it that way.
- **Memory**: always use `DTR_MALLOC` / `DTR_CALLOC` / `DTR_REALLOC` /
  `DTR_FREE`. `console_defs.h` maps them to libc; `console.h` remaps to SDL.
- Hot paths (see `docs/performance-guide.md`): sprite blit / `sprBatch`, palette
  flip, tilemap. SIMD code must keep all four backends in
  `simd.h` (SSE2, NEON, wasm-simd128, scalar) working and equivalent.
- Hot reload exists only with `DEV_BUILD`: the `debug` / `release-dev`
  presets, and `dithr-dev`, the dev runtime that non-dev builds produce beside
  the `dithr` player (`DTR_BUILD_DEV_RUNTIME`). `dithrkit dev` uses `dithr-dev`.
  Carts have no build command: `dithrkit` builds the TypeScript.

## Build & run

Requires CMake ≥ 3.22.1 and a C11 compiler. Dependencies (SDL3,
QuickJS-NG) are fetched by CMake into `build/<preset>/_deps`.

```bash
cmake --preset debug                 # also: release, release-dev, asan, coverage, wasm, fuzz…
cmake --build build/debug
ctest --test-dir build/debug --output-on-failure
ctest --test-dir build/debug -R test_graphics   # single suite
```

- Single-config generators put the binary at `build/<preset>/dithr`;
  multi-config (MSVC) at `build/<preset>/<Config>/dithr`. Check which exists.
- Run a cart: `build/debug/dithr examples/hello_world/cart.json`, or a `.dithr`
  cart file. The player doesn't take a folder.
- Example carts are TypeScript; bundle before running a release build:
  `cd examples/<name> && npm ci && npm run build`.
- Running a cart opens a window; you usually can't see it. To check that a cart
  boots without errors, run it with `--headless --frames N`. Otherwise prefer
  tests, perf benchmarks, or ask the user to run it and report results.
- WASM: `cmake --preset wasm -DDTR_WASM_CART_DIR=examples/hello_world`,
  `cmake --build build/wasm`, `node tools/serve-wasm.js` (needs Emscripten).
  With `-DDTR_WASM_CART_DIR=` (empty) it builds the cart-free player that web
  exports and the Pages selector use; it opens a cart file at run time.
- Perf comparison: `release` preset (optionally `-DDTR_NATIVE_ARCH=ON`) plus
  `examples/spritemark`, or `-DDTR_BUILD_PERF=ON` and `ctest -L perf`.
- Compile-time console defaults (`DTR_FB_WIDTH`, `DTR_MAX_SPRITES`, …) are
  CMake cache variables in the root `CMakeLists.txt`.

## C code rules (CI enforces these — violations fail the build)

1. **clang-format 22** with the repo `.clang-format`. After editing any `.c`/`.h`
   in `src/` or `tests/`, run `clang-format -i <files>`. CI uses `--Werror`.
2. **clang-tidy** with `WarningsAsErrors: "*"` on `src/**/*.c` (except
   `main.c`). Common traps:
    - Implicit narrowing / signed↔unsigned conversions — cast explicitly.
    - Identifiers shorter than 3 chars (except `a b i j k x y z`).
    - Ignored return values flagged by `cert-*` / `bugprone-*`.
3. Warnings: `-Wall -Wextra -Wpedantic -Wshadow -Wformat=2` / MSVC `/W4`. Code
   must compile cleanly on MSVC, GCC and Clang — no GNU-only extensions
   without guards, no VLAs.
4. Style (`docs/code-style.md`):
    - C11, `stdint.h` fixed-width types, `stdbool.h` for booleans.
    - 4-space indent, 100-column limit; braces on the same line except function bodies (next line).
    - Public functions `dtr_<module>_<verb>`; file-static helpers `prv_`.
      Never use leading `_` / `__` names.
    - One declaration per line; declare locals at the top of the block.
    - `//` for single-line comments; multi-line `/* */` with `*` on each line;
      `/** ... */` only for Doxygen docs on headers, including macros.
    - Prefer SDL equivalents of libc functions where SDL is available
      (`SDL_memcpy`, `SDL_strlcpy`, …), except in SDL-free modules.
    - No initialisers on file-scope globals; set them in an init function.

## Tests & coverage

- Every behaviour change in `src/` needs a test in `tests/`. CI enforces an
  **85 % line-coverage** minimum (`coverage` preset, lcov).
- New suite: `tests/test_<module>.c` using `DTR_ASSERT*` from `test_harness.h`,
  registered in `tests/CMakeLists.txt` with
  `dtr_add_test(test_x test_x.c [LINK_LIB dithr_core_test])`. Link
  `dithr_core_test` when you need internal engine symbols.
- On Linux/macOS run the `asan` preset for memory-sensitive changes
  (graphics, cart import, runtime). LSan suppressions: `tests/lsan_suppressions.txt`.
- Parsers / importers have fuzz targets in `tests/fuzz/`; extend them
  when you add new input-handling surface. CI builds them and runs each for
  60 seconds on pull requests that change `src/` or `tests/fuzz/`.
- JS-side tests:
    - `test_editor_ui` drives the editor on a project with scripted keys and
      mouse. It is built only after `npm ci --ignore-scripts --prefix packages/editor`
      (see `docs/testing.md`). Extend it when you change editor input handling.
    - `npm test --prefix packages/sdk` (needs `npm install --prefix packages/sdk`).
    - `node --test tools/*.test.js` for tooling scripts.
    - `packages/sdk/test/api-parity.test.js` checks that every
      `JS_CFUNC_DEF("name")` in `src/api/<ns>_api.c` appears in
      `packages/sdk/types/dithr.d.ts` and `docs/api-reference.md`.

## Changing the JS API

When adding or changing a function in a namespace (or a new namespace):

1. Implement in `src/api/<ns>_api.c` (`static JSValue` wrappers, a
   `JSCFunctionListEntry` table, `dtr_<ns>_api_register`). New namespaces also
   need a declaration in `src/api/api_common.h`, a call in `api_register.c`,
   the source in the core source list, and an entry in `api-parity.test.js`.
2. Add C tests (`tests/test_api_bridge*.c` or a module test).
3. Update `packages/sdk/types/dithr.d.ts`, with a description over each function,
   then run `node packages/sdk/scripts/build-api-list.js`, which writes what the
   editor completes and its API HELP shows (`api_list.ts` and `api_text.ts` in
   `packages/editor/src/`). SDK tests check all of it.
4. Update `docs/api-reference.md`.
5. Add a `CHANGELOG.md` entry under `## Unreleased`; mark breaking changes with
   `**Breaking:**`.

## Example carts & TypeScript

- Each example has its own `package.json`, ESLint + Prettier + `tsconfig.json`.
  After editing an example, in that directory run:
  `npm ci --ignore-scripts && npm run lint && npm run typecheck`.
- Follow `docs/ts-code-style.md`. Engine globals are typed by
  `packages/sdk/types/dithr.d.ts`.
- New examples must also be listed in `examples/CMakeLists.txt` (install list),
  the Pages export loop in `.github/workflows/pages.yml`, and the README table. They need
  a 16:9 cover for the list on that site, named as `label` in `cart.json`.
- `examples/lamplighter` is the flagship. Its `sprites.hex`, `flags.hex`,
  `map.json`, `sfx.json` and `music.json` are the editor's own files, and
  `test_editor_ui` checks that the editor saves them back unchanged: change
  them through the editor (or in its exact format), never by reformatting.
- SDK templates in `packages/sdk/templates/` mirror the public API — keep them
  compiling when the API changes. After a change to `templates/shell.html`, run
  `node packages/sdk/scripts/build-shell-text.js`: the editor holds a copy of the
  page (`packages/editor/src/shell_text.ts`), and an SDK test checks it.

## Licenses of the examples

Code is MIT everywhere. The art, maps and sound listed in `examples/LICENSE.md` are
CC BY-NC 4.0; all others, and everything in
`packages/sdk/templates/`, are MIT.

- When a listed game gets a new art, map or sound file, or its cover, add the file to its row
  and to its `assets/LICENSE.txt`.
- When Cinderdeep, Gravebell or Lamplighter gets redrawn art, add its row (only the files that
  are new, and the version they ship in) and an `assets/LICENSE.txt` like Ritekeeper's, in the
  same PR. An export leaves out a license file beside `cart.json`, but ships what is in `assets/`.
- `hello_world`, `touch_demo`, `synth_demo` and `spritemark` stay MIT.
- Never copy a listed file into a template, a test fixture or another example.
  Lamplighter's `palette.hex` is also the template's, so it stays MIT.

## Licenses in exports

Every copy of the player carries `packages/sdk/templates/NOTICES.txt`: the licenses
of dithr, QuickJS-NG, SDL and, in the web player, Emscripten and musl. Export puts it
in each export, and the workflows copy it into the release archives and the npm
packages that hold the player (`ci.yml` checks the packages). When
you change the `GIT_TAG` of SDL or QuickJS-NG in `CMakeLists.txt`, read that version's
license again and update the file and its version headings (an SDK test compares the
headings with the tags). A new library that ends up in the player needs a section.

## Git, commits, PRs

- Work on a branch (`feat/…`, `fix/…`, `perf/…`, `ci/…`); PRs target `main`.
- Commit subjects: short imperative sentence ("Speed up sprBatch with NEON and
  fix its bounds check"); `ci:` / `chore:` prefixes are used for infra.
- Keep PRs focused; fill in `.github/pull_request_template.md`.
- Update `CHANGELOG.md` (`## Unreleased` → Added / Changed / Fixed /
  Performance) for user-visible changes, with measured numbers for perf work.
- Don't touch release/version fields across `packages/*/package.json` unless
  asked; releases follow the RC process in `CONTRIBUTING.md`.

## Subagents

If you use the `explore-haiku`, `implementer`, `architect` and `reviewer`
subagents (the routing rules live in your user-level instructions), this
project adds:

- Run `reviewer` on the diff before finishing a change to `src/simd.h`, a hot
  path (sprite blit / `sprBatch`, palette flip, tilemap) or the JS API.
- Reviewers here should also check that all four `simd.h` backends still
  agree, that allocations use `DTR_MALLOC` and friends, that `graphics.c`
  stays SDL-free, and the clang-tidy traps listed above.
- Typical acceptance commands for an `implementer` brief:
  `cmake --build build/debug && ctest --test-dir build/debug -R test_<module> --output-on-failure`,
  and for an example cart `npm run lint && npm run typecheck` in its directory.

## Pre-finish checklist

- [ ] `clang-format -i` on changed C files
- [ ] `npx prettier --check .` passes (JS/TS/JSON/Markdown/YAML; CI enforces it)
- [ ] Builds with no warnings (`cmake --build build/debug`)
- [ ] `ctest --test-dir build/debug --output-on-failure` passes
- [ ] Tests added/updated for new behaviour
- [ ] API changes reflected in `dithr.d.ts`, `api-reference.md`, CHANGELOG
- [ ] Changed examples pass `npm run lint` and `npm run typecheck`
- [ ] Perf-sensitive change: before/after numbers from spritemark or `tests/perf`
- [ ] SIMD change: scalar fallback and every backend still compile and agree
