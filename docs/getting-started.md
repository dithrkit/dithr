# Getting Started

This guide walks you through creating your first dithr game, from scaffolding
a project to exporting it for distribution.

## Prerequisites

- [Node.js](https://nodejs.org/) >= 22.14.0 (Node.js 26 LTS recommended)

Supported prebuilt native runtimes:

| Platform | Architecture | Baseline                            |
| -------- | ------------ | ----------------------------------- |
| Windows  | x64          | Windows 10 or newer                 |
| macOS    | universal    | arm64 and x86_64, macOS 11 or newer |
| Linux    | x64          | glibc 2.35+                         |
| Linux    | ARM64        | glibc 2.39+                         |

## 1. Create a project

```bash
npm create @dithrkit my-game
cd my-game
npm install
```

This scaffolds a project with the following structure:

```
my-game/
├── cart.json           # Game manifest (display, audio, input bindings)
├── palette.hex         # 16-colour starter palette (Pico-8's colours)
├── package.json
├── tsconfig.json
├── eslint.config.js
├── .prettierrc
├── .editorconfig
├── .gitignore
├── README.md
└── src/
    └── main.ts         # Game entry point
```

The editor saves what you draw and compose beside `cart.json`: `sprites.hex`,
`flags.hex`, a file for each map, `sfx.json` and `music.json`.

Games are written in TypeScript. `src/main.ts` is bundled to `dist/main.js`,
which is what the runtime loads.

You can also start from a template. Put options after `--`, because npm keeps
options before it for itself:

```bash
npm create @dithrkit my-game -- --template platformer  # movement and gravity
```

## 2. Run your game

```bash
npm start
```

This opens the editor on your project:

![The editor, with the files at the left and the code open](editor/code.png)

Press F5 to play. The editor goes to its GAME tab, where the game shows
`"hello, dithr!"`. Shift+F5 stops it.

- **Code** is saved with Ctrl+S, and when you play. `npm start` runs
  `dithrkit dev`, which rebuilds your `.ts` files when they are saved and
  reloads the running game.
- **Sprites, maps, sounds and music** are saved on their own a moment after
  you change them, and the running game has them at once.
- **Errors** are in the panel that PANEL opens, at the bottom right (or
  Ctrl+J). PROBLEMS lists build errors and type errors: click one, or press
  F8, to go to its line. CONSOLE lists what the game logs with `sys.log`, and
  its errors.
- **F1** walks you through the tab you are on, and lists its keys.

[The Editor](editor.md) goes through each tab, and [Your first game](first-game.md)
makes a small game with all of them.

### Trying it in a browser

To check the game in a browser, export it for the web and serve the export:

```bash
npx dithrkit export --web
npx dithrkit serve
```

This serves `build/web` at `http://127.0.0.1:8080`. Export again after changes.

## 3. Write your game

Open `src/main.ts`. The engine calls the functions it exports:

```ts
export function _init(): void {
    // Called once when the cart starts
}

export function _update(dt: number): void {
    // Called every frame with delta time in seconds
}

export function _draw(): void {
    // Called every frame — draw your game here
    gfx.cls(0);
    gfx.print("hello, dithr!", 4, 4, 7);
}
```

All engine APIs are available as globals, with no imports needed. Their types
come from the SDK, so a mistake in a call is listed under PROBLEMS, and other
code editors, such as VS Code, complete and check every call:

| Namespace   | Purpose                         |
| ----------- | ------------------------------- |
| `gfx`       | Drawing (sprites, shapes, text) |
| `map`       | Tilemaps                        |
| `scene`     | 3D scenes                       |
| `key`       | Keyboard input                  |
| `mouse`     | Mouse input                     |
| `pad`       | Gamepad input                   |
| `input`     | Virtual action bindings         |
| `cam`       | Camera                          |
| `col`       | Collision helpers               |
| `sfx`       | Sound effects                   |
| `mus`       | Music playback                  |
| `synth`     | Procedural sound synthesis      |
| `evt`       | Event bus                       |
| `tween`     | Tweening / easing               |
| `ui`        | Immediate-mode UI               |
| `sys`       | System (timing, logging, files) |
| `math`      | Math utilities                  |
| `cart`      | Cart metadata                   |
| `touch`     | Touch input                     |
| `particles` | Particle effects                |

See the full [API Reference](api-reference.md) for every function and
constant.

For a title, a pause menu or settings, the SDK has ready-made controls that work
with the keys, a gamepad, the mouse and touch. [Menus and Controls](uikit.md) has a
pause menu to copy.

### A minimal example

```ts
let x = 160;
let y = 90;
const speed = 60;

export function _update(dt: number): void {
    if (key.btn(key.LEFT)) x -= speed * dt;
    if (key.btn(key.RIGHT)) x += speed * dt;
    if (key.btn(key.UP)) y -= speed * dt;
    if (key.btn(key.DOWN)) y += speed * dt;
}

export function _draw(): void {
    gfx.cls(1);
    gfx.rectfill(math.flr(x), math.flr(y), math.flr(x) + 8, math.flr(y) + 8, 11);
    gfx.print("arrow keys to move", 4, 4, 7);
}
```

## 4. Configure your game

Edit `cart.json` to change display settings, audio, and input bindings:

```json
{
    "title": "my-game",
    "display": {
        "width": 320,
        "height": 180,
        "windowWidth": 960,
        "windowHeight": 540,
        "scaleMode": "expand"
    },
    "timing": { "fps": 60 },
    "audio": { "enabled": true },
    "input": {
        "mappings": {
            "left": ["KEY_LEFT", "KEY_A", "PAD_LEFT"],
            "right": ["KEY_RIGHT", "KEY_D", "PAD_RIGHT"],
            "jump": ["KEY_Z", "KEY_SPACE", "PAD_A"]
        }
    },
    "code": "dist/main.js"
}
```

New projects use `"scaleMode": "expand"`, so the game fills a phone held
either way and any window shape. `width` and `height` are the smallest screen
the game gets, and the screen grows from there: read `sys.width()` and
`sys.height()` instead of assuming 320×180, as the templates do. See
[Expand mode](cart-format.md#expand-mode). For a fixed-size screen with bars
around it, set `"scaleMode": "integer"`.

With input mappings defined, use `input.btn()` / `input.btnp()` in your code
instead of checking individual keys:

```js
if (input.btnp("jump")) player.vy = -4;
if (input.btn("left")) player.x -= speed * dt;
```

See [Cart Format](cart-format.md) for the full schema.

## 5. Add assets

### Sprites

Draw sprites on the editor's Sprites tab, which saves them as `sprites.hex`,
and their flags as `flags.hex`, and names both in `cart.json`:

```json
{
    "sprites": {
        "sheet": "sprites.hex",
        "flags": "flags.hex",
        "tileW": 8,
        "tileH": 8
    }
}
```

To use a PNG made in another program, put it in the project and give its path
as `sheet`. The editor opens it, and saves it as a PNG.

Draw sprites with `gfx.spr()`:

```js
gfx.spr(0, 10, 10); // sprite 0 at (10, 10)
gfx.spr(1, 20, 10, 1, 1); // sprite 1, normal size
```

### Tilemaps

Draw maps on the editor's Map tab, which saves each in a file of its own and
lists them in `cart.json`:

```json
{
    "maps": ["map.json"]
}
```

Draw and query the map in code:

```js
// The whole map from its first cell, at 0, 0 in the world: the camera scrolls it
map.draw(0, 0, 0, 0);
const spawn = map.object("player_spawn");
```

### Sound effects and music

Make sound effects and music on the editor's SFX and Music tabs. It saves
`sfx.json` and `music.json` and names them in `cart.json`:

```json
{
    "audio": { "sfx": "sfx.json", "music": "music.json" }
}
```

```js
sfx.play("jump"); // play the sound you named "jump", on a free channel
mus.play("theme"); // play the music from the pattern you named "theme"
sys.setVolume(0.5); // everything at half the volume
mus.setVolume(0.5); // the music alone; sfx.setVolume is for the sounds
```

Both take a number too: `sfx.play(0)` plays sound 0.

## 6. Lint and format

The scaffolded project includes ESLint and Prettier:

```bash
npm run lint           # check for issues
npm run lint:fix       # auto-fix issues
npm run format         # auto-format code
npm run format:check   # check formatting without changing files
```

## 7. Export for distribution

Export builds your code first, so it always exports what is in `src/` now.
`npx dithrkit export` with no target writes all three exports below.

### Cart file

```bash
npx dithrkit export --cart
```

Writes the whole cart as one file, `build/<title>.dithr`, which anyone with
dithr can run with `dithr game.dithr`. It is compressed, and doesn't hold your
source: the code in it is minified and the editor won't open it. See
[Cart files](cart-format.md#cart-files-dithr).

Use `--png` for a cart that is also a picture: `build/<title>.dithr.png` shows a
cartridge with the game's title, and [art of your own](cart-format.md#label-art) if
you like, and runs like any cart file. Share it as a file,
since sites that save pictures again remove the game.

To share the project itself, so others can learn from it, add `--source`:

```bash
npx dithrkit export --cart --source
```

This writes `build/<title>-source.dithr`. To work on one, make a project from it
with `npx dithrkit unpack game-source.dithr`, then read its `package.json` before
running `npm install`.

### Web (browser)

```bash
npx dithrkit export --web
```

Outputs a browser-ready build to `build/web/`: a player page, the runtime,
and your cart file, which the page fetches and starts. Upload the folder as it
is, or try it with `npx dithrkit serve`.

The default export includes a fullscreen button and Dithr attribution. Browser
fullscreen is always user-initiated; `display.fullscreen` applies to native
exports only. To customize the page:

```bash
npx dithrkit export --web --init-shell
```

This creates `web/shell.html`, updates `cart.json`, and leaves the shell ready
to edit. Carts that do not need web customization require no extra files.

### Desktop (standalone executable)

```bash
npx dithrkit export --desktop
```

Writes the `dithr` player and your cart file side by side in
`build/desktop/`. Started with no cart named, the player runs the cart file
beside it. Share the folder as it is: the player and the cart file go
together.

To export for other systems, name them:

```bash
npx dithrkit export --desktop --target win32-x64,linux-x64,darwin
```

This writes one archive per system in `build/desktop/` (a `.zip` for Windows, a
`.tar.gz` for the others). The players are downloaded from the npm registry the
first time and cached.

## Available scripts

| Script              | Description                            |
| ------------------- | -------------------------------------- |
| `npm start`         | Open the editor (`dithrkit dev`)       |
| `npm run build`     | Bundle `src/main.ts` to `dist/main.js` |
| `npm run lint`      | ESLint check                           |
| `npm run lint:fix`  | ESLint auto-fix                        |
| `npm run format`    | Prettier auto-format                   |
| `npm run typecheck` | TypeScript type check                  |

### SDK commands

| Command               | Description                                                                       |
| --------------------- | --------------------------------------------------------------------------------- |
| `npx dithrkit create` | Scaffold a new project (`npm create @dithrkit` does the same)                     |
| `npx dithrkit run`    | Build and run natively                                                            |
| `npx dithrkit dev`    | Open the editor; play with hot reload on save                                     |
| `npx dithrkit build`  | Bundle TypeScript source via esbuild                                              |
| `npx dithrkit unpack` | Make a project folder from a cart with its source                                 |
| `npx dithrkit serve`  | Serve an existing web export in the browser                                       |
| `npx dithrkit export` | Export a cart file (`--cart`, or `--png`), web (`--web`) or desktop (`--desktop`) |

## Updating dithr

A new version of dithr does not come with `npm update`, as it can change the files
of a project. Read the top of the
[changelog](https://github.com/dithrkit/dithr/blob/main/CHANGELOG.md) first, then run
this in the project's folder:

```bash
npm install --save-dev @dithrkit/sdk@latest
```

Everyone who works on the project should update at the same time.

## Next steps

- Make a small game from start to finish with [Your first game](first-game.md)
- See what each tab of [the editor](editor.md) does
- Add a pause menu with [Menus and Controls](uikit.md)
- Write a [game in more than one language](localization.md)
- Light a dark room with [Light for 2D Games](light.md)
- Draw a [first-person or Mode 7 view](perspective.md)
- Browse the [API Reference](api-reference.md) for all drawing, input, audio,
  and system functions
- Study the [examples](https://github.com/dithrkit/dithr/tree/main/examples)
  for working demos of each engine feature, or play them in the browser at
  [dithrkit.com/arcade](https://dithrkit.com/arcade/)
- Read the [Cart Format](cart-format.md) docs for advanced configuration
- See the [CLI Reference](cli.md) for all SDK commands and options
