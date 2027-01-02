# Testing

This guide covers how to run tests, write new tests, and work with code
coverage in dithr.

## Running Tests Locally

### Quick Start

```bash
cmake --preset debug
cmake --build build/debug --config Debug
cd build/debug
ctest --output-on-failure -C Debug
```

### Preset Summary

| Preset     | Purpose                        | Command                   |
| ---------- | ------------------------------ | ------------------------- |
| `debug`    | Standard debug build           | `cmake --preset debug`    |
| `asan`     | Address + undefined sanitizers | `cmake --preset asan`     |
| `coverage` | Code coverage instrumentation  | See [Coverage](#coverage) |

For sanitizer builds, set environment variables so SDL does not try to open
real audio/video devices:

```bash
export SDL_AUDIO_DRIVER=dummy SDL_VIDEO_DRIVER=dummy
```

On Linux with ASan, you may need the LSAN suppressions file to silence
known third-party leaks:

```bash
LSAN_OPTIONS=suppressions=tests/lsan_suppressions.txt ctest --output-on-failure
```

## Writing a New Test

1. Create `tests/test_<module>.c`.
2. Include the test harness and the header you are testing:

    ```c
    #include "test_harness.h"
    #include "<module>.h"
    ```

3. Write test functions — each one should call `DTR_PASS()` at the end:

    ```c
    static void test_something(void)
    {
        DTR_ASSERT_EQ_INT(my_func(1, 2), 3);
        DTR_PASS();
    }
    ```

4. Use the runner macros in `main()`:

    ```c
    int main(void)
    {
        DTR_TEST_BEGIN("my_module");
        DTR_RUN_TEST(test_something);
        DTR_TEST_END();
    }
    ```

5. Register the test in `tests/CMakeLists.txt`:

    ```cmake
    dtr_add_test(test_mymodule test_mymodule.c)
    ```

    If your test only needs SDL-free code paths, link against the test
    library instead:

    ```cmake
    dtr_add_test(test_mymodule test_mymodule.c LINK_LIB dithr_core_test)
    ```

### Available Assertion Macros

| Macro                        | Description                       |
| ---------------------------- | --------------------------------- |
| `DTR_ASSERT(expr)`           | Abort if `expr` is false          |
| `DTR_ASSERT_NOT_NULL(ptr)`   | Abort if `ptr` is `NULL`          |
| `DTR_ASSERT_EQ_INT(a, b)`    | Abort if two integers differ      |
| `DTR_ASSERT_EQ_STR(a, b)`    | Abort if two strings differ       |
| `DTR_ASSERT_NEAR(a, b, eps)` | Abort if floats differ by > `eps` |

Tests abort on the first failure. If every assertion passes, `DTR_TEST_END()`
prints a summary and returns 0.

## Other test suites

The `packages/sdk` tests of cross-OS desktop export (`test/cross-export.test.js`)
run a local fake npm registry and set `DITHRKIT_TEST_SKIP_INSTALLED_RUNTIMES=1`,
so a runtime package installed on the machine never stands in for a download.
That variable is for tests only.

The C suites above are not all there is. Each of these runs on its own:

| Suite                  | Where                         | Run                                                                                                              |
| ---------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| SDK tests              | `packages/sdk/test/*.test.js` | `npm install --prefix packages/sdk`, then `npm test --prefix packages/sdk`                                       |
| Tooling tests          | `tools/*.test.js`             | `node --test tools/*.test.js`                                                                                    |
| Editor logic tests     | `tests/js/*.js`               | Run by `test_editor_js` in CTest, with the C suites                                                              |
| Browser smoke tests    | `tests/wasm-browser/`         | Needs a WASM build: `npm ci`, then `npx playwright test` in that folder (see below)                              |
| Packaging test         | `tests/npm-e2e.sh`            | `bash tests/npm-e2e.sh <tarball-dir>`: installs the packed packages, creates a project, builds it and exports it |
| Published-package test | `tests/npm-published-e2e.js`  | `node tests/npm-published-e2e.js <version>`: the same, from the packages on npm (CI runs it after a release)     |
| Benchmarks             | `tests/perf/`                 | `-DDTR_BUILD_PERF=ON`, then `ctest -L perf` (see the [performance guide](performance-guide.md))                  |

**Cart formats.** `test_cart_formats` loads each fixed project in `tests/carts/`,
one for each cart format, and compares what the engine loaded with the
`summary.txt` beside it (`tests/cart_summary.h` writes the summary).
`test_editor_ui` opens format 1's project, saves every file of it, and compares
again. Never edit a fixed project or its summary: a test that fails there means
that a change reads an older cart differently, which [the promise](cart-format.md#the-promise)
rules out. When the format rises, add the new format's project; the test prints
the summary of a project that has none yet, for its `summary.txt`.

One SDK test tries the names a cart file may hold on the disk it runs on:
`fs-names.test.js` makes a file for every name of one shape and fails when the
disk reads two of them as one file that the SDK calls two names. It takes some
seconds, so it is skipped unless `DITHR_FS_NAMES=all` is set, as CI sets it in
the `file names` jobs on Windows, macOS and Linux. Run it that way after a
change to `foldName` or `nameProblem`:

```bash
DITHR_FS_NAMES=all node --test packages/sdk/test/fs-names.test.js
```

`packages/sdk/test/api-parity.test.js` checks that every function bound in
`src/api/<ns>_api.c` appears in `packages/sdk/types/dithr.d.ts` and
`docs/api-reference.md`. Run the SDK tests with a current Node (26 LTS); an older
Node fails some of them.

**Browser smoke tests.** `wasm-smoke.spec.js` loads the WASM build from
`build/wasm/` (or `DTR_WASM_SERVE_DIR`) in headless Chromium and checks that it
draws. `selector.spec.js` tests the Pages list of carts and their pages, with installing them, and
`offline.spec.js` a game's page without a connection, and `boot.spec.js` the boot screen, which
the others leave out (`no-boot.js`). Those three run only when
`DTR_WASM_PLAYER_DIR` names a cart-free player build. All need
`npx playwright install chromium` once. The test of the mouse lock uses the whole Chromium that this
installs, as the smaller headless one never gives the lock.

## Editor UI Tests

`tests/test_editor_ui.c` runs the editor (`packages/editor`) through the real
console, on a project the way `dithr-dev --editor` does. Each test starts the
editor on a fresh project in the build folder, sends SDL keyboard and mouse
events, runs frames, and reads the editor's state back with JavaScript. It covers every
tab, the panel, the pop-ups, the settings page, and files and folders. It also opens the flagship
example, `examples/lamplighter`, and checks that the editor reads all its files
and saves them back unchanged, so the example stays a project the editor can
edit.

The suite needs the editor bundled, so it is built only when esbuild is
installed for the editor:

```bash
npm ci --ignore-scripts --prefix packages/editor
cmake --preset debug
cmake --build build/debug
ctest --test-dir build/debug -R test_editor_ui --output-on-failure
```

It is by far the longest suite, so it is built as twelve programs,
`test_editor_ui_1` to `test_editor_ui_12`. Each runs every twelfth test, in a
project folder of its own, so `ctest -j` can run them at the same time. The
`test_editor_ui` target builds all twelve, and `-R test_editor_ui` runs them.

Without the `npm ci`, CMake prints `test_editor_ui left out` with the reason and
builds everything else. Pass `-DDTR_REQUIRE_EDITOR_UI_TESTS=ON` to make a
missing suite an error; the Linux CI jobs do. A build without `DEV_BUILD`
links the suite to the dev runtime's library, since only it can run the
editor.

Under the `asan` preset the suite also needs
`-DDTR_JS_STACK_KB=4096`: the sanitizer inflates the interpreter's stack
frames, and the editor runs out of the default JS stack.

The bundle is built from `tests/editor_ui/entry.ts`, which adds two globals
to the editor for the tests: `st`, the editor's state, and `areas`, the rect
of every area the editor passed to `ui.press`, by id. A test aims the pointer
with `prv_area(con, "sprPal", rect)` and reads results with
`prv_js(con, "st.sprCol")`. When you change how the editor handles input,
add or update a test here.

The control kit (`packages/sdk/uikit/`) is tested three times. Its logic
runs in `tests/js/test_uikit.js` on a stand-in for the engine: a pointer, a
keyboard and a list of what was drawn. `test_uikit_controls` and
`test_uikit_second_set` press every control in the engine:
`tests/editor_ui/kit_scene.ts` holds two screens of them, which the test
bundle shows in place of the editor while `kitScene.on` is set
(`kitScene.page` chooses the screen). Add a control to one of those screens
when you add one to the kit; they are also where to look at a control's
states in one picture.
And `packages/sdk/test/uikit.test.js` holds it to what a game needs, with the code of its
guide, `docs/uikit.md`: nothing
imported from outside its folder, the lint rules of a new project, and a new
project that imports `@dithrkit/sdk/uikit`, type-checks under its strict
settings and under the stricter ones `tsc --init` suggests, and builds, from an
installed SDK and from a linked one.

`packages/sdk/test/localization.test.js` makes a project of the four files in
`docs/localization.md`, checks and builds it, and plays it in French.

Two tests check the views that draw a scaled copy of the project's content
against the code that drew them before it was optimised: the map view at zoom
2, 3 and 4 with a hidden layer, and the sprite canvas. After the editor draws a
frame, the test runs that older drawing (one `gfx.sspr` per tile, one
`gfx.rectfill` per sprite pixel, kept as JavaScript in the test) into the same
layer and compares the view's rect pixel by pixel, reporting the first pixel
that differs. Nothing outside the view is compared, so other changes to the
interface or to lamplighter do not break them.

The editor's frame time is measured by
`test_perf_report` in the same file, which runs only with `DTR_EDITOR_PERF`
set. Use a release build (`-DDTR_BUILD_PERF=ON` is not needed) and read its
`PERF` lines:

```bash
DTR_EDITOR_PERF=1 ctest --test-dir build/release -R test_editor_ui -V | grep PERF
```

## Coverage

CI enforces a minimum line-coverage threshold of **85 %**. The threshold
is set deliberately below 100 % to account for code paths that are not
practical to exercise from unit tests:

- **Defensive error branches** — `SDL_LoadFile` / `js_malloc` failure
  paths and similar OOM/I/O guards.
- **Platform-specific code paths** — e.g. macOS-only Cocoa shims, Windows
  `SDL_Filesystem` quirks, WASM `EM_ASM` blocks.
- **Hot-path SIMD specialisations** — covered by their scalar fallbacks
  during CI (which uses a baseline x86-64 toolchain), so the SIMD bodies
  themselves often show as uncovered.

The `coverage` preset is a dev build (`DTR_DEV_BUILD`), so hot reload and file
watching count, and so do their tests, which are empty in other builds. The
editor's suites count too: they reach much of the host, the input code and the
JS API.

Raising the gate is welcome — open a PR adding tests for an underserved
module first, then bump the number in `.github/workflows/ci.yml`.

To collect coverage locally, as CI does:

```bash
npm ci --ignore-scripts --prefix packages/editor   # without it the editor's suites are left out
cmake --preset coverage -G Ninja -DDTR_REQUIRE_EDITOR_UI_TESTS=ON
cmake --build build/coverage

cd build/coverage
ctest --output-on-failure --parallel 8

# Collect and view
lcov --capture --directory . --include '*/src/*' \
     --output-file coverage.info --ignore-errors mismatch
genhtml coverage.info --output-directory coverage-report
open coverage-report/index.html
```

On Windows, the equivalent is the **Coverage (Windows)** VS Code task,
which uses OpenCppCoverage to produce `build/coverage-report/`.

## Fuzzing

The `fuzz` preset builds a libFuzzer target for each parser and loader that
reads input a cart or a player is given (Clang only, Linux/macOS). See
[Building](building.md#fuzzing) for the commands.

| Target              | What it reads                                          |
| ------------------- | ------------------------------------------------------ |
| `fuzz_cart_import`  | `cart.json`, parsed in memory                          |
| `fuzz_cart_zip`     | Cart files (`.dithr` archives)                         |
| `fuzz_inflate`      | The compressed data in a cart file                     |
| `fuzz_import_png`   | Sprite sheet PNG decoding                              |
| `fuzz_cart_paths`   | The paths a cart gives (`dtr_cart_fs_*`)               |
| `fuzz_console_open` | Opening a whole cart file                              |
| `fuzz_save`         | Save files (`cart.save` and `cart.dset` data)          |
| `fuzz_sheet_hex`    | Sprite sheets stored as hex                            |
| `fuzz_flags_hex`    | Sprite flags stored as hex                             |
| `fuzz_palette_hex`  | `palette.hex`                                          |
| `fuzz_map_json`     | Tilemap JSON                                           |
| `fuzz_scene_json`   | 3D scene files, their light, drawing and changing them |
| `fuzz_synth_json`   | Sound and music JSON                                   |
| `fuzz_font_json`    | Font files, and drawing with them                      |
| `fuzz_synth`        | The synth, from random sound and music data            |
| `fuzz_graphics`     | Every kind of drawing call, random arguments           |
| `fuzz_runtime`      | JavaScript evaluated by the runtime                    |
| `fuzz_ui_text`      | Text fields, from random keys and typed text           |
| `fuzz_ui_flex`      | UI layout, from random trees                           |
| `fuzz_dev_msg`      | Console panel messages in the dev runtime              |

On a pull request that changes `src/` or `tests/fuzz/`, the **fuzz-build** CI
job builds them with Clang, then the **fuzz** jobs run each one for 60 seconds,
in a job of its own. A target that crashes, leaks or trips a sanitizer fails
its job, and the input that did it is uploaded as the `fuzz-crashes-<target>`
artifact. To reproduce, pass that file to the target:

```bash
./build/fuzz/tests/fuzz/fuzz_save crash-<hash>
```

When a fuzz target finds a bug, fix it and add a unit test with the input that
found it.

## Linting Example Carts

CI also lints the TypeScript examples. After editing any files in
`examples/`, verify locally:

```bash
cd examples/<cart_name>
npm ci --ignore-scripts
npm run lint
```

## CI runs that got no runner

GitHub sometimes never assigns a hosted macOS runner. The job waits about 15
minutes, is cancelled before any step runs, and the run shows as failed. The
`rerun-starved.yml` workflow re-runs such a run's failed jobs once, if no other
job failed. For a release run it does this only when the starved jobs are
`verify-published` ones. A starved build job in a release is left for a person
to re-run, since re-running it continues to the npm publish:
`gh run rerun <run-id> --failed`.
