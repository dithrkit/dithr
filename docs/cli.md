# CLI Reference

The `@dithrkit/sdk` package provides the `dithrkit` command-line tool for
creating, building, running, and exporting dithr carts.

## Installation

```bash
npm install @dithrkit/sdk
```

Or scaffold a project which includes the SDK as a dev dependency:

```bash
npm create @dithrkit my-game
```

## Commands

### `dithrkit create <name>`

Scaffold a new dithr project.

```bash
dithrkit create my-game
dithrkit create my-game --template platformer
```

Projects are TypeScript: `src/main.ts` is bundled to `dist/main.js`.

| Option           | Description                         |
| ---------------- | ----------------------------------- |
| `--template, -t` | Template to use (blank, platformer) |

### `dithrkit import-p8 <game.p8> [name]`

Make a new project from a text-format PICO-8 cartridge.

```bash
dithrkit import-p8 game.p8           # into ./game/
dithrkit import-p8 game.p8 my-port   # into ./my-port/
```

The project is the blank template's, so the folder must not exist. Only `.p8`
files are read; save a `.p8.png` from PICO-8 as text first (`save game.p8`).
The file may be up to 2 MiB. The command prints what it converted and a
warning for anything that did not map. It converts:

- **Palette:** PICO-8's 16 standard colours (the `palette.hex` every new
  project has). The 16 secret colours are not imported.
- **Sprites:** `__gfx__` into `sprites.hex`, a 128×128 sheet of 8×8 sprites,
  and `__gff__` into `flags.hex`.
- **Map:** `__map__` (rows 0 to 31) and the lower half of the sprite sheet
  (rows 32 to 63, which PICO-8 shares with it) into `map.json`, one tile layer
  of 128×64. A map cell holds the sprite number plus one, and 0 is empty, so
  PICO-8's cell 0 stays empty and cell _n_ becomes tile _n_ + 1.
- **Sound effects:** `__sfx__` into `sfx.json`. Waveforms and effects
  have the same numbers in both. A note's pitch moves up 25 steps to keep its
  frequency (PICO-8's A at 440 Hz is pitch 33, dithr's 58), and a note of
  volume 0 becomes a rest. A volume or effect digit above 7 is set to 7, and a
  speed above 32 is set to 32, each with a warning. PICO-8 loops notes from the
  loop start up to, not including, the loop end; the converted loop end is the
  last note looped, and a loop of the first note alone can't be expressed, so
  it gets a warning and no loop. As in PICO-8, the notes before a loop play
  once. A sound in PICO-8's length mode (loop end 0,
  loop start _N_) is _N_ notes long: the later notes become rests, with a
  warning, but dithr's music times a pattern by its sounds' speed alone, so
  the pattern still lasts as long as 32 notes would. A custom instrument (a
  note that plays another sound effect) has no equivalent: the note uses the
  first waveform the instrument sound effect plays, with a warning. Per-sound
  filter settings (noiz, buzz, detune, reverb, dampen) are not converted, with
  a warning. A silent sound without a loop is left out only when its speed is
  16; at any other speed it is kept, because music times a pattern by it.
- **Music:** `__music__` into `music.json`. A channel PICO-8 switched off is
  `-1`. dithr's pattern flag holds one of loop start, loop back and stop, so
  when PICO-8 combines them, stop wins, then loop back, with a warning. dithr
  also loops back to the nearest loop start _above_ the pattern (or pattern 0),
  where PICO-8 counts the pattern itself, so a pattern that is both loop start
  and loop back loops on itself in PICO-8 but jumps back to an earlier pattern
  in dithr. The command warns wherever the two differ, naming the pattern
  dithr will pick. It also warns when a pattern's channels have different
  speeds or a channel's sound loops: dithr times a pattern by its slowest
  channel's speed (speed / 4 seconds), and PICO-8 by its first channel that
  doesn't loop.
- **Tempo:** dithr's note lasts 44100 / 128 samples at speed 1 and PICO-8's
  183 samples at 22050 Hz, so imported sound and music play about 6% faster.
  Speeds are not rescaled.
