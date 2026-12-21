# Milestone 2 design: the editor wraps the game

Status: **approved** on 2026-12-08, with the decisions at the end. Written 2026-12-08.
The plan is complete as of 0.10.0 and is kept as a record. The sections below describe
the code as it was before the work, not as it is now. It covers all three steps of
milestone 2 in [the refocus plan](refocus-plan.md), the roadmap of the time, as
it requires before any code is written. The roadmap's decisions are taken as given. This document decides
how to build them. The questions it cannot settle alone are listed at the end.

## What the code looks like today

- `dtr_console_t` owns one running cart: its JavaScript runtime, screen,
  palette, sound, input state, events, tweens, particles and UI state. It also
  owns the window, the renderer and the screen texture.
- Only four pieces of state are global to the process:
    - The synth store in `synth_api.c` holds the sound effects, the four playback
      voices, the note preview voice and the music player. Its comment says the
      editor is its only user, but `sfx.play` and `mus.play` use it too.
    - The tween promise tables in `tween_api.c`.
    - The bytecode cache in `runtime.c`. It is keyed by file path and
      modification time, and serialised bytecode loads into any runtime, so it
      can stay shared.
    - The web build's app pointer in `main.c`. The web build only ever runs the
      player, so it can stay too.
- The editor is an example cart that edits the project it sits in. It loads
  that project's sprites, map, sounds and music into its own sprite sheet, map
  and synth store, and saves them with `sys.writeFile`. Its music tab plays
  patterns with its own JavaScript player.
- The editor draws everything with one palette, so project sprites already show
  in the wrong colours whenever the project's palette differs from the editor's.
- **Hot reload bug, confirmed.** The release workflow builds the npm runtimes
  with the `release` preset, where `DTR_DEV_BUILD` is off. The file watcher only
  exists under `#if DEV_BUILD`. The published `0.10.0-rc.1` binary contains the
  reload routine but not the watcher, yet `dithrkit dev` launches it and prints
  that hot reload is active.
- With `buildCommand` set in `cart.json`, a development build runs the build
  inside its frame loop and waits for it, so the window freezes for the length
  of each build. `dithrkit dev` already runs esbuild in watch mode beside the
  runtime.

## 1. Two runtimes

| Runtime | Binary      | Built with                     | Used by                          |
| ------- | ----------- | ------------------------------ | -------------------------------- |
| Player  | `dithr`     | `release` preset               | `dithrkit run`, exports, the web |
| Dev     | `dithr-dev` | `release-dev` (`DEV_BUILD=ON`) | `dithrkit dev`                   |

- Each per-platform runtime package (`@dithrkit/darwin-arm64` and the others)
  carries both binaries. This adds about 4 MB to each package and keeps the
  package set unchanged. `binary.js` gains a lookup for the dev binary.
- `dithrkit export` keeps copying the player binary only, so exported games
  never contain the editor, hot reload or build commands.
- The web build stays player-only. The editor in the browser is deferred.
- Everything this document adds to the engine is compiled only into the dev
  runtime. The one exception is the change to music (section 6), which is part
  of the public `mus` API.
- **The editor bundle.** The editor's TypeScript moves from `examples/editor` to
  `packages/editor`, a private package that is not published on its own. The
  SDK's build bundles it into `@dithrkit/sdk` under `editor/`. `dithrkit dev`
  starts `dithr-dev --editor <sdk>/editor <project>/cart.json`. Run without
  `--editor`, `dithr-dev` plays the cart alone with hot reload, which is how the
  tests and the first PR use it.
- The first PR of the milestone ships `dithr-dev` and points `dithrkit dev` at
  it. That fixes the hot reload bug before any editor work begins.

## 2. Programs and the host

A **program** is one running cart: today's `dtr_console_t` without the window.
The new **host** owns everything there is only one of per process.

