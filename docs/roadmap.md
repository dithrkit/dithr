# Roadmap: refocusing dithr

**Status:** complete as of 0.10.0. All three milestones have shipped, and this
document is kept as a record of the plan and why it was made. The sections
"What stays", "The editor redesign" and "Deferred" are still current; the
rest is written as it was planned, with the lines that no longer match what
shipped corrected.

This document records the plan to narrow dithr back to the reason it was
created. It was agreed on 2026-12-07, with `v0.9.0` as the starting point. It
covers what is being removed, what is being built, the order of the work, and
the reasoning behind each decision, so that anyone picking up the work can
continue without the original discussion.

## Goal

dithr is a 2D pixel-art game console in the spirit of Pico-8, without Pico-8's
limits, with games written in TypeScript instead of Lua.

Everything needed to make a game ships in one package: editors for code,
sprites, tilemaps, sound effects and music. Finished games ("carts") are easy to
export and share, and play on the web, Windows, Linux and macOS.

Features that do not serve that goal are being removed. New features are judged
against it.

## Summary of the plan

| Milestone | What it delivers                                                        | Ships as                    |
| --------- | ----------------------------------------------------------------------- | --------------------------- |
| 1         | The cuts: remove what the goal does not need, plus per-cart palettes    | Release candidate on `next` |
| 2         | The editor wraps the game: edit and play in one window, with live edits | Release candidate on `next` |
| 3         | A single-file cart, exports and a web player                            | Stable `0.10.0` on `latest` |

All three are done: milestones 1 and 2 shipped inside `0.10.0`, which is on
`latest`.

The refocus is finished when one small game has been made from start to finish
inside the editor (code, sprites, map, sound and music) and exported to web,
Windows, Linux and macOS. That game became the flagship example,
`examples/lamplighter`.

## How the work ships

- **Branching:** work lands on `main` in small pull requests. There is no
  long-lived release branch.
- **Releases:** milestones 1 and 2 are published only as release candidates on
  the npm `next` channel, so `latest` stays on `0.9.x` until milestone 3 ships.
- **Version:** milestone 3 ships as `0.10.0`. `1.0` comes later, once the cart
  file format has settled through real use.
- **Fixes to 0.9:** a `release/0.9` branch is cut from the `v0.9.0` tag only if
  `0.9` needs a fix.
- **Breaking changes:** dithr is pre-1.0, so the JS API, the cart format and the
  package set may break freely. Each milestone carries a migration note in
  `CHANGELOG.md`.
- **Demo site:** the GitHub Pages site deploys from `main`. It is now the
  cartridge selector for the example carts.

## Milestone 1: the cuts

One breaking release that removes what the goal does not need, so later work
lands on a smaller codebase.

### Removed

- **Post-processing and screen transitions.** The `postfx` namespace and the
  transition effects go, with their tests, fuzz target, docs and types.
- **Asset importers.** Aseprite, Tiled and LDtk import go. The built-in editors
  become the way to author maps, sounds and music. Sprite sheets remain ordinary
  PNG files that any image tool can edit.
- **File-based audio.** SDL3_mixer and MP3, OGG and WAV playback go. All sound
  comes from the built-in synth, as in Pico-8.
- **Plain JavaScript carts.** TypeScript becomes the only supported language. The
  `.js` templates and JavaScript-specific docs go.
- **Vim mode** in the editor's code editor.
- **Most example carts.** Seven remain: `lamplighter` (the flagship, added
  in milestone 3), `hello_world`, `tilemap`, `platformer`, `spritemark` (the
  performance benchmark), `synth_demo` and `touch_demo`. The `editor` example
  moved into `packages/editor` in milestone 2. `touch_demo` was added during
  milestone 1 to replace `postfx_demo` as the cart the browser touch test runs
  on. The other seventeen are removed: `audio_demo`, `collision_demo`, `drawlist_demo`,
  `event_demo`, `gauntlet_clone`, `input_demo`, `map_demo`, `palette_fx`,
  `particles_demo`, `persistence`, `postfx_demo`, `raycaster`,
  `sprite_animation`, `sys_explorer`, `transition_demo`, `tween_showcase` and
  `ui_demo`.

### Changed

- **The synth gets its own audio output.** `src/synth.c` currently plays through
  SDL3_mixer, so it must be ported to a plain SDL audio stream before the mixer
  can be removed. This is the one item in the audio work that is not deletion.
- **`sfx` and `mus` are repointed.** They are file-based today. They stay, but
  play synth-authored data by index: `sfx.play(n)` and `mus.play(n)`.