- **Code:** the `__lua__` section is saved as `src/pico8.lua.txt`, which
  nothing builds or checks. `src/main.ts` is the blank template's. `__label__`
  is dropped.

Missing or short sections read as empty, a character that is not a hex digit
reads as 0 (with a warning) and unknown sections are skipped. The project
holds a `.prettierignore` naming `map.json`, `sfx.json` and `music.json`, which
the editor saves as compact JSON.

### `dithrkit run [cart-dir]`

Launch the native dithr runtime with the cart in the current (or specified)
directory. The project's TypeScript is built before launching.

```bash
dithrkit run
dithrkit run path/to/cart
dithrkit run --no-build   # skip auto-build
```

| Option       | Description               |
| ------------ | ------------------------- |
| `--no-build` | Skip the TypeScript build |

### `dithrkit dev [cart-dir]`

Build TypeScript in watch mode and open the project in the editor, run by
`dithr-dev`, the dev runtime. [The Editor](editor.md) describes its tabs. F5 or
PLAY plays the game on the GAME tab and gives it the keyboard; Esc takes that back, and Shift+F5 or STOP stops it. While it
plays, edits to sprites, flags, maps, sound effects, music and the palette reach it at once, and
each save rebuilds the code, which the runtime reloads within about half a
second, keeping state through `_save` and `_restore`. The editor saves asset
edits half a second after you stop, and code on Ctrl+S. It reloads project
files changed by other programs, asking first when it has unsaved edits to
one, and keeps its own settings in the project's `.dithr/` folder, which
`dithrkit create` adds to `.gitignore`. Settings for every project, the UI
scale and the code's text size, are kept in `editor.json` in dithr's folder of
the operating system's user settings, beside the games' saves:

| OS      | File                                              |
| ------- | ------------------------------------------------- |
| macOS   | `~/Library/Application Support/dithr/editor.json` |
| Windows | `%APPDATA%\dithr\editor.json`                     |
| Linux   | `~/.local/share/dithr/editor.json`                |

Settings shared with the project go in the `editor` section of `cart.json`,
which exports leave out. The editor's settings page (Ctrl+,, or Cmd+, on
macOS) changes them all, and shows where each is kept. `dithrkit run` and
exports use `dithr`, the player runtime, which has no editor or hot reload.

