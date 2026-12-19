# Fonts in a cart: design and order of work

Status: **proposed.** Nothing here is built. It is step 4 of "Fonts" in
[the editor redesign](editor-redesign-design.md#fonts).

Today a game has dithr's own fonts, or a grid of equal cells on the sprite
sheet. This lets a cart have fonts of its own, drawn in the editor, with a width
for each letter, and used by name:

```js
gfx.font("talk");
gfx.print("Night falls", 8, 8, 7);
```

## 1. In `cart.json`

`fonts` lists the font files, as `maps` lists the maps:

```json
{
    "fonts": ["fonts/talk.json", "fonts/title.json"]
}
```

The editor puts them in `fonts/`, so that a font and a map can share a name. An
export takes every file that `cart.json` names, so it needs no change.

## 2. The font file

A font is JSON, with a line for each letter. A change to `g` is one changed line
in git.

```json
{
    "name": "talk",
    "height": 13,
    "gap": 2,
    "baseline": 11,
    "lines": { "capitals": 2, "small": 4 },
    "italic": { "right": 4, "left": 8 },
    "letters": {
        " ": { "width": 3, "rows": "00 00 00 00 00 00 00 00 00 00 00 00 00" },
        "!": { "width": 1, "rows": "00 00 80 80 80 80 80 80 00 80 80 00 00" },
        "g": { "width": 6, "rows": "00 00 00 00 7c 84 84 84 84 84 7c 04 78" }
    },
    "bold": {
        "g": { "width": 6, "rows": "00 00 00 00 7c cc cc cc cc cc 7c 0c 78" }
    }
}
```

| Field      | Needed | What it is                                                                                                                                                                  |
| ---------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`     | Yes    | What `gfx.font` calls it                                                                                                                                                    |
| `height`   | Yes    | Rows in each letter, 1 to 32. It is the line height too                                                                                                                     |
| `baseline` | No     | The row that letters stand on, counted from the top. Letters of `mavee` that fill in for missing ones are lined up by it. The default leaves a sixth of the height below it |
| `gap`      | No     | Empty pixels after each letter, 0 to 16. The default is 1                                                                                                                   |
| `width`    | No     | Makes the font **mono**: every letter has this width, 1 to 32                                                                                                               |
| `letters`  | Yes    | The regular letters, by character                                                                                                                                           |
| `bold`     | No     | The bold letters, drawn by hand, in the same form                                                                                                                           |
| `italic`   | No     | Slants the letters: rows above `right` move a pixel right, rows from `left` on, left                                                                                        |
| `lines`    | No     | Where the editor draws its guides. The engine does nothing with them                                                                                                        |

- **A letter's `rows`** have one hex number for each row, from the top, with two
  digits for every 8 pixels of width. The first bit is the leftmost pixel. These
  are the rows of a BDF file, so a font is easy to convert from one.
- **A letter's pixels stay inside its `width`**, 1 to 32.
- **In a mono font** a letter's own `width` is ignored, and the editor keeps it.
  Switching to mono and back loses nothing.
- **Italic is not drawn**, as in dithr's own fonts. The file only says where the
  slant starts.
- **A font has one size.** A larger one is another font, `title`, or the `scale`
  of `gfx.print`. dithr's own sizes are drawn one by one too, each in a file of
  its own, but share a name: `mavee` is four sizes. A cart's fonts could be
  grouped like that later, as `gfx.font("lg", "talk")` is free for it.
- **The characters** are the 95 printable ASCII ones, as in dithr's own fonts.
  Letters are kept by character, so accents can come later without a new format.
  A character the engine does not know is skipped, and the editor keeps it.

All 17 files of dithr's own fonts, regular and bold, were converted to these
rows and back, and no pixel changed. Each weight is 6 to 14 KB, and about 1 KB in
an exported cart.

## 3. In a game

| Call                         | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| `gfx.font("talk")`           | Use the cart's font `talk`                                        |
| `gfx.font("talk", "bold")`   | The same in a style: `regular`, `bold`, `italic` or `bold italic` |
| `gfx.font("md", "mavee", …)` | One of dithr's fonts, as today                                    |
| `gfx.font(0, 64, 8, 8, …)`   | A grid on the sprite sheet, as today                              |
| `gfx.font()`                 | Back to `xs`, as today                                            |

`print`, `printWrapped`, `textWidth`, `textHeight`, `textWrapHeight` and the text
of `ui` use the font that is set, so they need no new arguments.

- **A name that the cart does not have** throws a `RangeError` with the names it
  does have. So does a style that the font does not have. Nothing changes then,
  as with dithr's own fonts.
- **Names that are taken:** `xs`, `sm`, `md`, `lg`, `xl`, `mavee` and
  `mavee mono`. A font with one of them is not loaded.
- **A letter that is not drawn** is the first of these that there is:
    1. In bold, the regular letter.
    2. For a small letter, its capital: many pixel fonts have only those.
    3. The letter of `mavee`, in the largest size that fits the font's height, on
       the same baseline. In a mono font it is `mavee mono`, in the largest size
       that fits the width too. A font lower than `sm` gets `xs`.
    4. A space, in a font too small for `xs`.

    So text can always be read, and it shows which letters are still to be drawn.
    The letters are filled in when the font is loaded, so drawing text is no slower
    for it. A font without a space gets the one of `mavee` in the same way.

- **The corgi stays in dithr's own fonts.** Character 127 is not one of the 95, so
  a font can't have it, a copy of `mavee` leaves it out, and it is never filled in.
- **After a code or asset reload** the font that is set stays set. If it is gone,
  text goes back to `xs`.

In TypeScript, `gfx.font(name: string, style?)` is a second form. The cost is
that a wrong size, such as `gfx.font("mdd")`, is no longer caught by the type
check, only when it runs.

## 4. Limits

| Budget          | Limit                         |
| --------------- | ----------------------------- |
| Fonts in a cart | 16                            |
| A letter        | 32×32 pixels                  |
| A font's name   | 31 bytes                      |
| Colours         | One, the one given to `print` |

A file that breaks a rule is skipped with a message that says which, as a map is,
and the editor does not save over it. `sys.limit("max_fonts")` and
`sys.limit("max_font_size")` give the limits, so that the editor and the engine
agree.

32×32 is more than any of dithr's own fonts, the largest of which has 20 rows. A
title that fills a 180-pixel screen can use `scale`, or be a sprite.

## 5. In the engine

- The letters are read into memory outside the JavaScript heap, as a map's tiles
  are. A font takes at most about 25 KB there.
- dithr's own fonts keep the code that draws them, which is tuned for each size.
  A cart's font gets its own path. The text benchmark in `tests/perf` is run
  before and after, as a change nearby has made `xs` slower before.
- The file's reader gets a fuzz target, as the others have.
- `dev.push("fonts")` copies the editor's fonts into a running game.

## 6. Order of work

Each step is a pull request.

1. **Fonts in a cart.** Sections 1 to 5, with tests, types, the API reference and
   the cart format. At the end of it a font written by hand works in a game.
2. **The FONT tab**, before SPRITES: the list of fonts, the canvas with the
   letter's neighbours and an edge that is dragged to set the width, the grid of
   letters, VARIABLE or MONO, bold, the slant, and a line to try the font on.
3. **Starting from a copy** of one of dithr's fonts, with the widths, bold and
   slant it has, and without the corgi, and the tab's part of the help tour.

Putting the tab first moves SPRITES to `Ctrl+3` and each tab after it by one.

## 7. Left out

- **TrueType**, as [the roadmap](roadmap.md) says.
- **Kerning**, a distance for each pair of letters. It is a lot of work for
  letters this small.
- **Letters in more than one colour.** Print the text twice for a shadow, or use
  sprites.
- **Opening and saving BDF files.** The format leaves room for it.
