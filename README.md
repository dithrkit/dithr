# dithr (Game Toolkit)

| Platform | Compiler / Toolchain    | Build                                                                                                                                                                                 | Notes                                      |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Windows  | MSVC (latest)           | [![windows](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)         | Native (multi-config)                      |
| Linux    | GCC (Debug)             | [![linux-gcc-dbg](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)   | Ninja, shared libs off                     |
| Linux    | GCC (ASan/UBSan)        | [![linux-gcc-asan](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)  | Address + UB sanitizers                    |
| Linux    | GCC (Scalar)            | [![linux-scalar](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)    | SIMD off: scalar fallbacks                 |
| Linux    | Clang (Debug)           | [![linux-clang](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)     | Ninja, shared libs off                     |
| Linux    | GCC + lcov              | [![coverage](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=coverage)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)     | Line coverage ≥ 65 %                       |
| macOS    | AppleClang (Debug)      | [![macos-dbg](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)       | Ninja, shared libs off                     |
| macOS    | AppleClang (ASan/UBSan) | [![macos-asan](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)      | Address + UB sanitizers                    |
| macOS    | AppleClang (Universal)  | [![macos-universal](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml) | arm64 + x86_64; x86_64 tests under Rosetta |
| WASM     | Emscripten 5.0.6        | [![wasm](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)            | + Playwright browser smoke test            |
| —        | clang-format-22         | [![fmt](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=format)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)            | C/H formatting check                       |
| —        | clang-tidy              | [![tidy](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=tidy)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)             | Static analysis, warnings as errors        |
| —        | ESLint + Prettier       | [![jslint](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=lint)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)           | Example cart JS linting                    |

A game engine toolkit for building retro and pixel-art games. Write game logic in
JavaScript (or TypeScript), and the engine handles rendering, audio, input, and tilemaps
through a concise built-in API. Runs natively on Windows, macOS and Linux, or
in the browser via WebAssembly.

## Features

- **320 x 180** default framebuffer (configurable at build time)
- **256-colour palette** with draw palette, screen palette, and transparency
- **Sprite sheet** rendering with flip, stretch-blit, and per-sprite flags
- **Tilemap** support with multiple levels, layers, and object queries
- **Post-processing** pipeline: CRT, scanlines, bloom, chromatic aberration
- **Sound effects & music** via SDL3_mixer (MP3, OGG, WAV)
- **Keyboard, mouse, and gamepad** input with a virtual action-mapping layer
- **Collision helpers** — rect, circle, point-in-shape, circle-vs-rect tests
- **Camera helpers** — set, get, reset, lerp follow
- **Event bus** for custom game events (on / once / off / emit)
- **Hot reload** — automatic JS reload on save (F5 manual trigger), with
  `_save()` / `_restore()` callbacks for state preservation
- **QuickJS-NG** JavaScript runtime with async support
- **Cart system** — package a game as a single `cart.json` plus assets
- **WASM build** for one-click browser deployment

## Quick Start (npm)

The fastest way to start making games with dithr. Requires
[Node.js](https://nodejs.org/) >= 22.14.0. Node.js 26 LTS is recommended.

Prebuilt native runtimes are currently published for Windows x64, Linux x64,
Linux ARM64, and macOS 11 or later. Windows 11 on ARM uses the x64 runtime
through Windows' built-in x64 emulation (Windows 10 on ARM can't run it). The
macOS runtime is a universal binary that runs natively on Apple silicon and
Intel Macs; its npm package is still named `@dithrkit/darwin-arm64`. The
Linux x64 release binary is built on Ubuntu 22.04 for compatibility with glibc
2.35 and newer; Linux ARM64 uses the Ubuntu 24.04 ARM runner. The Linux
runtimes need glibc, so they don't install on musl-based distributions such as
Alpine.

### Create a project

```bash
npm create @dithrkit my-game
cd my-game
npm install
```

To try prerelease builds:

```bash
npm create @dithrkit@next my-game
cd my-game
npm install
```

Prereleases are optional test channels and may contain breaking or experimental
behavior. Use `@latest` (the default) for normal development.

### Develop

Run your game natively with hot-reload (reloads on save):

```bash
npx dithrkit run
```

For TypeScript projects, use `dev` to auto-build and watch for changes:

```bash
npx dithrkit dev
```

Or develop in the browser:

```bash
npx dithrkit watch
```

### Edit your game

Open `src/main.js` (or `src/main.ts` if you chose TypeScript):

```js
function _init() {
    gfx.cls(0);
}

function _update(dt) {
    // game logic
}

function _draw() {
    gfx.cls(0);
    gfx.print("hello!", 140, 87, 7);
}
```

### Export

Package your game for distribution:

```bash
npx dithrkit export --web       # browser-ready build
npx dithrkit export --desktop   # standalone executable
```

Web exports include a responsive pixel-art shell, user-controlled fullscreen
button, and Dithr attribution. The canvas follows `display.scaleMode`
(`"integer"`, `"letterbox"`, `"stretch"`, or `"overscan"`), grows up to
`display.windowWidth` × `display.windowHeight` on your own pages, and fills the
frame when embedded on portals such as itch.io or Poki, where the footer is
hidden automatically; see
[Scaling and window size](docs/cart-format.md#scaling-and-window-size). Opt in to an editable shell with:

```bash
npx dithrkit export --web --init-shell
```

This creates `web/shell.html` and configures it in `cart.json`.

### CLI reference

| Command               | Description                                       |
| --------------------- | ------------------------------------------------- |
| `npx dithrkit run`    | Run natively with hot-reload                      |
| `npx dithrkit dev`    | Build TS in watch mode + run (native dev loop)    |
| `npx dithrkit build`  | Bundle JS/TS source via esbuild                   |
| `npx dithrkit serve`  | Serve an existing web export in the browser       |
| `npx dithrkit watch`  | Build, serve, and live-reload on file changes     |
| `npx dithrkit export` | Export for web (`--web`) or desktop (`--desktop`) |

## Building from Source

For contributors or if you want to build the engine yourself.

### Prerequisites

| Tool       | Version             | Notes                                 |
| ---------- | ------------------- | ------------------------------------- |
| CMake      | >= 3.22.1           |                                       |
| C compiler | MSVC, GCC, or Clang | C11                                   |
| Git        | any                 | For FetchContent                      |
| Node.js    | >= 22.14.0          | Optional — Node.js 26 LTS recommended |
| Emscripten | >= 3.x              | Optional — WASM builds only           |

All library dependencies (SDL3, SDL3_mixer, QuickJS-NG) are fetched
automatically by CMake.

### Build (native)

```bash
cmake --preset debug
cmake --build build/debug --config Debug
```

### Run

```bash
./build/debug/dithr examples/hello_world/cart.json
```

With a multi-config generator such as Visual Studio, the binary is in a
per-configuration subdirectory: `build\debug\Debug\dithr.exe`.

See [docs/building.md](docs/building.md) for all presets (release,
WASM) and available CMake cache variables.

### Command-Line Flags

These flags are accepted by the native `dithr` binary directly:

| Flag           | Short | Description                                |
| -------------- | ----- | ------------------------------------------ |
| `--help`       | `-h`  | Show command-line help                     |
| `--version`    | `-v`  | Print engine version                       |
| `--fullscreen` | `-f`  | Start in fullscreen mode                   |
| `--window WxH` | —     | Initial window size, e.g. `1280x720`       |
| `--mute`       | `-m`  | Start with audio muted                     |
| `--headless`   | —     | Run without a display                      |
| `--frames N`   | —     | Exit after N frames; requires `--headless` |

Any final positional argument is the path to a `cart.json` file. The default is
`cart.json` in the current directory.

## Documentation

| Document                                   | Description                                              |
| ------------------------------------------ | -------------------------------------------------------- |
| [Getting Started](docs/getting-started.md) | Create, run, and export your first game                  |
| [API Reference](docs/api-reference.md)     | All 20 JS namespaces with every function and constant    |
| [CLI Reference](docs/cli.md)               | SDK CLI commands and workflows                           |
| [Cart Format](docs/cart-format.md)         | `cart.json` schema and asset conventions                 |
| [Architecture](docs/architecture.md)       | Engine lifecycle, subsystem overview, design decisions   |
| [Building](docs/building.md)               | Build presets, CMake variables, WASM workflow            |
| [Code Style](docs/code-style.md)           | C coding conventions for contributors                    |
| [JS Code Style](docs/js-code-style.md)     | JavaScript style for cart source files (ESLint/Prettier) |

## Project Structure

```
src/           C engine source and headers
src/api/       JS ↔ C API bindings (one file per namespace)
tests/         Unit tests (CTest)
examples/      Example carts
tools/         Node.js tooling (cart scaffold, export, WASM dev server)
docs/          Documentation
```

## Examples

The `examples/` directory contains playable demo carts:

| Example            | Description                                              |
| ------------------ | -------------------------------------------------------- |
| `hello_world`      | Minimal starter — prints text on screen                  |
| `sprite_animation` | Animated sprite with frame cycling                       |
| `tilemap`          | Multi-layer tilemap with camera scrolling                |
| `audio_demo`       | Sound effects and music playback                         |
| `input_demo`       | Keyboard, mouse, gamepad, and virtual action mapping     |
| `platformer`       | Side-scrolling platformer with tile collision            |
| `raycaster`        | Wolfenstein-style first-person raycaster                 |
| `spritemark`       | Bunnymark-style sprite benchmark (SOA data layout)       |
| `postfx_demo`      | Post-processing effects showcase                         |
| `persistence`      | Save/load game state with `cart.save()` / `cart.load()`  |
| `ui_demo`          | Immediate-mode UI widgets (buttons, sliders, text input) |
| `gauntlet_clone`   | Gauntlet-inspired dungeon crawler with procedural levels |
| `map_demo`         | Tilemap API with camera, layers, levels & object queries |
| `event_demo`       | Event bus (on/once/off/emit) and system events           |
| `transition_demo`  | Screen transitions — fade, wipe, dissolve                |
| `drawlist_demo`    | Depth-sorted rendering with draw list commands           |
| `palette_fx`       | Palette remapping, fill patterns & custom fonts          |
| `synth_demo`       | Procedural sound synthesis with the synth API            |
| `collision_demo`   | Collision helpers — rect, circle, point & mixed tests    |
| `sys_explorer`     | System introspection, file I/O & clipboard               |
| `tween_showcase`   | Easing curves, tween pool, math utils & input remapping  |
| `particles_demo`   | Particle bursts, fountains, trails & render modes        |
| `touch_demo`       | Multi-touch input — finger trails and taps               |
| `editor`           | Built-in sprite, map, music, and SFX editors             |

Run any example after building:

```bash
./build/debug/dithr examples/platformer/cart.json
```

## Testing

Build and run the test suite with CTest:

```bash
cmake --preset debug
cmake --build build/debug --config Debug
cd build/debug
ctest --output-on-failure -C Debug
```

Run a single test by name:

```bash
ctest --output-on-failure -C Debug -R test_graphics
```

For a sanitized build (Linux/macOS — AddressSanitizer + UBSan):

```bash
cmake --preset asan
cmake --build build/asan
cd build/asan
ctest --output-on-failure
```

## License

This project is licensed under the terms of the [MIT License](LICENSE).