The project's own TypeScript compiler checks types in the background
(`tsc --noEmit --watch`, using the project's `tsconfig.json`). It must be
installed in the project's own `node_modules`: a compiler hoisted to a folder
above the project (as in a monorepo) is not run, and type checking is off with
a message. The editor's
panel (the PANEL button, or Ctrl+J) lists type errors and esbuild's errors and warnings under PROBLEMS, and in its console with the
game's logs and uncaught errors; the terminal shows them too. Type errors do
not stop the build or the game. `dithrkit dev` sends these to the runtime on
its standard input, one JSON object per line.

```bash
dithrkit dev
```

### `dithrkit build`

Bundle the cart's TypeScript via esbuild. Reads `cart.json` in the current
directory: a `code` of `dist/<name>.js` is built from `src/<name>.ts`. If `code`
does not start with `dist/`, or there is no matching `.ts` file, nothing is
built and the command exits cleanly.

The build (here, and in `dev`, `run` and `export`) fails when it reads a file
from outside the project folder, other than a package in the `node_modules` of
the project or of a folder above it. A local package linked into
`node_modules` from elsewhere (a workspace link) resolves to a path outside
both, so it fails too: copy it into the project, or install it as a package.

```bash
dithrkit build
dithrkit build --watch   # rebuild on changes
```

| Option        | Description                   |
| ------------- | ----------------------------- |
| `--watch, -w` | Watch for changes and rebuild |

### `dithrkit serve [port]`

Serve an existing web export in the browser. Run `dithrkit export --web` first;
`serve` does not build or export the cart.

```bash
dithrkit serve
dithrkit serve 3000
```

| Option           | Description                                                   |
| ---------------- | ------------------------------------------------------------- |
| `--port, -p <n>` | Port to serve on (default: 8080); `--port=<n>` also works     |
| `--dir <path>`   | Directory to serve (default: `build/web`)                     |
| `--host <addr>`  | Address to bind (default: `127.0.0.1`; `0.0.0.0` exposes LAN) |

An option with no value, an unknown option or a port outside 1-65535 is an
error; `serve` never falls back to a default address.

`serve` answers only requests whose `Host` header names this machine
(`localhost`, `127.0.0.1`, `[::1]`, or the address given with `--host`); any
other gets 403, so a web page on another origin cannot read the export through
your browser. With `--host 0.0.0.0` (or `::`) it also answers requests that
name an address as a number. It never serves a file reached through a symbolic
link, and answers 500 for a file it cannot read.

### `dithrkit export`

Build the cart's code, then export the cart for distribution.

```bash
dithrkit export                    # all three: cart file, web, and desktop
dithrkit export --cart             # one cart file: build/<title>.dithr
dithrkit export --cart --sealed    # without the source, code minified
dithrkit export --web              # browser-ready build
dithrkit export --web --out dist   # custom output directory
dithrkit export --web --init-shell # opt in to an editable web shell
dithrkit export --web --web-shell path/to/shell.html
dithrkit export --desktop          # standalone executable
dithrkit export --desktop --target win32-x64,linux-x64   # for other systems
```

| Option               | Description                                                                       |
| -------------------- | --------------------------------------------------------------------------------- |
| `--cart`             | Export as one cart file (`.dithr`)                                                |
| `--web`              | Export for web (WASM)                                                             |
| `--desktop`          | Export as standalone desktop executable                                           |
| `--target <key>`     | With `--desktop`, export for another system (see below); repeat or comma-separate |
| `--sealed`           | Leave out the source and minify the code, for every target                        |
| `--out, -o`          | Output folder, with one target (default: `build`, `build/web`, `build/desktop`)   |
| `--web-shell <path>` | Override the cart's web shell for this export                                     |
| `--init-shell`       | Copy the default shell to `web/shell.html` and configure the cart                 |
| `--force`            | Overwrite or replace shell configuration during `--init-shell`                    |

**Export never writes through a symbolic link.** When the output folder is
inside the project (the default `build/...`, or an `--out` there), export
refuses it if the folder, or any folder above it up to the project, is a
symbolic link. An `--out` folder outside the project is your own choice and is
allowed. Every file is written under a temporary name and renamed into place,
so a link where an output file belongs is replaced by the new file, and what it
pointed to is left alone. `--init-shell` does the same for `web/shell.html` and
`cart.json`.

**Export builds first.** It bundles `src/` with the same esbuild call
`dithrkit dev` and `dithrkit build` make, rather than trusting what an earlier
build left in `dist/`. A failed build stops the export. Type errors don't, as in
`dithrkit dev`: run `npm run typecheck` to see them. With no target, export
writes all three: the cart file, the web export, and the desktop export for the
system it runs on.

**The cart file** (`--cart`) is named from the cart's title (`My Game!` gives
`my-game.dithr`) and runs with `dithr game.dithr`. It holds the exported
`cart.json`, the built code, the files `cart.json` names (the palette, sprite
sheet, map and sound files) and everything under `assets/`, and the project's
`src/`, `tsconfig.json`, `package.json` and `package-lock.json`. A file beside
`cart.json` that it doesn't name is left out: reference it from `cart.json` or
move it under `assets/` to ship it. Export prints the list of files it ships.
It never holds dot files, `node_modules/`, `build/` or symbolic links (a file
whose path passes through a linked folder is left out too), and the
exported `cart.json` has no `editor` section or `buildCommand`. Export refuses a cart the
player would refuse, such as two files whose names differ only in case, and
names the file. See [Cart files](cart-format.md#cart-files-dithr).

**The desktop export** (`--desktop`) writes the `dithr` player for the system
export runs on, and beside it the cart file, in `build/desktop/`. Started with
no cart named, as by a double-click, the player runs the one `.dithr` file in
its own folder. With several there it runs none, so export refuses a folder
that already holds a cart file under another name.

**Desktop exports for other systems** (`--desktop --target <key>`) write one
archive per target instead of a folder: `<name>-<target>.zip` for Windows and
`<name>-<target>.tar.gz` for the rest, so the player keeps its executable
permission. Each holds one folder, `<name>-<target>/`, with the player and the
cart file. Keys: `win32-x64`, `linux-x64`, `linux-arm64` and `darwin` (one
universal build for Apple silicon and Intel, also accepted as `darwin-arm64` and
`darwin-x64`). Repeat `--target` or use a comma list.

The player for a target comes from its installed `@dithrkit/<target>` package
when that package is the SDK's version. Otherwise export downloads
`@dithrkit/<target>` at the SDK's version from the npm registry and checks it
against the registry's sha512 integrity hash before reading any of it; a
mismatch or a missing hash stops the export. Players are fetched before the
build and before anything is written, so a failed download leaves nothing
behind. With no network, export names the package and says how to install it
(`npm install --no-save --force @dithrkit/<target>@<version>` for another
system's package, which npm otherwise refuses as the wrong platform).

The verified download is kept in your user cache folder
(`~/Library/Caches/dithrkit` on macOS, `$XDG_CACHE_HOME/dithrkit` or
`~/.cache/dithrkit` on Linux, `%LOCALAPPDATA%\dithrkit\Cache` on Windows), under
a name that includes the registry, beside a record of the integrity the
registry gave. A cached copy is checked against that record each time, which
catches a damaged file; the cache folder itself is trusted as your own, so
export refuses (and downloads without caching) a folder or file that is a
symbolic link, belongs to another user, or is writable by group or others.
A repeat export makes no request.

| Environment variable  | Effect                                                                      |
| --------------------- | --------------------------------------------------------------------------- |
| `npm_config_registry` | Registry to download from (default `https://registry.npmjs.org`)            |
| `DITHRKIT_CACHE_DIR`  | Cache folder to use instead of the user's default; must be an absolute path |

Only `npm_config_registry` is read: there is no authentication, and `.npmrc`
is not, so a private registry or mirror works only when export runs through an
npm script (`npm run`), where npm sets the variable. Redirects are followed up
to five times and never from https to http. macOS builds are unsigned, so
Gatekeeper warns on first run.

**`--sealed`** applies to every target. It leaves out `src/`, `tsconfig.json`
and the package files, builds the code with `--minify`, and writes
`"sealed": true` into the exported `cart.json`. A sealed cart still plays.
Sealing is a request, not protection: the minified code is still in the file.

**The web export** (`--web`) writes a player page, `index.html`, with
`dithr.js`, `dithr.wasm`, `dithr-web.js` and the cart file beside it. The page
plays only that cart: it fetches it on load and starts it on the first click
or key press, which lets the browser play sound. Serve the folder
over HTTP: browsers don't fetch files from a page opened from disk.

Every export's `cart.json` leaves out the `editor` section and gains
`"cartFormat": 1`.

The default web shell needs no cart configuration. `--init-shell` is intended
for authors who want to edit the page and exits after creating the shell.
Canvas sizing follows `display.scaleMode`, `display.windowWidth`, and
`display.windowHeight`, and the footer follows `web.toolbar` (see
[Scaling and window size](cart-format.md#scaling-and-window-size)). They are
applied by the `DithrWeb` helper, so custom shells that keep `data-dithr-fit`
and `#dithr-toolbar` honour them too.

Custom shells must contain `<canvas id="canvas">` and the
`{{{ DITHR_SCRIPTS }}}` placeholder. The exporter replaces
`{{{ DITHR_TITLE }}}` with the cart title and `{{{ DITHR_SCRIPTS }}}` with the
WASM runtime, the list of carts the page plays, and the `DithrWeb` helper
scripts. Put the script
placeholder after the canvas, typically at the end of `<body>`. Shell precedence
is:

```text
--web-shell > cart.json web.shell > SDK default
```

A `web.shell` from `cart.json` must be a file inside the project, not reached
through a symbolic link; export refuses any other. A path given with
`--web-shell` is yours to choose and is not restricted.

### `dithrkit unpack`

Make a project folder from an open cart file, to work on it in the editor.

```bash
dithrkit unpack game.dithr          # into ./game/
dithrkit unpack game.dithr my-copy  # into ./my-copy/
```

The folder must be new or empty (an empty folder, even `.`, is filled in
place; stopping unpack with Ctrl+C part way through that can leave some of the
files moved in). Unpack checks the whole file as the player does before writing
anything, writes the cart's files, and creates `.dithr/` for the editor. It
refuses a sealed cart, a cart with a newer `cartFormat` than this `dithrkit`
knows, a cart that holds dot files, `node_modules/` or `build/`, a
destination that is a symbolic link, and a folder with anything in it. It also
refuses a file name Windows cannot hold, on every system, so a cart stays
portable: a device name (`CON`, `PRN`, `AUX`, `NUL`, `COM1`-`COM9`, `LPT1`-`LPT9`,
with or without an extension, in any folder name) or one of the characters
`< > " | ? *`. The `cd` line it prints quotes the folder name for the shell
unless it is made of letters, digits, `.`, `_`, `/` and `-`.

What `npm install` fetches and runs is set by `package.json` and the lock file,
so unpack trusts neither. It never writes a lock file (`package-lock.json`,
`npm-shrinkwrap.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`): `npm install`
makes a new one from the registry. It writes `package.json` rebuilt from the
cart's: it keeps `name`, `version`, `description`, `private`, `type`, `license`
and `author`; the `scripts` that are exactly the ones `dithrkit create` writes;
`allowScripts` when it is exactly the template's; and the entries of
`dependencies` and `devDependencies` whose value is a plain registry version
range or dist-tag (a tag has no `.`, and nothing that ends in `.tgz` or `.tar`).
It writes `"gypfile": false`, and adds `@dithrkit/sdk` to `devDependencies` when
the cart names none, so `npx dithrkit` can only be this SDK. Everything else is
left out, such as `workspaces`, `overrides`, `peerDependencies`,
`optionalDependencies`, `bin`, other scripts, and dependencies that name a URL,
path, tarball, git repository or `npm:` alias. At the project's root unpack
writes only `cart.json`, `package.json`, `tsconfig.json`, README, LICENSE and
similar notes, files ending in `.json`, `.hex`, `.png`, `.wav` or `.ogg`, and the
`.js` file `cart.json` names as the code; any other root file is left out.
Unpack prints what it left out. It refuses a cart that holds a tool
configuration, `eslint.config.*`, `prettier.config.*`, `package.yaml`,
`package.json5`, `binding.gyp`, `pnpm-workspace.yaml` or `bunfig.toml`, anywhere, and names that a file system
could read as another name (ending in `.` or a space, or holding an invisible
character). A cart made by `dithrkit create` and exported with
`dithrkit export` unpacks to the same `package.json` (add your own scripts
back if you need them).

Unpack does not run `npm install`: a stranger's dependencies can still run
install scripts. Read `package.json` first, then:

```bash
cd game
npm install
npm start
```

`dithrkit dev` and `dithr-dev --editor` open project folders only. Given a
cart file, they say to unpack it; given a sealed cart, `dithr-dev --editor`
refuses it, though `dithr-dev` without `--editor` still plays it.

## Global options

| Option          | Description                   |
| --------------- | ----------------------------- |
| `--help, -h`    | Show the commands and options |
| `--version, -v` | Print the `dithrkit` version  |

A checkout built from source reports a placeholder version, because the release
workflow stamps the real one from the tag.

## Typical workflows

### Native

```bash
npm create @dithrkit my-game
cd my-game && npm install
npx dithrkit dev          # opens the editor; F5 plays; save → hot-reload
```

### Browser check

```bash
npx dithrkit export --web && npx dithrkit serve
```

### Export for distribution

```bash
npx dithrkit export             # → build/<title>.dithr, build/web/, build/desktop/
npx dithrkit export --cart      # → build/<title>.dithr
npx dithrkit export --web       # → build/web/
npx dithrkit export --desktop   # → build/desktop/
```
