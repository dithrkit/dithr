# Roadmap

What dithr is for, what is settled, what may come next and what will not. Read it
before planning work: nothing under "Removed", "Not planned" or "Deferred" is
added or extended without a new decision.

How dithr got here is in [the refocus plan](refocus-plan.md): the plan of
December 2026 that cut dithr down to this goal, as it was agreed and as it
shipped.

## Goal

dithr is a pixel-art game console in the spirit of Pico-8, without Pico-8's
limits, with games written in TypeScript instead of Lua. It draws in 2D: sprites,
maps, shapes and lines of texture. It also draws small 3D scenes, built from the same
tiles in the editor.

Everything needed to make a game ships in one package: editors for code,
sprites, tilemaps, scenes, sound effects and music. Finished games ("carts") are easy to
export and share, and play on the web, Windows, Linux and macOS.

Features that did not serve that goal were removed. New features are judged
against it.

## Where it stands

- **The refocus is done.** It shipped as `0.10.0`: the cuts, the editor that
  the game runs inside, the single-file cart, the exports and the web player.
  It was finished when one small game had been made from start to finish in the
  editor and exported everywhere, and that game is the flagship example,
  `examples/lamplighter`.
- **Since then:** desktop exports for other systems, the editor's new layout
  with a tab for the game, fonts in a cart with a FONT tab, PNG cartridges, and
  a page in the editor for what `cart.json` says. `CHANGELOG.md` has each
  release.
- **dithr is pre-1.0.** The JS API, the cart format and the set of packages may
  still break. A release that breaks something says how to move over, under
  "Migrating" in `CHANGELOG.md`.

## What may come next

This is not a schedule. One item is agreed at a time, before it is begun.

- **3D scenes, before 1.0.** Agreed on 2027-01-01 and being built: scenes of blocks, half-size
  blocks, slopes, diagonal walls and flat tiles, with sprites standing in them and light with
  shadows. In this order:
    1. The scene file, drawing and light (the `scene` namespace).
    2. What a game needs to play in one: what blocks the way, what a line hits, parts that move.
    3. A small game made with it.
    4. A look back at what that game showed, and changes.
    5. A 3D tab in the editor. Nothing of this is released before it is done.
    6. The release.
    7. Free modelling on the same tab: faces of any shape. The file has room for them from the start.
- **The rest of the editor's design.** What was drawn and is not built: HISTORY.
  Section 1 of [the editor's design](editor-redesign-design.md) has the list.
- **More for games in more than one language.** Letters past ASCII in a cart's own
  fonts and `sys.locales()` are built. So are those letters in the FONT tab. Not agreed yet:
  accented letters in dithr's own fonts, and line breaks for Japanese and Chinese.
  [The design](localization-design.md#7-what-could-follow) has the list.
- **More for games in perspective.** Lines of texture (`gfx.tline`), for first-person and Mode 7
  views, from the sheet or from a map, light on them, and a mouse lock to look round with are
  built, which is all that [the design](first-person-design.md) agreed. 3D scenes are their own
  thing, above.
- **A cart format that has settled, and then 1.0.** `1.0` comes once the cart
  file format has settled through real use. From then on a cart made for one
  version must open in the next. 3D scenes add to the format, so the wait starts once they are
  released. [Settling the cart format](cart-format-design.md)
  was the plan, and it is built: what remains is real use, a release or two in
  which the format doesn't have to change. [The promise](cart-format.md#the-promise)
  says what 1.0 will hold to.

## What stays

- npm as the way to install dithr.
- All input: `key`, `mouse`, `pad` (gamepad), `touch` and the `input` action
  mapping.
- Tweens and particles.
- Per-cart resolution, tile size and sheet size.
- Linux ARM64 builds.
- The helper namespaces `col`, `cam`, `evt`, `math` and `ui`.
- `.hex` files for sprites, flags and palettes, one row a line, which a text
  editor and a diff can read.

## Removed

These left in `0.10.0` and do not come back.

- **Post-processing and screen transitions** (the `postfx` namespace).
  `gfx.palSet` fades and cycles colours, which covers part of it. `gfx.relight`
  lights a scene, and is not a way back to effects over the whole screen.
- **Asset importers** for Aseprite, Tiled and LDtk. The built-in editors are how
  maps, sounds and music are made. A sprite sheet may still be a PNG from any
  image tool.
- **File-based audio**: MP3, OGG and WAV, and SDL3_mixer with them. All sound
  comes from the built-in synth.
- **Plain JavaScript carts.** TypeScript is the only language.
- **Vim mode** in the code editor.
- **Example carts that each showed one feature.** The examples are
  now `lamplighter`, `cinderdeep`, `gravebell`, `ritekeeper`, `keybreaker`,
  `knavefall`, `puppy_capers`, `curfew`, `hello_world`, `spritemark` (the benchmark), `synth_demo` and
  `touch_demo`.

## Not planned

Each was weighed and turned down, for a reason that still holds.

- **Build commands in a cart.** Opening a stranger's cart must never run a
  shell command. `dithrkit` builds the TypeScript with its own fixed esbuild
  call, and carts have no `buildCommand`.
- **Encrypted carts.** The key would have to ship inside the player, where it
  can be found. A cart exported without its source is harder to read, not
  protected: the player has to read the code and the assets to run them.
- **QuickJS bytecode in carts.** QuickJS does not check bytecode, so a public
  player could not safely accept it.
- **TrueType fonts.** Smooth edges do not fit a fixed colour palette. A cart's
  own fonts are pixel fonts ([Fonts in a cart](fonts-design.md)).
- **A general 3D engine.** No imported models, skeletons, shaders or physics. Scenes are made
  of blocks and flat tiles, on the editor's 3D tab. Until 2027 this said no 3D at all. It changed
  when a test drew 8,960 textured faces in 3 ms a frame on a phone.
- **Games larger than 640×480.** That is the limit either way up
  (`docs/cart-format.md`).

## Rules that stand

- **Saves are keyed by where a cart came from,** not by its title, so a cart
  that copies another's title cannot read or overwrite its saves.
- **A game reads the system clipboard only when the player pastes.** At any
  other time `sys.clipboardGet` gives back what the game itself last set. The
  web player never reads the browser's clipboard, and writes to it only after a
  press.
- **Whatever reads a file from a cart has a fuzz target,** and the cart loader
  caps the size of what it unpacks.
- **The game runs on a copy of the assets.** The editor owns the originals, so
  what a running game changes is gone when it stops, and what the editor
  changes is saved and reaches the running game.
- **Exported games never hold the editor.** They hold the player, the cart and
  `NOTICES.txt`.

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
- **A fixed scale for expand mode.** The cart chooses how many physical pixels
  a game pixel takes, and a larger window shows more of the game. Today the
  scale grows with the window, and the screen grows to at most twice the cart's
  size on each side. It would suit interfaces laid out with `ui.layout`.
- **A Pico-8 asset converter.** `dithrkit import-p8` made a project from a
  text-format cartridge's sprites, flags, map, sounds and music. Only the test
  version 0.12.0-rc.1 had it. It was removed while dithr's own formats are still
  changing, and would need reworking before 1.0.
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
