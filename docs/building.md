# Building

dithr uses CMake with presets for easy configuration. All library dependencies
(SDL3, QuickJS-NG) are fetched automatically via
`FetchContent` — no manual dependency management needed.

Each is fetched by its release tag, and the configure stops if the tag is not
at the commit recorded beside it in `CMakeLists.txt`. To move to a new
version, change the tag and the commit together
(`git ls-remote <repository> refs/tags/<tag>` prints the commit). A source
folder you pass with `-DFETCHCONTENT_SOURCE_DIR_SDL3=` or
`-DFETCHCONTENT_SOURCE_DIR_QUICKJS=` is used as it is.

## Prerequisites

| Tool           | Minimum version                   | Notes                                                      |
| -------------- | --------------------------------- | ---------------------------------------------------------- |
| CMake          | 3.22.1                            |                                                            |
| C compiler     | MSVC 2019+, GCC 10+, or Clang 13+ | C11 support required                                       |
| Git            | any                               | Used by FetchContent to clone dependencies                 |
| Ninja          | 1.10+                             | Required for WASM presets; recommended for all builds      |
| Node.js        | 22.14.0+                          | Node.js 26 LTS recommended; used for cart tooling and WASM |
| Emscripten SDK | 3.x                               | Optional — only needed for WASM builds                     |

## Build presets

| Preset        | Binary dir          | Description                                             |
| ------------- | ------------------- | ------------------------------------------------------- |
| `debug`       | `build/debug`       | Debug build, developer mode on                          |
| `release`     | `build/release`     | Optimised release build: `dithr` and `dithr-dev`        |
| `release-dev` | `build/release-dev` | Optimised release build, developer mode on (hot reload) |
| `asan`        | `build/asan`        | Debug + AddressSanitizer + UndefinedBehaviorSanitizer   |
| `coverage`    | `build/coverage`    | Debug + code coverage instrumentation (GCC/Clang only)  |
| `fuzz`        | `build/fuzz`        | Fuzz targets with libFuzzer (Clang only, Linux/macOS)   |
| `wasm`        | `build/wasm`        | Emscripten WASM release (Ninja)                         |
| `wasm-dev`    | `build/wasm-dev`    | Emscripten WASM debug (Ninja)                           |

## What CI builds

Every pull request is built and tested on these, in one workflow
([ci.yml](../.github/workflows/ci.yml)), whose state is the build badge in the README:

| Platform | Compiler / Toolchain   | Notes                                      |
| -------- | ---------------------- | ------------------------------------------ |
| Windows  | MSVC (latest)          | Native (multi-config)                      |
| Linux    | GCC (Debug)            | Ninja, shared libs off                     |
| Linux    | GCC (ASan/UBSan)       | Address + UB sanitizers                    |
| Linux    | GCC (Scalar)           | SIMD off: scalar fallbacks                 |
| Linux    | Clang (Debug)          | Ninja, shared libs off                     |
| Linux    | GCC + lcov             | Line coverage ≥ 85 %                       |
| macOS    | AppleClang (Universal) | arm64 + x86_64; x86_64 tests under Rosetta |
| WASM     | Emscripten 5.0.6       | + Playwright browser smoke test            |
| —        | clang-format-22        | C/H formatting check                       |
| —        | clang-tidy             | Static analysis, warnings as errors        |
| —        | ESLint + Prettier      | Example cart TS linting                    |

## Native build

### Configure and build

```bash
cmake --preset debug
cmake --build build/debug --config Debug
```

For a release build:

```bash
cmake --preset release
cmake --build build/release --config Release
```

### Run

```bash
./build/debug/dithr path/to/cart.json
```

With a multi-config generator such as Visual Studio, the binary is in a
per-configuration subdirectory: `build\debug\Debug\dithr.exe`.

### Run tests

```bash
ctest --test-dir build/debug -C Debug --output-on-failure
```

### Sanitizers (ASan + UBSan)

The `asan` preset enables AddressSanitizer and UndefinedBehaviorSanitizer for
catching memory errors and undefined behaviour at runtime:

