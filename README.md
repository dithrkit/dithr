<h1>
    <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg" />
        <img src="docs/logo-light.svg" alt="dithr" width="270" height="90" />
    </picture>
</h1>

| Platform | Compiler / Toolchain   | Build                                                                                                                                                                                 | Notes                                      |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Windows  | MSVC (latest)          | [![windows](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)         | Native (multi-config)                      |
| Linux    | GCC (Debug)            | [![linux-gcc-dbg](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)   | Ninja, shared libs off                     |
| Linux    | GCC (ASan/UBSan)       | [![linux-gcc-asan](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)  | Address + UB sanitizers                    |
| Linux    | GCC (Scalar)           | [![linux-scalar](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)    | SIMD off: scalar fallbacks                 |
| Linux    | Clang (Debug)          | [![linux-clang](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)     | Ninja, shared libs off                     |
| Linux    | GCC + lcov             | [![coverage](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=coverage)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)     | Line coverage ≥ 65 %                       |
| macOS    | AppleClang (Universal) | [![macos-universal](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml) | arm64 + x86_64; x86_64 tests under Rosetta |
| WASM     | Emscripten 5.0.6       | [![wasm](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)            | + Playwright browser smoke test            |
| —        | clang-format-22        | [![fmt](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=format)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)            | C/H formatting check                       |
| —        | clang-tidy             | [![tidy](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=tidy)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)             | Static analysis, warnings as errors        |
| —        | ESLint + Prettier      | [![jslint](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=lint)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)           | Example cart TS linting                    |

A game engine toolkit for building retro and pixel-art games. Write game logic in
TypeScript, and the engine handles rendering, audio, input, and tilemaps
through a concise built-in API. Runs natively on Windows, macOS and Linux, or
in the browser via WebAssembly.

dithr is not at 1.0 yet: a new version can change the API and the files of a cart.
The [changelog](CHANGELOG.md) marks each such change as **Breaking** and says what
to do.

## Features

- **320 x 180** default framebuffer (configurable at build time)
- **Up to 256 colours** from the cart's `palette.hex`, with draw palette, screen palette, and transparency
- **Sprite sheet** rendering with flip, stretch-blit, and 16 flags for each sprite
- **Tilemap** support with multiple maps, layers, and object queries
- **Synth sound effects & music**, made in the built-in editor and played on 4 channels
- **Built-in editor** for code, sprites, maps, sounds and music, with the game playing in the same window
- **Keyboard, mouse, and gamepad** input with a virtual action-mapping layer
- **Collision helpers** — rect, circle, point-in-shape, circle-vs-rect tests
- **Camera helpers** — set, get, reset, lerp follow
- **Event bus** for custom game events (on / once / off / emit)
- **Hot reload** — automatic JS reload on save (F5 manual trigger), with
  `_save()` / `_restore()` callbacks for state preservation
- **QuickJS-NG** JavaScript runtime with async support
- **Cart system** — a game is a `cart.json` plus assets, in a project folder or packed into one `.dithr` cart file
- **WASM build** for one-click browser deployment; the examples play in your browser at
  [dithrkit.github.io/dithr](https://dithrkit.github.io/dithr/)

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

Open your project in the editor, which rebuilds the code on save:

```bash
npx dithrkit dev
```

![The editor's map tab, with the lamplighter example open](docs/editor/map.png)

Press F5 to play the game on the editor's GAME tab. Edits to sprites, maps and sounds
show in the running game at once, and saved code reloads it, keeping its state.
PANEL, at the bottom right, opens the list of build errors and type errors (F8
goes to the next one) and the console, with the game's logs and errors.
[The Editor](docs/editor.md) says what each tab does, and F1 lists its keys.

To try it in a browser, export it for the web and serve the export:

```bash
npx dithrkit export --web
npx dithrkit serve
```

### Edit your game

Open `src/main.ts`:

```ts
export function _init(): void {
    gfx.cls(0);
}

export function _update(_dt: number): void {
    // game logic
}

export function _draw(): void {
    gfx.cls(0);
    gfx.print("hello!", 140, 87, 7);
}
```

### Export

Package your game for distribution:

```bash
npx dithrkit export --cart      # one cart file: run it with `dithr game.dithr`
npx dithrkit export --png       # the same, in a picture of a cartridge
npx dithrkit export --web       # browser-ready build
npx dithrkit export --desktop   # standalone executable (--target win32-x64,linux-x64,darwin for other systems)
```

Export builds the code first. With no target it writes the cart file, web and
desktop exports.

Web exports include a responsive pixel-art shell, user-controlled fullscreen
button, and Dithr attribution. The canvas follows `display.scaleMode`
(`"integer"`, `"letterbox"`, `"stretch"`, `"overscan"`, or `"expand"`, which
grows the game's resolution to fill phones either way up), grows up to
`display.windowWidth` × `display.windowHeight` on your own pages, and fills the
frame when embedded on portals such as itch.io or Poki, where the footer is
hidden automatically; see
[Scaling and window size](docs/cart-format.md#scaling-and-window-size). Opt in to an editable shell with:

```bash
npx dithrkit export --web --init-shell
```

This creates `web/shell.html` and configures it in `cart.json`.

### CLI reference

| Command               | Description                                                                       |
| --------------------- | --------------------------------------------------------------------------------- |
| `npx dithrkit create` | Scaffold a new project (`npm create @dithrkit` does the same)                     |
| `npx dithrkit run`    | Build and run natively                                                            |
| `npx dithrkit dev`    | Open the editor; play beside it with hot reload                                   |
| `npx dithrkit build`  | Bundle TypeScript source via esbuild                                              |
| `npx dithrkit serve`  | Serve an existing web export in the browser                                       |
| `npx dithrkit unpack` | Make a project folder from a cart with its source                                 |
| `npx dithrkit export` | Export a cart file (`--cart`, or `--png`), web (`--web`) or desktop (`--desktop`) |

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

All library dependencies (SDL3, QuickJS-NG) are fetched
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

Any final positional argument is the path to a `cart.json` file or a cart file
(`game.dithr` or `game.dithr.png`). With no argument, the player runs the one `.dithr` file beside the
executable if there is one, and otherwise `cart.json` in the current directory.

## Documentation

| Document                                   | Description                                              |
| ------------------------------------------ | -------------------------------------------------------- |
| [Getting Started](docs/getting-started.md) | Create, run, and export your first game                  |
| [The Editor](docs/editor.md)               | What is on each tab, and how to use it                   |
| [API Reference](docs/api-reference.md)     | All 19 JS namespaces with every function and constant    |
| [CLI Reference](docs/cli.md)               | SDK CLI commands and workflows                           |
| [Cart Format](docs/cart-format.md)         | `cart.json` schema and asset conventions                 |
| [Architecture](docs/architecture.md)       | Engine lifecycle, subsystem overview, design decisions   |
| [Building](docs/building.md)               | Build presets, CMake variables, WASM workflow            |
| [Code Style](docs/code-style.md)           | C coding conventions for contributors                    |
| [TS Code Style](docs/ts-code-style.md)     | TypeScript style for cart source files (ESLint/Prettier) |

## Project Structure

```
src/           C engine source and headers
src/api/       JS ↔ C API bindings (one file per namespace)
tests/         Unit tests (CTest)
examples/      Example carts
tools/         Node.js tooling (cart staging, WASM dev servers, Pages index, changelog notes)
docs/          Documentation
```

## Examples

The `examples/` directory contains playable demo carts:

| Example       | Description                                           |
| ------------- | ----------------------------------------------------- |
| `lamplighter` | Flagship game, its art, map and sound in editor files |
| `hello_world` | Minimal starter — prints text on screen               |
| `tilemap`     | Two-layer tilemap, scrolling camera and tile queries  |
| `platformer`  | Side-scrolling platformer with tile collision         |
| `spritemark`  | Bunnymark-style sprite benchmark (SOA data layout)    |
| `synth_demo`  | Procedural sound synthesis with the synth API         |
| `touch_demo`  | Multi-touch input — finger trails and taps            |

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

dithr's code, fonts and templates are under the [MIT License](LICENSE). The examples' art
and sound are under CC BY 4.0: use them for anything, with credit. dithr's logo and
cartridge design have their own terms: see
[ASSETS-LICENSE.md](https://github.com/dithrkit/dithr/blob/main/ASSETS-LICENSE.md).
The games you make with dithr are yours.