- **The palette becomes a cart asset.**
    - A cart's `palette.hex` file holds up to 256 colours, one per line. This is
      the format Lospec palettes are distributed in.
    - The hard-coded 256-colour table in `src/graphics.c` is removed.
    - A cart with no palette file gets black and white.
    - `dithrkit create` templates include a 16-colour starter palette matching
      Pico-8's.
    - `gfx.palSet(index, rgb)` is added so carts can fade and cycle colours.
      This partly replaces the removed transitions.
    - Each kept example gets its own `palette.hex`.

### Audits

Four areas were audited for further removals. Each audit produced a list that
the project owner approved before anything was removed. The removals are
listed under "Removed" in the 0.10.0 section of `CHANGELOG.md`.

- JS API functions that duplicate what JavaScript already provides, such as much
  of the `math` namespace.
- Build presets and CI jobs.
- CLI commands, some of which could merge once `dithrkit dev` opens the editor.
- Docs pages and `tools/` scripts.

### Housekeeping

`README.md`, `docs/api-reference.md`, `packages/sdk/types/dithr.d.ts`, the API
parity test and `CHANGELOG.md` are updated with each cut.

## Milestone 2: the editor wraps the game

Today the editor is an example cart, separate from the game being made. In this
milestone it becomes the place where the game runs, in the style of Unity or
Godot: the game plays in a panel of the editor, and edits appear in the running
game.

The design for all three steps is settled before any code is written, so that
step 1 is built with steps 2 and 3 in mind. The central design question is how
the editor and the game run as two separate programs inside one runtime.
The approved design is in [milestone-2-design.md](milestone-2-design.md).

### Two runtimes

Before this milestone, npm shipped one runtime binary per operating system,
built with the `release` preset, which has development features switched off.
Two binaries are published instead:

- **Player runtime:** used by exports and the web player. It has no editor, no
  hot reload and no build commands.
- **Dev runtime:** used by `dithrkit dev`. It adds the editor, hot reload and
  the play controls.

The editor itself is a JavaScript bundle shipped in the SDK package. Exported
games never contain it.

Hot reload is compiled only into development builds, yet `dithrkit dev`
advertised it while using the release binary. That was confirmed and fixed in
this milestone: `dithrkit dev` runs the dev runtime.

### Step 1: two programs, game docked

- The editor and the game run as separate programs in one runtime, each with its
  own screen buffer, palette and sound.
- The editor's music tab plays patterns through the engine's music player (the
  one `mus.play` uses) instead of its own JavaScript player, so music sounds the
  same in the editor and in the game. This needs a way to set patterns from
  JavaScript and to mute channels during playback. It waits for this step
  because the player must first belong to each program rather than be shared.
- The game shows in a panel of the editor at the largest whole-number scale that
  fits. It is never stretched.
- Play runs the game from the start. Stop (Shift+F5) ends it and silences it.
- A console panel shows build output, live-edit messages and cart logs.
- `dithrkit dev` type-checks in the background with the TypeScript compiler and
  lists errors in the console panel. Type errors do not block the game.

#### What persists

The game always runs on its own copy of the assets. The editor owns the
originals. This one rule gives both behaviours people expect:

- **Edits made in the editor persist.** They are written to the project and
  pushed into the running game.
- **Changes the game makes while running are discarded on stop.** For example, a
  cart that calls `map.set()` to break a tile does not alter the project.

#### Saving

- Sprite, map, sound and palette edits save automatically. Undo is the safety
  net.
- Code is written on Ctrl+S, because saving code triggers a rebuild and hot
  reload.

### Step 2: resizing and text

- **Editor size.** The editor's screen buffer resizes with the window and fills
  it at any aspect ratio, so a 4:3 or taller window gives the extra space to the
  editor. 800×450 editor pixels was both the default and the minimum; the
  editor redesign made it 960×500.
- **UI scale.** Each editor pixel is drawn at a whole-number scale, chosen
  automatically and adjustable. Since the editor redesign, a window with no
  room for 2× shows the smallest screen at the fraction that fills it, in
  place of 1×, and 1.25×, 1.5× and 1.75× can be chosen. See "The editor's
  screen follows the window" in `docs/architecture.md`.
- **Dividers.** The boundaries between the editor, game and console panels can
  be dragged, within minimum panel sizes. Panels cannot be rearranged. The
  editor redesign gave the game a tab of its own and put the console in a
  panel that opens from the status bar, so these dividers are gone.
