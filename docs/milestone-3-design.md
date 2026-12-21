# Milestone 3 design: cart file, exports and web player

Status: **approved** on 2026-12-09, with the decisions at the end.
The plan is complete as of 0.10.0 and is kept as a record. The sections below describe
the code as it was before the work, not as it is now. It covers milestone 3
in [the refocus plan](refocus-plan.md), the roadmap of the time, as it requires
before any code is written.
The roadmap's decisions are taken as given, and this document decides how to
build them. The questions it cannot settle alone are listed at the end.

> Two of these decisions changed in December 2026: cart files are compressed, and
> `--source` took the place of `--sealed`. See
> [Exports and limits](export-and-limits-design.md).

## What the code looks like today

- **Reading a cart.** A cart is a folder. `dtr_console_open` reads `cart.json`,
  then each asset, with its own `SDL_LoadFile` call: about a dozen call sites in
  `console.c`, `cart_import.c`, `runtime.c` (module imports) and `sys_api.c`
  (`sys.readFile`). Each builds its own path. There is no single place to put
  an archive behind.
- **Path checks.** Three copies of one rule (no leading `/` or `\`, no `..`):
    - `prv_validate_asset_path` in `console.c`;
    - `prv_resolve_sandboxed` in `sys_api.c`;
    - `prv_module_name_safe` in `runtime.c`.

    The code read on hot reload (`dtr_console_reload`) skips the check.

- **Sizes.** No file a cart names has a size limit. PNG sheets are capped at
  4096 pixels a side, but only after SDL has decoded the whole image.
- **No archive format.** Nothing in the engine reads one.
    - The web export packs the runtime files into `dithr.data`, with an offset
      table in `dithr.data.js` that registers them in Emscripten's file system.
    - The desktop export copies the player beside a `cart/` folder, which
      `prv_find_bundled_cart` in `main.c` finds.
    - Neither export builds the code: both expect `dist/main.js` to exist
      already. Nothing in the SDK minifies.
- **The web player cannot choose a cart.** The wasm build gets its cart from
  files preloaded at `/cart`, either baked in by CMake or loaded by the
  export's `dithr.data.js`. No JS entry point loads a different cart.
- **Saves are keyed by title.** They live at `SDL_GetPrefPath("dithr", <title>)`
  in `save.json` (`prv_save_path` in `cart.c`). The `id` field in `cart.json`
  is used only for SDL's app metadata.
- **Clipboard.** `sys.clipboardGet` calls `SDL_GetClipboardText`. In SDL
  3.4.20, the version we fetch, the Emscripten video driver has no clipboard
  backend. SDL then uses its internal clipboard, which only holds what the
  page itself set. A cart in the browser cannot read the visitor's clipboard.
- **Fuzzing.** Ten libFuzzer targets exist, but CI runs none of them.
    - `fuzz_cart_import` writes its input to a fixed path in `/tmp` and calls
      `dtr_cart_load`. Nothing else in production calls that function.
    - PNG import, the hex sheet and flags loaders, the save file loader and
      the path checks have no fuzz target.

## 1. The cart file

A cart file is a **zip archive** with the extension `.dithr`.

- **Why zip:** anyone can open one with the tools their operating system already
  has, which suits open carts that people are meant to learn from. A zip also
  fits the PNG wrapper planned for later: most zip readers find the archive from
  its end, so a cart can be appended to an image and still be read.
- **Stored, not compressed.** The SDK writes every entry uncompressed, and the
  engine's reader accepts only uncompressed entries.
    - The reader stays small, has no new dependency and is easy to fuzz.
    - PNG sheets are compressed already, and the rest of a cart is mostly
      small text.
    - Web servers can still compress the whole file in transit.
    - Compression (deflate) can be added later without changing the format.
    - A cart someone re-zipped by hand with compression is refused, with a
      message saying to export it again.
- **Layout.** Paths are the same as in the project folder:

    | Entry                               | Open cart           | Sealed cart         |
    | ----------------------------------- | ------------------- | ------------------- |
    | `cart.json`                         | Yes (exported form) | Yes (exported form) |
    | The code file (`dist/main.js`)      | Yes                 | Yes, minified       |
    | Every runtime file, as today        | Yes                 | Yes                 |
    | `src/**` and `tsconfig.json`        | Yes                 | No                  |
    | `package.json`, `package-lock.json` | Yes                 | No                  |

- **The manifest.** `cart.json` is the manifest. Export writes two keys into
  the exported copy:
    - `"cartFormat": 1`: a player refuses a format newer than it knows, and
      says so.
    - `"sealed": true`, on sealed carts only.

    `dithrkit export` already strips `editor`. It now strips nothing else.

- **What a cart never holds:** dot files, `node_modules/`, `build/`, the
  `.dithr/` folder, and symbolic links.

## 2. One way to read a cart (`cart_fs`)

A new module, `cart_fs.c`, puts every read of a cart's files behind one
interface:

```c
dtr_cart_fs_t *dtr_cart_fs_open(const char *path);   // a folder, cart.json, or a .dithr file
void          *dtr_cart_fs_load(dtr_cart_fs_t *fs, const char *rel, size_t *size);
bool           dtr_cart_fs_exists(dtr_cart_fs_t *fs, const char *rel);
bool           dtr_cart_fs_is_archive(const dtr_cart_fs_t *fs);
```

- **Every cart read goes through it:**
    - `cart.json`, the code, the sheet (hex and PNG), flags, palette, maps,
      sound effects and music;
    - module imports;
    - `sys.readFile`, `sys.listFiles` and `sys.listDirs`.
- **PNG sheets** are decoded from memory (`SDL_IOFromConstMem`) rather than
  from a path.
- **One path check** replaces the three copies. It is applied in
  `dtr_cart_fs_load`, so no caller can skip it. The hot-reload code read,
  which skips the check today, gets it this way too.
- **Size limits** apply to folders and archives alike:
    - a cap on each file (16 MiB);
    - a cap on the whole cart unpacked (64 MiB);
    - a cap on the number of archive entries (4096).

    These go with the other compile-time limits in `console_defs.h`.

- **Archives are read-only.** `sys.writeFile` and `sys.deleteFile` return
  false for a cart run from a `.dithr` file. Saves (`cart.save`) are
  unaffected, as they live in the save folder.
- **Hot reload** watches folders only. A `.dithr` file is a finished cart.

The archive reader (`cart_zip.c`) checks the central directory before
reading any entry. It refuses:

- compressed or encrypted entries;
- entries that overlap or lie outside the file;
- duplicate names;
- names with `..`, a leading `/` or `\`, a drive letter or a control character;
- Zip64, and anything larger than the caps.

It gets a fuzz target. So do the hex sheet, flags and save loaders, which
have none today.

## 3. Running a cart file

- **Players.** `dithr game.dithr` and `dithr-dev game.dithr` run it, as they
  run a folder today.
- **Desktop export.** Writes the player and `game.dithr` side by side, rather
  than a `cart/` folder. `prv_find_bundled_cart` looks for the one `.dithr`
  file beside the executable.
- **Not opened by double-click.** Registering the `.dithr` file type with the
  operating system needs installers, which the roadmap does not include.

## 4. Exports

`dithrkit export` gains a cart target and builds the code itself:

- `dithrkit export --cart` writes `build/<name>.dithr`, `<name>` coming from
  the cart's title. With no target given, export writes the cart file, the web
  export and the desktop export for the operating system it runs on.
- **Export builds first**, with the same fixed esbuild call `dithrkit dev` uses.
  It no longer trusts whatever is in `dist/`. A failed build stops the
  export. Type errors do not, as in `dithrkit dev`.
- **`--sealed`:**
    - leaves out the source, `tsconfig.json` and the package files;
    - builds with `--minify`;
    - sets `"sealed": true`.

    It applies to every target, so a web or desktop export can be sealed too.

- **The web export becomes a locked player** (section 6). It writes the player
  page, `dithr.js`, `dithr.wasm` and the cart file, instead of `dithr.data` and
  `dithr.data.js`. The packager's `packFiles` and `generatePackageLoader` are
  removed.

## 5. Opening a cart in the editor

The editor works on folders, as it does now. A new command makes a project from
an open cart:

- `dithrkit unpack game.dithr [folder]` writes the cart's files into a new
  folder, creates `.dithr/`, and prints how to open it with `dithrkit dev`.
- **It refuses a sealed cart**, a cart with a newer format, and a folder that
  is not empty.
- **It does not run `npm install`.** A stranger's `package.json` could carry
  install scripts. The message says to look at `package.json` first.
- **`dithr-dev` also refuses a sealed cart** when asked to open it in the
  editor (`--editor`). It still plays one.

## 6. Web player

One page, `player.html`, built from the existing shell. It plays only carts
listed in the page itself: one for a game's own page, or several to choose
from. It never takes a cart from a visitor (decision 5).

- **Loading a cart.** The page fetches the cart file, writes it into the
  Emscripten file system, and calls a new C entry point,
  `dtr_web_open(path)`, which creates the host. `main.c` already waits for
  the browser's saved-files store before it creates the host; now it also
  waits for a cart.
- **One cart (locked).** The page lists a single cart and starts it. This is
  what `dithrkit export --web` writes.
- **Several carts (the selector).** The page lists several carts and shows a
  cartridge selector: each cart's title, read from its manifest, to choose
  from. Choosing one starts it, and a button beside the game goes back to the
  selector.
- **Click to start.** The player starts only after a click or a key, which
  lets the browser play sound. In the selector, choosing a cart is that click.
- **One cart at a time.** Going back to the selector reloads the page, so
  nothing of one cart is left in memory for the next.
- **Clipboard.** No change is needed (see above). A browser test checks that
  `sys.clipboardGet` returns only what the cart itself set.
- **Hosting.** The selector is the project's GitHub Pages site
  (`dithrkit.github.io/dithr`), listing the example carts. The Pages workflow
  builds one cart-free player and exports each example as a `.dithr` file.
  Today it builds the player once per example, with that example baked in.
  The page that lists the examples (`tools/generate-pages-index.js`) becomes
  the selector.
- **Not now: visitors' own carts.** A page that takes any cart by
  drag-and-drop or a file picker would run strangers' code. A cart that found
  a bug in the engine could then act as the page's origin, which
  `dithrkit.github.io` shares with every Pages site of the account. That page
  waits until it can have an origin of its own: a separate account or a
  custom domain. The roadmap lists it under Deferred.

## 7. Saves keyed by origin

A save belongs to where the cart came from, which the cart cannot choose:

| Where it runs               | Save key                                                                       |
| --------------------------- | ------------------------------------------------------------------------------ |
| Native, folder or cart file | The cart's absolute path, hashed: `SDL_GetPrefPath("dithr", "<title>-<hash>")` |
| Desktop export              | The same, from the cart file beside the executable                             |
| Web                         | The cart file's URL. The browser already separates sites by origin             |

- **Hashing the path** keeps two carts with the same title apart, and the title
  in the folder name keeps the save folder readable. Moving a cart loses its
  saves, as moving a game's executable already does for many engines.
- **On the web, the cart's URL** keeps the carts of one selector apart, as
  they share the page's origin. A visitor's own carts would have no stable
  URL. Section 6 explains why those are left for later.
- **No migration.** Saves from 0.9 (keyed by title) are not carried over: a
  migration keyed by title would reopen the hole this closes. The CHANGELOG
  says so under **Breaking**.

## 8. Testing

- **C tests:**
    - `test_cart_fs`: folders and archives, the path check, the caps;
    - archive fixtures, good and hostile, made by the SDK's writer;
    - the player running a cart file;
    - `sys.writeFile` refused for a cart file.
- **Fuzz targets:** the archive reader, the hex sheet and flags loaders, and
  the save loader. `fuzz_cart_import` no longer writes to `/tmp`. CI runs each
  target for 60 seconds on pull requests that change `src/`.
- **SDK tests:**
    - an export round trip, from a project to a cart file and back through
      `unpack`;
    - sealed exports: no source, minified code, `unpack` refuses;
    - export fails when the build fails.
- **Browser tests (Playwright):**
    - the selector lists the carts by title and starts the one chosen;
    - a page with one cart starts it after the click;
    - the clipboard check;
    - saves from two carts with the same title stay apart.

## 9. Order of work

Each pull request leaves `main` working.

1. Add `cart_fs` for folders, and route every cart read through it, with one
   path check and the size caps. Behaviour stays the same, except that the
   hot-reload path is now checked.
2. Add the archive reader, its fuzz target and its caps. The players run
   `.dithr` files, and `sys.writeFile` is refused for them.
3. Add the cart writer in the SDK and `dithrkit export --cart`. Export builds
   the code first. Cross-tests run SDK-made carts through the C reader.
4. Add sealed exports (`--sealed`).
5. Add `dithrkit unpack`, and have `dithr-dev --editor` refuse sealed carts.
6. Have the desktop export ship the cart file.
7. Key saves by origin.
8. Let the web player open a cart at run time (`dtr_web_open`). The web export
   becomes a locked player with a cart file.
9. Add the cartridge selector and click-to-start, with the browser tests.
   The Pages site becomes the selector for the example carts.
10. Add fuzz targets for the remaining loaders, and run the fuzzers in CI.
11. Make the flagship example: a small game built in the editor and exported to
    the web, Windows, Linux and macOS.
12. Write the migration note, and release `0.10.0` on `latest`.

## Decisions

Jake settled these on 2026-12-09:

1. **The cart file is a zip with uncompressed entries.** The engine reads only
   uncompressed entries.
2. **Saves are keyed as section 7 describes.** Natively the key is the
   hashed path, and on the web it is the cart file's URL. Saves from 0.9 are
   not migrated. (The draft also keyed a visitor's own cart by a hash of its
   contents; that went with decision 5.)
3. **CI runs the fuzzers** on pull requests that change `src/`: 60 seconds for
   each target, in parallel jobs.
4. **The flagship example is part of milestone 3**, before `0.10.0`.
5. **The web player is hosted on the project's Pages site**, with a cartridge
   selector for the example carts. A page that takes visitors' own carts is
   deferred until it can have an origin of its own (section 6). This replaces
   the roadmap's open player on a separate account.

Jake approved the design on 2026-12-09.
