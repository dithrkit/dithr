# Exports and limits: design and order of work

Status: **done.** Agreed in December 2026. It changes two decisions of
[milestone 3](milestone-3-design.md): a cart file's entries are compressed, and
an export leaves the source out unless it is asked for.

Two aims:

- **Every map within the limits can be made, saved, loaded and exported.** A map
  could be 4096×4096 with 8 layers, but one of 2048×2048 already failed to load:
  its tiles were parsed in the cart's 64 MB JavaScript heap. The editor let you
  make it, and you found out later.
- **Exported carts are small**, so a game on the web starts sooner.

## 1. The limits

| Budget                         | Before      | Now                 |
| ------------------------------ | ----------- | ------------------- |
| Map width and height, in tiles | 4096        | **1024**            |
| Layers per map, of both kinds  | 8           | **6**               |
| One file of a cart, unpacked   | 16 MiB      | **32 MiB**          |
| A finished cart file           | No cap      | **16 MiB**, packed¹ |
| Maps in a cart                 | 32          | The same            |
| Objects in a layer             | 512         | The same²           |
| Tiles of all maps in memory    | 64 MiB      | The same            |
| JS heap and stack              | 64 MB, 512K | The same            |
| A whole cart, unpacked         | 64 MiB      | The same            |
| Files in a cart                | 4096        | The same            |

- **1024 tiles** are 8192 pixels with 8×8 tiles: 25 screens of 320 pixels. A
  longer level can use 16×16 tiles, or more than one map.
- **Six layers** are enough for a few backgrounds that scroll at their own
  speeds, the level, a foreground and the objects.
- **32 MiB a file** is there for maps: the largest, six full layers of
  1024×1024 tiles, is about 31 MB of JSON.
- **16 MiB for the finished cart** is checked by `dithrkit export`, not by the
  player: it is about what people have to download.
- ¹ Since lowered to **4 MiB, picture and all**, and checked by the player too
  (`CONSOLE_MAX_CART_PACKED_BYTES`).
- ² Since raised to **2048**: the largest example's village already held 330.
- The engine holds the limits, and the editor asks it for them
  (`sys.limit("max_map_size")`, `sys.limit("max_map_layers")`), so the two can't
  disagree.

A cart that has a larger map, or one with more layers, doesn't load that map.
The log says which limit it breaks, and the editor doesn't save over its file.

## 2. Map tiles stay out of the JavaScript heap

`map.json` keeps its format. What changes is who reads and writes the tiles:

- **Reading.** Before the file is parsed, the engine finds each layer's `data`,
  reads the numbers straight into the map, and leaves a short stand-in in the
  text. QuickJS then parses what is left: names, sizes, objects and their
  `props`. A `data` that isn't a plain list of whole numbers is left for QuickJS,
  so the same files are accepted and refused as before.
- **Writing.** The editor saves with `dev.saveMap`, which does the same the other
  way round. The bytes are those that `JSON.stringify(map.data())` gives.
- **The editor's undo** keeps a layer's tiles as a typed array, four bytes a
  tile, where a JavaScript array takes sixteen.

`map.data()` still returns plain arrays, so a game that calls it on a very large
map can run out of heap.

## 3. Compressed cart files

- **The cart file stays a zip.** Entries are compressed with deflate, the
  method every zip tool knows. One that would not get smaller, such as a PNG, is
  stored as before.
- **The player unpacks an entry when it is read.** The size each entry says it
  has is checked against the limits before anything is unpacked, and unpacking
  stops at that size, so a small file can't fill the memory.
- **The decompressor is our own** (`inflate.c`), small enough to read in one
  sitting, with unit tests and a fuzz target. It adds no dependency.
- **Old carts still run.** Older players refuse a compressed cart, with a message
  to export it again.
- **`cartFormat` stays 1.** It is the version of the cart's layout, which is the
  same, and an older player refuses the file before it gets to read it.
- A project folder is not compressed: its JSON and hex files stay text that
  version control can show and merge.

## 4. The source is left out, unless you ask

| Command                             | Writes                                                     |
| ----------------------------------- | ---------------------------------------------------------- |
| `dithrkit export`                   | Cart file, web and desktop. No source, code minified       |
| `dithrkit export --cart --source`   | `<title>-source.dithr`, with the source, to share and edit |
| `dithrkit unpack <a source export>` | A project folder                                           |

- **Why by default:** giving away the source should be something you choose. It
  also makes the cart smaller, though far less than compressing does.
- **`--sealed` does nothing now.** The default does what it did. It is accepted, with
  a note that says so, as scripts may have it. Exports without source
  still carry `"sealed": true` in their `cart.json`, so `unpack` and the editor
  refuse them with a clear message. Carts exported with it before still run.
- **The engine reads minified code as a module.** It looked for `import` and
  `export` at the start of a line only, and minified code has them in the middle of
  one, so a sealed cart whose functions were exported (`export function _draw`)
  didn't start.
- **The name of a source export is another one** so that it isn't published in
  place of the game.
- **`package-lock.json` is no longer put in a cart.** `unpack` never wrote it
  back.

This is deterrence, not protection. Any zip tool opens a cart file, and the
sprites, maps and sounds in it are in the editor's own formats. Minified code can
be read, with effort.

Two ways to make it harder were looked at:

- **Assets in a packed binary form** would need new loaders, each with a fuzz
  target. It is possible later, and should then be how every export is made.
- **Encryption** would need its key in the player, where it can be found. It
  isn't planned. [The roadmap](roadmap.md) says why bytecode isn't either.

## 5. A cart file can have a picture in front

A PNG is read from its start and a zip from its end, so one file can be both. The
player already runs such a file. Nothing here may change that, and a test keeps it
so. The PNG cartridge itself came after this work: see "PNG cartridge images" in
[the refocus plan](refocus-plan.md).

## 6. Order of work

1. The map limits, and map tiles read and written in C.
2. Exports without source, `--source`, and no lock file.
3. Compressed entries: the decompressor, the two readers (the engine's and the
   SDK's), the writer, and the cap on a finished cart.