```bash
cmake --preset asan
cmake --build build/asan
ctest --test-dir build/asan --output-on-failure
```

> **Note:** On Windows with MSVC, the ASan runtime DLL
> (`clang_rt.asan_dynamic-x86_64.dll`) must be on `PATH`.

### Fuzzing

The `fuzz` preset builds fuzz targets with libFuzzer (Clang only, Linux/macOS):

```bash
cmake --preset fuzz
cmake --build build/fuzz
mkdir -p corpus
./build/fuzz/tests/fuzz/fuzz_cart_zip corpus/ -max_total_time=60
```

Fuzz targets live in `tests/fuzz/`. Each target is a standalone executable that
accepts a corpus directory. [Testing](testing.md#fuzzing) lists them and says
how CI runs them.

### Universal macOS binary

Release builds of the macOS runtime contain both an Apple silicon (arm64) and
an Intel (x86_64) build. To make one locally:

```bash
cmake --preset release -B build/universal "-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64"
cmake --build build/universal
lipo -archs build/universal/dithr      # x86_64 arm64
```

On Apple silicon, `ctest` runs the arm64 half. To test the Intel half under
Rosetta (`softwareupdate --install-rosetta`), set the test launcher:

```bash
cmake build/universal "-DDTR_TEST_LAUNCHER=arch;-x86_64"
ctest --test-dir build/universal --output-on-failure
```

### Code coverage

Coverage is collected automatically in CI on Linux using `gcov` + `lcov`. To
run coverage locally on **Windows**, install
[OpenCppCoverage](https://github.com/OpenCppCoverage/OpenCppCoverage):

```powershell
winget install OpenCppCoverage.OpenCppCoverage
```

After installing, restart your terminal (and VS Code if using the integrated
terminal) so the updated PATH is picked up. Then use the **Coverage (Windows)**
VS Code task, or run manually:

```powershell
# Build first
cmake --preset debug
cmake --build build/debug --config Debug

# Collect coverage and generate HTML report
New-Item -ItemType Directory build/coverage-parts -Force | Out-Null
foreach ($t in Get-ChildItem build/debug/tests/Debug/test_*.exe) {
    OpenCppCoverage --quiet --sources "$PWD\src" `
        --export_type "binary:build/coverage-parts/$($t.BaseName).cov" `
        -- $t.FullName
}
$inputs = Get-ChildItem build/coverage-parts/*.cov |
    ForEach-Object { '--input_coverage'; $_.FullName }
OpenCppCoverage @inputs --export_type html:build/coverage-report
```

The report is generated in `build/coverage-report/`. Open `index.html` to view
it.

On **Linux / macOS**, use the `coverage` preset (requires `lcov` and
`genhtml`; `npm ci` is for the editor's suites):

```bash
npm ci --ignore-scripts --prefix packages/editor
cmake --preset coverage -G Ninja
cmake --build build/coverage
ctest --test-dir build/coverage --output-on-failure
lcov --capture --directory build/coverage --include '*/src/*' \
     --output-file build/coverage.info --ignore-errors mismatch
genhtml build/coverage.info --output-directory build/coverage-report
```

## WASM build

### One-time setup

1. Install the [Emscripten SDK](https://emscripten.org/docs/getting_started/).
2. Activate the SDK so the `EMSDK` environment variable is set:
    ```bash
    source /path/to/emsdk/emsdk_env.sh    # Linux / macOS
    emsdk_env.bat                           # Windows
    ```
3. Install Ninja (the WASM presets require it).

### Configure and build

```bash
cmake --preset wasm
cmake --build build/wasm --config Release
```

The `wasm` and `wasm-dev` presets bundle the `examples/hello_world` cart. To
change this, set `DTR_WASM_CART_DIR` to the path of your cart:

```bash
cmake --preset wasm -DDTR_WASM_CART_DIR=/path/to/my-game
```

`DTR_WASM_CART_DIR` itself defaults to empty. With it empty, the build is the
cart-free player that web exports and the Pages selector use: it bundles no
cart and opens a cart file at run time.

```bash
cmake --preset wasm -DDTR_WASM_CART_DIR=
```

### Download size

Release WASM builds are tuned for size. Keep these in mind when changing
dependencies:

- Every target, including SDL, is compiled with `-Oz`, with two exceptions.
  QuickJS is at `-O2`: scripts run about 15% faster than at `-Os`, for 76 KB
  gzipped. The software renderer, `src/graphics.c`, is at `-O3`: it draws
  20 to 40% faster for about 18 KB.
- SDL is built without libc `iconv` (which adds about 120 KB of codepage
  tables) and with `SDL_LEAN_AND_MEAN`, keeping only its software renderer as
  a fallback for browsers without WebGL.
- Images are loaded with SDL's built-in PNG support, without SDL_image.

### Run locally

A zero-dependency Node.js dev server is included:

```bash
node tools/serve-wasm.js
```

This serves `build/wasm/` on `http://localhost:8080` with no-cache headers and
gzip/Brotli content negotiation. It binds to `127.0.0.1` only; set
`DTR_SERVE_HOST=0.0.0.0` to reach it from other devices on your network (this
also applies to `watch-wasm.js`).

To serve another build, such as the `wasm-dev` debug preset, set
`DTR_WASM_SERVE_DIR` for `serve-wasm.js` or `DTR_WASM_BUILD_DIR` for
`watch-wasm.js` (which also rebuilds that directory):

```bash
DTR_WASM_SERVE_DIR=build/wasm-dev node tools/serve-wasm.js
DTR_WASM_BUILD_DIR=build/wasm-dev node tools/watch-wasm.js examples/hello_world
```

Both `serve-wasm.js` and `watch-wasm.js` also serve an embed preview at
`/__embed` (for example `http://localhost:8080/__embed`). It loads the game in
an iframe of a size you choose (fill the window, Poki's 640×360 / 836×470 /
1031×580, a 4:3 or portrait size, or a custom size) so you can check how it
behaves when embedded on itch.io or Poki: the canvas fills the frame and the
toolbar is hidden. The frame is loaded from the other loopback hostname
(`127.0.0.1` when you open `localhost`), so it is cross-origin like a portal
embed. The normal page at `/` is unchanged and still opens at the top level.
The size is kept in the URL (`/__embed?size=836x470`) and survives reloads.

### GitHub Pages

Pushing to `main` triggers the `.github/workflows/pages.yml` workflow. It builds
one cart-free WASM player and exports each example as a cart file with
`dithrkit export --cart`, into `carts/*.dithr`, with its label picture and its icon beside it
(`tools/copy-cover.js`). `tools/generate-pages-index.js` then writes the page that
lists the carts by title, each with its picture, and a page for each cart that plays it.
The site is at [dithrkit.com/dithr](https://dithrkit.com/dithr/), and a cart's
page has the name of its cart file, as in
[dithrkit.com/dithr/gravebell/](https://dithrkit.com/dithr/gravebell/).
The rest of dithrkit.com, with the arcade that plays these pages, has
[a repository of its own](https://github.com/dithrkit/dithrkit.github.io).
A link to one is previewed in a chat with the game's title, description and picture. Each game's page can be
[installed](cli.md#installing-a-web-export) on its own; the list can't, so that it doesn't stand in
their way. All the pages share one player and the files in `carts/`. A player's saves are kept by the address of
the cart file, so renaming a cart leaves its saves behind.

## CMake cache variables

All console defaults can be overridden at configure time:

| Variable                      | Default                                       | Description                                                      |
| ----------------------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `DTR_FB_WIDTH`                | 320                                           | Framebuffer width                                                |
| `DTR_FB_HEIGHT`               | 180                                           | Framebuffer height                                               |
| `DTR_PALETTE_SIZE`            | 256                                           | Palette size                                                     |
| `DTR_WINDOW_SCALE`            | 3                                             | Default window = fb × scale                                      |
| `DTR_MAX_SPRITES`             | 4096                                          | Max sprite tiles                                                 |
| `DTR_MAX_MAPS`                | 32                                            | Max map slots                                                    |
| `DTR_MAX_MAP_SIZE`            | 1024                                          | Max width and height of a map, in tiles                          |
| `DTR_MAX_MAP_LAYERS`          | 6                                             | Max layers per map                                               |
| `DTR_MAX_MAP_OBJECTS`         | 2048                                          | Max objects per object layer                                     |
| `DTR_TARGET_FPS`              | 60                                            | Target framerate                                                 |
| `DTR_JS_HEAP_MB`              | 64                                            | QuickJS heap limit (MB)                                          |
| `DTR_JS_STACK_KB`             | 512, and 256 for WASM                         | QuickJS stack limit (KB)                                         |
| `DTR_VERSION_STR`             | `""` (project version)                        | Engine version override (see Versions below)                     |
| `DTR_DEV_BUILD`               | OFF                                           | Enable developer features                                        |
| `DTR_BUILD_DEV_RUNTIME`       | ON                                            | Also build `dithr-dev` when `DTR_DEV_BUILD` is OFF               |
| `DTR_BUILD_EXAMPLES`          | ON                                            | Build example projects                                           |
| `DTR_BUILD_TESTS`             | ON                                            | Build test suite                                                 |
| `DTR_WASM_CART_DIR`           | `""` (the presets set `examples/hello_world`) | Cart to bundle in WASM builds; empty builds the cart-free player |
| `DTR_ENABLE_SIMD`             | ON                                            | Use the SIMD code paths (OFF is the scalar fallback)             |
| `DTR_NATIVE_ARCH`             | OFF                                           | `-march=native`, for local benchmarks (not portable)             |
| `DTR_ENABLE_LTO`              | OFF                                           | Link-time optimisation                                           |
| `DTR_ENABLE_ASAN`             | OFF                                           | AddressSanitizer                                                 |
| `DTR_ENABLE_UBSAN`            | OFF                                           | UndefinedBehaviorSanitizer                                       |
| `DTR_ENABLE_COVERAGE`         | OFF                                           | gcov coverage instrumentation                                    |
| `DTR_BUILD_FUZZ`              | OFF                                           | Build the libFuzzer harnesses (Clang only)                       |
| `DTR_BUILD_PERF`              | OFF                                           | Build the `tests/perf/` benchmarks (CTest label `perf`)          |
| `DTR_REQUIRE_EDITOR_UI_TESTS` | OFF                                           | Fail configure if `test_editor_ui` can't be built                |
| `DTR_TEST_LAUNCHER`           | `""`                                          | Command prefix for running tests (e.g. `arch;-x86_64`)           |
| `CMAKE_OSX_DEPLOYMENT_TARGET` | `11.0`                                        | Oldest macOS the binaries run on                                 |

### Versions

A build from a checkout reports the version in `CMakeLists.txt` (`dithr
--version`), and `dithrkit --version` from a checkout reports the one in
`packages/sdk/package.json`. Both are 0.5.6 and are not kept up to date: the
release workflow stamps every version from the tag. Set `DTR_VERSION_STR` to
make a local build report another.

Example — a custom build with a tiny framebuffer:

```bash
cmake --preset debug -DDTR_FB_WIDTH=128 -DDTR_FB_HEIGHT=128 -DDTR_WINDOW_SCALE=4
```

## CMake targets

| Target                  | Type           | Description                                                                                                                    |
| ----------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `dithr_core`            | Static library | All engine source except `main.c`; SDL linked PUBLIC                                                                           |
| `dithr_core_test`       | Static library | Same sources as `dithr_core`; SDL linked PRIVATE (test builds)                                                                 |
| `dithr`                 | Executable     | The player: links `dithr_core` + SDL main callbacks                                                                            |
| `dithr-dev`             | Executable     | The dev runtime (hot reload, `--editor`); built beside `dithr` unless `DTR_BUILD_DEV_RUNTIME` is OFF                           |
| `test_input`            | Test exe       | Keyboard / virtual input tests                                                                                                 |
| `test_cart`             | Test exe       | Cart loading tests                                                                                                             |
| `test_cart_import`      | Test exe       | Sprite sheet image loading tests                                                                                               |
| `test_cart_fs`          | Test exe       | Cart file reading and the path rule tests                                                                                      |
| `test_cart_zip`         | Test exe       | `.dithr` cart file (zip) reader tests                                                                                          |
| `test_inflate`          | Test exe       | Decompressor tests                                                                                                             |
| `test_map_json`         | Test exe       | map.json reading and writing tests                                                                                             |
| `test_synth_json`       | Test exe       | sfx.json and music.json loader tests                                                                                           |
| `test_font_json`        | Test exe       | Font file loader and cart font drawing tests                                                                                   |
| `test_scene_json`       | Test exe       | Scene file loader tests                                                                                                        |
| `test_scene`            | Test exe       | 3D scene tests: faces, light and drawing                                                                                       |
| `test_graphics`         | Test exe       | Graphics primitives tests (links `dithr_core_test`)                                                                            |
| `test_graphics_ext`     | Test exe       | Extended graphics tests                                                                                                        |
| `test_graphics_extreme` | Test exe       | Graphics tests at extreme sizes and values (links `dithr_core_test`)                                                           |
| `test_event`            | Test exe       | Event bus tests                                                                                                                |
| `test_mouse_gamepad`    | Test exe       | Mouse and gamepad state tests                                                                                                  |
| `test_touch`            | Test exe       | Touch input tests                                                                                                              |
| `test_runtime`          | Test exe       | QuickJS runtime wrapper tests                                                                                                  |
| `test_module_normalize` | Test exe       | JS module path normalization tests                                                                                             |
| `test_audio`            | Test exe       | Audio subsystem tests                                                                                                          |
| `test_col`              | Test exe       | Collision detection tests                                                                                                      |
| `test_cam`              | Test exe       | Camera and text metric tests (links `dithr_core_test`)                                                                         |
| `test_ui`               | Test exe       | UI layout tests (links `dithr_core_test`)                                                                                      |
| `test_ui_flex`          | Test exe       | Flexbox layout solver tests (links `dithr_core_test`)                                                                          |
| `test_ui_pointer`       | Test exe       | UI pointer press tests (links `dithr_core_test`)                                                                               |
| `test_ui_text`          | Test exe       | One-line text editing tests (links `dithr_core_test`)                                                                          |
| `test_map`              | Test exe       | Tilemap tests                                                                                                                  |
| `test_synth`            | Test exe       | Synthesizer tests                                                                                                              |
| `test_tween`            | Test exe       | Tween animation tests (links `dithr_core_test`)                                                                                |
| `test_particles`        | Test exe       | Particle system tests (links `dithr_core_test`)                                                                                |
| `test_api_bridge`       | Test exe       | JS API bridge tests (QuickJS, no graphics/audio)                                                                               |
| `test_api_bridge_gfx`   | Test exe       | JS API bridge tests requiring a graphics context                                                                               |
| `test_api_bridge_map`   | Test exe       | JS API bridge map tests                                                                                                        |
| `test_console`          | Test exe       | Console lifecycle tests (require SDL display)                                                                                  |
| `test_host`             | Test exe       | Host window, programs and pacing tests                                                                                         |
| `test_dev_msg`          | Test exe       | Console panel message parser and log tests                                                                                     |
| `test_dev_watch`        | Test exe       | Project file watcher tests                                                                                                     |
| `test_editor_js`        | Test exe       | Editor JS tests (QuickJS + host file paths)                                                                                    |
| `test_editor_ui`        | 12 test exes   | Drives the real editor with scripted keys and mouse; built only when the editor's `npm ci` has run (see [Testing](testing.md)) |

`dithr_core_test` is marked `EXCLUDE_FROM_ALL` — it is only built when a test
target depends on it. Because SDL is linked PRIVATE, test binaries that only
exercise SDL-free code (like `test_graphics`) won't load SDL shared libraries
at runtime.

## Tooling

### SDK CLI (`@dithrkit/sdk`)

| Command           | Usage                         | Description                                     |
| ----------------- | ----------------------------- | ----------------------------------------------- |
| `dithrkit run`    | `npx dithrkit run [cart-dir]` | Build and run natively                          |
| `dithrkit dev`    | `npx dithrkit dev [cart-dir]` | Open the editor; play with hot reload           |
| `dithrkit build`  | `npx dithrkit build`          | Bundle JS/TS source via esbuild                 |
| `dithrkit serve`  | `npx dithrkit serve [port]`   | Serve a web export in the browser               |
| `dithrkit export` | `npx dithrkit export --web`   | Export as a cart file, for web, or for desktop  |
| `dithrkit create` | `npx dithrkit create <name>`  | Scaffold a new project                          |
| `dithrkit unpack` | `npx dithrkit unpack <file>`  | Make a project folder from a `.dithr` cart file |

### Engine development scripts

| Script                          | Usage                                             | Description                                                                                                              |
| ------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm create @dithrkit`          | `npm create @dithrkit <name>`                     | Scaffold a new TypeScript cart project                                                                                   |
| `tools/serve-wasm.js`           | `node tools/serve-wasm.js [port]`                 | WASM dev server (default port 8080)                                                                                      |
| `tools/watch-wasm.js`           | `node tools/watch-wasm.js <cart-dir>`             | WASM dev server with file watching and live-reload                                                                       |
| `tools/stage-wasm-package.js`   | `node tools/stage-wasm-package.js [build-dir]`    | Copy a cart-free WASM build (`-DDTR_WASM_CART_DIR=`) into `packages/wasm/bin` to test `dithrkit export --web` locally    |
| `tools/generate-pages-index.js` | `node tools/generate-pages-index.js <siteDir>`    | Generate the Pages cartridge selector for the player and `carts/*.dithr` in `<siteDir>` (used by CI)                     |
| `tools/copy-cover.js`           | `node tools/copy-cover.js <cart-dir> <carts-dir>` | Copy a cart's label picture beside its exported cart file, as its cover in the selector (used by CI)                     |
| `tools/stage-cart.js`           | `node tools/stage-cart.js <cart-dir> <out>`       | Copy only a cart's runtime files into a staging folder (used by the WASM build)                                          |
| `tools/changelog-notes.js`      | `node tools/changelog-notes.js <tag>`             | Print the `CHANGELOG.md` section of a release tag, for the release notes                                                 |
| `tools/build-font.js`           | `node tools/build-font.js [--check]`              | Write `src/font.h`, `src/font_stand_in.h` and the SDK's cartridge fonts from the BDF files in `src/fonts`, or check them |
| `tools/build-logo.js`           | `node tools/build-logo.js`                        | Write the logo's pictures in `docs/` from `packages/sdk/lib/logo.js`                                                     |
| `tools/embed-page.js`           | (a module)                                        | The `/__embed` preview page the two WASM dev servers share                                                               |

### VS Code tasks

Each task asks for an example cart and a Release or Debug build:

| Task                    | Runs                                                                             |
| ----------------------- | -------------------------------------------------------------------------------- |
| **Run Example**         | Native build (`release` or `debug` preset)                                       |
| **Run Dev Example**     | Native build with hot reload (`release-dev` or `debug` preset) and esbuild watch |
| **Run Web Example**     | WASM build (`wasm` or `wasm-dev` preset) served by `serve-wasm.js`               |
| **Run Web Dev Example** | WASM build rebuilt and live-reloaded by `watch-wasm.js` (`wasm` or `wasm-dev`)   |

Use Release to judge performance; native Debug builds are unoptimized and
several times slower. The `debug` preset always enables developer mode, so
**Run Example** with Debug also hot-reloads.
