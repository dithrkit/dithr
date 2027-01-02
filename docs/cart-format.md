# Cart Format

A **cart** is a game project consisting of a `cart.json` manifest, TypeScript
game code bundled to a single JavaScript file, and any asset files the game
needs.

## Directory layout

```
my-game/
├── cart.json               manifest
├── palette.hex             the cart's colours
├── sfx.json                synth sound effects (saved by the editor)
├── music.json              synth music patterns (saved by the editor)
├── fonts/                  the cart's own fonts, if it has any
│   └── talk.json
├── scenes/                 its 3D scenes, if it has any
│   └── village.json
├── src/
│   └── main.ts             entry point, bundled to dist/main.js
└── assets/
    └── sprites/
        └── spritesheet.png indexed sprite sheet
```

## `cart.json` schema

The SDK has the same as a JSON Schema, `schema/cart.schema.json` in
`@dithrkit/sdk`. A project made by `dithrkit create` names it in `$schema`, so an
editor such as VS Code completes the keys of `cart.json`, describes them, and
marks a value it can't take.

```jsonc
{
    "$schema": "./node_modules/@dithrkit/sdk/schema/cart.schema.json", // for your editor (optional)

    // --- Metadata (optional) ---
    "title": "My Game", // shown in window title
    "author": "Your Name",
    "version": "1.0.0",
    "description": "A short description",
    "id": "com.example.my-game", // SDL app identifier (optional)
    "label": "label.png", // art for the cartridge picture (optional, see Label art)

    // --- Display ---
    "display": {
        "width": 320, // framebuffer width  (default 320)
        "height": 180, // framebuffer height (default 180)
        "windowWidth": 960, // initial window / web size cap (default width x 3)
        "windowHeight": 540, // initial window / web size cap (default height x 3)
        "fullscreen": false, // start fullscreen on native platforms
        "vsync": true, // show frames on the display's refresh (default true)
        "bootScreen": true, // open with dithr's logo and chime (default true)
        "scaleMode": "integer", // "integer", "letterbox", "stretch", "overscan" or "expand"
        "palette": "palette.hex", // the cart's colours (see Palette below)
    },

    // --- Timing ---
    "timing": {
        "fps": 60, // target frames per second (default 60)
        "ups": 60, // fixed updates per second (default 60)
    },

    // --- Sprites ---
    "sprites": {
        "sheet": "assets/sprites/spritesheet.png", // a PNG, or a .hex file (see Sprite sheet)
        "flags": "flags.hex", // sprite flags saved by the editor (optional)
        "flagNames": ["solid", "lamp"], // what flags 0 and 1 are for (optional)
        "tileW": 8, // tile width in pixels  (default 8)
        "tileH": 8, // tile height in pixels (default 8)
        "sheetW": 128, // old: size of a .hex sheet all on one line (default 128)
        "sheetH": 128,
    },

    // --- Audio ---
    "audio": {
        "enabled": true, // false turns sound off (default true)
        "sfx": "sfx.json", // synth sound effects saved by the editor
        "music": "music.json", // synth music patterns saved by the editor
    },

    // --- Web export (optional) ---
    "web": {
        "shell": "web/shell.html",
        "toolbar": "auto", // "auto", true, or false (fullscreen button and attribution footer)
        "icon": "icon.png", // a square PNG, for the tab and a phone's home screen (see Web icon)
    },

    // --- Editor settings shared with the project (optional; exports leave it out) ---
    "editor": {
        "indent": 2, // spaces the code editor indents by, 1 to 8
    },

    // --- The game's buttons ---
    "input": {
        "mappings": {
            "left": ["KEY_LEFT", "KEY_A", "PAD_LEFT"],
            "right": ["KEY_RIGHT", "KEY_D", "PAD_RIGHT"],
            "up": ["KEY_UP", "KEY_W", "PAD_UP"],
            "down": ["KEY_DOWN", "KEY_S", "PAD_DOWN"],
            "jump": ["KEY_Z", "KEY_SPACE", "PAD_A"],
            "action": ["KEY_X", "PAD_B"],
        },
    },

    // --- JavaScript limits (optional; these are also the ceilings) ---
    "runtime": {
        "memoryLimitMB": 64, // heap limit
        "stackLimitKB": 512, // stack limit
    },

    // --- Entry point (bundled from src/main.ts by dithrkit build) ---
    "code": "dist/main.js",

    // --- Maps (map.json files from the editor) ---
    "maps": [],
    // "startMap": "cave.json", // the one the game starts on; the first by default

    // --- The cart's own fonts (optional) ---
    "fonts": ["fonts/talk.json"],

    // --- 3D scenes (optional) ---
    "scenes": ["scenes/village.json"],

    // --- The format of the cart's files (written by dithrkit create and the editor) ---
    "cartFormat": 5,
}
```

### Field reference

