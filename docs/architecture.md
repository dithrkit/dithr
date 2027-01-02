# Architecture

This document describes the high-level design of dithr for anyone reading or
contributing to the engine source code.

## Overview

dithr is a **pixel-art game engine** in the style of a fantasy console: a small,
opinionated game runtime with fixed-size framebuffer rendering, a built-in
sprite/tilemap pipeline, and a JavaScript scripting layer powered by QuickJS-NG.
The engine is written in C11 and uses SDL3 for windowing, rendering, input, and
audio.

```
                     ┌──────────────┐
                     │   cart.json  │  game assets + JS code
                     └──────┬───────┘
                            │
                     ┌──────▼───────┐
                     │   Console    │  top-level owner
                     └──┬──┬──┬──┬─┘
                        │  │  │  │
           ┌────────────┘  │  │  └────────────┐
           ▼               ▼  ▼               ▼
      ┌─────────┐   ┌─────────────┐   ┌───────────┐
      │Runtime  │   │  Graphics   │   │   Audio   │
      │(QuickJS)│   │ (Software)  │   │  (synth)  │
      └─────────┘   └─────────────┘   └───────────┘
           │
      ┌────┴────┐
      │ JS API  │
      │ Bindings│
      └─────────┘
```

## Lifecycle — SDL_MAIN_USE_CALLBACKS

The engine uses SDL's callback-driven architecture instead of a traditional
`main()` loop. SDL provides the real entry point; the engine implements four
callbacks:

| Callback         | File     | Engine function      |
| ---------------- | -------- | -------------------- |
| `SDL_AppInit`    | `main.c` | `dtr_host_create()`  |
| `SDL_AppEvent`   | `main.c` | `dtr_host_event()`   |
| `SDL_AppIterate` | `main.c` | `dtr_host_iterate()` |
| `SDL_AppQuit`    | `main.c` | `dtr_host_destroy()` |

This means:

- There is **no `SDL_Init` / `SDL_Quit`** in engine code — SDL owns the
  process lifecycle.
- There is **no `SDL_Delay`** framerate cap — SDL manages timing.
- **Restart** (`sys.restart()`) is handled by the host, which replaces the
  console and keeps the window.

In the browser, `SDL_AppInit` mounts the saved-files store (IDBFS) and
returns; `SDL_AppIterate` creates the host once the store has synced and a
cart is chosen. A build with a cart preloaded at `/cart/cart.json` runs it.
Otherwise the page chooses one: `DithrWeb` (`dithr-web.js`) fetches a cart
file the page lists, writes it to `/carts/<its address, URL-encoded>`, and
calls the exported `dtr_web_open(path)`. Only the first call counts. The
cart's saves are keyed by that path (see
[Persistence](cart-format.md#persistence)), so carts at different addresses
never share them.

## Host (`host.h` / `host.c`)

`dtr_host_t` owns what there is one of per window: the SDL window and its
renderer, the presentation (`display.scaleMode`), fullscreen, the window size,
frame pacing and the routing of input. It runs one or more **programs**, each
a console with its own texture.

- **Program 0, the main program,** fills the window using its cart's display
  settings. It is the cart in the player and the editor in the dev
  runtime (`--editor`). A main program that quits ends the process.
- **Other programs** (`dtr_host_add_program`), such as the game the editor
  plays, are drawn over the main one in a panel it reserves
  (`dtr_host_set_view`), in the main program's pixels. **Fit** uses the largest
  whole number of physical pixels per game pixel that fits, centred, and below
  1× shrinks with smooth filtering. A **fixed** scale is centred and cropped to
  the panel. One that quits is stopped; one that restarts is replaced in its
  slot.
- **The game's own window** (`dtr_host_pop_out`): the game can instead have a
  second SDL window with its own renderer, where it fills the window at the
  same scale choices. Its texture is recreated for that renderer, and the
  editor's panel is kept for its return (`view.docked`). The choice is kept for
  every game after. The window opens where it was last (`pop_rect`) if that is
  still on a display, else centred on the editor's display, and it survives
  `sys.restart()`. Closing it brings the game back to its panel, still
  playing. Closing the main window quits, which SDL does not do on its own
  while another window is open.
- **Input:** keys and text go to the focused program. Clicking in a program's
  view gives it focus, and clicking anywhere else gives it back to the main
  program. The mouse goes to the program under the pointer, or to the one a
  held button went to, in that program's pixels. A touch point stays with the
  program it went down in. Key releases go to every program. A program in its
  own window gets that window's pointer, touch and window events, and takes
  focus when its window does; the main window taking focus gives it back.
  Gamepad input goes to the newest program, which is the game while it runs,
  and each new program is handed the pads already connected.
- **Mouse lock:** a program asks for it (`lock_wanted` in `mouse.h`), and the host
  gives it at the start or end of a frame (`prv_sync_lock`) while that program has the
  keyboard, in a window that has it as well. SDL's relative mode does the rest. A locked
  mouse's events go to that program wherever the pointer would be, and its movement is
  not scaled to the window. When Esc, another window, the pause of the game or an error ends the lock,
  the program gets it back only after the next press (`lock_waits`). In a browser
  the host asks each frame whether the page still has the lock (`prv_sync_web_lock`): SDL
  doesn't tell when the browser ends it, and would take it again at the next click.
- **Pacing:** each program steps when its frame is due, by its own
  `timing.fps` (`sys.setTargetFps`), so a 30 FPS game steps every other frame of
  a 60 FPS editor. On the desktop one window waits for the display
  (`dtr_host_update_vsync`): the game's, or else the main one, unless the program
  has `display.vsync` off. When none waits, as with a hidden window or a driver that
  doesn't hold the wait, the host runs at the fastest program's rate through
  `SDL_HINT_MAIN_CALLBACK_RATE`. On the web frames follow the display
  (`requestAnimationFrame`) and programs step when due.
- **Pausing the game:** the main program can make the game stand still
  (`dtr_host_pause_game`). The host then runs no frame of it, and holds its
  console (`dtr_console_set_held`): its sound device is paused, and the time
  the pause took is not handed to the cart. Its last picture stays, at the size
  it has. Its file watcher runs on, so saved code is loaded. `dtr_host_step_game`
  runs one frame, which lasts exactly one frame of the game's rate. The game
  does not know of any of it.
- **The boot screen** (`boot.h` / `boot.c`): the player asks for it with
  `dtr_console_options_t.boot_screen`, and a cart can go without
  (`display.bootScreen`). The host holds the main program's console before
  `dtr_console_boot`, so what `_init` plays waits too, and runs no frame of it
  until the boot screen starts to give way. The game then runs under what is left
  of it. `dtr_boot_draw` is pure: it draws the picture for a time into pixels of
  its own size (`dtr_boot_fit`), whatever the cart's screen. The chime is rendered
  by the synth and has a sound device of its own, as the game's is paused.
- **The boot screen on a web page:** the player is part of what loads there, so
  `dithr-web.js` draws the same picture and plays the same chime itself. It sets
  `window.__dithrHold`, which has the host hold the cart without a boot screen of
  its own (`dtr_console_options_t.hold`), and calls the exported `dtr_web_go()`
  (`dtr_host_go`) as it gives way. `packages/sdk/lib/logo.js` and `boot-chime.js`
  hold the logo and the notes; `node tools/build-boot.js` writes them to
  `src/boot_data.h` and into `dithr-web.js`. The drawing is written twice, in
  `boot.c` and in `dithr-web.js`: change both.

The host handles window events itself (quit, resize, F11). After the programs
step it uploads each new frame to its texture and presents, then carries out
their requests to hot-reload or restart.

The console never touches the window: `sys.setFullscreen`,
`sys.setWindowSize` and `sys.textInput` go through `con->host`, which is NULL
for a console created without one (as in most tests). Only the main program may
change the main window, and a program in its own window that window (F11 too, while it has the
keys); text input is on in the focused program's window while it asks for it.

## Console (`console.h` / `console.c`)

`dtr_console_t` runs one cart and owns every subsystem it uses:

```c
typedef struct dtr_console {
    struct dtr_host *host;           // the window it is shown in, or NULL

    dtr_runtime_t *      runtime;    // JS engine
    dtr_graphics_t *     graphics;   // software framebuffer
    dtr_audio_t *        audio;      // synth playback device
    dtr_synth_store_t *  synth;      // sound effects, music and their voices
    dtr_key_state_t *    keys;       // keyboard
    dtr_mouse_state_t *  mouse;      // mouse
    dtr_gamepad_state_t *gamepads;   // gamepads (up to 4)
    dtr_touch_state_t *  touch;      // touch points
    dtr_input_state_t *  input;      // virtual action map
    dtr_event_bus_t *    events;     // JS event bus
    dtr_cart_t *         cart;       // loaded cart data
    dtr_tween_t          tween;      // managed tweens
    dtr_particles_t *    particles;  // particle pool
    dtr_scene_view_t *   scene_view; // the 3D camera and the depth of each pixel
    dtr_usage_t          usage;      // how much of each limit the game uses
    dtr_ui_t *           ui;         // ui layout context
    dtr_ui_pointer_t     ui_pointer; // which rect holds each mouse button

    // timing, flags, dimensions...
} dtr_console_t;
```

### Frame lifecycle

Each frame proceeds as:

1. **Event phase** — `dtr_host_event()` is called once per SDL event. The host
   maps pointer and touch positions through the letterbox with
   `SDL_ConvertEventToRenderCoordinates`, picks the program the event belongs
   to (see Host), and `dtr_console_event()` updates that program's keyboard,
   mouse, touch and gamepad state.
2. **Iterate phase** — `dtr_console_iterate()`, for each program whose frame
   is due:
    - Flushes the event bus, so events emitted last frame are delivered first.
    - Updates the virtual input (`dtr_input_update`), before any cart code, so
      `input.btnp` gives the same answer in `_fixedUpdate`, `_update` and
      `_draw`.
    - Runs the fixed-update accumulator: calls `_fixedUpdate(dt)` 0–8 times
      at a constant step size determined by `timing.ups`, the nearest whole
      number of steps, with the remainder carried (`dtr_console_fixed_steps`).
      Presses are held for the fixed steps, so each step's `btnp` reports
      the presses since the step before.
    - Calls the JS `_update(dt)` callback.
    - Calls the JS `_draw()` callback.
    - Drains pending promise jobs, then copies the current key, mouse, touch and
      gamepad state to previous (for `btnp` detection).
3. **Present phase** — the host converts each new framebuffer to its
   program's texture, draws the main program and then the others in their
   panels, and presents.

## Runtime (`runtime.h` / `runtime.c`)

Wraps QuickJS-NG with:

- **`dtr_runtime_eval`** — evaluate a JS source string.
- **`dtr_runtime_call`** — call a global JS function by cached `JSAtom`.
- **`dtr_runtime_drain_jobs`** — execute pending microtasks (Promises).
- **Error overlay** — on exception, the error message and line number are
  captured and rendered on-screen. Further JS calls are blocked until
  `dtr_runtime_clear_error` is called.

The console pointer is stored as the QuickJS context opaque, allowing every
API binding to reach the full engine state via
`JS_GetContextOpaque(ctx)`.

## Graphics (`graphics.h` / `graphics.c`)

All rendering is **software**. The graphics subsystem owns:

- A flat `uint8_t` framebuffer (`fb_width * fb_height`).
- A 256-entry palette (each entry is `{ r, g, b, a }`).
- A sprite sheet, from a PNG (decoded by SDL3) or a `.hex` file, as an indexed
  pixel buffer.
- 16 flags for each sprite, as a `uint16_t`.
- Draw state: current colour, camera offset, clip rectangle, cursor position,
  draw palette (colour remapping), transparency mask, 4×4 fill pattern, and the
  part of the sheet or the map layer that `gfx.tline` draws from, and where the light on
  it comes from. A map layer is kept as its numbers only and looked up for each line, as a
  cart can remove a map at any time.
- The light's table (`gfx.shades`) and light map, which are copies of the cart's arrays. A hot
  reload leaves them as the new code set them, as it does the sheet.

The `gfx` JS namespace maps directly to `dtr_gfx_*` C functions. The API
resolves a colour argument of `-1` to the current draw colour, so omitting a
colour parameter uses whatever was last set with `gfx.color()`.

### Sprite rendering fast path

`dtr_gfx_spr` has three code paths:

- **Default-state path** — a single-tile (1×1) sprite with no fill pattern,
  no colour remapped in the draw palette and only colour 0 transparent (or
  none). Rows are copied from the sheet 16 or 8 pixels at once
  (`prv_blit_key0`, or `memcpy` when nothing is transparent), with no table
  lookup. The graphics state counts remapped and transparent colours as
  `gfx.pal` / `gfx.palt` change them, so choosing this path costs two
  compares. `dtr_gfx_map_draw` uses the same row copies.
- **Fast path** — a single-tile sprite with no fill pattern in any other
  palette state. Source coordinates are guaranteed in-range by the clipping
  math, so per-pixel bounds checks are eliminated. Transparency and palette
  remap use local pointers for better code generation.
- **General path** — for multi-tile sprites and/or when a fill pattern is
  active. The fill pattern row bits are pre-shifted once per scanline to
  avoid recomputing the bit position on every pixel.

### Framebuffer flip

`dtr_gfx_flip_argb_to` converts the 8-bit indexed framebuffer to ARGB for
texture upload. A 256-entry LUT is built once per frame from the screen
palette, then applied 8 pixels at a time: one 64-bit load of the framebuffer
gives 8 indices, each looked up and stored. On the 320×180 (57 600 pixel)
default framebuffer that takes about 7 µs on an Apple M-series core.

The engine's own screens (the runtime error screen, the hot-reload toast and
`sys.drawFps`) are drawn into a separate overlay layer
(`dtr_gfx_overlay`) with its own draw state and the editor palette: 16 fixed
colours (`dtr_overlay_color_t`), where colour 0 is see-through. The flip draws
the overlay's set pixels over the converted frame, so these screens look the
same whatever the cart's palette. The overlay is cleared at the start of each
frame and costs nothing on frames that do not use it. The editor draws its
interface into the same layer (see below); the engine resets the layer's
camera, clip and colours before drawing a screen of its own into it.

