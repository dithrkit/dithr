# AGENTS.md

Rules for AI coding agents working in this repository. Most tasks need only this
file; the table under "Read before you change" says when to open another.

**dithr** is a pixel-art game engine in the style of a fantasy console: a C11 engine
(SDL3 + QuickJS-NG) that runs "carts" (`cart.json`, TypeScript bundled to JavaScript,
and assets) from a project folder or one `.dithr` zip. It renders in software into an
8-bit indexed framebuffer, targets Windows (MSVC), Linux (GCC/Clang), macOS and the web
(Emscripten), and ships to npm as `@dithrkit/*`.

Do not add to or extend anything `docs/roadmap.md` lists as removed, not planned or
deferred. Read it before planning work.

## Read before you change

| Task                                                             | Read first                                          |
| ---------------------------------------------------------------- | --------------------------------------------------- |
| An example cart, its art or sound, or an SDK template            | `docs/agents/examples.md`                           |
| `GIT_TAG` of SDL or QuickJS-NG, or a new library in the player   | `docs/agents/notices.md`                            |
| A function or namespace of the JS API                            | "Changing the JS API" below, then `CONTRIBUTING.md` |
| Engine subsystems, frame lifecycle, memory                       | `docs/architecture.md`                              |
| A hot path or SIMD                                               | `docs/performance-guide.md`                         |
| Tests: editor UI, SDK, browser, fuzzing, coverage                | `docs/testing.md`                                   |
| WASM, sanitizer, fuzz or universal builds, CMake cache variables | `docs/building.md`                                  |
| The cart format                                                  | `docs/cart-format.md`                               |
| C style, TypeScript style                                        | `docs/code-style.md`, `docs/ts-code-style.md`       |

## Where things are

- `src/`: the engine (`dithr_core` + `main.c`); `src/api/*_api.c`: JS bindings;
  `src/simd.h`: the SIMD layer; `src/font.h` and `src/font_stand_in.h` are
  written by `node tools/build-font.js` from the BDF files in `src/fonts/`.
- `tests/test_*.c`: C tests (CTest); `tests/js/` and `tests/editor_ui/`: editor tests;
  `tests/fuzz/`, `tests/perf/`, `tests/wasm-browser/`: opt-in suites.
- `packages/sdk/`: the `dithrkit` CLI, templates, `types/dithr.d.ts` and `uikit/` (the
  control kit); `packages/editor/`: the editor; other `packages/*`: npm wrappers.
- `examples/<name>/`: example carts; `tools/`: Node scripts.
- `build/<preset>/`: build output, git-ignored. Don't edit or commit anything there.

## Engine rules

- The entry point uses `SDL_MAIN_USE_CALLBACKS`. Never add `SDL_Init`, `SDL_Quit`, a
  `main()` loop or `SDL_Delay` frame caps: `dtr_host_iterate` paces frames.
- The host (`host.c`) owns the window, renderer and presentation. The console
  (`dtr_console_t`) owns one cart's subsystems and never touches the window.
- `graphics.c` is SDL-free: it includes `console_defs.h`, not `console.h`. Keep it so.
- Always allocate with `DTR_MALLOC` / `DTR_CALLOC` / `DTR_REALLOC` / `DTR_FREE`.
- SIMD code must keep all four backends in `simd.h` (SSE2, NEON, wasm-simd128,
  scalar) working and equivalent.
- Hot reload exists only with `DEV_BUILD`: the `debug` and `release-dev` presets, and
  `dithr-dev`, which `dithrkit dev` uses.

## Build, test, run

```bash
cmake --preset debug                 # also: release, release-dev, asan, coverage, wasm, fuzz
cmake --build build/debug
ctest --test-dir build/debug --output-on-failure
ctest --test-dir build/debug -R test_graphics   # single suite
build/debug/dithr examples/hello_world/cart.json --headless --frames 60
```

- MSVC puts the binary at `build/<preset>/<Config>/dithr`.
- The player takes a `cart.json` or a `.dithr` file, not a folder. Bundle an example
  before a release build runs it: `npm ci && npm run build` in its directory.
- Running a cart opens a window you usually can't see. Use `--headless --frames N` to
  check that it boots; otherwise prefer tests, or ask the user to run it.

## C code (CI fails on violations)