| Host (`dtr_host_t`, new)                             | Program (`dtr_console_t`)                                         |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| Windows, renderers and textures                      | JavaScript runtime                                                |
| Views: which program shows where, at what scale      | Screen buffer, palette, engine overlay                            |
| Focus and routing of keyboard, mouse, touch, pads    | Key, mouse, pad and touch state; input mappings                   |
| Frame pacing                                         | Its own target FPS, fixed-update accumulator and clock            |
| File watching, the message channel from `dithrkit`   | Sound: its own playback device, synth store and music player      |
| Starting and stopping the game program (dev runtime) | Events, tweens and their promises, particles, UI state, save data |

- The player runtime is a host with one program and one view that fills the
  window using the cart's `scaleMode`, so it behaves exactly as today. This is
  checked with the deterministic frame-hash test used for milestone 1's palette
  PRs: every example must produce the same frames before and after the split.
- The dev runtime is a host with an editor program and, while the game plays, a
  game program.
- The synth store and the tween promise tables become part of each program.
  The synth store exists even without a sound device, because `synth.set` must
  work without one. SDL3 gives every `SDL_OpenAudioDevice` call
  its own logical device, so each program has its own volume, and closing the
  game's device silences it at once.
- A program renders into its own ARGB buffer. The host uploads that buffer to
  the texture of each view showing the program.
- Each program keeps its own timing. Every host frame, the host steps each
  program whose frame is due, then presents. The editor runs at 60 FPS. A game
  at 30 FPS steps every other host frame. The player paces its one program the
  same way (decision 6).

### Window calls made by the game

The game does not own the window in the dev runtime.

| Call                                      | In the dev runtime                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `sys.quit()`                              | Stops the game, as Esc does                                                                                        |
| `sys.restart()`                           | Plays the game again from the start                                                                                |
| `sys.setFullscreen()`, `sys.windowSize()` | Ignored while docked, with a note in the console panel. Applied to the game window once it is popped out (step 3). |
| `sys.pause()` and the pause screen        | Work as in the player, inside the game panel                                                                       |

## 3. The editor screen: two palettes on one screen

The editor must show project sprites, tiles and colour swatches in the
project's palette, and its interface in its own fixed palette. One 8-bit screen
buffer cannot hold both, because a project palette may use all 256 colours.

The editor program therefore draws on two layers:

- **Content layer:** the program's normal screen buffer. Its palette is the
  project's palette. The sprite canvas, sprite sheet, map view and swatches are
  drawn here.
- **Interface layer:** on top, in the editor palette, where colour 0 is
  transparent. Panels, text, grids, cursors and selections are drawn here. The
  interface leaves colour 0 wherever the content below should show.

