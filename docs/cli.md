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

Every command that reads a project refuses one with a newer `cartFormat` than
this `dithrkit` knows ([Cart format](cart-format.md#cart-format)), and says to
update it: `npm install --save-dev @dithrkit/sdk@latest`.

`build`, `run` and `export` warn of each key of `cart.json` that dithr doesn't
know or no longer reads, and name the key it was likely meant to be, as in
`Warning: cart.json: timing.fsp is not a setting dithr knows: is it timing.fps?`
([Keys dithr doesn't know](cart-format.md#keys-dithr-doesnt-know)). They go on
all the same.

### `dithrkit create <name>`

Scaffold a new dithr project.

```bash
dithrkit create my-game
dithrkit create my-game --template platformer
```

Projects are TypeScript: `src/main.ts` is bundled to `dist/main.js`. The new
`cart.json` names the SDK's schema of it in `$schema`, so an editor such as VS
Code completes and checks it.

| Option           | Description                         |
| ---------------- | ----------------------------------- |
| `--template, -t` | Template to use (blank, platformer) |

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
RUN plays the game on the GAME tab and gives it the keyboard; Esc takes that back, and Shift+F5 or STOP stops it. While it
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

Themes of your own are files in the `themes` folder beside it
([the editor guide](editor.md#settings) has their format).

Settings shared with the project go in the `editor` section of `cart.json`,
which exports leave out. The editor's settings page (Ctrl+,, or Cmd+, on
macOS) changes them all, and shows where each is kept. `dithrkit run` and
exports use `dithr`, the player runtime, which has no editor or hot reload.

The project's own TypeScript compiler checks types in the background
(`tsc --noEmit --watch`, using the project's `tsconfig.json`). It must be
installed in the project's own `node_modules`: a compiler hoisted to a folder
above the project (as in a monorepo) is not run, and type checking is off with
a message. It is also code of the project's, so it runs only when `dithrkit` was
started from the project's own `node_modules`, as `npm start` and `npx dithrkit dev`
do when `@dithrkit/sdk` is installed there, or with `--trust-project`: see
[Opening somebody else's project](#opening-somebody-elses-project). The editor's
panel (the PANEL button, or Ctrl+J) lists type errors and esbuild's errors and warnings under PROBLEMS, and in its console with the
game's logs and uncaught errors; the terminal shows them too. Type errors do
not stop the build or the game. `dithrkit dev` sends these to the runtime on
its standard input, one JSON object per line.

| Option            | Description                                                           |
| ----------------- | --------------------------------------------------------------------- |
| `--trust-project` | Check types even when `dithrkit` was started from outside the project |

EXPORT on the CART page of the editor's settings exports the game without
another terminal: the cart file, the cartridge picture, the web page and the
desktop program for this system, each where `dithrkit export` writes it.
`dithrkit dev` makes them when the editor asks, and prints what it wrote. SHOW
on a row opens the folder it was written to in the system's file manager:
`build/`, `build/web/` or `build/desktop/` and nothing else, and not through a
link. TRY on the Web page row serves `build/web/` as [`dithrkit
serve`](#dithrkit-serve-port) does, to this machine only, and opens it in the
browser. It asks for port 8080 and takes another when that one is in use; the
page is served until `dithrkit dev` ends.

The [LIMITS page](editor.md#limits) shows how large the cart file is. `dithrkit
dev` counts it when the editor asks: when the project opens, and a second after
the editor last saved a file. It builds the code minified in a folder of its own
and packs the cart as export does, without writing anything to the project.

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

After a build, the command says how large the cart file would be, as export
packs it, of the 4 MiB the player opens:

```text
Cart file: 0.07 of 4 MiB, 0.07 as a cartridge picture
```

The cartridge picture is the cart after a picture of it, so it is the larger. A
warning follows when either is past 4 MiB, as export would refuse it; the
build is done all the same. With `--watch` the size is not counted.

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

It prints the page's address and opens it in the browser: `http://127.0.0.1:8080`
unless you chose another port or address. For this machine the address is a
number, not `localhost`, as that name can lead to another program that holds the
same port. With `--host 0.0.0.0` (or `::`) it is this machine's own address,
`127.0.0.1` (or `[::1]`); with another address or name it is the one you gave.

`serve` answers only requests whose `Host` header names this machine
(`localhost`, `127.0.0.1`, `[::1]`, or the address given with `--host`); any
other gets 403, so a web page on another origin cannot read the export through
your browser. With `--host 0.0.0.0` (or `::`) it also answers requests that
name an address as a number. It never serves a file reached through a symbolic
link, and answers 500 for a file it cannot read.

Don't judge a game's speed or sound on an iPhone through such an address. iOS 27
runs the code of a plain `http://` page from the local network 30 to 40 times
slower than usual, in Safari and other browsers alike, so that a game which is
smooth elsewhere stutters there. Put the export on a site with `https://` for that.

### `dithrkit export`

Build the cart's code, then export the cart for distribution.

```bash
dithrkit export                    # the cart file, web, and desktop
dithrkit export --cart             # one cart file: build/<title>.dithr
dithrkit export --png              # a picture with the cart in it: build/<title>.dithr.png
dithrkit export --cart --source    # with the source, to share the project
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
| `--png`              | Export as a picture of a cartridge with the cart in it (`.dithr.png`)             |
| `--web`              | Export for web (WASM)                                                             |
| `--desktop`          | Export as standalone desktop executable                                           |
| `--target <key>`     | With `--desktop`, export for another system (see below); repeat or comma-separate |
| `--trust-project`    | With `--target`, use the players installed in the project (see below)             |
| `--source`           | With `--cart` or `--png`, put the source in, to share the project                 |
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
`dithrkit dev`: run `npm run typecheck` to see them. A
[screen size](cart-format.md#scaling-and-window-size) the player would not use
stops it too, as it does `build` and `run`. With no target, export
writes three: the cart file, the web export, and the desktop export for the
system it runs on.

**An export with a player in it has `NOTICES.txt`.** The web export and the
desktop exports hold the program that runs your game, which is dithr with
QuickJS-NG and SDL in it. Their licenses ask that their notices go with every
copy, so export puts them in that file: keep it with the game when you publish
it. It says nothing about your game, which is yours. The cart file alone holds
no player and has no notices.

**The cart file** (`--cart`) is named from the cart's title (`My Game!` gives
`my-game.dithr`) and runs with `dithr game.dithr`. It holds the exported
`cart.json`, the built code, minified, the files `cart.json` names (the palette,
sprite sheet, map and sound files) and everything under `assets/`. Its files are
compressed, and the whole, with the picture of `--png`, may take at most 4 MiB:
the player refuses a larger one. Export says how much of it each file takes
(`Cart file created: build/my-game.dithr, 0.07 of 4 MiB`). A file beside
`cart.json` that it doesn't name is left out: reference it from `cart.json` or
move it under `assets/` to ship it. Export prints the list of files it ships.
It never holds dot files, `node_modules/`, `build/` or symbolic links (a file
whose path passes through a linked folder is left out too), and the
exported `cart.json` has no `editor` section or `buildCommand`. Export refuses a cart the
player would refuse, such as two files whose names differ only in case, and
names the file. See [Cart files](cart-format.md#cart-files-dithr).

**The cart as a picture** (`--png`) is written as `my-game.dithr.png`: a picture of
a cartridge, with the title and the author on it, and the same cart file
after it. Other programs show the picture, and `dithr game.dithr.png` runs the
game. The title and the author are drawn in dithr's own font, which leaves out
characters it doesn't have. For art of your own in place of the sunset, name a PNG
of 320×180 pixels as `label` in `cart.json`: see
[Label art](cart-format.md#label-art).

![A cartridge picture: a black game card with a drawn sunset across it, and under it the title Lamplighter and the author](cartridge.png)

Share it as a file, or as a download. Many sites and chat programs save the
pictures they are given again, which keeps the picture and removes the cart. The
player and `unpack` say so when they open such a picture.

**The desktop export** (`--desktop`) writes the `dithr` player for the system
export runs on, and beside it the cart file and `NOTICES.txt`, in
`build/desktop/`. Started with
no cart named, as by a double-click, the player runs the one `.dithr` file in
its own folder. With several there it runs none, so export refuses a folder
that already holds a cart file under another name.

**Desktop exports for other systems** (`--desktop --target <key>`) write one
archive per target instead of a folder: `<name>-<target>.zip` for Windows and
`<name>-<target>.tar.gz` for the rest, so the player keeps its executable
permission. Each holds one folder, `<name>-<target>/`, with the player, the
cart file and `NOTICES.txt`. Keys: `win32-x64`, `linux-x64`, `linux-arm64` and `darwin` (one
universal build for Apple silicon and Intel, also accepted as `darwin-arm64` and
`darwin-x64`). Repeat `--target` or use a comma list.

The player for a target comes from its installed `@dithrkit/<target>` package
when that package is the SDK's version. One installed in the project counts only when
`dithrkit` was started from the project's own `node_modules`, or with `--trust-project`
([Opening somebody else's project](#opening-somebody-elses-project)). Otherwise export downloads
`@dithrkit/<target>` at the SDK's version from the npm registry and checks it
against the registry's sha512 integrity hash before reading any of it; a
mismatch or a missing hash stops the export. Players are fetched before the
build and before anything is written, so a failed download leaves nothing
behind. With no network, export names the package and says how to install it: in the
project (`npm install --no-save --force @dithrkit/<target>@<version>` for another
system's package, which npm otherwise refuses as the wrong platform), or with `--global`
beside a `dithrkit` that is installed so.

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
npm script (`npm run`), where npm sets the variable. The registry, and any address it
sends export to, must be https, or http on this machine (`localhost`, `127.0.0.1` or
`[::1]`), as for a proxy that runs on it. Redirects are followed up
to five times and never from https to http. macOS builds are unsigned, so
Gatekeeper warns on first run.

**Exports leave the source out.** The code in them is minified, and
`"sealed": true` in the exported `cart.json` keeps the cart out of the editor and
`dithrkit unpack`. That is a request, not protection: any zip tool opens a cart
file, and the minified code and the assets are in it.

**To share the project**, `dithrkit export --cart --source` adds `src/`,
`tsconfig.json`, `package.json` and the page that `web.shell` names, and leaves the
code readable. It writes
`<title>-source.dithr`, a name of its own so that it isn't published in place of
the game, and [`dithrkit unpack`](#dithrkit-unpack) makes a folder of it again.
`--source` works with `--cart` and `--png` only. `--sealed`, which used to leave the source
out, is accepted and does nothing.

**The web export** (`--web`) writes a player page, `index.html`, with
`dithr.js`, `dithr.wasm`, `dithr-web.js`, `dithr-sw.js`, the cart file, `manifest.json`, three
icons and `NOTICES.txt` beside it. The page
plays only that cart, and starts it as soon as it is loaded. Browsers keep the sound
off until the player taps or presses a key; until then the page shows a crossed-out
speaker in the game's corner. Serve the folder
over HTTP: browsers don't fetch files from a page opened from disk.
The page asks for its scripts and the player as `dithr.js?v=…`, with their version, so that a browser
that keeps files for a while doesn't put those of two exports together. Upload the whole folder each time.

Every export's `cart.json` leaves out the `editor` section and says the current
[format](cart-format.md#cart-format), `"cartFormat": 4`.

The default web shell needs no cart configuration. `--init-shell` is intended
for authors who want to edit the page and exits after creating the shell.
CUSTOMIZE on [the editor's CART page](editor.md#settings) also gives a project
its own copy. It uses a `web/shell.html` that is already there, and leaves the
rest of `cart.json` as it is.
Canvas sizing follows `display.scaleMode`, `display.windowWidth`, and
`display.windowHeight`, and the footer follows `web.toolbar` (see
[Scaling and window size](cart-format.md#scaling-and-window-size)). They are
applied by the `DithrWeb` helper, so custom shells that keep `data-dithr-fit`
and `#dithr-toolbar` honour them too. A custom shell has the
[boot screen](cart-format.md#boot-screen) if its canvas has `data-dithr-boot`.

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

#### Installing a web export

A player can put the game on a phone's home screen, or install it as a program on a
computer. It then opens without the browser's bars, which is the only way to play on the whole
screen of an iPhone. The page has a button for it:

- **Android, and Chrome or Edge on a computer:** the button asks the browser to install the
  game. On Android it then plays fullscreen, and the phone holds it the way the game's screen
  is, unless `display.scaleMode` is `"expand"`, which turns with the phone.
- **iPhone and iPad:** a page can't install itself there, so the button says how: Share, then
  Add to Home Screen. The status bar stays above the game while the phone is upright.
- **Elsewhere** there is no button.

On an iPhone the installed game has saves of its own, apart from those made in the browser.

The page has to be on a site of its own, over `https`. Inside the frame of a portal such as itch.io
there is no button, as a browser would install the portal's page. Several games on one site each
need a folder of their own, and no page above them with a manifest. The name is the cart's
`title`, and the icon is [`web.icon`](cart-format.md#web-icon). The page's tags also give a
chat the title and the `description` to show with a link.

**Without a connection** the game starts too, once it has been played with one. On an iPhone,
play it once from the home screen, as the installed game may not share what the browser keeps. While
the site can be reached, the page loads as any other does, so a new version you upload reaches
players as it did before. The first game started from it replaces what was kept, as a whole. Files
from other sites are not kept, nor what a custom shell's scripts load themselves, and a browser may clear what it keeps after a while. `dithr-sw.js`,
the page's service worker, does this for every shell. It isn't set up beside a service worker
of your own, from inside a frame, or on this machine (`dithrkit serve` and TRY).

A custom shell gets the tags for installing at the end of its `<head>`, unless it links a manifest of its own.
Elements with `data-dithr-install` in it are the button: give them `hidden`, and they are shown where
the game can be installed.

A `web.shell` from `cart.json` must be a file inside the project, not reached
through a symbolic link; export refuses any other. A path given with
`--web-shell` is yours to choose and is not restricted.

### `dithrkit unpack`

Make a project folder from a cart file that has its source, one made with
`dithrkit export --cart --source`, to work on it in the editor.

```bash
dithrkit unpack game-source.dithr          # into ./game-source/
dithrkit unpack game-source.dithr my-copy  # into ./my-copy/
dithrkit unpack game-source.dithr.png      # a cart in a picture: ./game-source/
```

The folder must be new or empty (an empty folder, even `.`, is filled in
place; stopping unpack with Ctrl+C part way through that can leave some of the
files moved in). Unpack checks the whole file as the player does before writing
anything, writes the cart's files, and creates `.dithr/` for the editor. It
refuses a cart without its source, a cart with a newer `cartFormat` than this `dithrkit`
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
`.js` file `cart.json` names as the code and the `.html` file it names as `web.shell`; any
other root file is left out.
Unpack prints what it left out. It refuses a cart that holds a tool
configuration, `eslint.config.*`, `prettier.config.*`, `package.yaml`,
`package.json5`, `binding.gyp`, `pnpm-workspace.yaml` or `bunfig.toml`, anywhere, and names that a file system
could read as another name (ending in `.` or a space, or holding an invisible
character). A cart made by `dithrkit create` and exported with
`dithrkit export --cart --source` unpacks to the same `package.json` (add your own scripts
back if you need them).

Unpack does not run `npm install`: a stranger's dependencies can still run
install scripts. Read `package.json` first, then:

```bash
cd game-source
npm install
npm start
```

`dithrkit dev` and `dithr-dev --editor` open project folders only. Given a
cart file, they say to unpack it; given a cart without its source, `dithr-dev --editor`
refuses it, though `dithr-dev` without `--editor` still plays it.

## Opening somebody else's project

A project's `node_modules` holds programs, and what `npm start`, `npm run` and
`npx dithrkit` start in a project is up to the project. To look at one you don't
trust, use a `dithrkit` installed elsewhere, and don't run `npm install` in it:

```bash
npm install --global @dithrkit/sdk
dithrkit dev path/to/project
```

Started from outside the project like this, `dithrkit` runs none of the project's
programs. `dev` leaves its TypeScript compiler alone and says that type checking is
off, and `export --desktop --target` downloads the players rather than use the ones
the project has. The game itself runs in dithr, which gives it only the
[API](api-reference.md). Its web page is another matter: a project can have a page of
its own (`web.shell` in `cart.json`), whose scripts run in your browser when you use
TRY or `dithrkit serve`.

Add `--trust-project` to either command to use what the project has installed. A
`dithrkit` that was started from the project's own `node_modules` needs no option. In a
monorepo that installs the SDK in a folder above the project, it does.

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