- Run `clang-format -i` (version 22) on every `.c`/`.h` you edit in `src/` or `tests/`.
- clang-tidy treats warnings as errors on `src/**/*.c` except `main.c`. Common traps:
  implicit narrowing or signed/unsigned conversions (cast explicitly), identifiers
  under 3 characters (except `a b i j k x y z`), and ignored return values.
- Compile without warnings on MSVC, GCC and Clang: no unguarded GNU extensions, no VLAs.
- C11, `stdint.h` types, `stdbool.h`, 4-space indent, 100 columns. Braces on the same
  line, except for function bodies.
- `dtr_<module>_<verb>` for public functions, `prv_` for file-static ones. Never a
  leading `_` or `__`.
- One declaration per line, locals at the top of the block. No initialisers on
  file-scope globals: set them in an init function.
- `//` for one line, `/* */` with a `*` on each line for more, `/** */` only for
  Doxygen docs in headers, including macros.
- Prefer SDL's versions of libc functions (`SDL_memcpy`, `SDL_strlcpy`), except in
  SDL-free modules.

## Tests

- Every behaviour change in `src/` needs a test in `tests/`. CI enforces 85 % line
  coverage.
- A new suite is `tests/test_<module>.c` with `DTR_ASSERT*` from `test_harness.h`,
  registered in `tests/CMakeLists.txt` with
  `dtr_add_test(test_x test_x.c [LINK_LIB dithr_core_test])`. Link `dithr_core_test`
  for internal engine symbols.
- Run the `asan` preset for memory-sensitive changes (graphics, cart import, runtime).
- Extend the fuzz targets in `tests/fuzz/` when you add input-handling surface.
- Extend `test_editor_ui` when you change the editor's input handling. It is built only
  after `npm ci --ignore-scripts --prefix packages/editor`.
- SDK: `npm test --prefix packages/sdk`. Tools: `node --test tools/*.test.js`.

## Changing the JS API

`CONTRIBUTING.md` ("Adding a New API Namespace") has the steps for a new namespace. For
any change to a function:

1. Implement it in `src/api/<ns>_api.c` and add C tests (`tests/test_api_bridge*.c` or a
   module test).
2. Update `packages/sdk/types/dithr.d.ts`, with a description over each function, then
   run `node packages/sdk/scripts/build-api-list.js`. It writes `api_list.ts` and
   `api_text.ts` in `packages/editor/src/`.
3. Update `docs/api-reference.md`, and the SDK templates if they use what changed.
4. Add a `CHANGELOG.md` entry; mark breaking changes with `**Breaking:**`.

## Git, commits, PRs

- Work on a branch (`feat/…`, `fix/…`, `perf/…`, `ci/…`); PRs target `main`. Keep them
  focused and fill in `.github/pull_request_template.md`.
- Commit subjects: a short imperative sentence; `ci:` / `chore:` prefixes for infra.
- Put user-visible changes in `CHANGELOG.md` under `## Unreleased` (Added / Changed /
  Fixed / Performance), with measured numbers for perf work.
- Don't touch version fields in `packages/*/package.json` unless asked; releases follow
  `CONTRIBUTING.md`.

## Subagents

If you use the `explore-haiku`, `implementer`, `architect` and `reviewer` subagents
(the routing rules live in your user-level instructions), this project adds:

- Run `reviewer` on the diff before finishing a change to `src/simd.h`, a hot path
  (sprite blit / `sprBatch`, palette flip, tilemap) or the JS API.
- Reviewers also check the engine rules and the clang-tidy traps above.
- Acceptance commands for an `implementer` brief:
  `cmake --build build/debug && ctest --test-dir build/debug -R test_<module> --output-on-failure`,
  and for an example cart `npm run lint && npm run typecheck` in its directory.

## Before you finish

- [ ] `clang-format -i` on changed C files; `npx prettier --check .` passes
- [ ] `cmake --build build/debug` gives no warnings and the full `ctest` run passes
- [ ] Tests, docs and `CHANGELOG.md` updated for what changed
- [ ] Changed examples pass `npm run lint` and `npm run typecheck`
- [ ] Perf-sensitive change: before/after numbers from spritemark or `tests/perf`
- [ ] SIMD change: every backend, scalar included, still compiles and agrees
