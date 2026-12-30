<h1>
    <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg" />
        <img src="docs/logo-light.svg" alt="dithr" width="270" height="90" />
    </picture>
</h1>

**A pixel-art game engine for TypeScript, with the all-in-one feel of a fantasy console.**
dithr is in the spirit of Pico-8, without its limits. One package holds everything a game
needs: editors for code, sprites, maps, fonts, sound effects and music, with the game
playing in the same window. A finished game exports to one cart file, the web, Windows,
Linux and macOS.

**[dithrkit.com](https://dithrkit.com/)** ·
[Play the examples in your browser](https://dithrkit.com/arcade/) ·
[Getting started](https://dithrkit.com/docs/getting-started/) · [The editor](https://dithrkit.com/docs/editor/) ·
[API reference](https://dithrkit.com/docs/api/)

[![build](https://img.shields.io/github/actions/workflow/status/dithrkit/dithr/ci.yml?branch=main&label=build)](https://github.com/dithrkit/dithr/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@dithrkit/sdk?label=npm)](https://www.npmjs.com/package/@dithrkit/sdk)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![The editor's map tab, with the Lamplighter example open](docs/editor/map.png)

```bash
npm create @dithrkit my-game
cd my-game
npm install
npx dithrkit dev
```

dithr is not at 1.0 yet: a new version can change the API and the files of a cart.
The [changelog](CHANGELOG.md) marks each such change as **Breaking** and says what
to do.

## Features

- **Built-in editor** for code, fonts, sprites, maps, sounds and music, with the game
  playing in the same window and edits showing in it as you make them
- **TypeScript** games, type-checked as you write, on the QuickJS-NG runtime with async support
- **Exports** to one `.dithr` cart file, a picture of a cartridge that holds the game,
  a web page, and a standalone program for Windows, Linux and macOS
- **320 x 180** screen, or the size `cart.json` gives, up to 640 x 480
- **Up to 256 colours** from the cart's `palette.hex`, with draw palette, screen palette, and transparency
- **Sprite sheet** rendering with flip, stretch-blit, and 16 flags for each sprite
- **Tilemap** support with multiple maps, layers, and object queries
- **Synth sound effects & music**, made in the built-in editor and played on 4 channels
- **Fonts** in five sizes, and up to 16 of your own
- **Keyboard, mouse, gamepad and touch** input with a virtual action-mapping layer
- **Collision helpers** — rect, circle, point-in-shape, circle-vs-rect tests
- **Camera helpers** — set, get, reset, lerp follow
- **Event bus** for custom game events (on / once / off / emit)
- **Hot reload** — saved code reloads the running game, with
  `_save()` / `_restore()` callbacks for state preservation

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

![The GAME tab, with Lamplighter playing in the editor](docs/editor/game.png)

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
| `npx dithrkit dev`    | Open the editor; play in it with hot reload                                       |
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

[dithrkit.com/docs](https://dithrkit.com/docs/) has the guides for the newest release, with a search. The files below
are for what is on this branch, which can be ahead of it.

| Document                                                | Description                                                |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| [Getting Started](docs/getting-started.md)              | Create, run, and export your first game                    |
| [Your First Game](docs/first-game.md)                   | A small game from nothing, made in the editor              |
| [The Editor](docs/editor.md)                            | What is on each tab, and how to use it                     |
| [API Reference](docs/api-reference.md)                  | All 19 JS namespaces with every function and constant      |
| [Menus and Controls](docs/uikit.md)                     | Buttons, lists and pop-ups for a game's menus: `uikit`     |
| [Light for 2D Games](docs/light.md)                     | Dark rooms with lamps and torches: `gfx.relight`           |
| [First-Person and Mode 7 Views](docs/perspective.md)    | Walls, floors and light from lines of texture: `gfx.tline` |
| [Games in More Than One Language](docs/localization.md) | Text, letters and the player's language                    |
| [CLI Reference](docs/cli.md)                            | SDK CLI commands and workflows                             |
| [Cart Format](docs/cart-format.md)                      | `cart.json` schema and asset conventions                   |
| [Architecture](docs/architecture.md)                    | Engine lifecycle, subsystem overview, design decisions     |
| [Building](docs/building.md)                            | Build presets, CMake variables, WASM workflow              |
| [Code Style](docs/code-style.md)                        | C coding conventions for contributors                      |
| [TS Code Style](docs/ts-code-style.md)                  | TypeScript style for cart source files (ESLint/Prettier)   |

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

The `examples/` directory contains playable demo carts. Each link plays one in your browser, except for
`puppy_capers`, which is not on the web:

| Example                                                  | Description                                           |
| -------------------------------------------------------- | ----------------------------------------------------- |
| [`lamplighter`](https://dithrkit.com/dithr/lamplighter/) | Flagship game: caverns dug anew each time, and a boss |
| [`hello_world`](https://dithrkit.com/dithr/hello-world/) | Minimal starter — prints text on screen               |
| [`cinderdeep`](https://dithrkit.com/dithr/cinderdeep/)   | Brogue-style roguelike: monsters, items, sight        |
| [`gravebell`](https://dithrkit.com/dithr/gravebell/)     | Top-down adventure on a map of rooms, each a screen   |
| [`ritekeeper`](https://dithrkit.com/dithr/ritekeeper/)   | Survivors-like: hold a seal for ten minutes           |
| [`keybreaker`](https://dithrkit.com/dithr/keybreaker/)   | Space shooter that teaches touch typing               |
| [`knavefall`](https://dithrkit.com/dithr/knavefall/)     | Solo card game: a dungeon in a deck of cards          |
| [`puppy_capers`](examples/puppy_capers)                  | Stealth: a museum heist by two dogs, in three minutes |
| [`spritemark`](https://dithrkit.com/dithr/spritemark/)   | Bunnymark-style sprite benchmark (SOA data layout)    |
| [`synth_demo`](https://dithrkit.com/dithr/synth-demo/)   | Procedural sound synthesis with the synth API         |
| [`touch_demo`](https://dithrkit.com/dithr/touch-demo/)   | Multi-touch input — finger trails and taps            |

Run any example after building:

```bash
./build/debug/dithr examples/gravebell/cart.json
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

This project is licensed under the terms of the [MIT License](LICENSE), except for the art, maps
and sound of some example games, which are under
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) and may not be used
commercially. [examples/LICENSE.md](examples/LICENSE.md) lists those files.

The player holds QuickJS-NG and SDL. Their licenses, with dithr's, are in
[NOTICES.txt](packages/sdk/templates/NOTICES.txt), which goes with every copy of the
player: the release archives, the npm packages and each game you export.
