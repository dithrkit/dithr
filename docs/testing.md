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

## Editor UI Tests

`tests/test_editor_ui.c` runs the editor (`packages/editor`) through the real
console, on a project the way `dithr-dev --editor` does. Each test starts the
editor on a fresh project in the build folder, sends SDL keyboard and mouse
events, runs frames, and reads the editor's state back with JavaScript. It covers the text prompts, find and
replace, tab switching, and clicks and drags in the
code, the sprite palette and canvas, and the map.

The suite needs the editor bundled, so it is built only when esbuild is
installed for the editor:

```bash
npm ci --ignore-scripts --prefix packages/editor
cmake --preset debug
cmake --build build/debug
ctest --test-dir build/debug -R test_editor_ui --output-on-failure
```

Without that, CMake prints `test_editor_ui left out` with the reason and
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

## Coverage

CI enforces a minimum line-coverage threshold of **65 %**. The threshold
is set deliberately below 100 % to account for code paths that are not
practical to exercise from unit tests:

- **`#if DEV_BUILD` blocks** (hot reload, file watching) — only compiled
  in dev builds and exercised manually with running carts.
- **Defensive error branches** — `SDL_LoadFile` / `js_malloc` failure
  paths and similar OOM/I/O guards.
- **Platform-specific code paths** — e.g. macOS-only Cocoa shims, Windows
  `SDL_Filesystem` quirks, WASM `EM_ASM` blocks.
- **Hot-path SIMD specialisations** — covered by their scalar fallbacks
  during CI (which uses a baseline x86-64 toolchain), so the SIMD bodies
  themselves often show as uncovered.

Raising the gate is welcome — open a PR adding tests for an underserved
module first, then bump the number in `.github/workflows/ci.yml`.

To collect coverage locally:

```bash
cmake -B build/coverage -G Ninja \
  -DCMAKE_BUILD_TYPE=Debug \
  -DDTR_ENABLE_COVERAGE=ON \
  -DBUILD_SHARED_LIBS=OFF

cmake --build build/coverage

cd build/coverage
ctest --output-on-failure

# Collect and view
lcov --capture --directory . --include '*/src/*' \
     --output-file coverage.info --ignore-errors mismatch
genhtml coverage.info --output-directory coverage-report
open coverage-report/index.html
```

On Windows, the equivalent is the **Coverage (Windows)** VS Code task,
which uses OpenCppCoverage to produce `build/coverage-report/`.

## Linting Example Carts

CI also lints the TypeScript examples. After editing any files in
`examples/`, verify locally:

```bash
cd examples/<cart_name>
npm ci --ignore-scripts
npm run lint
```