- **Text scale.** `gfx.print` gains a whole-number scale argument.
- **Font sizes.** One built-in, fixed-width font family comes in five sizes
  named `xs`, `sm`, `md`, `lg` and `xl`, chosen with `gfx.font('md')`.
    - `xs` is the 4×6 font and stays the default for games.
    - The editor defaults to `sm`.
    - The glyph sizes that shipped are 6×9 (`sm`), 8×13 (`md`), 9×15 (`lg`) and
      10×20 (`xl`). The roadmap's draft sizes were 5×7, 7×11, 8×15 and 10×19.
    - The existing form of `gfx.font()` that reads a custom font from the sprite
      sheet stays.
    - A second argument is the font family, `mavee mono` or the variable-width
      `mavee`, and a third the style: see "Fonts" in `docs/editor-redesign-design.md`.
- **Performance.** The cost of the larger editor screen buffer is measured.

#### Editor settings

| Kind                    | Examples                                   | Stored in                                                 |
| ----------------------- | ------------------------------------------ | --------------------------------------------------------- |
| Personal, per project   | Divider positions, pop-out state, last tab | A git-ignored `.dithr/` folder in the project             |
| Personal, everywhere    | UI scale, code font size                   | The operating system's user settings folder               |
| Shared with the project | Settings every contributor should get      | An `editor` section in `cart.json`, stripped from exports |

`cart.json` remains the only manifest. `dithrkit create` adds `.dithr/` to the
new project's `.gitignore`.

### Step 3: pop-out game window

- The game panel can move into its own window, including onto a second monitor.
- Input goes to whichever window has focus.
- Closing the game window returns the game to its panel.

### Throughout milestone 2

- **Palette editing** in the sprite editor: add, edit and remove colours.
  Removing a colour remaps the pixels that used it, because sprites store colour
  indexes.
- **External editing.** Project files can still be edited in VS Code or an image
  tool. The editor reloads files changed on disk and warns when it has
  conflicting unsaved edits. When a reloaded PNG sheet contains colours missing
  from the palette, the editor offers to add them.
- **The editor's own palette.** The editor draws its interface with a fixed
  palette that is separate from the cart's.

## Milestone 3: cart file, exports and web player

### The cart file

- A cart is a single archive with the extension `.dithr`, for example
  `game.dithr`. It holds the manifest, ready-to-run JavaScript and all
  assets, and the TypeScript source if its author includes it.
- The player runtimes, native and WebAssembly, open the archive directly.
- Because the archive carries ready-to-run JavaScript, playing a cart never
  needs Node. This also keeps a standalone app possible later.
- The layout leaves room for a PNG cartridge wrapper later.

### Carts with and without source

- **Without source, the default.** The cart has the minified JavaScript and the
  assets, and a manifest flag makes the editor refuse to open it.
- **With `--source`.** The cart includes its TypeScript source, so others can
  open it in the editor and learn from it.

It was the other way round until December 2026, with `--sealed` to leave the
source out: see `docs/export-and-limits-design.md`.

Leaving the source out is deterrence, not protection. The runtime has to read
the code and assets to run them, so a determined person can extract them.
Encryption was rejected because the key would have to ship inside the runtime.
QuickJS bytecode was rejected because QuickJS does not validate bytecode, so a
public player could not safely accept it.

### Exports

`dithrkit export` produces the cart file, alongside the existing web export and
the desktop export for the operating system it is run on. Exports for other
systems came later (see "Shipped after the plan").

### Web player

One static, play-only page that runs only the carts listed in the page:

- **One cart.** An author hosting their own game uses this.
- **Several carts.** The page shows a cartridge selector. The project's GitHub
  Pages site becomes this selector for the example carts.

A "click to start" screen covers the browser rule that blocks sound until the
visitor interacts with the page.

A page that takes a visitor's own cart is deferred (see below).

### Security requirements

- **No build commands in carts.** A cart file never carries or runs a
  `buildCommand`. The SDK rebuilds with its own fixed esbuild call. This
  requirement is not negotiable: opening a stranger's cart must never run a
  shell command.
- **Saves keyed by origin.** Saves were keyed by cart title, so a cart that
  copied another's title could read and overwrite its saves. They are now keyed
  by where the cart came from.
- **Hardened loader.** The archive loader gets a fuzz target and a cap on
  unpacked size.
- **Clipboard.** How `sys.clipboardGet` behaves in the browser must be checked.
  If it can read the clipboard without asking, it is disabled in the web
  player.

## What stays

- npm as the way to install dithr.
- All input: `key`, `mouse`, `pad` (gamepad), `touch` and the `input` action
  mapping.