## Input

Input comes in two kinds of state, and the JS namespaces expose both.

1. **Raw state** — `dtr_key_state_t`, `dtr_mouse_state_t`,
   `dtr_gamepad_state_t` and `dtr_touch_state_t` (`touch.c`) track the current
   and previous frame for `btn` (held) and `btnp` (just pressed) queries.
   Touch also tracks each finger's position, movement and pressure.
2. **Virtual actions** — `dtr_input_state_t` maps named actions (e.g.
   `"jump"`) to up to 8 bindings (keyboard key, gamepad button, gamepad
   axis, mouse button or touch). Bindings are defined in `cart.json` or at
   runtime via `input.map()`.

The `key.*`, `mouse.*`, `touch.*`, `pad.*` and `input.*` namespaces expose
these to game code.

## Audio (`audio.h` / `audio.c`)

All sound comes from the synth. `audio.c` opens one SDL playback device
(`synth_device`) and sets its gain from the master volume.

- **Synth** (`synth` namespace) — each of the 4 voices is an SDL audio stream
  whose callback generates samples, bound to `synth_device`. SDL mixes the
  bound streams.
- **Sound effects** (`sfx` namespace) — plays SFX slots on those voices,
  picking a free channel when asked.
- **Volumes** — the master volume is the device's gain. The volumes of the sounds
  and of the music (`sfx.setVolume`, `mus.setVolume`) are in each voice's callback, which
  knows what it plays. A change ramps, and a voice that fades out gets no louder.
- **Music** (`mus` namespace) — the music player below.
- **Synth data and music** — `audio.sfx` and `audio.music` in `cart.json` load
  the editor's `sfx.json` and `music.json` (`synth_json.c`) into the synth's
  256 SFX slots and 256 music patterns. The music player in `api/synth_api.c`
  starts each pattern's SFX on the 4 pattern voices. The voices count samples on
  the audio thread and start the next pattern on the sample the last one ends; the
  main thread readies it, once per frame. The console's frame time is the clock only
  when there is no audio device.

## Event Bus (`event.h` / `event.c`)

A lightweight pub/sub system:

- Up to 128 registered handlers and 256 queued events.
- Events are **queued** by `emit()` and **dispatched** during `flush()` at
  the start of the next frame, before input is read — this prevents mutation
  during iteration.
- `on()` returns a handle for later `off()`. `once()` auto-removes after
  first fire.

## Collision Helpers (`api/col_api.c`)

Pure-math collision functions exposed as the `col` JS namespace:

- **`col.rect()`** — AABB rectangle vs rectangle.
- **`col.circ()`** — circle vs circle.
- **`col.pointRect()`** — point inside rectangle.
- **`col.pointCirc()`** — point inside circle.
- **`col.circRect()`** — circle vs rectangle (nearest-point clamping).

These functions are stateless — they don't touch engine state and return
`true` / `false`.

## Camera Helpers (`api/cam_api.c`)

Convenience wrappers around the `dtr_gfx_camera*` functions exposed as the `cam`
JS namespace:

- **`cam.set(x, y)`** — set camera position, and where `cam.follow` goes on from.
- **`cam.get()`** — return `{ x, y }` object.
- **`cam.reset()`** — reset camera to (0, 0).
- **`cam.follow(tx, ty, speed)`** — lerp camera toward a target position. It keeps
  its own position (`follow_x`, `follow_y`), which `gfx.camera` and `cam.reset` leave
  alone: a game calls them in every frame to draw its HUD.

## The editor (`--editor`)

