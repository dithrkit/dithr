# Settling the cart format: design and order of work

Status: **built.** Agreed in December 2026, and all four parts are done. It is the roadmap's "a cart format
that has settled, and then 1.0": what remains is real use. [The promise](cart-format.md#the-promise) is
in the format's docs.

The aim is a promise that can be kept from 1.0 on:

> A cart made with any 1.x version runs, and opens in the editor, in every later
> 1.x version. An older version refuses a newer cart, with a message, instead of
> losing what it can't read.

The format as it is mostly stays. What is missing is a version on project
folders, a few names to settle while renames are still cheap, warnings for
mistakes that are silent now, and a test that holds later versions to the
promise.

## 1. What goes wrong now

`cartFormat` is written only by `dithrkit export`, as `1`. A project folder has
none and reads as format 0, which every version opens. Three changes in 0.13, and
#333 after them, make files that older versions can't read:

| Change                                | Since | What an older version does         |
| ------------------------------------- | ----- | ---------------------------------- |
| 16 flags a sprite (4 digits each)     | 0.13  | Skips `flags.hex`: no flags at all |
| Sounds and patterns 64 to 127         | 0.13  | Skips `sfx.json` or `music.json`   |
| A cart's own waves in `sfx.json`      | 0.13  | Skips `sfx.json`                   |
| Sounds and patterns 128 to 255 (#333) | next  | Skips the file                     |

The game then plays without what was skipped, and when an older editor saves
the file, what it skipped is gone from it.

Each time the CHANGELOG said "update everyone who works on a project together".
Nothing stops someone who hasn't, and what is lost is lost on their next save.
The exports made since 0.13 say format 1 too, so a 0.12 player runs them with
their flags or sounds missing.

## 2. A format number in every project

- **`CONSOLE_CART_FORMAT` becomes 2**, and `CART_FORMAT` in the SDK with it. 2 is
  everything up to and including #333. An SDK test checks the two agree.
- **Every project carries it.** `dithrkit create` writes `"cartFormat": 2`. The
  editor writes the current number into `cart.json` whenever it saves any file
  of the project, in place, as it writes the `editor` section: the editor always
  saves the newest form of a file, so anything it saved may be unreadable to an
  older one. A project that is only opened and run keeps its number.
- **A newer number is refused everywhere**, as exported carts are now: the
  player and `dithr-dev` (already, for any `cart.json` that has the field), the
  editor, and `dithrkit build`, `dev`, `run`, `export` and `unpack`. The message
  names the version to update to where it can: "made with a newer dithr
  (cartFormat 3; this one opens up to 2)".
- **An older number is always opened**, and its files take the current form
  when the editor saves them, as flags and one-line sheets do now. Nothing is
  rewritten only because it was opened.
- **The number rises at most once a release**, in the first PR of a release
  that changes what an older version can read. That PR's CHANGELOG entry says so,
  under "Migrating".

Versions before this change don't know the rule, so the protection starts with
the release that ships it: 0.14 still opens a format 2 project.

## 3. Names to settle

After 1.0 a renamed key has to be read under both names for good, so the names
are settled now. An old name is still read, the editor writes the new one in its
place the next time it saves `cart.json`, and the docs keep a short list of old
names.

| Now                                | Becomes                          | Why                                                                    |
| ---------------------------------- | -------------------------------- | ---------------------------------------------------------------------- |
| `input.default_mappings`           | `input.mappings`                 | The only snake_case key; every other is camelCase                      |
| `audio.channels` (0 is off)        | `audio.enabled` (default `true`) | The synth always has 4 channels; the number only ever meant on and off |
| `sprites.sheetW`, `sprites.sheetH` | Kept, listed as old              | Only for a sheet saved on one line by 0.11 or earlier                  |

Kept as they are:

- **The short keys of `sfx.json` and `music.json`** (`i`, `n`, `ch`, `f`, …).
  Only the editor writes those files, and short keys keep a line of notes short
  in a diff.
- **`"tilelayer"` and `"objectgroup"`** in map files. They are the names Tiled
  uses, and changing them gains nothing.
- **The cart file** (`.dithr`, `.dithr.png`): the zip, its checks and the 4 MiB
  cap are already what 1.0 can promise.

## 4. Mistakes that are silent now

- **Unknown keys in `cart.json` are warned about, never refused.** The engine
  ignores a key it doesn't know, so `"scalemode": "letterbox"` does nothing and
  says nothing. PROBLEMS lists it, with the key it is nearest to, and
  `dithrkit build` prints the same warning. Refusing would break a cart made for
  a later version that only adds a key.
- **A JSON Schema for `cart.json`** ships in the SDK
  (`@dithrkit/sdk/schema/cart.schema.json`). New projects get a `$schema` line
  pointing into `node_modules`, so VS Code and other editors complete the keys
  and check the values. An SDK test checks that the schema, the docs' field
  table and the keys `src/cart.c` reads agree.

## 5. Holding later versions to it

- **A fixed project for each format** in `tests/carts/format-<n>/`, using every
  field and file kind of that format: palette, a `.hex` sheet and a PNG one,
  flags, sounds with an envelope and a wave, music, two maps with objects and
  rooms, a font, label art. They are never edited once added.
- **A C test loads each one** and compares what it loaded (colours, sheet,
  flags, sound slots, patterns, map tiles and objects, fonts) with a summary kept
  beside it. A later version that reads an old cart differently fails it.
- **An editor test opens the oldest and saves it**, then checks that the project
  now says the current format and that the engine loads the same summary from the
  saved files.
- **The promise goes into `docs/cart-format.md`** and the roadmap, with the
  rule for raising the number.

## 6. Order of work

One PR each, each opened after the one before is merged:

1. **The format number in every project** (section 2). Done.
2. **The names** (section 3). Done, with `sys.config`'s paths made `cart.json`'s own
   too (`sprites.tileW`, `sprites.tileH`, `audio.enabled`).
3. **Unknown keys and the schema** (section 4). Done: `dithrkit run` and
   `export` warn too, and so does a key that dithr no longer reads.
4. **The fixed projects, their tests and the promise** (section 5). Format 1
   and 2 projects are made here; 1 is the oldest form the current loaders still
   read. Done: format 1's project has the forms of 0.10 (a sheet on one line, two
   digits of flags, the old names) with what 0.13 added, and format 2's a PNG
   sheet and slots past 128.

After these the roadmap's 1.0 waits only on real use: a release or two in which
the format doesn't have to change.
