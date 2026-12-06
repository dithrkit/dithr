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
dithrkit create my-game --ts                      # TypeScript project
dithrkit create my-game --ts --template platformer # with template
```

| Option               | Description                         |
| -------------------- | ----------------------------------- |
| `--template, -t`     | Template to use (blank, platformer) |
| `--typescript, --ts` | Scaffold a TypeScript project       |

### `dithrkit run [cart-dir]`

Launch the native dithr runtime with the cart in the current (or specified)
directory. TypeScript projects are automatically built before launching.

```bash
dithrkit run
dithrkit run path/to/cart
dithrkit run --no-build   # skip auto-build
```

| Option       | Description                     |
| ------------ | ------------------------------- |
| `--no-build` | Skip automatic TypeScript build |

### `dithrkit dev [cart-dir]`

Build TypeScript in watch mode and launch the native runtime. The runtime's
built-in hot-reload picks up changes automatically (300 ms poll). For plain
JavaScript projects this is equivalent to `dithrkit run`.

```bash
dithrkit dev
```

### `dithrkit build`

Bundle cart TypeScript/JavaScript source via esbuild. Reads `cart.json` in the
current directory to determine the entry point. If `cart.json`'s `code` field
does not start with `dist/`, no build is needed and the command exits cleanly.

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

### `dithrkit watch [port]`

Watch cart source directory, auto-rebuild, and serve with live reload. Supports
hot-reload for JS entry changes, asset-reload for sprite/map/audio changes, and
full rebuild for structural changes.

```bash
dithrkit watch
dithrkit watch 3000
```

| Option          | Description                                                   |
| --------------- | ------------------------------------------------------------- |
| `--port, -p`    | Port to serve on (default: 8080)                              |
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

### JavaScript project (native)

```bash
npm create @dithrkit my-game
cd my-game && npm install
npx dithrkit run          # edit src/main.js, save → hot-reload
```

### TypeScript project (native)

```bash
npm create @dithrkit my-game -- --ts
cd my-game && npm install
npx dithrkit dev          # builds TS in watch mode + runs
```

### Browser development

```bash
npx dithrkit watch        # auto-rebuild + live-reload in browser
```

### Export for distribution

```bash
npx dithrkit export --web       # → build/web/
npx dithrkit export --desktop   # → build/desktop/
```