[The user's guide to the editor](editor.md) says what is on each tab; this is how
it works. The editor is a cart in `packages/editor`, bundled into `@dithrkit/sdk` under
`editor/`. The dev runtime runs it on a project with
`dithr-dev --editor <bundle> <project>/cart.json`:

- The console loads the project's `cart.json` as for the game, so the
  project's palette, sprite sheet (PNG or hex), flags, maps and sounds are
  loaded into the editor's own copies.
- The bundle's `cart.json` supplies the screen size, window, timing and sound
  settings, and the code, which is loaded from the bundle's folder
  (`cart->code_dir`).
- `sys.readFile` and `sys.writeFile` work in the project folder. The editor
  saves to the files the project's `cart.json` names.
- The editor's code is not hot-reloaded, F4/F5/F6 are left to it, and it
  neither loads nor saves the game's save data.

The editor draws on two layers, because a project palette may use all 256
colours and one 8-bit screen cannot hold that and the interface too:

- **Content:** the console's screen, in the project's palette. The sprite
  canvas, sprite sheet, map view, previews and colour swatches are drawn here.
- **Interface:** the overlay, in the editor palette. Panels, text, grids,
  cursors and selections are drawn here, and colour 0 leaves a window onto the
  content below.

Shapes and text (`gfx.cls`, `pset`, `pget`, `line`, `rect`, `print` and the
rest, with their camera, clip, colour, cursor and fill pattern) go to the
layer the editor chose; sprites, tiles, the sheet, palette mapping and the
font always belong to the content layer. The editor chooses with the `dev`
namespace (`src/api/dev_api.c`), which only the editor program has, and only
in the dev runtime. It is internal: the editor declares its types in
`packages/editor/src/dev.d.ts`, and it is in neither `dithr.d.ts` nor the API
reference.

| Call                                           | Does                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `dev.layer(name?)`                             | Draw into `'ui'` (the default) or `'content'`, each with its own `gfx.font` size; returns which               |
| `dev.paletteSize()`                            | Colours in the project's palette                                                                              |
| `dev.palette()`                                | The project's palette, as `0xRRGGBB` numbers                                                                  |
| `dev.setPalette(colors)`                       | Replace the palette with 1 to 256 colours; the sheet keeps its colour numbers                                 |
| `dev.uiColors(colors)`                         | Give the interface layer up to 239 colours besides its 16, numbered from 17                                   |
| `dev.loadPalette(text)`                        | Replace the palette with `palette.hex` text                                                                   |
| `dev.removeColor(index, repl)`                 | Remove a colour: its pixels become `repl`, and the colours above it move down one, sheet too                  |
| `dev.sheetNewColors()`                         | The colours of the PNG sheet last loaded that the palette does not have                                       |
| `dev.loadSheet(path?)`                         | Load the project's sprite sheet again from its file, PNG or hex, or from another one                          |
| `dev.loadFonts(paths)`                         | Replace the fonts with those in the files; returns the paths of the files that could not be loaded            |
| `dev.setFont(path, text)`                      | Give the font of one of those files another text, as it is edited; false if it has an error                   |
| `dev.builtInFont(size, family)`                | One of dithr's own fonts in the form of a font's file, to start a font from; null if there is none            |
| `dev.standIn(char)`                            | The shape the editor's text shows for a letter past ASCII, as a font has a letter; null without one           |
| `dev.standIns(on)`                             | Whether text shows those shapes (it does at first), or the box as in a game                                   |
| `dev.loadMap(path, slot?)`                     | Replace the map in a slot (the first) with a project file in the editor's `map.json` format                   |
| `dev.saveMap(path, slot?, name?)`              | Write the map in a slot to a file, under its own name or another; the tiles stay out of the JS heap           |
| `dev.mapName(path)`                            | The name in a map file, without loading the map                                                               |
| `dev.drawMapSmall(layer, …)`                   | A part of a layer as `map.draw` draws it, its tiles shrunk: the map view below zoom 1, a layer in one call    |
| `dev.layerTiles(layer)`                        | A layer's tiles as an `Int32Array`, with its width                                                            |
| `dev.setLayerTiles(layer, tiles, w)`           | Put back tiles that `dev.layerTiles` gave                                                                     |
| `dev.tilesOver(layer, most, slot?)`            | The first cell of a layer whose tile is past a number, and how many are; the tiles stay out of the JS heap    |
| `dev.tilesWith(layer, tiles, slot?, most?)`    | The cells of a layer that hold one of a list of tiles: how many, and the first ones, 4096 at the most         |
| `dev.loadScene(path, slot?)`, `saveScene`      | Replace the scene in a slot with a project file, or write one to a file; `removeScene` takes one out          |
| `dev.sceneSlots()`, `dev.sceneSlot(slot?)`     | The name of the scene in each slot, and which slot is in use; `slot` has the editor use that one              |
| `dev.nameScene(name)`                          | Give the scene in use another name                                                                            |
| `dev.sceneParts()`                             | The parts of the scene in use, with their size and the room they take                                         |
| `dev.resizeScenePart(part, w, h, d, …)`        | Give a part another size, or say how many blocks that would lose                                              |
| `dev.setScenePart(part, name, places, pivot?)` | Name a part, and say where it stands and what it turns about                                                  |
| `dev.addScenePart(text, at?, name?)`           | Add a part, or put one back; `dev.scenePartText` gives its text, and `dev.removeScenePart` takes it out       |
| `dev.addSceneObject(at?)`                      | Add an object for `scene.setObject` to fill in; `dev.removeSceneObject` takes one out                         |
| `dev.sceneCell(x, y, z, part?)`                | The cell at a point of the scene, with its blocks; `dev.setSceneCell` puts others there                       |
| `dev.sceneBlock(shape, tiles, turn?)`          | The number of a kind of block, added if there is none like it; `dev.sceneBlockAt` gives its shape and tiles   |
| `dev.sceneView(x, y, w, h)`                    | Have the 3D camera look at the middle of a part of the screen                                                 |
| `dev.sceneLine(x0, …, z1, col)`                | A line in the scene, hidden by what is in front of it                                                         |
| `dev.sceneWay(sx, sy)`                         | Which way a pixel of the screen looks                                                                         |
| `dev.removeMap(slot)`                          | Take a map out of the project in memory; the ones after it move down a slot                                   |
| `dev.moveLayer(from, to)`                      | Put a layer of the map in use at another place in its stack                                                   |
| `dev.roomSize(slot?)`                          | The room size of a map, the one in use unless given, as `{ w, h }` in tiles, zeroes for one with no rooms     |
| `dev.setRoomSize(w, h)`                        | Give the map in use a room size; `0, 0` is no rooms                                                           |
| `dev.playSfx(idx, note, channel?)`             | Play one of the editor's sounds from a note on                                                                |
| `dev.playPattern(idx)`                         | Play one of the editor's music patterns round and round                                                       |
| `dev.setNames(kind, names)`                    | Give the engine, and the game that plays, the names of the sounds (`'sfx'`) or patterns (`'music'`)           |
| `dev.musicTime()`                              | Seconds into the pattern that the editor's music plays                                                        |
| `dev.fileChanges(now?)`                        | Project files changed on disk since the last call; `now` looks at once                                        |
| `dev.listFolder(dir?)`                         | The files and the folders in one project folder, and nothing below it                                         |
| `dev.moveFile(from, to)`, `copyFile`           | Give a project file another name, or make a second one of it; `false` if `to` is there                        |
| `dev.makeFolder(path)`                         | Make a folder in one that is there                                                                            |
| `dev.moveFolder(from, to)`                     | Put a project folder somewhere else, with all that is in it; `false` if `to` is there                         |
| `dev.deleteFolder(path)`                       | Delete a project folder and all that is in it; a link in it goes, not what it leads to                        |
| `dev.play()`, `dev.stop()`                     | Play the project as the game, or stop it, once the frame ends                                                 |
| `dev.playing()`, `dev.gameFocused()`           | Whether a game plays, and whether it has the keys (`true` gives it them, in its panel)                        |
| `dev.pause(on?)`, `dev.step()`                 | Make the game stand still or go on, and run one frame of it while it stands still                             |
| `dev.gameStats()`                              | The game's frames over its last second and in all, its rate, and the uncaught error that stopped its code     |
| `dev.gameFrames(after?)`                       | What each of the game's last 64 frames took, after a frame number: update, fixed steps, draw and markers      |
| `dev.gameMemory()`                             | The memory the game's code holds and the most it may, in bytes                                                |
| `dev.gameShades()`                             | The table of light that the game has set, for the 3D tab to draw with                                         |
| `dev.gameUsage()`                              | What `sys.usage` gives the game, for every name it takes                                                      |
| `dev.savePicture(path)`                        | Save the game's picture as a PNG for the label of the cartridge, 640×360 at the most                          |
| `dev.gameView(x, y, w, h, scale?)`             | Reserve the game's panel; returns where the game is drawn and its zoom                                        |
| `dev.popOut(out?)`                             | Show the game in its own window or its panel, now and for later games; returns which                          |
| `dev.gameWindow(rect?)`                        | Where the game's window opens, `{ x, y, w, h }` in desktop coordinates, or set it                             |
| `dev.editorWindow(place?)`                     | Where the editor's window is, `{ x, y, w, h, maximized }`; as the editor starts, set where it opens           |
| `dev.push(kind)`                               | Copy an edited asset (`'sheet'`, `'flags'`, `'map'`, `'sfx'`, `'music'`, `'palette'`, `'font'`) into the game |
| `dev.messages()`                               | Console panel messages since the last call, oldest first                                                      |
| `dev.request(text)`                            | Ask `dithrkit dev` for work only it does, such as an export: one line of JSON; false when nothing was sent    |
| `dev.replies()`                                | What `dithrkit dev` answered since the last call: lines of JSON, the first one what it can be asked for       |
| `dev.uiScale(scale?)`                          | Set the UI scale (0 = automatic, 1 to 8, or 1.25, 1.5, 1.75); returns the scale in use                        |
| `dev.cursor(name)`                             | The system's pointer over the editor: `'arrow'`, `'text'`, `'resizeX'`, `'resizeY'` or `'move'`               |
| `dev.windowTitle(text)`                        | The title of the editor's window                                                                              |
| `dev.systemTheme()`                            | Whether the system is `'light'` or `'dark'`; null when it does not say                                        |
| `dev.settings(text?)`                          | Read, or write, the editor's personal settings file, the same for every project                               |
| `dev.settingsPath()`                           | Where that file is, for the settings page to show                                                             |
| `dev.themeFiles()`                             | The themes folder, beside that file, and the theme files in it                                                |
| `dev.themeFile(file)`                          | A theme file's text                                                                                           |
| `dev.showThemes()`                             | Open the themes folder in the system's file manager                                                           |
| `dev.saveError()`                              | Why the last write of a file failed, asked right after it did                                                 |

### The editor's screen follows the window

The editor's screen is as large as the window allows: the window's size in
pixels divided by the UI scale, at least 640×480. The scale is automatic by
default, and the window chooses it (`dtr_host_fit_editor` in `host.c`):

- **With room for 2 or more**, it is the largest whole number at which a
  960×500 screen fits the window. Each editor pixel is a square of whole
  window pixels, so the editor stays sharp, and the space left over goes to
  the editor: a 2400×1300 window shows a 1200×650 screen at 2.
- **In a smaller window**, it stays 2 for as long as a 640×480 screen fits:
  the screen gets smaller, so that the text keeps its size. Half of a
  2560×1440 display shows a 640×685 screen at 2. Under 800 wide, the editor
  folds a side pane of each tab away (`fold.ts` in `packages/editor/src`).
- **With no room for 640×480 at 2**, it is the fraction at which a 640×500
  screen fills the window: 1.5 in half of a 1920×1080 display, and 1.6 in a 1536×800
  window, whose height allows no more. The screen keeps its smallest size in
  one direction and takes the window's shape in the other. It is presented with
  SDL's pixel-art scaling (`SDL_SCALEMODE_PIXELART`), which keeps the inside
  of each editor pixel one colour and smooths only its edges, so strokes are
  even and slightly soft. A renderer without it falls back to nearest-pixel
  scaling, with strokes of uneven width.

`dev.uiScale(n)` sets a fixed scale instead: a whole number from 1 to 8, or
1.25, 1.5 or 1.75. At a fixed scale a larger window always gives the editor a
larger screen. A scale at which 640×480 no longer fits the window gives way
to the automatic one, and a screen larger than the renderer's largest texture
takes a larger scale.

The window opens at 960×500 times the largest scale that fits the display's
usable area, less the window's title bar where the system reports its height
(Windows and X11 do; macOS does not), from `dtr_host_auto_ui_scale`: a whole
number from 2 up, or 1, 1.25, 1.5 or 1.75. It is worked out again when the window moves to another
display. The window cannot be made smaller than 640×480 pixels, the editor's
screen at a scale of 1.

That is its size the first time a project is opened, in the middle of the display. After that it opens where it
was (`edit_rect`), which the editor keeps with the project's settings:

- **The window is hidden until the editor's code has started,** as that reads the
  settings and calls `dev.editorWindow(place)`. `prv_open_editor_window` then
  places it and shows it, also when the code threw. The display's scale and the
  title bar's height are read again once it is shown: X11 and Wayland know them
  only then.
- **`dtr_host_place_window` keeps it within reach:** at its place if enough of the
  title bar is on a display, else in the middle of the main one, and no larger
  than that display.
- **It is put there twice, and once more when shown,** as Windows changes a window's
  title bar, and may change its place and size, for the scale of the display it
  comes to. On Wayland a window's place says only which display it is on, so just
  the size is used.
- **What the system does with it in the first half second is not a move**
  (`edit_settle_ns`): X11 and Wayland may tell of its place late.
- **Its place is taken in once it has rested for half a second,** and as the host
  closes, so dragging it doesn't write the settings again and again. While it
  is where it opened, the place it was given is kept: a window that opened
  elsewhere because its display was gone goes back once that display does.

Only the editor's own picture is scaled this way. The game on its tab is
drawn over it at a whole number of window pixels for each game pixel, from a
corner on a whole window pixel, at any UI scale (`dtr_host_layout_view`).

**A Mac's scaled display sizes.** At any display size but the panel's own, macOS
draws a larger picture and shrinks it to the panel: "More Space" on a 14-inch
MacBook Pro is 3600 pixels across on a panel of 3024, so a window's pixels are not
the panel's, and whole ones come out uneven. `dtr_panel_ratio` in `panel.c` finds
the ratio (0.84 there, and 1 on every other system), from the display's native modes; a
display size of another shape than the panel counts as 1.
Below 1, the host counts in panel pixels: the window's size, the scales above and
the game's are all in them, and `dev.uiScale()` of 3 is 3 panel pixels, 3.57 of the
window's. `prv_place_on_panel` starts the screen a whole number of panel pixels from
the display's edge, again each time the window moves: without that, the shrinking
smears the edges more than before. SDL's logical presentation can only centre a
screen, so it is off here, and the host sets the render scale and adds the start to
what it draws and takes it from the pointer. Pixel edges are smoothed, as at a
fraction. A game in its own window and the player don't do this.

When the window's size or the scale changes, the host resizes the editor's
console (`dtr_console_resize`: the framebuffer, its overlay and the touch
mapping), recreates its texture and sends the editor `sys:resize`
(`prv_fit_editor` in `host.c`, at the start of the next frame for a scale
change). The editor lays out every panel from `sys.width()` and
`sys.height()` each frame, so it follows at once. The game is unaffected: its
panel is in editor pixels, and its zoom counts window pixels.

A larger screen costs more to present: the palette flip and the interface
layer's composite cover every pixel. In a release build on an M-series Mac
the two take about 0.15 ms a frame at 800×450, 0.39 ms at 1280×720 and
0.91 ms at 1920×1080 (`perf_primitives`, "editor frame").

### The shell, the tabs and the game

The editor's screen is its shell around the tab shown
(`packages/editor/src/`):

- **The top bar** (`shell.ts`, 20 pixels): BACK and FORWARD (`way_back.ts`), which
  go to where you were before a jump, and then three parts: the seven tabs that
  edit; GAME, set apart, with RUN beside it, which is STOP while a game plays;
  and at the right undo and redo for the tab shown, SAVE ALL, HELP and
  SETTINGS. SAVE, for the file shown, is at the end of the code tab's row of
  open files. It is made of the control kit's controls, which are pressed where they are drawn; a
  button's command is taken by the tab's next update (`commands.ts`).
- **The status bar** (18 pixels): the tab shown draws its left part, with the
  hint line (`hint.ts`); the right end is the counts of problems and the
  PANEL button. A press on the counts opens the panel on PROBLEMS, or shuts
  it when that is the page it shows.
- **The panel** (`panel.ts`): a drawer above the status bar, the same on every
  tab, opened and shut with its button or Ctrl+J and never by itself. The tab
  shown makes room for it: `FOOT_H`, the foot every tab's layout leaves, is
  the status bar and the open panel (`layout.ts`). It has five pages:
  PROBLEMS, the console, PERFORMANCE (`perf_page.ts`), LIMITS (`limits_page.ts`) and
  USES (`uses_page.ts`). Its top edge drags (`dividers.ts`), between 54
  pixels and what leaves the tab 120; a double click puts it back at 112. (A
  window too short for both gives the tab its 120 first.)
  Whether it is open, its page and its height are kept in
  `.dithr/editor.json`.
- **The side columns' edges** drag as well (`pane_width.ts`, `dividers.ts`), on a
  screen of 800 pixels or more. Each tab's layout says with `defineColumns` how wide
  its two columns start, and the least and the most they are dragged to. The middle
  keeps 380 pixels: on a smaller screen both columns give back what was added to
  them, in proportion, and have it again when there is room. The widths are kept in
  `.dithr/editor.json` as `paneW`, by the column's name; the Sprites, Map and 3D
  tabs share that of the sheet.
- **Problems** (`problems.ts`) are the errors and warnings among the
  console's `build` and `types` messages, so a new build or check replaces
  the last one's, after one for each file that `cart.json` names and the
  project does not have (`missingFiles` in `cart_files.ts`, looked at when a
  file changes). After them come the warnings of `asset_checks.ts`: a tile that is not on
  the sheet, a pattern that plays an empty sound, a limit of the engine that is nearly
  used up, and a name in the code that no sound, pattern, map or font has. The PROBLEMS page lists each with its place and its text. A
  press on one, or F8 and Shift+F8 (Alt+Down and Alt+Up) from any tab, shows
  the code tab with the file open at the line and column, or the tab that a problem
  of an asset is on.
- **The help** (`help_tour.ts`; F1, Ctrl+?, HELP) is a tour of the tab shown:
  `help_cards.ts` has a card for each of its parts, with the part's rect from
  the tab's layout, and `editui/tour.ts` draws the one it is at. `editui/` is
  for controls of the editor's own, written with `uikit`. A part that has no
  room or is hidden has no card, and one folded away has its card on the strip.
  When a tab changes, its cards are to be changed too. The tab and the panel are
  drawn under the tour inside `uikit.cover`, and not as disabled, so that the part
  that is lit looks as it does when it is used. Pictures:
  [the SFX tab's](editor-redesign/help-1.png),
  [the map tab's](editor-redesign/help-2.png), and
  [the open panel's](editor-redesign/help-3.png).
- **The list of keys** (`help.ts`) is the other page of the help, ALL KEYS. A key
  that a button, a field or a line of a menu stands for is listed from what
  that control declares (`uikit.keysSoFar()`), so a new button needs no line in
  the list. Keys with no control, such as the code's editing keys and what the
  mouse does, are in tables in `help.ts`; a line of a table gives way to a
  control on screen that declares its key. The tables also have the keys of
  controls that may be folded away, or have no room: those keys work then too. The tab is still drawn under the
  list, inside `uikit.cover`, so that its controls declare their keys and keep
  the keyboard, but take no press. Pictures:
  [the code tab's](editor-redesign/keys-1.png),
  [the map tab's](editor-redesign/keys-2.png),
  [the SFX tab's](editor-redesign/keys-3.png), and
  [a tip with both keys](editor-redesign/keys-4.png).
- **The GAME tab** (`game.ts`) is where the game plays: a bar with PAUSE, STEP,
  RESTART, the scale, the game's frames a second (a press opens PERFORMANCE), SET
  LABEL (`label_art.ts`, the picture on the cartridge) and POP OUT, and the rest of the tab for the game. When no game shows there, the room says why
  (`gameState`), with one button: nothing plays (RUN);
  [the code is being built](editor-redesign/play-build.png) (STOP on the top
  bar gives that up); the last F5 found errors in the build and played nothing, so
  that the build before it is not taken for this one (the first error with a
  link to its place, and SHOW PROBLEMS); or the game's code threw (the error, a
  link to the place its stack names first, RESTART, and SHOW CONSOLE). The
  tab's label carries a green mark while the game plays, one in the colour of a warning
  while it is paused, and a red one for the last two.
- **A tab with nothing to show** says so with `uikit.emptyState`: a line, and at
  most the one button that mends it. They are
  [no file open](editor-redesign/empty-code.png),
  [no match](editor-redesign/empty-search.png),
  [no map](editor-redesign/empty-map.png),
  [an empty sound](editor-redesign/empty-sfx.png) and
  [a song with no sounds](editor-redesign/empty-music.png). With no file open
  the code's keys do nothing, and with no map `map.width()` is 0 and the map
  tab's keys do nothing. The first map made is in the slot its file is listed
  at in `cart.json`, as every map is: a change on disk is loaded into that slot.
- **A save that failed** ([picture](editor-redesign/save-failed.png)) is kept in
  `save_fail.ts` with the reason (`dev.saveError`), and `hint.ts` draws it on
  every tab's status bar with TRY AGAIN. Every save of a project file tells it
  how it went (`saveEnded`). It is forgotten once the file is saved or has no
  edits left (`watchFailed` in `save.ts`); what could not be saved counts as
  edited, so that it is kept and tried again.
- **GO TO** (`goto_pop.ts`, Ctrl+P) finds a thing of the project by its name, from any
  tab, and goes to it.
- **The code tab** (`layout.ts`'s `codeShell`) is a left column, the open files'
  tabs over the code, and at the right API HELP (`api_pane.ts`), which tells about the
  function the caret is on. `complete_list.ts` offers the names that go on from the one
  being typed, and `call_hint.ts` shows the arguments of the call the caret is in. The left column (`side.ts`) is two panes with
  one head, FILES and SEARCH as tabs in it (`st.sideTab`); it is as wide as
  the pane it shows, and folds away to a strip (`st.sideShut`, Ctrl+B, kept
  with the project's personal settings). The FILES pane (`files_pane.ts`) is the
  project's folders and files as a tree, without the folders tools fill
  (`node_modules`, `build`, `dist`) and names that start with a dot. It is
  read from disk a folder at a time (`dev.listFolder`) when the tab is shown,
  when the project's files change, after the editor writes one and on
  Ctrl+O, not every frame. A press opens a file, or opens or shuts a
  folder. A folder is shut until it is opened, by a press or because the
  file the code shows is in it (once for each file shown, so that it can be
  shut again by hand); the open ones are `st.filesOpen`, kept with the
  project's personal settings. Ctrl+O
  gives the tree the keys (`uikit.setFocus('files')`); while a control of the
  kit has them the code takes none, and a press in the code takes them back.
  `+ NEW` under the tree, the three dots at the pane's head and a row dragged
  onto a folder make, rename, duplicate, move and delete files and folders
  (`file_ops.ts`): a name or a folder is asked for in a pop-up, a delete in a
  question. F2 and a double press on a row ask for a name too, and Ctrl+D
  duplicates a file while the tree has the keys. They are about the row chosen: the one the keys are on, else the
  folder last pressed, else the file shown. The engine does it on disk, the
  bytes as they are, and none of it is a change on disk to ask about.
  `relocate` is the one way to another path: it moves the file or folder,
  gives `cart.json` the new path of each file it names (`setPath` in
  `json_edit.ts` changes that value alone), and then the open files, the edits
  kept in `.dithr` and the open folders. If `cart.json` cannot be written the
  move is taken back.
  `cart_files.ts` knows which files are the cart's own, what each is and what
  stops working without it: for those questions, and for PROBLEMS, which lists
  the ones that are not there.
  The SEARCH pane (`search_pane.ts`) looks for its field's text in every
  text file of the tree: an open file as the editor has it, the others as
  on disk, read once and kept until a file changes. It searches a few
  frames after its text, a file or the code last changed, not every frame,
  and stops at 2000 matches. The search itself (`search_text.ts`: the
  pattern of a query, the matches in a line, the piece of a line the list
  shows and where it wraps) knows nothing of the editor, and
  `tests/js/test_search_text.js` runs it. Enter in the field and F3 from
  the code go to the next match (`stepSearch`), through the files in the
  list's order; the matches of the file shown are marked in the code
  (`searchMarks`). With its replace field open each line of the list shows
  what it becomes (`preview`), and a replacement is an edit of the file's
  buffer with one undo step (`replaceIn`): the match chosen, a line's, or
  with ALL every match in every file, which opens the files that were not
  open and asks first (`askFirst` in `file_ops.ts`) when a file other than
  the one shown would change. Nothing is written to disk by replacing. A
  file that is not open is searched as opening it would show it, with the
  edits kept for it (`keptFor` in `buffer.ts`); a file with a question
  about a change on disk waiting (`hasConflict`) is not replaced in, and
  nor is a line longer than what is searched of one (`LINE_MOST`).
  Mod+G asks for a line in a pop-up (`goto.ts`).
  The problems of the file shown are marked [in its code](editor-redesign/code-errors.png)
  (`code_marks.ts`, drawn by `draw.ts`). A build names a place in the file as it
  was saved: the marks start there and are moved with each edit by `mark_text.ts`,
  which knows nothing of the editor and is tested by `tests/js/test_mark_text.js`.
- **The FONT tab** (`font_layout.ts`) has FONTS over FONT at the left, then the tools and the
  canvas (`font_view.ts`), LETTERS over LETTER at the right, and TRY IT and IN YOUR GAME along
  the foot. `font_panes.ts` draws the panes and gives back what a press asks for;
  `font_editor.ts` has the mouse and the keys, and does what the panes ask. `font_data.ts` has the
  project's fonts, their undo history and their files, and `fonts.ts` what can be done to a letter.
  `font_add.ts` is the pop-up that adds letters past ASCII, `font_used.ts` finds those in the
  texts of the game's code (`textsIn` in `code_text.ts`), and `stand_in.ts` gives the shapes
  that show which letter is still to be drawn.
- **The sprite tab** is panes: PALETTE, the tool rail, the CANVAS, SHEET over SPRITE, and
  ANIMATION and PREVIEW along the foot. `sprite_layout.ts` has their rects,
  and what gives way when the panel is dragged up over them: the animation
  folds, then SPRITE goes. `sprite_panes.ts` and `sprite_anim.ts` draw them
  with the control kit, and give back what a press asks for;
  `sprite_editor.ts` has the canvas with its tools, the undo history, and
  does what they ask. The rail is `rail.ts`, a column of icon buttons that any
  tab can use; `icons.ts` has the icons. Each mouse button draws in its own colour (`canvasPress`, over `buttons.ts`):
  `sprCol` on the left, `sprColR` on the right. While a number is typed into a pane, or its menu is
  open, the tab's keys and the canvas's presses are off. The block of tiles
  chosen is always whole on the sheet (`fitBlock`), and a flag is set on all
  of it. Which sprites are an animation's frames, and the order they play in,
  is `sprite_frames.ts`, which knows nothing of the editor and is tested by
  `tests/js/test_sprite_frames.js`. The sheet is drawn and pressed by
  `sheet_strip.ts`, in the SHEET pane of this tab, the map tab and the 3D tab.
- **The map tab** is panes too: MAPS over LAYERS, which fold away together, the rail, the
  view, and SHEET over TILE. `map_layout.ts` has their rects, and what goes
  when the panel is dragged up: MAPS, TILE, the minimap. The minimap goes too
  [while the whole map is in view](editor-redesign/map-no-minimap.png), unless it
  is being dragged on. `map_rooms.ts` draws [a map's rooms](editor-redesign/map-rooms.png),
  whose size and the map's are set [in MAP SETTINGS](editor-redesign/map-rooms-settings.png).
  `map_panes.ts` draws
  MAPS, LAYERS and TILE and gives back what a press asks for; `tab_ask.ts` has the
  pop-ups that ask for a name, a size or a yes. `map_files.ts` makes, copies,
  renames and deletes the project's maps: a map's file is listed in
  `cart.json` before it is made and taken from it before it is deleted, and
  none of this is undone. The engine takes a map's name from its file, so a
  rename writes the file and loads it again (`dev.loadMap`).
  `map_layers.ts` does the same for the layers of the map shown, through the
  history in `map_history.ts`. `map_view.ts` draws the view and the minimap
  and has the camera; `viewHasPointer` says whether the pointer is the
  view's, and not the zoom's or the minimap's that lie over it.
  `map_tiles.ts` has what each mouse button paints (a `Brush`: a block of the
  sheet, or tiles picked up from the map), `map_objects.ts` the object tool
  and the edits of the OBJECT pane, and `map_editor.ts` the other tools, the keys,
  and what the panes ask. Which of the two buttons has the map, or the sprite's
  canvas, is `buttons.ts`.
- **The 3D tab** is laid out as the map tab: SCENES over PARTS, the rail, the view, and SHEET
  over BLOCK (`scene_layout.ts`, `scene_panes.ts`). With the Part tool PART is in the place of BLOCK,
  and with the Object tool OBJECTS and OBJECT are in the places of PARTS and BLOCK (`scene_forms.ts`). The engine has the scene that is edited, and
  says what is under the pointer as it does for a game: `scene_view.ts` has the camera and asks
  `scene.pick` and `dev.sceneWay`, and draws the grid and the outlines with `dev.sceneLine`, which
  the scene's depth hides. `scene_editor.ts` has the tools: a drag stays in the layer of cells it
  began in. `scene_blocks.ts` is what they draw with. What is done is undone cell by cell
  (`scene_history.ts`), by the part's own cells, so a part that stands in many places is edited in all
  of them. `scene_parts.ts` and `scene_objects.ts` make, move and delete parts and objects, and
  `scene_move.ts` has the drag that both share. What a drag or a field changes is an edit that goes
  on, one step of the history once `settleScene` ends it; a part that is deleted is kept there as
  text. The light in the view is the game's own once that has run (`game_shades.ts`), as its colors are in
  the game's code. `scene_files.ts` makes, shows, saves, renames, copies and deletes scenes, each in the slot that `cart.json` lists its
  file at; the engine writes the file (`dtr_scene_json_write` in `scene_edit.c`), with the loose
  faces that the tab does not change yet.
- **The SFX tab** is panes: SOUNDS over KEYS, the rail, the board, and BRUSH over
  SOUND. `sfx_layout.ts` has their rects and the board's rows (the loop, the
  pitches, the volumes, the values), and what goes when the panel is dragged
  up: KEYS, SOUND, then the volumes and the pitches. `sfx_view.ts` draws the
  board and says which note and value a point is on; `sfx_panes.ts` draws the
  panes and gives back what a press asks for; `sfx_editor.ts` has the tools,
  the keys, and does what the panes ask. What is done to notes and loops is
  `sfx_notes.ts`, which knows nothing of the editor and is tested by
  `tests/js/test_sfx_editor.js`; what a wave of the cart's own is made of is
  `waves.ts`, with `tests/js/test_waves.js`, and `wave_editor.ts` is the pop-up
  that draws one. While it is open the engine has the wave as it is drawn, and
  `sfx_data.ts` the one that is kept. `sfx_data.ts` has the names, loading and
  saving, and one undo history for all the sounds and waves: a drag is a stroke
  (`strokeSfx`), which is one step once it ends (`settleSfx`) and leaves
  nothing when Esc gives it up (`revertSfx`). `sfx_play.ts` plays a sound from any
  note, through `dev.playSfx`, or in the music pattern that uses it.
- **The Music tab** is panes: SONG, the board with a lane for each channel, and
  SOUNDS over PATTERN. `music_layout.ts` has their rects; PATTERN goes when
  the panel is dragged up. `music_view.ts` draws the lanes, `music_panes.ts`
  the panes, and `music_editor.ts` has the keys and the presses on cells and
  lanes, and does what the panes ask. `sounds_list.ts` is SOUNDS, which the SFX tab
  has too. What can be worked out from the patterns alone is `music_song.ts`:
  the runs SONG has headings for, which pattern comes after which, rows put in
  and taken out, and the notes of a lane. It knows nothing of the editor and is
  tested by `tests/js/test_music_editor.js`. `music_data.ts` has the names,
  loading and saving, and an undo history of whole songs, with strokes as the
  sounds have. `music_play.ts` hands the patterns to the engine and follows its
  player; one pattern goes round and round through `dev.playPattern`,
  and `dev.musicTime` says how far the playhead is. `sound_names.ts` gives the
  engine the names of the sounds and the patterns, which `sfx.play` and
  `mus.play` take; a name typed is known to the game at once, and one that two
  share is marked.

Whatever lies over the editor is one of the kit's. While `questionOpen()` is
true (`settings_screen.ts`) no tab is updated, and the pop-up takes its presses
and its keys as `main.ts` draws it, last of all:

- **The editor's own questions**: closing a file with edits (`close_ask.ts`), a
  file changed on disk (`save.ts`) and a PNG sheet's new colours
  (`palette.ts`). They come before a tab's: one about a map, a layer or a
  sound is dropped, and a number typed or a colour mixed is there again after it.
- **What the FILES pane asks** (`file_ops.ts`).
- **What a tab asks** (`tab_ask.ts`): `askName`, `askNumber`, `askMap` and
  `askSure` take what is to be done with the answer, and `askWith` opens a
  pop-up that draws itself. One is open at a time, and another tab drops it.
- **The colour picker** (`color_picker.ts`) is one of those. It needs colours
  the interface does not have, so each frame it gives them to the interface
  layer after the theme's (`useColoursAfter` in `themes.ts`): 169 for the
  square, mixed in a pattern, 26 hues, and the colour as it was and as it is. `color_math.ts` has the arithmetic,
  tested by `tests/js/test_color_math.js`. `color_remove.ts` asks which colour
  takes a removed one's place.

Pictures from the engine: [the code tab with the panel open](editor-redesign/shell-1.png),
[the panel on PROBLEMS](editor-redesign/shell-2.png),
[the code tab's FILES pane](editor-redesign/code-1.png),
[a new file's name](editor-redesign/code-2.png),
[+ NEW with a folder chosen](editor-redesign/files-1.png),
[a file dragged onto a folder](editor-redesign/files-2.png),
[moving a map](editor-redesign/files-3.png),
[deleting a folder](editor-redesign/files-4.png),
[files that are missing](editor-redesign/files-5.png),
[the SEARCH pane](editor-redesign/code-4.png),
[replacing in it](editor-redesign/code-5.png),
[the sprite tab](editor-redesign/sprites-1.png),
[the map tab](editor-redesign/map-1.png),
[an object on it](editor-redesign/map-2.png),
[the SFX tab](editor-redesign/sfx-1.png),
[a loop with notes before it, and notes selected](editor-redesign/sfx-2.png),
[the Music tab playing](editor-redesign/music-1.png),
[a loop with notes before it, a silent end and a muted channel](editor-redesign/music-2.png),
[its SONG folded away](editor-redesign/music-3.png),
[the colour picker](editor-redesign/popups-1.png),
[removing a colour](editor-redesign/popups-2.png),
[closing a file with edits](editor-redesign/popups-3.png),
[a file changed on disk](editor-redesign/popups-4.png),
[going to a line](editor-redesign/popups-5.png),
[the settings page](editor-redesign/settings-1.png),
[a change it could not make](editor-redesign/settings-2.png),
[the GAME tab](editor-redesign/shell-1-game.png),
[a game paused on its tab](editor/game-paused.png),
[one paused behind another tab](editor-redesign/pause-1-other-tab.png),
[a game that did not start](editor-redesign/shell-3-not-started.png)
and [a game that threw](editor-redesign/shell-3-threw.png).

The host only learns the rect the game has, through `dev.gameView`. On every
other tab, and while help lies over the GAME tab or the settings page is open, the editor
gives it an empty rect, because the host draws the game over everything of
the editor's. With an empty rect the host draws no game, leaves the size of
an expanding game's screen as it is, and gives the editor the keyboard if the
game had it (`dtr_host_set_view`), so that nothing is typed into a game that
is not seen. The game then stands still (`settleGame` in `game.ts`, through
`dev.pause`) until it is on screen again. PAUSE (F6) makes it stand still on
its tab too, and STEP (F7) runs a frame of it. A game in its own window is
always on screen, so only PAUSE stops it. A tip of the editor's keeps clear of the game
(`uikit.tipAvoid`). Play (F5) shows the GAME tab,
unless the game is in its own window, and asks the host to start the
game once the frame ends (`dtr_host_request_game`). The host makes a fresh
program from the project's `cart.json`, as the player would, records it as the
game (`host->game`) and gives it the keyboard. The game loads its assets from
disk, so Play first saves the editor's unsaved assets, and its code files. A code
file is built by `dithrkit dev` once it is saved, so Play then waits for the
build to end (`build_wait.ts`): the first message of a build, which clears the
one before, tells the editor. It does not wait when no build was ever heard of,
and for 3 seconds at most, as the file may be one that no build reads. A code
file that cannot be saved, or has to be asked about, plays nothing.
Before the game's code first runs, the host also copies the editor's palette,
sheet, flags, maps, fonts, sound effects and music over them (`DTR_HOST_GAME_ASSETS`), which covers an
asset the editor has not saved because it is asking about a change on disk.
It does so again whenever the game reloads its assets from disk: when it
restarts, or calls `cart.reloadAssets`. Under the editor the game's file watcher reloads code
only (`watch_assets` is off): the editor reloads assets changed on disk and
pushes them, as an asset reload would stop the game's sounds on every save.

Both watchers (the game's in `console.c`, the editor's in `dev_watch.c`) stay
out of a folder that is a symbolic link, which could lead out of the project
or back into it without end, and go at most 16 folders deep. The game's
watcher leaves out a file the game wrote itself (`dtr_console_wrote`: a save,
a screenshot) until another program changes it, so a game that saves to its
folder does not reload its assets, or its code, with every save. It keeps
track of the last 256 such files.

Object `props` are JS values of the runtime that owns the maps. When they
cross to another runtime (a hot reload, `map.objects` called by the new code
during one, Play in the editor) `dtr_cart_copy_json_value` copies their plain
data in C: what JSON would keep, read from own data properties only. It runs
none of the cart's code, as `JSON.stringify` would through a `toJSON`, a
getter or a Proxy: the engine holds pointers into the maps during a copy, and
during a reload the old runtime's code must not run against a bus and props
that already belong to the new one. A copy is bounded
(`DTR_PROPS_MAX_NODES`, `DTR_PROPS_MAX_DEPTH`); props over the bound are
dropped.

- **The game's room.** Each frame the GAME tab passes the room below its bar
  to `dev.gameView`. The host lays the game out in it (`dtr_host_layout_view`:
  fit or a fixed scale) and draws the game's own texture there, over the
  editor's screen, so the game keeps its palette and resolution.
- **Live edits.** After an edit the editor calls `dev.push(kind)`. The host
  collects the kinds and, before the game's next frame, copies them from the
  editor's console into the game's (`dtr_console_push_assets`): the sheet
  pixels, the flags, every map level (with object props copied between the
  two JavaScript contexts), the SFX bank, the music patterns, the palette or
  the fonts.
  A push replaces whatever the game had, including its own changes.
- **Code.** The game is an ordinary program of the dev runtime, so its file
  watcher hot-reloads it when `dithrkit dev` rebuilds the code.
- **Keys.** While the game has the keyboard the host still gives the editor F5,
  Shift+F5, F6, F7 while the game is paused, and, with the game on its tab,
  Ctrl+1 to Ctrl+8 (`prv_editor_key`). Esc takes the keyboard from a game on
  its tab, which goes on; in its own window Esc is the game's. A game that
  starts or goes on on its tab has the keyboard.
- **Stopping.** Shift+F5, Ctrl+. in the editor or the Stop button destroys the game program. Only its copies changed, so nothing
  it did survives. `sys.quit()` in the game stops it too, and `sys.restart()`
  plays it again from the start. Its fullscreen and window-size calls are
  ignored with a note in the console while it is on its tab, as only
  the editor owns that window. In its own window they change that window.
- **Its own window.** POP OUT on the GAME tab's bar, or the settings
  page, calls `dev.popOut(true)`; DOCK, or closing the window, brings the
  game back and shows its tab. While it is out the tab says where the game
  is, and its scale still sets the scale the window shows the game at.

### The console

On the panel's CONSOLE page, the editor lists messages from five sources in
one scrolling list (`packages/editor/src/console_panel.ts`). A message that
names a place ends in it, as a link that opens the file there:

| Source   | What                                                                                    | From                                                   |
| -------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `game`   | The game's `sys.log`, `sys.warn`, `sys.error` and uncaught errors                       | `sys_api.c`, `dtr_runtime_capture_exception`           |
| `dev`    | Notes on the game: started, stopped, code reloaded or not, a window call ignored        | `host.c`, `console.c` (`dtr_host_note`)                |
| `build`  | esbuild's errors and warnings                                                           | `dithrkit dev`, from esbuild's log                     |
| `types`  | Type errors from the project's TypeScript compiler (`tsc --noEmit --watch`), or why off | `dithrkit dev`, which runs the compiler in the project |
| `editor` | What the editor's status bar said                                                       | `console_panel.ts`; the runtime never sends one        |

The host keeps the messages in a log (`dtr_dev_log_t`, `src/dev_msg.h`) of 256. When the editor falls behind, the oldest that the game or the host sent goes, with a
note, so that the results of a build stay whole. The
editor takes them each frame with `dev.messages()`. Only the game's own logs go
there, and only when the main program is the editor.

`dithrkit dev` sends build and type-check results on the runtime's standard
input, one JSON object per line (the format is in `src/dev_msg.h`). With
`--editor`, a reader thread (`dtr_dev_channel_t`) collects whole lines, and
the host parses them in the editor's JavaScript context at the start of each
frame (`dtr_host_read_channel`). Each build or check first sends a line with
`clear`, so its results replace the last one's. The thread may be blocked in a
read when the host is destroyed, so it and the host share the channel by
reference count, and the last to let go frees it. Type errors never stop the
build or the game, because esbuild does not check types.

The editor asks `dithrkit dev` for the work that is Node's, such as an export,
the other way: `dev.request` writes one line on the runtime's standard output,
`dithr-request: ` and then JSON with an `id` (`dtr_host_request`).
`dithrkit dev` reads that pipe, takes those lines out and prints the rest
(`lib/dev-requests.js`). Its answer is a line on standard input that starts
with `{"reply":`, which the host keeps whole for the editor (`dev.replies`, 32
at the most) and does not read as a message. The first such line comes
unasked and says what can be asked for, so an editor that was started without
`dithrkit dev` knows that it can ask for nothing
(`packages/editor/src/dev_ask.ts`). An export for the editor builds the code
into a temporary folder and packs that (`keepDist` of `exportProject`,
`lib/export-project.js`): the project's `dist/main.js` is the build the game
beside the editor runs, and the export leaves it as it is.

### Saving and files changed on disk

The editor saves asset edits on its own (`packages/editor/src/save.ts`): half
a second after an asset's last edit, and always before Play and on quit (the
`sys:quit` event). A PNG sheet is written as PNG (`gfx.exportPNG`), a `.hex`
sheet as hex. An asset that `cart.json` names no file for is saved under a
name of the editor's own (`sprites.hex`, `map.json`, …), which is then added to
`cart.json` (`nameFiles`), as the player and an export load only what is named
there. Code is written on Ctrl+S; `dithrkit dev` rebuilds it and the
game reloads it. Undo stays in memory for the session.

The editor keeps its settings in three places (`packages/editor/src/settings.ts`).
Its settings page (Ctrl+,, `settings_screen.ts`) has the whole window: while it
is open neither the tab nor the shell is drawn, and only a question lies over
it. It has two pages. EDITOR is a list of groups with a pane each, and says beside each
setting whom it is for and at its foot which file that is. CART (`cart_page.ts`) is a form
for what `cart.json` says of the game, with EXPORT (`cart_export.ts`). Both write into
`cart.json` with a text edit that leaves the rest of the file as it was
(`json_edit.ts`):

| Whose                   | Settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Where                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Personal, per project   | Last tab, what was chosen on each tab (the sprite, the map and its layer, the scene, the sound, the SFX brush, the pattern), the sheet's zoom, the map's zoom, the tiles painted with lately, the size of the palette's swatches, the animation folded away, the panel, the game's scale, its own window, the FILES pane's open folders, the code tab's, the map tab's and the 3D tab's column and the Music tab's SONG folded away, the side columns' widths, API HELP and OUTLINE folded away, the FONT tab's text to try and its scale, where the game's window and the editor's were | `.dithr/editor.json` in the project                                                                                                                                                        |
| Personal, everywhere    | UI scale, the theme, the code's text size                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `dithr/editor.json` in the user settings folder (`SDL_GetPrefPath(NULL, "dithr")`, beside the games' saves), through `dev.settings`; the `settings_dir` console option moves it, for tests |
| Shared with the project | Indent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The `editor` section of `cart.json`, which exports leave out                                                                                                                               |

When the main program is the editor, the host creates the project's `.dithr/`
folder, where the editor keeps its own settings for the project, and watches the project folder
(`dtr_dev_watch_t`, `src/dev_watch.h`). Every 250 ms it lists the files with
their modification time and size, skipping `dist/`, `node_modules/`, `.git/`,
`.dithr/`, other names starting with a dot and editor temporary files, and
keeps the paths that changed until the editor takes them with
`dev.fileChanges()` at the start of its frame. Before it saves, the editor
calls `dev.fileChanges(true)`, which looks at once, so an outside change made
since the host's last look is asked about rather than overwritten. The
editor's own `sys.writeFile`, `sys.deleteFile` and `gfx.exportPNG` calls are
recorded as they happen (`dtr_host_wrote`), so its saves are not reported.

For each changed file the editor holds:

- with no unsaved edits, it loads the file again and pushes it into the game;
- with unsaved edits (an unsaved code buffer, or an asset within its autosave
  delay), it asks whether to keep its version (an asset is then written) or
  load the one on disk. Autosave leaves that asset alone until answered. If
  the editor closes first, the disk's file stays and the editor's edits are
  written to `.dithr/unsaved-<file>` (code) or `.dithr/asset-unsaved-<file>`
  (an asset).

The sheet and its flags are separate files with separate unsaved edits. A
file that cannot be loaded (bad JSON, a sheet of the wrong size), at the start
or when it changes on disk, leaves the editor showing something else: an
empty asset, or the version it had. The editor says so and does not save
over that file (`packages/editor/src/unloaded.ts`) until it loads, is
removed, or the person answers the question about a later change with "keep
mine". Saving the file's text in the code tab loads it into its editor, which
is how such a file is fixed without leaving the editor. On quit, edits that
could not be saved are kept in `.dithr/asset-unsaved-<file>`.

### Palette editing

The sprite editor adds, edits and removes the project's colours
(`packages/editor/src/palette.ts`). The project's palette is the content
layer's palette, so an edit shows at once; it is pushed into the game and
saved to the file `display.palette` names, or `palette.hex`, one `rrggbb`
line per colour. A palette, or a PNG sheet, changed on disk is loaded again
like the other assets. A PNG sheet is quantised to the palette, so it is
loaded again too when the palette changes on disk.

- Adding appends a copy of the current colour, up to 256, and opens its value.
- Editing changes a colour's RGB value; its number stays.
- Removing asks which colour takes its place, and warns which numbers change.
  `dev.removeColor` renumbers the sheet; the editor renumbers what it holds
  itself (the undo history, the clipboard, a floating selection and the
  current colour). Colour 0, the transparent colour, cannot be removed.

A PNG sheet stores colours rather than numbers, so editing or removing a
colour saves the sheet again too. When a PNG sheet is loaded again with
colours the palette does not have (`dev.sheetNewColors`), the editor offers to
add them; declined, those pixels keep the nearest colour. A pixel whose colour
is in the palette always loads as that colour's number, even when a nearby
palette colour shares its cell of the quantising lookup table.

### The control kit (`packages/sdk/uikit/`)

The editor is drawn from one set of controls. `uikit` is that set, written in
TypeScript on the engine's `ui` functions. It lives in the SDK, which exports it
as `@dithrkit/sdk/uikit` for games, and the editor imports it from there. The
docs name it `uikit`; the editor's own code imports it as `kit`. It
imports nothing from outside its folder, and an SDK test
(`packages/sdk/test/uikit.test.js`) checks that, and that a new project can
import it, type-check it and build it. [Menus and Controls](uikit.md) is the guide
for games, and [Controls for games](uikit-for-games-design.md) says why the kit is as it
is there. The shell, the
panes, the pop-ups and the settings page are made of it. What a tab edits (the
code, the canvas, the map, the notes, the lanes) the tab draws itself. The
design is `docs/editor-redesign-design.md`.

```ts
uikit.begin();
if (uikit.button("save", rect, "SAVE", { key: "Ctrl+S" }).pressed) save();
zoom = uikit.stepper("zoom", zoomRect, zoom, { min: 1, max: 8 }).value;
uikit.end();
```

- **A frame** is `begin()`, one call for each control, then `end()`. A
  control is given an id, a rect and its value. It asks `ui.press` about its
  rect, draws itself and gives back what happened; it keeps nothing of the
  caller's. So the controls are called from `_draw`. `end()` draws what lies
  over them all: the menus, then the tip.
- **Moving with the keys or a gamepad** is for games: `begin({ nav: true })`.
  Every control tells `stop()` where it is, uses what it needs of the frame's
  turn (a slider takes Left and Right), and `end()` moves the focus by what is
  left. A control made of several parts is one stop, and asks about its parts
  between `asParts`. The editor calls `begin()` without it, and keeps its keys.
  `nav.ts` reads the input and finds the nearest control.
- **Fitting a game** is `setTheme` (six colours, the rest taken from them),
  `setSizes`, and `setCaps` for a font of its own: `caps()` knows where the
  capitals of the engine's fonts sit by the height of a line, and an SDK test
  holds its table to `src/fonts`. `textW` measures; no control counts letters.
- **Placing** is the caller's, with `ui.layout` as elsewhere. The functions
  ending in `W` (`buttonW`, `choiceW`, `stepperW`, …) give the width a control
  needs.
- **Colours are asked for by role** (`theme.raised`, `theme.on`,
  `theme.focus`, …), never by number. `ROLES` in `theme.ts` lists the 30
  roles. In the editor each has a number of its own from 17, after the
  interface layer's fixed 16, and `themes.ts` gives the layer their colours
  with `dev.uiColors`: a theme changes what the roles look like without
  changing a number. A game would tie the roles to its own palette's numbers
  with `setTheme`. Your own themes are files that `theme_files.ts` reads
  through `dev.themeFiles` and `dev.themeFile`, looking at the folder once a
  second. "Match the system" is Light or Dark by `dev.systemTheme`, asked each
  frame, and is kept as `"system"`. `contrast.ts` finds text that is too faint to read.
- **Tips and keys.** Every control takes a `tip`, a `key` and a `name`, and
  may have a second key (`key2`). Its tip shows when the pointer has rested on
  it for half a second: the name and the keys, then what it does, wrapped at
  35 characters. `keys()` lists the keys the controls on screen declared,
  those of a menu's lines among them, with `does` in place of the name where
  the name does not say what the key is for. `keysSoFar()` is the same for the
  frame being drawn.
- **The keys.** One control at a time has the keys (`focus()`): a text field
  or a stepper while it is typed into, a slider or a list after a press.
  `hasKeys()` tells the caller to leave its shortcuts on the arrows, Enter and
  Esc alone meanwhile, and `typing()` that every key is the control's. The
  keys leave a control that is no longer drawn, one that a press passes by,
  and one that a menu or a pop-up opens over; Esc gives them back.
- **What lies over the rest.** A press belongs to the first rect asked about,
  and a menu or a pop-up is asked after the controls under it. So every
  control is on a layer: the screen, each pop-up one higher, a menu on top. A
  control under the highest layer of the frame before is told nothing: no
  press, no hover, no tip. A menu takes its presses where it is called and is
  drawn by `end()`. A pop-up or a question is drawn where it is called, so it
  is called last. `overlayOpen()` says that one of them is open. For
  something the caller draws itself over some controls, `cover(true)` and
  `cover(false)` go round them: they are told nothing either, but the one
  that has the keys keeps them. Code that
  asks `ui.press` itself, outside the kit, has to leave its areas alone then.
- **The pointer.** The kit has no call that changes it. `overText()` says that it is
  over a text field, and the editor's `pointer.ts` takes that and what its own parts ask
  for (`askPointer`; the first to ask in a frame gets it) to `dev.cursor` once the
  frame is drawn.
- **Clipping.** `clipPush` and `clipPop` cut drawing and presses to a rect; a
  scroll area and a list use them. The kit calls `gfx.clip` itself, because
  the clip of a `ui` group is that of the game's screen, whichever layer is
  drawn on.
- **What the kit keeps between frames** is small: which control has the keys,
  the text being typed and what is chosen in it, the button held for its
  repeat, how long the pointer has rested, how far each scroll area and list
  is scrolled, and which menu a menu button has open.
- **Text.** The engine's fonts hold ASCII. In the editor, but not in a game, the
  engine shows most accented Latin letters, Greek and Cyrillic in place of the box
  (`dtr_gfx_stand_in`), so that a project's texts can be read. The kit draws two marks itself,
  each one character wide: `…` where text was cut and `·` between a name and
  its key.

The controls:

- `button` (plain, accent, danger, on, disabled, with an icon or as an icon
  alone), `toggle`, `choice`, `check`, `stepper`, `slider` (a line or pips)
  and `label`.
- `textField`: one line of text. A drag, a double press or Shift with an
  arrow chooses text; Ctrl+A, C, X and V work. Enter gives the keys back, Esc
  puts the old text back.
- `list`: the caller draws each row, and only the rows in view are drawn. The
  wheel and a bar scroll it, the arrow keys move the choice, Enter or a
  double press opens a row, and rows can be dragged to another place.
  `foldRow` is a heading among the rows that opens and shuts those under it.
- `scrollArea`: anything taller than its room.
- `tabs`: a tab can carry a dot for "not saved", a picture, counts of errors
  and warnings, and a cross that closes it.
- `pane`: the `panel` colour, a title, buttons at the right of the title and
  a three-dots menu; it gives back the rect for what goes inside. With
  `tabs` its title is tabs, for two panes in one place. `formRow`
  draws a label and gives the rect of its control; `heading` stands over a
  group of rows. `emptyState` is the line a pane shows when it has nothing to
  show, with at most one button.
- `menu` and `menuButton`; `popup`, with `popupFoot` for its CANCEL and the
  button that does it; and `ask`, the question asked before anything is lost,
  whose first answer is the safe one. An answer can have a key of its own. A
  question with no safe answer is asked with `unsafe`: Enter and Esc then
  answer nothing until an answer is chosen.

Every press is named, `<id>` or `<id>:<part>`, so `test_editor_ui` finds a
control by name as it finds the editor's other areas. Pictures of them from
the engine: [the first set](editor-redesign/uikit-1.png) with a tip open,
[the second](editor-redesign/uikit-2.png) with a pane's menu open, and
[a pop-up](editor-redesign/uikit-2-popup.png).

## Hot Reload (`console.c`)

In the dev runtime (`dithr-dev`, or any `DEV_BUILD`), the engine polls the cart
folder for changes every 200 ms, skipping `node_modules`. A changed `.js` file
reloads the code; a changed `.hex`, `.png` or `.json` file other than `cart.json`
reloads the assets. Either waits until 300 ms after the change was seen.
TypeScript is not watched: `dithrkit dev` rebuilds it into the `.js` the cart
runs. When a code change is detected (or the user presses **F5**),
`dtr_console_reload()` executes a 10-step process:

1. Read new JS source from disk.
2. Call the JS `_save()` callback (if defined) to capture game state.
3. Snapshot camera, palette, draw state and font (one of the cart's by its name).
4. Create a fresh QuickJS runtime and register all API namespaces.
5. Evaluate the new source — on failure, the old runtime stays intact.
6. Tear down the old runtime; clear and rebind the event bus.
7. Call `_restore(state)` with the saved state (if `_save` returned a value).
8. Restore camera, draw state and font; reset the draw list.
9. Call `_init()` and emit `sys:cart_load`.
10. Update file watch timestamps and log elapsed time.

Graphics state (palette, camera, clip, framebuffer) is **not** reset during
reload, so the screen does not flash. A green "RELOADED" toast renders on
the overlay for one second after a successful reload.

For WASM builds, `dtr_wasm_reload()` is exported and called from JavaScript
via the dev server's SSE-based hot-reload system.

## Cart System (`cart.h` / `cart.c`)

A cart is a `cart.json` file that describes the game:

- **Metadata** — title, author, version, description, id.
- **Display** — the size of the screen and of the window, fullscreen, vsync, the boot
  screen, scale mode, the palette's file.
- **Timing and runtime** — the frame rates, and the limits of the code's memory.
- **Sprites** — the files of the sprite sheet (PNG or hex) and its flags, tile dimensions.
- **Audio** — on or off, and the files of the sounds and the music.
- **Fonts** — the cart's own.
- **Input** — default action-to-binding mappings.
- **Maps** — `map.json` files from the editor.
- **Scenes** — the files of the 3D scenes.
- **Code** — path to the main JS file.

See [cart-format.md](cart-format.md) for the full schema.

### Reading a cart's files (`cart_fs.h` / `cart_fs.c`)

Every file a cart names or reads goes through `dtr_cart_fs_load`: the sprite
sheet, palette, maps, sound, code (at start and on hot reload), imported
modules and `sys.readFile`. `sys.writeFile` and the other file calls join
their paths with `dtr_cart_fs_resolve_for`, which also refuses links and, for a
game, writes to the files that make up its project. So there is one path rule and one
size limit, with no second copy to drift:

- A path is relative to the cart's folder, or for its code to `code_dir`
  when it has one (the editor's bundle). `dtr_cart_fs_path_ok` refuses an
  empty path, a leading `/` or `\`, a `:` anywhere (drive letters, URL
  schemes), control characters, and `..` anywhere. Either separator works on
  every system.
- Only regular files are read, each at most `CONSOLE_MAX_CART_FILE_BYTES`
  (32 MiB), checked on the file opened, before it is read.
- The data is zero-terminated and freed with `SDL_free`, as `SDL_LoadFile`'s
  is. Images are decoded from memory (`dtr_import_png_mem`).

A cart run from a cart file (`.dithr`, or a `.png` with the cart after it) has `cart->archive` set
(`cart_zip.h`): `dtr_cart_fs_load` then reads the entry the path names
(`dtr_cart_fs_entry_name`), and writes are refused (`dtr_cart_fs_is_archive`).
`dtr_cart_zip_open` refuses a file over `CONSOLE_MAX_CART_PACKED_BYTES` (4 MiB,
picture and all) before reading it. `cart_zip.c` reads the whole file into memory
and checks every entry, its local
header and the caps before the cart runs, so a check made at open still holds
when an entry is read later. An entry is unpacked when it is read, by the
project's own decompressor (`inflate.c`), into exactly the size that was checked:
data that unpacks to more or less is refused. It accepts and refuses what zlib
does, as the SDK reads carts with zlib, and a test compares the two.

Module bytecode isn't cached for cart files (the cache is keyed by a path and
time on disk), and cart files aren't watched.

`cart.json` itself is opened by path, or read from the cart file, before there
is a cart to read from.

## Memory Management

The engine allocates with `DTR_MALLOC`, `DTR_CALLOC`, `DTR_REALLOC`, and
`DTR_FREE`. What SDL frees, or is freed with `SDL_free` as SDL's own data is, comes from
SDL's functions. These macros are defined in two layers:

- **`console_defs.h`** — maps them to standard C `malloc`/`free`. This header
  is SDL-free and can be included by modules that don't need SDL (e.g.
  `graphics.h`).
- **`console.h`** — includes `console_defs.h`, then overrides the macros to
  use SDL's allocator (`SDL_malloc`, `SDL_free`, etc.). Any code that includes
  `console.h` gets SDL-backed allocation.

This split keeps `graphics.c` completely self-contained — it can be compiled
and tested without linking SDL.

## File Layout

```
src/
├── main.c              SDL_MAIN_USE_CALLBACKS entry point
├── console_defs.h      SDL-free constants, forward types, stdlib memory macros
├── host.c/h            The window: presentation, window events, restart
├── boot.c/h            The boot screen: its picture, its chime and its time
├── boot_data.h         Its logo and notes, written by tools/build-boot.js
├── panel.c/h           The physical pixels of the display a window is on
├── dev_msg.c/h         Console panel messages: parser, log, stdin reader (dev runtime)
├── dev_watch.c/h       Project files changed on disk, for the editor (dev runtime)
├── console.c/h         One running cart: create/event/iterate/destroy
├── runtime.c/h         QuickJS-NG wrapper
├── quickjs_compat.h    The QuickJS-NG header, with its warnings silenced
├── graphics.c/h        Software framebuffer renderer (includes console_defs.h, not console.h)
├── graphics_internal.h Helpers shared by the graphics_*.c files
├── graphics_font.c     The cart's own fonts: storage and drawing
├── graphics_light.c    Light: its table, its map for lines of texture, and the light of lamps on what is drawn
├── graphics_sheet.c    Sprite sheet loading and quantising
├── graphics_sprite_meta.c  Sprite flags and sheet pixel access
├── graphics_state.c    Palette, camera, clip, fill pattern, colour and cursor state
├── simd.h              16-byte SIMD row ops: SSE2, NEON, wasm-simd128; callers hold the scalar fallback
├── audio.c/h           Synth playback device and master volume
├── synth.c/h           Chip-tune synth: waveforms, effects and the envelope
├── input.c/h           Virtual input mapping
├── event.c/h           Event bus
├── mouse.c/h           Mouse state
├── gamepad.c/h         Gamepad state (up to 4)
├── touch.c/h           Touch points
├── tween.c/h           Managed tweens and standalone easing
├── particles.c/h       Fixed-pool particle system
├── usage.c/h           How much of each limit a game uses (sys.usage)
├── ui.c/h              ui layout helpers: rect splitting, stacking, groups
├── ui_flex.c/h         Flexbox-style layout solver (no SDL)
├── ui_pointer.c/h      Pointer presses with capture
├── ui_text.c/h         Keyboard editing of one line of text
├── cart.c/h            Cart loading and persistence
├── cart_fs.c/h         Reading a cart's files: the path rule and size limit
├── cart_zip.c/h        Reading a cart file (.dithr): a zip archive
├── inflate.c/h         Decompressing its entries (deflate)
├── cart_import.c/h     Sprite sheet image loading (PNG)
├── map_json.c/h        Reading and writing map.json, its tiles outside the JS heap
├── synth_json.c/h      sfx.json and music.json loaders
├── font_json.c/h       Reading the cart's font files
├── scene.c/h           3D scenes: from their blocks to the faces that show
├── scene_light.c       The light on those faces, with shadows
├── scene_draw.c        The camera, and drawing faces and sprites with a depth for each pixel
├── scene_play.c        What a game asks of a scene, and the cells it changes
├── scene_walk.c        Moving a player through a scene
├── scene_json.c/h      Reading scene files
├── scene_edit.c        What the editor does to a scene: its cells, a part's size, and writing its file
├── json_read.c/h       Shared helpers for reading those JSON files
├── font.h              Built-in bitmap font data, written by tools/build-font.js
├── font_stand_in.h     The letters past ASCII in the editor's text, written by the same script
├── fonts/              The built-in fonts' source files (BDF), and those of the letters in x11/
└── api/
    ├── api_common.h    Shared helper macros for API bindings
    ├── api_register.c  Registers all namespaces on the JS global
    ├── gfx_api.c       gfx.* namespace
    ├── map_api.c       map.* namespace
    ├── scene_api.c     scene.* namespace
    ├── dev_scene_api.c The part of the editor's dev namespace that edits scenes
    ├── key_api.c       key.* namespace
    ├── mouse_api.c     mouse.* namespace
    ├── touch_api.c     touch.* namespace
    ├── pad_api.c       pad.* namespace
    ├── input_api.c     input.* namespace
    ├── evt_api.c       evt.* namespace
    ├── sfx_api.c       sfx.* namespace
    ├── mus_api.c       mus.* namespace
    ├── math_api.c      math.* namespace
    ├── cart_api.c      cart.* namespace
    ├── sys_api.c       sys.* namespace
    ├── col_api.c       col.* namespace (collision helpers)
    ├── cam_api.c       cam.* namespace (camera helpers)
    ├── tween_api.c     tween.* namespace
    ├── particles_api.c particles.* namespace
    ├── ui_api.c        ui.* namespace
    ├── synth_api.c     synth.* namespace, and the music player behind mus.*
    └── dev_api.c       dev.* namespace (the editor only, dev runtime)
```