- Tweens and particles.
- Per-cart resolution, tile size and sheet size.
- Linux ARM64 builds.
- The helper namespaces `col`, `cam`, `evt`, `math` and `ui`, as the milestone 1
  API audit left them.

## Shipped after the plan

- **Cross-OS desktop export.** `dithrkit export --desktop --target` exports for
  other systems with no cross-compiling: the runtimes are prebuilt, so it takes
  the other systems' player from the npm registry (checked against the
  registry's integrity hash, then cached) and writes one archive per system, so
  executable permissions survive. See `docs/cli.md`.

## The editor redesign

The first phase is built. The game and the console left the editor's right-hand
column: the game has a tab of its own, the console is in a panel that opens
over the foot of any tab, and the five editing tabs have new layouts in the
freed width. The editor's screen grew to 960×500, and the UI scale may be a
fraction below 2×. What milestone 2 says above about the docked game, the
console panel and their dividers is how it was before.

[The Editor](editor.md) describes the result. The design is in
`docs/editor-redesign-design.md`, with what is left of it in its section 1.

## Deferred

These were discussed and set aside. The notes record what was already worked
out.

- **A web player for visitors' own carts.** "Insert cartridge" by
  drag-and-drop or a file picker. It needs an origin of its own, on a separate
  GitHub account or a custom domain: all Pages sites under one account share a
  single web origin, and a hostile cart that found an engine bug could act as
  that origin. Decided 2026-12-09, when the player moved to the project's Pages
  site.
- **Loading a cart in the web player by URL.** A `?cart=` parameter on the open
  player. It needs the cart's host to allow cross-site requests.
- **macOS signing and notarization.** Exported macOS games are unsigned and
  trigger a Gatekeeper warning. Fixing this needs an Apple Developer account.
- **The editor in the browser.** Native only for now. A browser version could
  not pop the game out into a second window.
- **A particle editor.** It needs a particle asset file, a way to spawn a saved
  effect by name, and sprite particles, which the particle system does not have.
- **Fonts as cart files, and a FONT tab** to make them in. They come
  after dithr's own fonts, `mavee mono` and `mavee`, which are built: see "Fonts" in
  `docs/editor-redesign-design.md`. TrueType fonts are not planned, because
  smooth edges do not fit a fixed colour palette.
- **A fixed scale for expand mode.** The cart chooses how many physical pixels
  a game pixel takes, and a larger window shows more of the game. Today the
  scale grows with the window, and the screen grows to at most twice the cart's
  size on each side. It would suit interfaces laid out with `ui.layout`.
- **A Pico-8 asset converter.** `dithrkit import-p8` made a project from a
  text-format cartridge's sprites, flags, map, sounds and music. Only the test
  version 0.12.0-rc.1 had it. It was removed while dithr's own formats are still
  changing, and would need reworking before 1.0.
- **PNG cartridge images.** A cart stored inside a picture of its label, as
  Pico-8 does. `dithrkit export --png` writes one with a drawn label, and the
  player and `dithrkit unpack` open it. The label art is still to come.
    - **How:** the cart file's bytes follow the picture's. A PNG is read from its
      start and a zip from its end, so one file is both. Tried 2026-12-18: the
      player ran such a file as it was.
    - **Name:** `game.dithr.png`, so that other programs show the picture. The
      player takes any `.png`, as downloads get renamed.
    - **Label art, next:** a `label` picture named in `cart.json`, then a button
      in the editor that takes it from the running game. The export draws it in
      the cartridge's frame, which has room for 320×180 pixels.
    - **The catch:** many sites and chat programs compress pictures again, which
      drops the cart and keeps the picture. The player should say that the
      picture has no cart in it. Pico-8 keeps the data in the pixels, which
      survives a re-saved PNG but not a JPEG, and fits 32 KB; a dithr cart can be
      far larger.
    - **Web exports** keep the plain cart file, so that players don't download the
      label with the game.
- **A standalone app** that needs no Node. It requires stripping TypeScript
  types and bundling inside the engine.
- **A hosted cart gallery.** It needs a backend and moderation.
- **Third-party SDK extensions.** The proposal is one cart-side `ext` bridge
  with two kinds of host: page JavaScript on the web, for portals such as Poki,
  and native plugins beside an exported executable, for Steam. The web bridge
  would come first. Plugins must never load from a cart file or in the open web
  player.
- **Network play.** An idea only. It would need a permission declared in the
  manifest with default deny, a message-based API, and most likely a relay
  server. Browsers cannot open raw TCP connections, so it would use WebSocket.