This extends the engine overlay added in milestone 1 (#93). That overlay already
is a fixed-palette layer composited on top with colour 0 transparent, and the
engine's own screens (pause, errors, reload toast, `sys.drawFps`) already use
it. The editor palette grows to 16 colours and replaces the overlay's 7, so the
editor and the engine's own screens share one palette. The editor chooses its
layer with a `dev` call (section 9), and its drawing goes to the interface
layer unless it chooses otherwise.

The cost is one extra composite of the editor's screen per frame. Milestone 1
measured that overlay at about 8 µs on a 320×180 screen, which suggests about
50 µs at 800×450. Step 2 measures it properly, as the roadmap asks.

## 4. The game panel

- The editor lays out its panels and tells the host the rectangle reserved for
  the game, in editor pixels. The host returns the rectangle the game actually
  covers, so the editor can frame it.
- The game is drawn by the host as a separate view on top of the editor's
  screen. It is not copied into the editor's buffer. Two things follow from
  this:
    - The game keeps its own palette and full resolution.
    - It can move to another window in step 3 without other changes.
- The game panel has a scale setting, a personal per-project setting kept in
  `.dithr/`. The pop-out window in step 3 offers the same choices.
    - **Fit**, the default, shows the game at the largest whole-number scale of
      physical pixels that fits the panel, centred. Only when even 1× does not
      fit does it shrink the game below 1× to fit, with smooth filtering, so no
      rows or columns of pixels disappear. The panel shows the scale, such as
      "75%", whenever it is not a whole number.
    - **Fixed 1×, 2×, 3× and up** shows exact pixels at that scale, centred and
      cropped when they do not fit.

### Focus and input

- The editor and the game each take focus. Pressing Play gives the game focus.
  Clicking in the game panel gives it focus, and clicking anywhere else gives it
  back to the editor.
- Keyboard and text input go to the focused program. Gamepads go to the game
  whenever it is running.
- Mouse movement, buttons and wheel go to the program under the pointer. The
  game receives coordinates in its own pixels. Touch is mapped the same way.
- **Esc always stops the game.** The dev runtime takes Esc before the game sees
  it. It is the only key taken.

## 5. Play, stop and what persists

- **Play** first writes any pending autosaves (section 7), then creates a fresh
  game program from the project's `cart.json`. The game loads its assets from
  disk like any cart, so it starts from the saved project. It runs the last
  successful build of the code.
- **While playing:**
    - **Asset edits.** After each edit, the editor asks the host to push the
      changed asset into the game: the sprite sheet and flags, the map, the
      sound effects, the music or the palette. The host copies it from the
      editor program into the game program in C, at most once per frame. A push
      replaces that asset in the running game, including any changes the game
      had made to it.
    - **Code edits.** When the build output changes, the host hot-reloads the
      game program with the existing reload, which keeps state through `_save`
      and `_restore`.
- **Stop**, by Esc or the stop button, destroys the game program and closes its
  sound device. Everything the game changed while it ran is gone, because only
  its own copies were changed. The editor's originals were never touched.
- **Errors.** An uncaught error shows the engine's error screen in the game
  panel, as in the player, and is also listed in the console panel.
- **Save data.** The game's save data (`cart.save`, `cart.dset`) lives where the
  player keeps it for the same cart ID, so a game played in the editor and in
  the player shares its saves.

## 6. Music through the engine's player

Three calls join the public `mus` namespace, mirroring `synth.set` and
`synth.get` for sound effects:

- `mus.set(n, pattern)` sets pattern `n` from a plain object.
- `mus.get(n)` returns pattern `n` as that object.
- `mus.mute(channel, muted)` silences or restores one of the four channels while
  music plays.

The editor program keeps the project's patterns in its own music player, as it
already keeps the project's sound effects in its own synth store. The music
tab plays them with `mus.play`, so they sound exactly as they will in the game.
The JavaScript player in `music_editor.ts` is removed.

## 7. Saving and files

- **Asset edits save automatically.** About half a second after the last change
  to an asset, and always before Play and on quit, the editor writes the file.
  The sprite sheet keeps its format: a PNG sheet is written as PNG, a `.hex`
  sheet as hex. Undo is kept in memory for the session.
- **Code is written on Ctrl+S.** `dithrkit dev` rebuilds it with esbuild in
  watch mode, and the host hot-reloads the game when the output changes.
- **Changes on disk.** The host watches the project folder, apart from `dist/`,
  `node_modules/`, `.dithr/` and `.git/`, and tells the editor which files
  changed.
    - The host records each file the editor writes, so the editor's own saves
      are not reported back as outside changes.
    - When the editor has no unsaved edits to a changed file, it reloads it, and
      pushes it into the game if one is running.
    - When it has unsaved edits (an unsaved code buffer, or an asset inside its
      autosave delay), it asks whether to keep its version or load the one on
      disk.
    - When a reloaded PNG sheet contains colours missing from the palette, the
      editor offers to add them. If declined, those pixels use the nearest
      colour, as on load today. This needs an engine call that lists a PNG's
      colours that are not in the palette.
- **`.dithr/`** is created in step 1 for per-project personal state, and
  `dithrkit create` adds it to `.gitignore`. It replaces the
  `editor-prefs.json` that the editor writes into the project folder today.
  Step 2 adds the rest of the settings.

## 8. The console panel

The console panel lists, in one scrolling list:

- build results from esbuild;
- type errors from the TypeScript compiler;
- live-edit messages from the host, such as "code reloaded in 12 ms", a failed
  reload, or a file changed on disk;
- the game's `sys.log`, `sys.warn` and `sys.error` output and uncaught errors.

Build results and type errors come from `dithrkit dev`, which runs outside the
runtime:

- `dithrkit dev` writes each message as one line of JSON to the runtime's
  standard input. The dev runtime reads standard input on a small reader thread
  and hands the messages to the editor each frame. The terminal keeps showing
  the same output.
- **Type checking.** `dithrkit dev` runs the project's own TypeScript compiler
  as `tsc --noEmit --watch`. New projects already depend on `typescript`. It
  parses the errors into file, line, column and message, so the editor can list
  them. Type errors never stop the build or the game, because esbuild does not
  type-check. When the project has no TypeScript compiler, the console panel
  says type checking is off.
- **Builds.** `dithrkit dev` already runs esbuild. The dev runtime no longer
  runs `buildCommand` itself: the field is removed from the cart format.

The message format gets a fuzz target, because it is new input-handling surface.

## 9. The `dev` namespace

The editor program, and only the editor program, gets a `dev` namespace. Games
never see it, and the player runtime does not have it. It is internal to the
dev runtime and the editor bundle, so it goes in neither `dithr.d.ts` nor the
API reference. The editor declares its types itself. A sketch of what it
covers:

| Area      | Calls (names are provisional)                                           |
| --------- | ----------------------------------------------------------------------- |
| Layers    | Choose the content or interface layer                                   |
| Game      | Play, stop, state, the game panel rectangle, focus                      |
| Live edit | Push an asset (sheet, flags, map, sfx, music, palette) into the game    |
| Messages  | Receive console messages; event when files change on disk               |
| Project   | The project folder for `sys.readFile` and `sys.writeFile`; palette size |

`sys.readFile` and `sys.writeFile` in the editor program resolve paths against
the project folder, not the editor bundle's folder, with the same rules against
leaving it.

## 10. Palette editing

The sprite editor can add, edit and remove colours. The project palette is the
editor's content-layer palette, so edits show at once and are pushed to the
game like any other asset.

- **Add** appends a colour, up to 256.
- **Edit** changes a colour's RGB value. Its number stays the same.
- **Remove** asks which colour should replace it. Every pixel of the removed
  colour becomes the replacement, and every colour above it moves down one
  number, with the sprite sheet renumbered to match.
    - Code that uses colour numbers, such as `gfx.color(9)`, cannot be
      renumbered. The editor warns which numbers will change before removing.
    - Colour 0 can be edited but not removed, because it is the transparent
      colour.

## 11. Built now for steps 2 and 3

Step 1 is built so that steps 2 and 3 add to it rather than rework it:

- **Editor size.** In step 1 the editor's screen is a fixed 800×450, shown
  letterboxed as carts are today. The editor lays out every panel from
  `sys.width()` and `sys.height()` each frame, never from constants. Step 2 then
  only has to make the buffer follow the window, add an event when it does, and
  present it at a whole-number UI scale.
- **Dividers.** Layout lives entirely in the editor's JavaScript. The host only
  knows the game's rectangle, so draggable dividers are editor-only work.
- **Text.** The editor draws text through one helper and measures it with
  `gfx.textWidth` and `gfx.textHeight`, never with 4×6 constants. Switching the
  editor to the `sm` font is then a one-line change.
- **Pop-out window.** The game is already a separate view with its own texture
  and input mapping, so step 3 means:
    - The host opens a second SDL window with its own renderer and moves the
      game view into it.
    - The game's texture is recreated for that renderer.
    - Input follows the window that has focus.
    - Closing the window moves the view back to its panel.
    - The editor shows a placeholder in the panel while the game is out.
- **Settings.** `.dithr/` exists from step 1. Step 2 adds the per-user settings
  file in the operating system's settings folder, and the `editor` section of
  `cart.json`, which exports strip.
- **Fonts and text scale** (`gfx.print` scale, `gfx.font('md')`) do not depend
  on the two-program work and can land at any point in step 2.

## 12. Testing

- **Player unchanged:** the frame-hash comparison on every example before and
  after the host split.
- **C tests:**
    - Two programs in one process keep separate sound, tweens, palettes and
      input.
    - The view mapping: scale, centring, and mouse and touch coordinates.
    - Asset pushes, and that stopping discards the game's changes.
    - Focus routing, including Esc.
    - The message parser, which also gets a fuzz target.
- **Memory:** play and stop repeated 100 times under ASan, and with the `leaks`
  tool on macOS.
- **The editor's UI test** moves with the editor. It drives the dev runtime with
  both programs: play, edit a sprite, check that the game sees it, stop, and
  check that a `map.set` made by the game is gone.
- **SDK tests:**
    - `dithrkit dev` starts `dithr-dev` with `--editor`.
    - The message channel.
    - Parsing of `tsc` output.
- Each PR keeps the usual bar: the full suite passes and the kept examples
  build, lint and typecheck.

## 13. Order of work

Each PR leaves `main` working. Milestone 2 ships as `v0.10.0-rc.2` on `next`
once all three steps are in.

**Step 1**

1. Ship the dev runtime. Release builds `dithr-dev` into every runtime package,
   and `dithrkit dev` uses it. This fixes hot reload. `buildCommand` is removed
   from the cart format in the same PR, so the runtime and `dithrkit dev` never
   both build the code.
2. Give each program its own sound and tweens: move the synth store and the
   tween promise tables out of global state.
3. Split the host from the program. The player behaves exactly as before.
4. Let the host run several programs: views, focus, input routing and pacing.
5. Move the editor to `packages/editor` and bundle it into the SDK. Add `--editor`,
   the `dev` namespace, the two layers and the 16-colour editor palette.
   `dithrkit dev` keeps launching the game alone until PR 6.
6. Add the game panel and Play and Stop, with live asset pushes and the rules
   for window calls. `dithrkit dev` switches to the editor.
7. Add the console panel: the message channel, game logs, build output and
   background type checking.
8. Play music through the engine's player: `mus.set`, `mus.get` and `mus.mute`.
9. Add saving: autosave, Ctrl+S, `.dithr/`, and reloading and conflict
   warnings for files changed on disk.
10. Add palette editing and the offer to add a reloaded PNG's new colours.

**Step 2**

11. Make the editor's screen follow the window, presented at a whole-number UI
    scale, and measure the cost.
12. Add draggable dividers.
13. Add a scale argument to `gfx.print`.
14. Add the five font sizes.
15. Add editor settings in all three places.

**Step 3**

16. Add the pop-out game window.

## Decisions

Jake settled the open questions on 2026-12-08:

1. **`buildCommand` is removed** from the cart format, a breaking change.
   `dithrkit dev` does all building.
2. **Six examples remain** once the editor moves to `packages/editor`:
   hello_world, platformer, tilemap, synth_demo, spritemark and touch_demo.
3. **The game panel has a scale setting:** Fit by default, which shrinks a game
   that does not fit at 1×, or a fixed whole-number scale that crops. See
   section 4.
4. **Both binaries ship in the existing runtime packages.**
5. **Esc always stops the game** in the dev runtime, for now.
6. **The player runs at the cart's target frame rate.** Found while building
   PR 4: the player had no pacing. It ran as fast as it could on the desktop
   and at the display's rate on the web, so `timing.fps` and
   `sys.setTargetFps` did nothing. The host now paces every program, the
   player's included, by its target FPS.
7. **The game panel is a right column, always shown.** Settled while building
   PR 6, as section 4 does not place the panels. On the 800×450 screen the
   tabs take the left 480 pixels. A right column of 320 pixels holds the game
   panel on top, with Play and Stop, and the console panel below it from PR 7.
   When nothing plays, the game panel shows how to start. The dividers of PR 12
   make the split adjustable.