| Field                   | Type   | Default      | Description                                                                                          |
| ----------------------- | ------ | ------------ | ---------------------------------------------------------------------------------------------------- |
| `$schema`               | string | —            | Where an editor such as VS Code finds the schema; dithr doesn't read it, and an export leaves it out |
| `title`                 | string | `"Untitled"` | Window title and `cart.title()` return value                                                         |
| `author`                | string | `""`         | `cart.author()` return value                                                                         |
| `version`               | string | `""`         | `cart.version()` return value                                                                        |
| `description`           | string | `""`         | Not used at runtime                                                                                  |
| `id`                    | string | `""`         | SDL app identifier (reverse-DNS, e.g. `com.example.app`)                                             |
| `label`                 | string | —            | Art for the cartridge picture (see [Label art](#label-art))                                          |
| `display.width`         | int    | 320          | Framebuffer width in pixels                                                                          |
| `display.height`        | int    | 180          | Framebuffer height in pixels                                                                         |
| `display.windowWidth`   | int    | width × 3    | Window width; caps the canvas on web (see below)                                                     |
| `display.windowHeight`  | int    | height × 3   | Window height; caps the canvas on web (see below)                                                    |
| `display.scaleMode`     | string | `"integer"`  | `"integer"`, `"letterbox"`, `"stretch"`, `"overscan"` or `"expand"`                                  |
| `display.fullscreen`    | bool   | `false`      | Start in fullscreen on native platforms; web ignores it                                              |
| `display.vsync`         | bool   | `true`       | Show frames on the display's refresh (`sys.setVsync`); web always does                               |
| `display.bootScreen`    | bool   | `true`       | Open with dithr's logo and chime (see [Boot screen](#boot-screen))                                   |
| `display.palette`       | string | —            | Palette file (see [Palette](#palette))                                                               |
| `timing.fps`            | int    | 60           | Target frames per second                                                                             |
| `timing.ups`            | int    | 60           | Fixed updates per second (`_fixedUpdate` tick rate)                                                  |
| `sprites.sheet`         | string | —            | Sprite sheet, a PNG or a `.hex` file (see [Sprite sheet](#sprite-sheet))                             |
| `sprites.flags`         | string | —            | Sprite flags file, `flags.hex` (see [Sprite flags](#sprite-flags))                                   |
| `sprites.flagNames`     | array  | —            | Names of the flags, for the editor (see [Sprite flags](#sprite-flags))                               |
| `sprites.tileW`         | int    | 8            | Sprite tile width                                                                                    |
| `sprites.tileH`         | int    | 8            | Sprite tile height                                                                                   |
| `sprites.sheetW`        | int    | 128          | Old: width of a `.hex` sheet saved all on one line (see [Sprite sheet](#sprite-sheet))               |
| `sprites.sheetH`        | int    | 128          | Old: height of a `.hex` sheet saved all on one line                                                  |
| `audio.enabled`         | bool   | `true`       | `false` turns sound off                                                                              |
| `audio.sfx`             | string | —            | Synth sound effects file (see [Sound and music](#sound-and-music))                                   |
| `audio.music`           | string | —            | Synth music patterns file (see [Sound and music](#sound-and-music))                                  |
| `web.shell`             | string | —            | Custom web export shell (see the CLI guide)                                                          |
| `web.toolbar`           | string | `"auto"`     | `"auto"`, `true`, or `false` (see below)                                                             |
| `web.icon`              | string | dithr's own  | Icon of the web export (see [Web icon](#web-icon))                                                   |
| `editor.indent`         | int    | 2            | Spaces the editor indents code by, 1 to 8 (see below)                                                |
| `input.mappings`        | object | `{}`         | Button name → array of binding strings                                                               |
| `runtime.memoryLimitMB` | int    | 64           | JS heap limit; a larger value is cut to the build's ceiling (64)                                     |
| `runtime.stackLimitKB`  | int    | 512          | JS stack limit; a larger value is cut to the build's ceiling (512, and 256 in a browser)             |
| `code`                  | string | —            | Path to the bundled JS file (relative to cart.json)                                                  |
| `maps`                  | array  | `[]`         | Map file paths (see [Maps](#maps))                                                                   |
| `startMap`              | string | —            | The file in `maps` the game starts on; the first one by default                                      |
| `fonts`                 | array  | `[]`         | Font file paths (see [Fonts](#fonts))                                                                |
| `scenes`                | array  | `[]`         | 3D scene file paths (see [Scenes](#scenes)). The first one is in use when the game starts            |
| `cartFormat`            | int    | 0            | The format of the cart's files (see [Cart format](#cart-format))                                     |
| `sealed`                | bool   | —            | Written by an export without its source: it plays, and is never edited                               |

### Old names

Two members had other names. A `cart.json` with an old name still loads as it
did, and the editor gives the member its new name, where it is, the next time it
changes `cart.json` itself (the CART page, a file it names, the format). A
`cart.json` you save from the CODE tab is kept as you typed it. If a section has
both, the new name is read.

| Was                      | Is now           | Note                              |
| ------------------------ | ---------------- | --------------------------------- |
| `input.default_mappings` | `input.mappings` |                                   |
| `audio.channels`         | `audio.enabled`  | 0 was off and any other number on |

`sprites.sheetW` and `sprites.sheetH` are only for a `.hex` sheet that dithr 0.11
or earlier saved all on one line, and do nothing for any other.

### Keys dithr doesn't know

A key that dithr doesn't know does nothing: one spelt wrong, or in the wrong
section, is lost without a word. So the editor's PROBLEMS page, `dithrkit build`,
`dithrkit run` and `dithrkit export` warn of each one, and name the key it was
likely meant to be:

```text
Warning: cart.json: timing.fsp is not a setting dithr knows: is it timing.fps?
Warning: cart.json: fps is not a setting dithr knows: is it timing.fps?
```

They also warn of a key that dithr no longer reads (`display.scale`,
`display.pauseKey`, `audio.frequency`, `audio.bufferSize`, `buildCommand`), and
not of an old name. None of them refuses the cart: one made for a later version
of dithr may have a key this one doesn't know. The names of the buttons in
`input.mappings` are the game's own, and are not looked at.

### Limits

Every limit a cart can come up against, in one place. The editor's
[LIMITS page](editor.md#limits) shows how much of each the project uses.

**`cart.json`.** Values outside these limits are cut to the nearest allowed value
(or, where noted, reset to the default), with a log message for some.

| Field                           | Allowed                                                                  |
| ------------------------------- | ------------------------------------------------------------------------ |
| `display.width`, `height`       | 64×64 to 640×480, either way up; otherwise both are the default, 320×180 |
| `display.windowWidth`, `height` | 0 to 16384; 0 means 3× the framebuffer                                   |
| `timing.fps`                    | 15 to 60                                                                 |
| `timing.ups`                    | 15 to 240                                                                |
| `sprites.tileW`, `tileH`        | 4 to 64; otherwise 8                                                     |
| `input.mappings`                | 32 buttons, each with up to 8 bindings; the rest are ignored             |
| `maps`                          | 32 maps                                                                  |
| `fonts`                         | 16 fonts; the rest are not loaded                                        |
| `scenes`                        | 32 scenes; the rest are not loaded                                       |

**What the cart holds.** A file over its limit is not loaded, with a log message
that says why, unless the row says otherwise.

| What           | Limit                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Palette        | 256 colours                                                                                                |
| Sprite sheet   | 1024×1024 pixels                                                                                           |
| Sprites        | 4096; cells of the sheet past that can't be drawn as sprites                                               |
| Sprite flags   | 16 for each sprite                                                                                         |
| Map            | 1024×1024 tiles, 6 layers, 2048 objects in an object layer; all the maps' tiles together at most 64 MiB    |
| Sounds         | 256, of 32 notes each; a speed over 32 is read as 32                                                       |
| Waves          | 8 built in and 8 of the cart's own, of 64 steps                                                            |
| Music patterns | 256, each playing a sound on each of 4 channels                                                            |
| Names          | A sound's or a pattern's name is kept to 63 bytes                                                          |
| Fonts          | Letters up to 32×32 pixels: the 95 of ASCII, and up to 4096 past those                                     |
| Scene          | 64×32×64 cells, 16,384 faces that show, 1024 objects, 128 of them with light (see [Scenes](#scenes))       |
| Label art      | 640×360 pixels and 1 MiB (see [Label art](#label-art))                                                     |
| Cart file      | 4 MiB packed, picture and all; unpacked, 32 MiB for one file, 64 MiB in all and 4096 entries (folders too) |

**At run time.** These are what the engine holds at once. For the draw list,
particles, tweens, `cart.save` and JS memory, [`sys.usage`](api-reference.md#configuration)
tells a game how near it comes, and the LIMITS page's GAME column shows it while
the game plays.

| What                           | Limit                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Draw list (`gfx.dlBegin`)      | 4096 commands; the rest are not drawn, and `dlEnd` says so once                                               |
| Particles                      | 1024; `emit` makes as many as there is room for                                                               |
| Tweens                         | 256; a new one takes the slot of the one that finished longest ago                                            |
| Tween sequences and parallels  | 16, of up to 8 steps; steps past 8 are left out                                                               |
| Events                         | 128 handlers and 256 queued events; names shorter than 48 bytes                                               |
| UI layout (`ui`)               | 256 nodes in a tree, nested up to 16 deep                                                                     |
| Perf markers (`sys.perfBegin`) | 16 a frame                                                                                                    |
| Text scale (`gfx.print`)       | 1 to 16                                                                                                       |
| Gamepads                       | 4                                                                                                             |
| Touch                          | 10 fingers                                                                                                    |
| JS memory                      | 64 MiB heap and 512 KiB stack, 256 KiB in a browser (`runtime.memoryLimitMB` and `stackLimitKB` may set less) |
| `cart.save` keys and values    | 64 keys of up to 63 bytes, with values of up to 4095 bytes                                                    |
| `cart.dset` slots              | 64 numeric slots, numbered 0 to 63                                                                            |

Some of these are CMake cache variables, so a custom build may differ: the
palette, the sprites, the maps and their size, layers and objects, and the JS
heap and stack. `sys.limit()` reports them.

The stack is what functions that call each other fill. A small function can call itself about 500
times deep on a desktop and 700 in a browser, whose calls take less room; a large one, fewer. Past
that a game gets a `RangeError`. Where something can go deeper, such as a flood fill, keep a list of
what is left to do instead. `JSON.parse` and `JSON.stringify` take data about 2,000 levels deep. In
a browser a reviver or a `toJSON` can go only about 150 calls deep.

### Scaling and window size

`display.width` and `display.height` set the game's resolution: any size from
64×64 to 640×480, or to 480×640 for a game held upright. A larger one, or a smaller
one, plays at 320×180 instead; the editor lists it in PROBLEMS, and `dithrkit build`,
`run` and `export` stop with an error. Some sizes to start from:

| Size    | Shape | Whole-number scales                             |
| ------- | ----- | ----------------------------------------------- |
| 320×180 | 16:9  | The default. 4× on 720p, 6× on 1080p, 12× on 4K |
| 640×360 | 16:9  | 2× on 720p, 3× on 1080p, 6× on 4K               |
| 320×240 | 4:3   | 4× on 1080p, with bars all round                |
| 640×480 | 4:3   | 2× on 1080p, with bars all round                |

The framebuffer is scaled up or down to the available space using
`display.scaleMode`:

| Mode          | Behaviour                                                                         |
| ------------- | --------------------------------------------------------------------------------- |
| `"integer"`   | Default. Whole-number scales for uniform pixels; below 1× it scales down smoothly |
| `"letterbox"` | Largest aspect-correct size at any (non-integer) scale                            |
| `"stretch"`   | Fills the whole area, distorting the image if the aspect ratio differs            |
| `"overscan"`  | Fills the whole area keeping the aspect ratio, cropping the overflowing edges     |
| `"expand"`    | Fills the whole area: the framebuffer grows to its shape (see below)              |

`display.windowWidth` and `display.windowHeight` set the size of the area the
game is scaled into. They default to 3× the framebuffer (960×540 for 320×180).
If only one is set, the other follows the framebuffer's aspect ratio. A size
that is not a multiple of the framebuffer, or has a different aspect ratio, is
fine: integer and letterbox modes show bars around the image.

- **Native:** the initial window size. On a display it doesn't fit, the window opens
  at the largest whole multiple of the framebuffer that does. Players can still
  resize the window, and `--window WxH` or `sys.setWindowSize(w, h)` change it.
- **Web, top-level page** (your own site, GitHub Pages): the most the canvas
  grows to. It shrinks to fit smaller browser windows.
- **Web, inside an iframe** (itch.io, Poki, or any embed): the canvas fills the
  frame the host gives it, ignoring the window size.
- **Fullscreen:** fills the screen using the scale mode, ignoring the window
  size.

On the web the canvas is sized to the scaled image, so the toolbar always sits
directly below it, and the game is centered in the page. Integer and letterbox
canvases match the image exactly; stretch and overscan canvases fill the
available area.

On the web, integer mode also counts whole steps in device pixels and takes
them when they give a larger image than whole CSS pixels: a 2x display with
room for 2.6x shows the game at 2.5x, five screen pixels to each game pixel.
On a touch screen (a phone or tablet,
whose primary pointer is coarse), integer mode instead fills the space like
letterbox: a phone has too little room for whole steps to be worth the bars,
and with several device pixels to each game pixel the uneven sizes are hard to
see.

### Expand mode

With `"scaleMode": "expand"` the game's resolution follows the screen, so it
fills a phone held either way, a tablet or an ultrawide monitor without bars,
cropping or stretching. `display.width` and `display.height` become the
smallest screen the game gets:

- The cart's size is turned to the screen's shape, its longer side along the
  screen's longer side. A 320×180 game held upright gets at least 180×320, so
  a game pixel is the same size whichever way a phone is held.
- It is shown at the largest whole number of physical pixels per game pixel
  at which that size fits, and the framebuffer then grows to fill the screen at
  that scale, up to twice the cart's size on each side.
- A screen too small for 1× gets the cart's size, scaled down to fit.

| Screen (physical pixels)    | Game screen for a 320×180 cart |
| --------------------------- | ------------------------------ |
| 1920×1080 monitor           | 320×180 at 6×                  |
| 2532×1170 phone, sideways   | 422×195 at 6×                  |
| 1170×2532 phone, upright    | 195×422 at 6×                  |
| 2360×1640 tablet            | 337×234 at 7×                  |
| 3440×1440 ultrawide monitor | 430×180 at 8×                  |

A game in expand mode must draw for the size it has: read `sys.width()` and
`sys.height()` each frame rather than fixed numbers, place its HUD from the
screen's edges, and handle a view larger than its level. The `sys:resize`
event fires whenever the size changes, such as when a phone turns or a window
is resized. A new size starts from a cleared screen with the clip rectangle
reset, so draw the whole screen every frame and set a clip where you draw. A
size change the game asks for itself, with `sys.setWindowSize(w, h)`, takes effect
before its next frame. On the web the canvas fills the space it is given, and in
the editor the game fills the GAME tab, or its own window.

### Boot screen

A game opens with dithr's boot screen: stars come out, and a shooting star writes the logo to a
chime. It takes about four seconds. Any key, button, click or tap skips it, and the game does not
see that press. The game's code has run and its `_init` has been called by then, but its first
`_update`, its first frame and its sound wait until the boot screen gives way. An error in the code
shows at once.

It shows when a player opens the game: with `dithrkit run`, in a desktop export and on a web page.
It does not show when you press RUN in the editor, after a hot reload or `sys.restart()`, or with
`--headless` or `--frames`.

On a web page it plays while the game loads. The game starts as it ends, or as soon as the game is
there if that takes longer. After four seconds four dots under the logo show that loading goes on.
A player who skips it before then sees the logo and the dots, without sound. Most browsers play no
sound on a page until the player has touched it, so the chime is often not heard there. A
[shell of your own](cli.md#dithrkit-export) has the boot screen if its canvas has the
`data-dithr-boot` attribute, as the default shell's has. A shell made with an earlier version
doesn't, and keeps its own loading screen.

A cart with `audio.enabled` off opens in silence. The chime follows the volume that `_init` sets
with `sys.setVolume`, except on a web page, where it plays before the game is there.

`"bootScreen": false` in `display` leaves the boot screen out. dithr 0.17 and earlier have none and
ignore the key. A web build of the engine with a cart built in (`DTR_WASM_CART_DIR`) always has it: its
page can't read `cart.json`.

### Web toolbar

`web.toolbar` controls the default web shell's footer with the Fullscreen
button and the "Made with Dithr" link:

| Value              | Behaviour                                          |
| ------------------ | -------------------------------------------------- |
| `"auto"` (default) | Shown on a top-level page, hidden inside an iframe |
| `true`             | Shown except in fullscreen                         |
| `false`            | Always hidden; the canvas gets the full height     |

In fullscreen the toolbar is always hidden, so the game gets the whole screen,
and a small, faint ✕ button in the top right corner leaves fullscreen instead.
On a desktop, Esc leaves it too.

A game opened from a phone's home screen, or installed as a program, has no
toolbar either, whatever the value: its page is all game.

Portals provide their own fullscreen controls and may not allow outbound links,
so `"auto"` hides the footer in their iframes. Any other value fails the export.

### Web icon

`web.icon` names a square PNG in the project: the icon of the web export, in the
browser's tab and on the home screen of a phone that
[installs the game](cli.md#installing-a-web-export).

- **Size:** 16 to 512 pixels a side. Export makes the sizes phones ask for, 180, 192
  and 512 pixels. Pixels stay sharp at the largest if its side is a multiple of the
  picture's, as with 16, 32, 64 or 128.
- **Corners:** phones round them, or cut the icon to a circle. Keep what matters away
  from them.
- **Clear parts** get the page's near-black.
- **Without one** the game has dithr's icon.

The picture isn't part of the game: exported carts leave it out, except those made with
`--source`.

### Editor settings

The `editor` section holds the editor's settings that everyone working on the
project should share, so it is committed with the project. The runtime does
not read it, and `dithrkit export` leaves it out of the exported `cart.json`.

| Field    | Default | Description                                                           |
| -------- | ------- | --------------------------------------------------------------------- |
| `indent` | 2       | Spaces Tab indents code by in the editor, 1 to 8; other values give 2 |

The editor's personal settings are kept elsewhere: those for one project in
its git-ignored `.dithr/` folder, and those for every project, such as the UI
scale and the code's text size, in `dithr/editor.json` in the operating
system's user settings folder (see the CLI guide).

### Maps

`maps` lists map files, relative to `cart.json`. The first is the current map
at start, unless `startMap` gives the file of another. `map.load(name)` switches
to one by its `name` (a file without one is named `map_<index>`, counting
from 0).

```json
{
    "maps": ["title.json", "cave.json"],
    "startMap": "cave.json"
}
```

`startMap` has the path as `maps` has it. One that is not in `maps` is ignored
with a log message. If its file can't be loaded, the game starts with no map, as
it does when the first one's can't. In the editor it is set with `Start` in MAP SETTINGS.

Map files use the format the editor saves (`map.json`): what `map.data()` returns,
without its tile size. Other extensions are skipped with a log message.

```json
{
    "name": "start",
    "width": 4,
    "height": 2,
    "layers": [
        {
            "name": "ground",
            "type": "tilelayer",
            "data": [1, 1, 1, 1, 0, 2, 2, 0]
        },
        {
            "name": "things",
            "type": "objectgroup",
            "objects": [
                {
                    "name": "player_spawn",
                    "type": "spawn",
                    "x": 16,
                    "y": 32,
                    "w": 8,
                    "h": 8,
                    "props": {}
                }
            ]
        }
    ]
}
```

`width` and `height` are required (1–1024 cells). A tile layer's own `width` and
`height` default to the map's, and its `data` holds exactly `width × height` tile
indices, row by row; a layer without `data` starts empty.
Every object field is optional (a `null` number counts as missing), and `props`
must be an object. A map has at most 6 layers, of both kinds together, and an
object layer at most 2048 objects. A file that breaks any of these rules is
skipped with a log message, and its slot stays empty.

A map has no tile size of its own: its tiles are the cart's sprites, `sprites.tileW`
by `sprites.tileH` pixels. `map.data()` gives them as `tileW` and `tileH`. Map
files saved by dithr 0.15 or earlier have a `tileW` and a `tileH` too, which are not
read, and saving the map in the editor leaves them out.

A map can also have `roomW` and `roomH`, the size in tiles of one room (1–1024
each). The editor sets them in MAP SETTINGS and shows where each room ends. The
engine does nothing with them: your code reads them from `map.data()`. Leave both
out for a map with no rooms. A wrong size is ignored with a log message.

### Fonts

`fonts` lists the files of the cart's own fonts. Each is a JSON file, and
`gfx.font` uses the font by the `name` in it:

```json
{
    "name": "talk",
    "height": 7,
    "letters": {
        " ": { "width": 2, "rows": "00 00 00 00 00 00 00" },
        "H": { "width": 4, "rows": "90 90 f0 90 90 90 00" },
        "i": { "width": 1, "rows": "80 00 80 80 80 80 00" }
    }
}
```

| Field      | Needed | Description                                                                                                                                                         |
| ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`     | Yes    | What `gfx.font` calls it, up to 31 bytes. Not `xs`, `sm`, `md`, `lg`, `xl`, `mavee` or `mavee mono`                                                                 |
| `height`   | Yes    | Rows in each letter, 1 to 32. It is the line height too                                                                                                             |
| `letters`  | Yes    | The regular letters, by character                                                                                                                                   |
| `bold`     | No     | The bold letters, in the same form. Without it the font has no bold                                                                                                 |
| `italic`   | No     | `{ "right": 2, "left": 5 }` slants the letters: rows above row `right` move a pixel right, rows from row `left` on move one left. Without it the font has no italic |
| `gap`      | No     | Empty pixels after each letter, 0 to 16. The default is 1                                                                                                           |
| `width`    | No     | Gives every letter this width, 1 to 32. Pixels past it are cut off, and the letters' own widths are ignored                                                         |
| `baseline` | No     | The row that letters stand on, counted from the top. The box for a missing letter ends there. The default leaves a sixth of the height below it                     |
| `lines`    | No     | Where the editor draws its guides. The engine does nothing with them                                                                                                |
| `more`     | No     | Letters past ASCII that are still to be drawn, as one string: `"âçî"`. The editor shows them in gray. The engine does nothing with them                             |

- **A letter** has a `width` from 1 to 32, and `rows`: one hex number for each row,
  from the top, with two digits for every 8 pixels. The first bit is the leftmost
  pixel, so `90` is `#..#`. They are the rows of a BDF file.
- **The characters** are the 95 printable ASCII ones, and any up to 4096 past those, from
  U+00A0 on: `"é"`, `"Ж"` or `"か"`. The key is that one character. A key of two or more
  is ignored, and so are the letters past 4096, those with the highest code points.
- **A letter past ASCII with a mistake in it** is left out, with a log message, and the
  rest of the font is loaded. dithr 0.17 and earlier ignored these letters.
- **A missing letter** shows as a box with an X in it. A small letter uses its
  capital first, in every script that has them. The Turkish `ı` uses `I` in a font with
  at least one letter past ASCII. A missing space is empty, a third as wide as the font
  is high.
- A file that breaks a rule is skipped, with a log message that says which. So is
  one with the name of a font before it in the list. If that happens while the
  game runs, it keeps the font that the file had before.

### Scenes

`scenes` lists the files of the cart's 3D scenes. Each is a JSON file, and
`scene.load` uses the scene by the `name` in it. One without a name is called
`scene_0`, `scene_1` and so on, by its place in the list.

```json
{
    "name": "yard",
    "light": { "sky": 120, "sun": 120, "sunYaw": 2.5, "sunPitch": 0.9 },
    "blocks": [
        [0, 2, 2, 1, 0, 2, 2],
        [1, 2, 2, 3, 0, 2, 2]
    ],
    "parts": [
        {
            "name": "ground",
            "size": [4, 2, 2],
            "cells": [1, 1, 1, 1, 1, 1, 1, 1, 0, 2, 1, 0, 0, 0, 0, 0]
        },
        {
            "name": "sign",
            "size": [1, 1, 1],
            "at": [
                [0, 1, 1],
                [3, 1, 0, 1]
            ],
            "faces": [[9, 2, 0, 16, 8, 0, 0, 16, 16, 8, 8, 0, 16, 0, 8, 8, 8, 0, 0, 8, 0, 8]]
        }
    ],
    "objects": [
        { "name": "start", "x": 1.5, "y": 1, "z": 1.5 },
        { "name": "lamp", "x": 3.5, "y": 1, "z": 1.5, "tile": 12, "light": 200 }
    ]
}
```

A cell is a cube with sides of 1. `x` goes right, `y` up and `z` towards you. A
tile is numbered as in a map: one more than its sprite, and 0 is none. Every
member may be left out, but for the `size` of a part.

| Member    | Description                                                                         |
| --------- | ----------------------------------------------------------------------------------- |
| `name`    | What `scene.load` calls it, up to 63 bytes                                          |
| `light`   | The light that is everywhere, and the sun's. Daylight without it                    |
| `blocks`  | The kinds of block there are. Cells have their numbers, from 1 on                   |
| `parts`   | Boxes of cells, and faces of their own. A part can stand in many places             |
| `objects` | Points with a name and properties, for the game. They may have a picture, and light |

**Light.** Light is from 0 to 255, as `gfx.light` has it, and a tint is too. What
adds up to more than 255 is full light.

| Member of `light`    | Default  | Description                                                                                        |
| -------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `sky`, `skyTint`     | 120, 0   | The light that is everywhere, under a roof and in shadow too. What faces up gets 1.4 times as much |
| `sun`, `sunTint`     | 120, 0   | The light on a face that is turned to the sun. Blocks throw shadows                                |
| `sunYaw`, `sunPitch` | 2.5, 0.9 | Where the sun stands: a camera turned this far, in radians, looks straight at it                   |

**Blocks.** Each is seven numbers: its shape, and the tiles of its right, left,
top, bottom, front and back.

| Shape      | What it is                                                                              |
| ---------- | --------------------------------------------------------------------------------------- |
| 0          | A cube                                                                                  |
| 1, 2, 3, 4 | A slope, high on its right, left, front or back. Its top tile is on the slope           |
| 5, 6, 7, 8 | A diagonal wall: its right front, left front, right back or left back corner is cut off |

The slanted side of a diagonal wall has the tile of its right or its left, whichever is cut off.
A tile is upright on the sides. On a slope its top edge is on the high side.

**Parts.**

| Member of a part   | Description                                                                                                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`             | What it is called, up to 63 bytes. No two parts have the same name. One without a name is called `part_0`, `part_1` and so on, by its place in the list                                                                                        |
| `size`             | Needed: its width, height and depth in cells, at most 64, 32 and 64                                                                                                                                                                            |
| `at`               | The places it stands at: `[x, y, z]` of its lowest corner, and after them how many quarter turns to the left, 0 to 3. Without it, once at 0, 0, 0                                                                                              |
| `pivotX`, `pivotZ` | What `scene.move` turns it about, in cells from its corner, with fractions. Its middle unless given; a door has it at its hinge                                                                                                                |
| `cells`            | The number of a block for each cell, 0 for an empty one: along `x` first, then `z`, then `y`, so it goes floor by floor. Without it they are all empty                                                                                         |
| `halves`           | Cells of eight half-size cubes: `[x, y, z, ...]` and eight numbers of blocks that are cubes, in the order of `cells`. They replace what `cells` has there                                                                                      |
| `faces`            | Flat tiles at any place. Each is 22 numbers: a tile, 1 or 2 for the sides it shows from, and for each of its 4 corners, clockwise from the front, `x, y, z` in sixteenths of a cell and the pixel of the tile that is there, from its top left |

Sides that touch in one part are left out. So are the sides with tile 0, and what is behind such a
side shows. Two parts that touch keep the sides between them. A loose face may
lie flat on a block, as a banner on a wall: it is in front of the block.

**Objects.**

| Member of an object | Default | Description                                                                                                  |
| ------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `name`, `type`      | `""`    | For the game, up to 63 bytes each                                                                            |
| `x`, `y`, `z`       | 0       | Where it is, in cells, with fractions                                                                        |
| `tile`              | 0       | Its picture, which stands there and turns to the camera                                                      |
| `w`, `h`            | 1       | The size of the picture in tiles. A tile is as large as a cell                                               |
| `light`, `tint`     | 0       | The light it gives, at most 4096. Over 255, more of what is around it is in full light                       |
| `reach`             | 6       | How far that shines, in cells, at most 64                                                                    |
| `lightY`            |         | How far above the point the light is. Three quarters of the picture's height, or 0 without one, unless given |
| `props`             |         | The game's own properties, an object                                                                         |

- **Limits.** A scene is 64 cells wide, 32 high and 64 deep, and its parts stand inside that. It
  has at most 16,384 kinds of block, 256 parts in 1024 places, 1024 objects, and 128 objects that
  give light. Its parts have at most 262,144 cells, and 1,048,576 counting each place.
- **Faces.** There can be at most 16,384, with those of hidden parts. The rest are left out, with a log message.
- **Lamps.** At most 16 light one face: those that are strongest there.
- A file that breaks a rule is skipped, with a log message that says which.

### Palette

`display.palette` names the cart's palette file, `palette.hex` by
convention, relative to `cart.json`. It uses the format Lospec palettes are
downloaded in: one colour per line as six hex digits, `rrggbb`.

```text
000000
1d2b53
7e2553
008751
```

- Line _n_ (counting from 0) is colour _n_, the number drawing functions
  take. A file holds 1 to 256 colours.
- A `#` before the digits, blank lines and spaces around a colour are
  allowed, and so are LF, CRLF or CR line endings and a UTF-8 byte order mark.
  Any other line rejects the whole file, which is skipped with a log message.
- Slots after the file's last colour are black.
- A PNG sprite sheet is matched to the file's colours only. Its transparent
  pixels become colour 0.
- The drawing colour starts as the lightest colour in the file, the first
  if several tie. Reloading the file during development keeps the colour the
  cart is drawing with.
- Colour 0 is transparent when sprites are drawn, until `gfx.palt(0, false)`
  says otherwise. Many downloaded palettes start with a colour you will want
  to draw, so put the colour you use for transparency, often black, on the
  first line.
- `gfx.palSet(index, rgb)` changes a colour while the game runs. The file's
  colours come back when the cart's assets reload during development.

A cart without `display.palette` gets black (colour 0) and white (colour 1);
every other slot is black.

The engine's own screens, such as the runtime error screen and `sys.drawFps`, are drawn in the editor's colours, not the cart's palette.

### Sound and music

`audio.sfx` and `audio.music` name the files the editor's sound and music
editors save, `sfx.json` and `music.json`, relative to `cart.json`. They fill
the synth's 256 sound effect slots and 256 music patterns when the cart starts,
and again when the files change during development. Slots a file leaves out
are empty.

- `sfx.json` is an array of `{ "i", "n", "s", "ls", "le", "env", "nm" }`: the slot (0–255),
  32 notes as `[pitch 0–96, waveform 0–15, volume 0–7, effect 0–7]`, the speed
  (1–32, default 8; larger values are
  read as 32), and the loop start and end notes (0–31, default 0; an end of 0
  is no loop). The notes before the loop play once, those after it never.
  `env` is the envelope that shapes every note, `[attack, decay, sustain,
release]` as `synth.set` takes it (0–255 each); left out, there is none.
  An entry `{ "w", "v", "nm" }` in the same array is one of the cart's own
  waves: its number (8–15), and one turn of it as 64 steps from -127 to 127. A
  note uses it by its number. Its `nm` is for the editor alone.
- `music.json` is an array of `{ "i", "ch", "f", "nm" }`: the pattern (0–255), the
  sound effect each of the 4 channels plays (0–255, or -1 for none), and what
  happens when the pattern ends (`f`): 0 or absent goes on to the next
  pattern, 1 does the same and marks a loop start, 2 jumps back to the nearest
  loop start above (or pattern 0), and 3 stops.

`nm` is the name that `sfx.play` or `mus.play` can call it by, up to 63 bytes.
It can be left out. Other keys are ignored. A file that breaks these rules is
skipped with a log message.

### Binding string format

Each binding string in `input.mappings` has one of these forms:

| Format            | Examples                         | Description    |
| ----------------- | -------------------------------- | -------------- |
| `KEY_<name>`      | `KEY_LEFT`, `KEY_SPACE`, `KEY_Z` | Keyboard key   |
| `PAD_<button>`    | `PAD_A`, `PAD_L1`, `PAD_START`   | Gamepad button |
| `PAD_AXIS_<axis>` | `PAD_AXIS_LX`, `PAD_AXIS_RY`     | Gamepad axis   |
| `MOUSE_<button>`  | `MOUSE_LEFT`, `MOUSE_RIGHT`      | Mouse button   |
| `TOUCH_<finger>`  | `TOUCH_0`, `TOUCH_1`             | Touch point    |

A stick presses its action once it is moved a quarter of the way. For another
distance, bind it with [`input.map`](api-reference.md#input--virtual-actions).

`TOUCH_0` presses its action while the first finger is down, wherever it is on the
screen, and `TOUCH_1` while a second one is that was put down beside it. They go up to
`TOUCH_9`. A finger keeps its number until it is lifted.

## Sprite sheet

The sprite sheet is a standard PNG image. Sprites are indexed left-to-right,
top-to-bottom in tile-sized cells. For example, with 8×8 tiles on a 128×128
sheet, sprite index 0 is the top-left 8×8 tile, index 1 is the next tile to
the right, and so on.

The image is decoded into an indexed pixel buffer: each pixel becomes the
nearest colour in the cart's [palette](#palette).

A sheet is at most 1024×1024 pixels, as a PNG or as a `.hex` file. A larger one is
not loaded: the game starts with no sprites, and the console says which file was
refused. That size holds the 4096 sprites there can be when they are 16×16 pixels or
less, 1024 sprites of 32×32, and 256 of 64×64.

The sheet can also be a `.hex` file, as the editor saves it. It holds colour
numbers, not colours, so it needs no matching:

- Each pixel is two hex digits, its colour number from `00` to `ff`, with no
  separators.
- Each line is one row of pixels, from the top, and pixels run left to right.
  The lines are all the same length, and they give the sheet its size: 128 lines
  of 256 digits are a 128×128 sheet. A change to a sprite changes only the lines
  it is on, so version control shows and merges it as it does code.
- Whitespace at the end of the file is allowed. A line of another length, or any
  other character, rejects the file. So does a number of lines that is not a
  whole number of tiles, as when a merge loses one, unless it is
  `sprites.sheetH`.
- A sheet all on one line, as the editor saved it up to 0.11, loads too. Its size
  is `sprites.sheetW` × `sprites.sheetH` (128×128 by default), so it holds
  exactly `sheetW × sheetH × 2` digits. The editor writes it with a line for
  each row the next time it saves the sheet. Earlier versions of dithr can't read
  a sheet with more than one line.
- Sprites are numbered as for a PNG, in `tileW` × `tileH` cells. A sheet holds at
  most 4096 sprites in the default build; cells past that can't be drawn as
  sprites.

### Sprite flags

Each sprite has 16 flags, numbered from 0, which `gfx.fget`, `gfx.fset`,
`map.flag` and `map.hits` use. `sprites.flags` names the file they are in, saved by the editor
as `flags.hex`:

- Four hex digits for each sprite, in sprite order. The four are one number, whose
  lowest bit is flag 0: `0001` is flag 0 alone, `8000` flag 15 alone.
- The file lists the first 1024 sprites, 4096 digits in all, or every one of the
  4096 there can be, 16384 digits. In the short form the others have no flags. The
  editor writes the long one only when a sprite past the first 1024 has a flag.
- The editor writes 16 sprites to a line. A file all on one line loads too.
- A file with two digits a sprite, 2048 in all, is from dithr 0.12 or earlier,
  where a sprite had eight flags. It loads, as flags 0 to 7, and the editor writes
  it with four digits the next time it saves the flags. Those versions can't read
  a file with four digits: they skip it.
- A file of any other length, or with any other character, is skipped, and the
  flags stay clear.

`sprites.flagNames` lists names for the flags, in the order of their numbers,
with `""` for one that has none. They are for the people who draw: the editor
shows them and writes them, and the engine doesn't read them. Code uses the
numbers.

## Label art

`label` names a PNG in the project: the art on the cartridge that
`dithrkit export --png` draws. SET LABEL on the editor's GAME tab takes it from the
running game, or make it in any image program.

- **Size:** 320×180 pixels fills the label. The most is 640×360, for finer detail.
  Another shape is drawn whole, as large as fits, with the card beside it.
- **Colours:** any, not only the palette's. Clear parts show the card, which is
  nearly black.
- **Kind:** any PNG up to 1 MiB that isn't interlaced.
- **Place:** anywhere in the project but in a dot folder, `node_modules/` or
  `build/`. The path counts from `cart.json`, and is spelt exactly as the file is.
- **Without one** the cartridge gets a drawn sunset, in colours its title picks.

![A cartridge picture with Lamplighter's title screen as its art](cartridge-label.png)

The title and the author are always drawn under the art, so it doesn't need them.
The picture isn't part of the game: exports leave the file out, except those made
with `--source`.

## Cart format

`cartFormat` in `cart.json` is the format the cart's files are in, a whole
number: 5 in this version of dithr. A newer dithr may save a file in a form an
older one can't read. An older one then refuses the whole cart and says to
update, rather than skip the file, play without it, and lose what was in it
when its editor saves the file again.

- **Who writes it.** `dithrkit create` puts it in a new project. The editor
  writes it into `cart.json`, in place, once it has saved a file of the project,
  or `cart.json` itself. `dithrkit export` gives every export the current one.
  Opening or playing a project changes nothing.
- **Who reads it.** The player, `dithr-dev`, the editor and every `dithrkit`
  command refuse a cart with a newer format than they know, or with one that
  isn't a whole number of 0 or more, and say which. A cart without one is
  format 0.
- **An older format always opens.** The editor writes a file in the newest form
  when it saves it, and the format with it.
- **It rises at most once a release**, in a release that saves something an
  older one can't read. The CHANGELOG says so, under "Migrating".

| Format | Written by                            | Its files                                                             |
| ------ | ------------------------------------- | --------------------------------------------------------------------- |
| 0      | Nothing: there is no `cartFormat`     | Any form up to the version that saved them                            |
| 1      | Exports from 0.10 to 0.14             | As 0.10 saved them; from 0.13 on, also 16 flags, 128 sounds and waves |
| 2      | Projects and exports of 0.15          | 256 sounds and 256 music patterns; `input.mappings`, `audio.enabled`  |
| 3      | Projects and exports of 0.16 and 0.17 | 4096 sprites, and flags for all of them; maps with no tile size       |
| 4      | Projects and exports of 0.18          | Letters past ASCII in the cart's fonts                                |
| 5      | Every project and export since        | 3D scenes: `scenes`                                                   |

dithr 0.14 and earlier refuse a newer cart file, but not a newer project folder:
they open the project, and skip the files they can't read.

### The promise

From 1.0 on:

> A cart made with any 1.x version runs, and opens in the editor, in every later
> 1.x version. An older version refuses a newer cart, with a message, instead of
> losing what it can't read.

It holds now for formats 1 to 5. Tests keep it: `tests/carts/format-<n>/` is a
project in the forms of format _n_, with every field of `cart.json` and every
kind of file it has, and `summary.txt` beside it says what the engine loaded from
it. The projects are never edited. A later version that loads one differently, or
not at all, fails the tests. The editor opens format 1's project, saves every file
of it in the forms of now, and the engine must load the same from what it wrote.

The format rises by these rules:

- **It rises** when a version saves a file, or a member of `cart.json`, in a
  form an older version reads wrongly or skips. A new key that an older version
  can do without doesn't raise it: the older one
  [warns of it](#keys-dithr-doesnt-know) and goes on.
- **At most once a release**, in the first change of the release that needs it.
  That change raises `CONSOLE_CART_FORMAT`, the SDK's `CART_FORMAT` and the
  editor's together, adds `tests/carts/format-<n>/` for the new format with its
  summary, adds a row to the table above, and says so in the CHANGELOG, under
  "Migrating".
- **An old form is read for good.** A loader may stop writing a form, never
  stop reading it. A renamed member keeps its [old name](#old-names).

## Cart files (`.dithr`)

A cart file is the whole cart in one file, for sharing and running:
`dithr game.dithr` and `dithr-dev game.dithr` run it as they run a project's
`cart.json`.

- **It is a zip archive** whose entries are compressed with deflate, or stored
  as they are when that is no larger. Its paths are the project folder's, with
  `cart.json` at the top. Any zip tool can open one. Older players refuse a
  compressed cart, with a message to export it again.
- **The player checks the whole file before running it.** It refuses
  encrypted entries, other kinds of compression, entries that overlap or lie
  outside the file, duplicate names (also names that differ only in case), a file
  and a folder of one name, a folder spelt two ways (`A/` and `a/`), names with
  `..`, `\`, `:`, a leading `/` or control characters, symbolic links, Zip64,
  and a cart over its limits: 32 MiB a file and 64 MiB in all, both unpacked,
  and 4096 entries. An entry that doesn't unpack to the size it gives, or whose
  data doesn't match its CRC-32, is refused when it is read.
- **A cart file is at most 4 MiB, picture and all.** The player refuses a larger
  one before reading it (`CONSOLE_MAX_CART_PACKED_BYTES`), and `dithrkit export`
  refuses to write one and names its largest files. It keeps games quick to
  download and small enough to attach and share.
- **Something can come before the zip**, as a zip is read from its end. The
  offsets in it count from the start of the file.
- **A cart can be in a picture.** `dithrkit export --png` writes
  `game.dithr.png`: a PNG, which is read from its start, with the zip after it.
  The player treats any file whose name ends in `.png` as a cart file, as
  downloads get renamed, and says so when the picture has no cart in it.
- **Names match exactly**, as on Linux and the web: `Sheet.png` doesn't name
  `sheet.png`.
- **`cartFormat`** in its `cart.json` is the [format](#cart-format) of its files.
  An export always says the current one. A player refuses a newer one than it
  knows, and one that isn't a whole number of 0 or more. A cart file whose
  `cart.json` can't be read is refused too.
- **It is read-only.** `sys.writeFile`, `sys.deleteFile`, `gfx.exportPNG` and
  `synth.exportWav` return `false`. Saves (`cart.save()`) still work: they are
  kept in the save folder, not in the cart.
- **It is a finished cart:** it isn't watched for changes, `dithr-dev`'s
  reload keys (F4, F5, F6) do nothing, and the editor opens project folders
  only. `dithrkit unpack game.dithr` makes a project folder from a cart file
  with its source, and refuses one that holds dot files, `node_modules/` or
  `build/`, naming the entry, or a destination that is a symbolic link.
- **Most carts come without their source.** Their `cart.json` has
  `"sealed": true`: they play, but are never unpacked or opened in the editor,
  from a cart file or a folder. `dithrkit export --cart --source` makes one with
  its source.

## The folder is the sandbox

A cart run from a folder reaches the files in the folder holding its
`cart.json`, and no others: `sys.readFile`, `sys.listFiles` and the like don't
follow a symbolic link out of it. So a lone `cart.json` in a downloads folder
exposes that folder's other files to the cart. Run carts from a folder of their
own. A game can't write the folder's project files (dot folders, `src/`,
`node_modules/`, the folder of its code file, `cart.json` and the other tooling
files); the editor can.

## Persistence

Carts can store key-value data via `cart.save()` / `cart.load()` and numeric
slots via `cart.dset()` / `cart.dget()`. Saved data persists across sessions,
on native builds and on the web (see the limits above).

A cart's saves belong to where it is, which the cart can't choose. Natively
they are kept in `save.json` in the folder
`SDL_GetPrefPath("dithr", "<title>-<hash>")`, the hash being of the cart's
absolute path: of its `cart.json`, or of its cart file. Two carts with the same
title keep separate saves, and a cart can't read another's by taking its title.
Moving or renaming a cart starts it with no saves. A desktop export's saves
follow its cart file beside the player. The folder is made when the cart first
saves: a cart that keeps nothing leaves none.

Setting the environment variable `DITHR_SAVE_DIR` to a folder keeps every
cart's save folder there instead (`<DITHR_SAVE_DIR>/<title>-<hash>/save.json`),
for a portable copy of the player. The engine's tests use it to keep their
saves in the build folder.

On the web, saves go to the browser's IndexedDB and are kept when the tab closes. A
cart's saves are keyed by the address of its cart file, so a cart served from a
different address starts with no saves.

The hash is a 64-bit FNV-1a, which keeps carts apart but is not a secret. Two
different carts with the same title at the same path (one replacing the other
in place) share saves. A save file over 2 MiB is not loaded; the largest a cart
can write is about 1.6 MiB.

## Scaffolding a new cart

```bash
npm create @dithrkit my-game
```

Templates: `blank`, `platformer`. The tool creates the directory structure, a
starter `cart.json`, a `tsconfig.json`, and a template `src/main.ts`.
