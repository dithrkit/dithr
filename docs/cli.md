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
`dithr-dev`, the dev runtime. F5 or the Play button plays the game beside the
editor and takes the keyboard; Esc or the Stop button stops it. While it
plays, edits to sprites, flags, maps and sound effects reach it at once, and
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
which exports leave out. The editor's settings screen (Ctrl+,, or Cmd+, on
macOS) changes them all, and shows where each is kept. `dithrkit run` and
exports use `dithr`, the player runtime, which has no editor or hot reload.

The project's own TypeScript compiler checks types in the background
(`tsc --noEmit --watch`, using the project's `tsconfig.json`). The editor's
console panel lists type errors and esbuild's errors and warnings, beside the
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

| Option          | Description                                                   |
| --------------- | ------------------------------------------------------------- |
| `--port, -p`    | Port to serve on (default: 8080)                              |
| `--dir <path>`  | Directory to serve (default: `build/web`)                     |
| `--host <addr>` | Address to bind (default: `127.0.0.1`; `0.0.0.0` exposes LAN) |

### `dithrkit export`

Export the cart for distribution.

```bash
dithrkit export --web              # browser-ready build
dithrkit export --web --out dist   # custom output directory
dithrkit export --web --init-shell # opt in to an editable web shell
dithrkit export --web --web-shell path/to/shell.html
dithrkit export --desktop          # standalone executable
```

| Option               | Description                                                       |
| -------------------- | ----------------------------------------------------------------- |
| `--web`              | Export for web (WASM)                                             |
| `--desktop`          | Export as standalone desktop executable                           |
| `--out`              | Output directory (default: `build/web`)                           |
| `--web-shell <path>` | Override the cart's web shell for this export                     |
| `--init-shell`       | Copy the default shell to `web/shell.html` and configure the cart |
| `--force`            | Overwrite or replace shell configuration during `--init-shell`    |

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
WASM runtime, data loader, and `DithrWeb` helper scripts. Put the script
placeholder after the canvas, typically at the end of `<body>`. Shell precedence
is:

```text
--web-shell > cart.json web.shell > SDK default
```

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
npx dithrkit export --web       # → build/web/
npx dithrkit export --desktop   # → build/desktop/
```
