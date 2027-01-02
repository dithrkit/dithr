# API Reference

dithr exposes **19 namespaces** to cart code. All functions are
available as globals on their namespace object (e.g. `gfx.cls()`).

A `?` marks an argument that can be left out. Passing `undefined` is the same as
leaving it out: `gfx.print("HI", 4, 4, undefined, 2)` prints in the current color.

## Quick Start

A cart is a `cart.json` manifest plus TypeScript code, bundled to one
JavaScript file that the runtime loads. `npm create @dithrkit my-game` sets up
both; this is the smallest version.

**`cart.json`**

```jsonc
{
    "title": "My Cart",

    // The bundled entry point, built from src/main.ts
    "code": "dist/main.js",

    // The colors, the logical resolution, and the window size it is scaled into
    "display": {
        "palette": "palette.hex",
        "width": 320,
        "height": 180,
        "windowWidth": 960,
        "windowHeight": 540,
    },
}
```

**`palette.hex`** is one `rrggbb` color per line, and line _n_ is color _n_.
The code below uses colors 7 and 8, so the file needs at least nine lines.
Without `display.palette` a cart has only black (0) and white (1). This is the
start of the 16-color palette that `npm create @dithrkit` writes:

```text
000000
1d2b53
7e2553
008751
ab5236
5f574f
c2c3c7
fff1e8
ff004d
```

**`src/main.ts`**

```ts
let x = 160;
let y = 90;

export function _init(): void {
    gfx.color(7); // default to white text
}

export function _update(dt: number): void {
    if (key.btn(key.LEFT)) x -= 60 * dt;
    if (key.btn(key.RIGHT)) x += 60 * dt;
    if (key.btn(key.UP)) y -= 60 * dt;
    if (key.btn(key.DOWN)) y += 60 * dt;
}

export function _draw(): void {
    gfx.cls(0);
    gfx.print("Hello, dithr!", 8, 8);
    gfx.circfill(x | 0, y | 0, 4, 8);
}
```

Build and run it from the cart's folder:

```bash
npx dithrkit run
```

`examples/hello_world` is a complete version of this cart. Larger examples in
`examples/` show synth sound (`synth_demo`), maps made in code (`cinderdeep`),
and touch input (`touch_demo`).

---

## Lifecycle Callbacks

The engine calls these optional callbacks, which the entry file exports
(`export function _draw(): void { … }`):

| Callback           | Signature                        | Description                                             |
| ------------------ | -------------------------------- | ------------------------------------------------------- |
| `_init()`          | —                                | Called once after the cart is loaded                    |
| `_fixedUpdate(dt)` | `dt`: fixed step size in seconds | Called 0–N times per frame at a fixed tick rate (`ups`) |
| `_update(dt)`      | `dt`: seconds since last frame   | Called every frame before draw                          |
| `_draw()`          | —                                | Called every frame for rendering                        |

`_fixedUpdate(dt)` runs in an accumulator loop. Each frame, the elapsed
time is added to an internal accumulator, and the callback fires the
nearest whole number of times with a constant `dt` (= 1 / `timing.ups`).
What is left over, ahead or behind by up to half a step, carries to the
next frame. When `ups` equals `fps`, that is one call a frame even where
frames are uneven, as when 60 fps is shown on a 144 Hz display. A frame
runs at most 8 calls, so a long pause cannot cause a spiral of death.

Held input (`btn`, `axis`) is not updated between fixed ticks. The
"just pressed" queries (`key.btnp`, `key.btnr`, `input.btnp`,
`mouse.btnp`, `pad.btnp`, `touch.pressed`, `touch.released`) read
differently inside `_fixedUpdate`: each is true on the first tick after
the press, even if that tick runs a frame later, and not on the next
tick of the same frame.

### Hot-reload callbacks (dev runtime only)

Two additional optional callbacks support state preservation across hot
reloads:

| Callback          | Signature              | Description                                                                         |
| ----------------- | ---------------------- | ----------------------------------------------------------------------------------- |
| `_save()`         | — → `object` or `void` | Called before teardown. Return a JSON-serializable object to preserve game state    |
| `_restore(state)` | `state`: saved object  | Called after the new code is evaluated with the object returned by the last `_save` |

If `_save()` returns `undefined` (or is not defined), `_restore()` is not
called. The engine itself keeps the camera, palette, draw state and font across
reloads, and the tweens and particles that are running. A draw list that is being
filled is dropped.

```js
export function _save() {
    return { px: px, py: py, score: score };
}
export function _restore(s) {
    px = s.px;
    py = s.py;
    score = s.score;
}
```

---

## `gfx` — Drawing, Palette, Sprites

A place between two pixels is rounded down: a sprite at `x` 3.7 is drawn at 3, and one at
-0.3 at -1. The camera, the clip rectangle, `map.draw`, particles, the mouse, the rectangles of `ui` and the places
on the sprite sheet go by the same rule, so things that move together stay together, on both sides of 0.

### Drawing primitives

| Function   | Parameters                           | Returns | Description                                           |
| ---------- | ------------------------------------ | ------- | ----------------------------------------------------- |
| `cls`      | `col?`                               | —       | Clear the screen. Default color 0                     |
| `pset`     | `x?, y?, col?`                       | —       | Set a pixel                                           |
| `pget`     | `x?, y?`                             | `int`   | Get the palette index at a pixel                      |
| `line`     | `x0?, y0?, x1?, y1?, col?`           | —       | Draw a line                                           |
| `rect`     | `x0?, y0?, x1?, y1?, col?`           | —       | Draw a rectangle outline                              |
| `rectfill` | `x0?, y0?, x1?, y1?, col?`           | —       | Draw a filled rectangle                               |
| `circ`     | `x?, y?, r?, col?`                   | —       | Circle outline. `r` defaults to 4                     |
| `circfill` | `x?, y?, r?, col?`                   | —       | Filled circle                                         |
| `tri`      | `x0?, y0?, x1?, y1?, x2?, y2?, col?` | —       | Triangle outline                                      |
| `trifill`  | `x0?, y0?, x1?, y1?, x2?, y2?, col?` | —       | Filled triangle                                       |
| `poly`     | `pts, col?`                          | —       | Polygon outline from flat `[x0,y0, x1,y1, ...]` array |
| `polyfill` | `pts, col?`                          | —       | Filled convex polygon (fan-of-triangles)              |

All color parameters default to the current draw color (set with
`gfx.color()`). Omitting a color passes `-1` internally, which resolves to
the active color.

```js
// Draw a HUD panel with a border
gfx.rectfill(0, 0, 80, 16, 1); // dark-blue fill
gfx.rect(0, 0, 80, 16, 7); // white border
gfx.print("HP: 100", 2, 5, 7);
```

### Text

| Function         | Parameters                                 | Returns | Description                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `print`          | `text, x?, y?, col?, scale?`               | —       | Print a string. Where `x` or `y` is omitted, it is the text cursor's. After printing, the cursor sits at the end of the text, and each `\n` in the text moves it down one line. A call without `\n` does not move to the next line. `scale` (1 to 16, default 1) draws each font pixel as a `scale`×`scale` block; any other value throws a `RangeError`                                                         |
| `textWidth`      | `text`                                     | `int`   | Pixel width of a string (widest line if multi-line), at scale 1: multiply by the scale for scaled text                                                                                                                                                                                                                                                                                                           |
| `textHeight`     | `text`                                     | `int`   | Pixel height of a string (all lines), at scale 1: multiply by the scale for scaled text                                                                                                                                                                                                                                                                                                                          |
| `printWrapped`   | `text, x, y, max_w, col?`                  | `int`   | Print wrapped text and return total pixel height                                                                                                                                                                                                                                                                                                                                                                 |
| `textWrapHeight` | `text, max_w`                              | `int`   | Return wrapped text height without drawing                                                                                                                                                                                                                                                                                                                                                                       |
| `font`           | `size, family?, style?`                    | —       | Use the built-in font at a size: `'xs'`, `'sm'`, `'md'`, `'lg'` or `'xl'` (see below). `family` is `'mavee mono'` (the default) or `'mavee'`, which has no `'xs'`. `style` is `'regular'` (the default), `'bold'`, `'italic'` or `'bold italic'`; `'xs'` has only `'regular'`. Any other size, family or style throws a `RangeError` (a `TypeError` if the family or style is not a string), and changes nothing |
| `font`           | `name, style?`                             | —       | Use one of the cart's own fonts (see [Your own fonts](#your-own-fonts)). A name that no font of the cart has, or a style the font does not have, throws a `RangeError` and changes nothing                                                                                                                                                                                                                       |
| `font`           | `sx?, sy?, charW?, charH?, first?, count?` | —       | Set a custom monospaced font from a sprite sheet region. Characters are laid out left-to-right in the sheet, wrapping to the next row after `(sheet_width - sx) / charW` columns. `first` is the code point of the first glyph (default 32 = space): `0x410` starts a grid of Russian letters. A character outside the grid leaves its cell empty. No arguments resets to the built-in font at `xs`              |

```js
// Center a label on screen
const msg = "GAME OVER";
const w = gfx.textWidth(msg);
gfx.print(msg, (320 - w) / 2, 87, 7);

// The same label at three times the size
gfx.print(msg, (320 - w * 3) / 2, 81, 7, 3);
```

Text is drawn, measured and wrapped by character, so `é` takes the room of one
letter. The built-in font has the ASCII characters, and draws a box with an X in it
for any other. A no-break space (U+00A0) is a space where `printWrapped` does not
break the line. An `é` stored as two characters, an `e` and then its accent, is drawn
as two: `text.normalize("NFC")` joins them.

![The box for a missing letter in mavee mono, xs to xl, then in mavee, sm to xl](font-missing.png)

The built-in font has two families. In `mavee mono`, the default, each letter
takes the same width, and it comes in five sizes:

| Size | Letter advance | Line height | Glyphs                     |
| ---- | -------------- | ----------- | -------------------------- |
| `xs` | 5              | 6           | 4×6, the default for games |
| `sm` | 6              | 9           | 6×9, what the editor uses  |
| `md` | 8              | 13          | 8×13                       |
| `lg` | 9              | 15          | 9×15                       |
| `xl` | 10             | 20          | 10×20                      |

The glyphs of `sm` to `xl` include the space between lines. `textWidth` and
`textHeight` measure in the current size, and the size is kept across a code
reload. One of your own fonts, or a custom font from the sprite sheet, is used in
place of the size until `gfx.font(size)` or `gfx.font()` is called.

Letters of `mavee mono` keep their width in bold and italic, so text takes the
same room in every style. `xs` is too small for either: asking for one throws a
`RangeError`. `gfx.font(size)` without a family and a style is `mavee mono` in
regular again.

![mavee mono: xs, then sm to xl in regular, bold, italic and bold italic](font-styles.png)

```js
gfx.font("lg", "mavee mono", "bold");
gfx.print("PAUSED", 10, 10, 7);
gfx.font("xs");
```

In `mavee` each letter has its own width: `i` is narrow and `m` is wide. It suits
dialog and menus: most text takes about a sixth less room, and words with many
narrow letters a quarter less. It has `sm` to
`xl`, with the line heights above, and no `xs`.

![mavee beside mavee mono, then sm to xl in regular, bold, italic and bold italic](font-mavee.png)

- `textWidth`, `printWrapped` and `textWrapHeight` use each letter's width. Use
  them to place text, and not a number of letters times a width.
- The digits are all as wide as in `mavee mono`, in every style, so a score or a
  timer does not move as it counts.
- Bold letters have widths of their own, so measure text in the style it is drawn
  in. Italic letters are as wide as upright ones, but slant out of their place: a
  line can reach a pixel to the left of where it starts, and a pixel past its
  `textWidth`.
- For columns of text, such as a table or code, use `mavee mono`.

```js
gfx.font("md", "mavee");
gfx.printWrapped("Mind the moths, little lamplighter.", 10, 130, 300, 7);
gfx.font("xs");
```

#### Your own fonts

A cart can have fonts of its own, each in a file that `cart.json` lists in `fonts`
(see [Fonts](cart-format.md#fonts) for the file). Set one by the name in its file:

```js
gfx.font("talk");
gfx.print("Night falls", 8, 8, 7);
gfx.font("talk", "bold");
gfx.print("Run!", 8, 24, 7);
gfx.font("xs");
```

- It works with everything that draws or measures text: `print` and its `scale`,
  `printWrapped`, `textWidth`, `textHeight`, `textWrapHeight` and the text of
  `ui`.
- It can have letters past ASCII, such as `é`, `Ж` or `か`: up to 4096 of them. The FONT
  tab [adds and draws them](editor.md#fonts).
- A font has the styles that its file has. `"bold italic"` needs both.
- A box with an X in it is a letter that the font does not have. A small letter
  that is missing uses its capital, if there is one.
- A font has one size. For a larger one, use `scale`, or make another font.

### Sprites

| Function     | Parameters                                               | Returns      | Description                                                                                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spr`        | `idx?, x?, y?, w?, h?, flipX?, flipY?`                   | —            | Draw sprite. `w` and `h` are in tiles (default 1). `flipX`/`flipY` mirror the sprite                                                                                                                                                                                                                 |
| `sprBatch`   | `data, count?`                                           | —            | Draw `count` single-tile sprites from an `Int32Array` of `[idx, x, y, flipX, flipY]`. An `Int32Array` rounds what is put in it toward 0, so put in `math.flr(x)` where `x` can be less than 0. Draws what `spr` draws for each                                                                       |
| `sspr`       | `sx?, sy?, sw?, sh?, dx?, dy?, dw?, dh?, flipX?, flipY?` | —            | Stretch-blit a region of the spritesheet. Each size defaults to 8. `flipX`/`flipY` mirror it in its place                                                                                                                                                                                            |
| `tex`        | `x?, y?, w?, h?`                                         | —            | Set the part of the sheet that `tline` draws from. Each size defaults to 8. Without arguments it is the whole sheet, as at the start                                                                                                                                                                 |
| `texMap`     | `layer?, slot?`                                          | —            | Make `tline` draw from a layer of a map, until the next `tex`. `layer` defaults to 0, and `slot` to the map in use when a line is drawn                                                                                                                                                              |
| `tline`      | `x0, y0, x1, y1, u, v, du, dv`                           | —            | Draw a line, both ends included, with colors from that part, which repeats. The first pixel is the one at `u, v` in it, and each pixel after it moves on by `du, dv`                                                                                                                                 |
| `shades`     | `table?, levels?, tints?, dither?`                       | —            | Turn light on for `tline`, and set the table for `relight`: `table[(tint * levels + level) * 256 + color]` is the color each color becomes. Without arguments light is off, as at the start                                                                                                          |
| `makeShades` | `tints?, levels?, bright?`                               | `Uint8Array` | Work out that table from the palette, and turn light on with it: each color becomes the nearest one in each light. `tints` are colors, `0xRRGGBB` (default `[0xffffff]`), `levels` is 2 to 64 (default 16), and `bright` how strong the last level is (default 1: colors as they are in white light) |
| `light`      | `level?, tint?`                                          | —            | Light the lines from here on evenly. `level` is 0 to 255 (default 255), and so is `tint` (default 0)                                                                                                                                                                                                 |
| `lightMap`   | `w?, h?, levels?, tints?`                                | —            | Set the light at `w` × `h` points, a `Uint8Array` of 0 to 255 each. Without arguments there is no map                                                                                                                                                                                                |
| `lightFrom`  | `x?, y?, step?`                                          | —            | Light the lines from here on from the map: a pixel at `u, v` has the light at `u * step + x, v * step + y`                                                                                                                                                                                           |
| `relight`    | `lights, rings?, step?`                                  | —            | Light what is drawn already, by the table of `shades`: where none of the lights, `{ x, y, r, ry? }`, reaches, colors take its darkest level                                                                                                                                                          |
| `nineSlice`  | `sx, sy, sw, sh, dx, dy, dw, dh, border?`                | —            | Draw a scalable nine-slice: the sheet region `sx, sy, sw, sh` stretched to `dx, dy, dw, dh`, with a `border` of pixels (default 2) kept unstretched                                                                                                                                                  |
| `sprRot`     | `idx?, x?, y?, angle?, cx?, cy?`                         | —            | Draw sprite rotated by `angle` (radians) around pivot (`cx`, `cy`), a point of the sprite. The default is its center                                                                                                                                                                                 |
| `sprAffine`  | `idx?, x?, y?, originX?, originY?, rotX?, rotY?`         | —            | Draw sprite with 2×2 affine transform. `rotX`/`rotY` = basis vectors (default identity)                                                                                                                                                                                                              |

```js
// Draw a 2×1 tile sprite, flipped horizontally
gfx.spr(8, player.x, player.y, 2, 1, player.facing < 0, false);

// Draw the 96×88 part of the sheet at 0, 736 in its own size, facing the other way
gfx.sspr(0, 736, 96, 88, boss.x, boss.y, 96, 88, true);
```

`tline` has the pixels of `gfx.line` in any direction. The camera, the clip, `pal`, `palt` and
`fillp` apply. `u`, `v`, `du` and `dv` may have fractions, and a line that is mostly off the screen
costs only the part on it. If any of the numbers is `NaN` or infinite, as after a division by 0,
nothing is drawn. Rows and columns of texture are what a first-person view or a Mode 7 floor is
made of:

```js
// A column of wall, as tall as it is near, from a 64×128 texture
gfx.tex(0, 0, 64, 128);
gfx.tline(x, top, x, bottom, wallU, 0, 0, 128 / (bottom - top + 1));

// A floor: every row below the horizon is one line through a 128×128 texture
gfx.tex(64, 0, 128, 128);
for (let y = 91; y < 180; y++) {
    const dist = 4000 / (y - 90); // how far away this row is, in pixels of the texture
    const stepX = (-Math.sin(angle) * dist) / 160; // one pixel to the right on the screen
    const stepY = (Math.cos(angle) * dist) / 160;
    const u = camX + Math.cos(angle) * dist - 160 * stepX; // the left edge of the screen
    const v = camY + Math.sin(angle) * dist - 160 * stepY;
    gfx.tline(0, y, 319, y, u, v, stepX, stepY);
}
```

After `gfx.texMap()` a line is drawn from a map, such as a track painted on the MAP tab:

- `u` and `v` are pixels of the map from its top left. The map does not repeat, and an empty cell or a
  place outside the map draws nothing, so what was drawn there before stays.
- `gfx.texMap()` follows `map.load`. With a `slot`, lines stay with that map.
- A layer or a map that does not exist, and a layer of objects, draw nothing. A line that goes further
  than 2^30 pixels from the map's corner draws nothing either.
- Light, the camera, the clip, `pal`, `palt` and `fillp` apply as for a line from the sheet.

```js
// The floor above, from the first layer of the map in use
gfx.texMap();
gfx.tline(0, y, 319, y, u, v, stepX, stepY);
```

`light`, `lightMap` and `lightFrom` work on `tline` only. A pixel's color goes through `palt`, then `pal`, then the table.

- `levels` is 1 to 64, and level 0 is the darkest. `tints` is 1 to 8 whole sets of levels, 1 unless given.
  A tint of 0 is the first set and 255 the last.
- A light between two levels or tints is drawn as a 4×4 pattern of both, or with `dither` `false` as
  the nearer one.
- A light map is at most 512×512 points. The light between points is blended, and past the map's edge
  the edge counts. `u` and `v` are as `tline` counts them, before the texture repeats. Without a
  map, `lightFrom` gives full light.
- `light` and `lightFrom` replace each other: the last one called applies.
- `shades` and `lightMap` copy their arrays, and throw a `RangeError` if one has the wrong size.
- If a number of `lightFrom` is `NaN` or infinite, `tline` draws nothing.

`makeShades` makes the table for you. The palette needs dark shades of the colors you use, as it picks
from those. Keep what it returns to change some colors, such as ones that glow in the dark, and give it to
`shades`. Call it again after `palSet`.

```js
// 20 levels each of moonlight and lamplight
gfx.makeShades([0xb4c0f7, 0xffcd8a], 20);
```

[First-Person and Mode 7 Views](perspective.md) has a lit room to copy, and a race track drawn from a map.

`relight` puts a 2D scene in the dark, but for what its lights reach:

```js
drawScene();
// Three steps of light, 95%, 77% and 56% of the way out, with blocks of 2 pixels at the edge
gfx.relight([{ x: player.x, y: player.y, r: 60 }], [0.95, 0.77, 0.56], 2);
drawScore(); // what comes after is always bright
```

- `rings` go from the outer one in, `[1]` unless given. Outside them a color takes level 0 of the table, in
  the innermost one the last level, and in between the levels are spread evenly. With `dither` a ring
  between two levels is a pattern of both.
- A light reaches `r` pixels to the sides, and `ry` up and down, which is `r` unless given. Where lights
  overlap, the brighter one counts. One with a number that is `NaN` or infinite, or without a reach, gives
  no light.
- `step` is the size of the blocks at a light's edge, 1 unless given. A block is lit if its middle is in reach.
- The camera and the clip apply, and `pal`, `palt` and `fillp` don't. Only the first tint of the table is used.
  Without a table nothing changes.
- More than 256 lights or 16 rings throw a `RangeError`.

[Light for 2D Games](light.md) has a dark room to copy, and the tables for different looks.

### Indexed tilemap

| Function  | Parameters                                  | Returns | Description                                                                                                                                                                                                    |
| --------- | ------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tilemap` | `tiles, mapW, mapH, colors, tileW?, tileH?` | —       | Render an indexed-color tilemap. `tiles` and `colors` are flat arrays (a `Uint8Array` is drawn without a copy); tile size defaults to 8×8; `mapW` and `mapH` are at most 4096 and `tileW`, `tileH` at most 256 |

`tiles` is a flat array of tile indices (one per cell, row-major). `colors`
maps each tile index to a palette color. Tiles outside the palette range are
skipped.

```js
// 4×2 tilemap with two tile types
var tiles = [0, 1, 0, 1, 1, 0, 1, 0];
var colors = [7, 8]; // tile 0 → white, tile 1 → red
gfx.tilemap(tiles, 4, 2, colors);
```

### Sprite flags

| Function | Parameters               | Returns         | Description                                                                                                                                                               |
| -------- | ------------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fget`   | `n?, bit?`               | `int` or `bool` | Get sprite flags, of which each sprite has 16. Without `bit` returns the full bitmask; with `bit` (0 to 15) returns a single bit as a boolean                             |
| `fset`   | `n?, mask_or_bit?, val?` | —               | With two arguments, `fset(n, mask)` replaces all 16 flags of sprite `n` with `mask`. With three, `fset(n, bit, val)` sets one flag bit (`val` 0 or `undefined` clears it) |

### Spritesheet pixel access

| Function      | Parameters               | Returns | Description                                                                          |
| ------------- | ------------------------ | ------- | ------------------------------------------------------------------------------------ |
| `sget`        | `x?, y?`                 | `int`   | Get palette index at spritesheet pixel                                               |
| `sset`        | `x?, y?, col?`           | —       | Set palette index at spritesheet pixel                                               |
| `sheetW`      |                          | `int`   | Spritesheet width in pixels                                                          |
| `sheetH`      |                          | `int`   | Spritesheet height in pixels                                                         |
| `sheetCreate` | `w?, h?, tileW?, tileH?` | `bool`  | Create empty sheet (default 128×128 8×8). `false` for a sheet or tile side over 1024 |

```js
// Create a sheet at runtime if none was loaded
if (gfx.sheetW() === 0) gfx.sheetCreate(128, 128, 8, 8);

// Read and modify a pixel on the spritesheet
var old = gfx.sget(16, 8); // get color at (16, 8) on sheet
gfx.sset(16, 8, 7); // set it to white
```

### Spritesheet & flag serialization

| Function    | Parameters | Returns  | Description                                                                                                                                                                                                                      |
| ----------- | ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheetData` |            | `string` | Hex-encoded string of all spritesheet pixel data, with no line breaks                                                                                                                                                            |
| `sheetLoad` | `hex`      | `bool`   | Load the spritesheet from hex text: `sheetData`'s, for a sheet of the same size, or a `.hex` file's, whose lines give the size, at most 1024×1024. Whitespace at the end is ignored; `false`, changing nothing, if it is neither |
| `flagsData` |            | `string` | Hex-encoded string of the sprite flags, four digits a sprite, with no line breaks: the first 1024 sprites, or all 4096 when one past those has a flag                                                                            |
| `flagsLoad` | `hex`      | `bool`   | Decode a hex string into the sprite flag array, as `sheetLoad` does. Text for the first 1024 sprites clears the flags of the others; with two digits a sprite, it sets their flags 0 to 7                                        |
| `exportPNG` | `path`     | `bool`   | Save the spritesheet as a PNG file (relative to cart directory; `false` for a cart file)                                                                                                                                         |

```js
// Round-trip the spritesheet through hex
var hex = gfx.sheetData();
gfx.sheetLoad(hex); // restore

// Export the sheet to disk
gfx.exportPNG("sprites.png");
```

### Raw framebuffer access

Direct pixel read/write that bypasses the camera, clipping rectangle and
palette remapping. Addresses run from 0 to `screenW * screenH - 1`, in
row-major order.

| Function | Parameters  | Returns | Description                                      |
| -------- | ----------- | ------- | ------------------------------------------------ |
| `poke`   | `addr, col` | —       | Write palette color `col` at framebuffer address |
| `peek`   | `addr`      | `int`   | Read palette index at framebuffer address        |

### Palette

| Function | Parameters            | Returns | Description                                                                                                                                               |
| -------- | --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pal`    | `src?, dst?, screen?` | —       | Remap a color. No arguments resets all remappings. `screen` 0 = draw palette, 1 = screen palette                                                          |
| `palt`   | `col?, transparent?`  | —       | Mark a color as transparent. No arguments resets all                                                                                                      |
| `palSet` | `index, rgb`          | —       | Set the color of palette slot `index` to `rgb`, written `0xRRGGBB`. Throws a `TypeError` unless both are numbers; an index outside the palette is ignored |

The palette's colors come from the cart's `palette.hex` (see
[Cart Format](cart-format.md#palette)). `gfx.palSet` changes them while the
game runs, for fades and color cycling. `gfx.pal` remaps which color a slot
draws as, without changing any color.

```js
// Fade slot 7 from white to black over the first 60 frames
const level = Math.max(0, 255 - sys.frame() * 4);
gfx.palSet(7, (level << 16) | (level << 8) | level);
```

### State

| Function | Parameters       | Returns | Description                                                                                                                                            |
| -------- | ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `camera` | `x?, y?`         | —       | Set the camera offset. Default (0, 0)                                                                                                                  |
| `clip`   | `x?, y?, w?, h?` | —       | Set the clipping rectangle. No arguments resets to the full framebuffer                                                                                |
| `fillp`  | `pattern?`       | —       | Set a 4×4 fill pattern as a 16-bit bitmask (default 0 = solid)                                                                                         |
| `color`  | `col?`           | —       | Set the current draw color. With no argument it sets color 7 (the drawing color starts as the palette's lightest color, white without a `palette.hex`) |
| `cursor` | `x?, y?`         | —       | Set the text cursor position                                                                                                                           |

### Draw list (sprite batch)

Queue sprite draws and flush them sorted by layer. Lower layers draw first.
Use this when you need depth-sorted rendering (e.g. isometric or top-down
games).

> **Capacity:** Up to 4096 draw commands between `dlBegin` and `dlEnd`, twice
> the objects an object layer holds. Commands beyond this limit are not drawn,
> and `dlEnd` says so once in the log and in the editor's console.

| Function      | Parameters                                              | Returns | Description                               |
| ------------- | ------------------------------------------------------- | ------- | ----------------------------------------- |
| `dlBegin`     |                                                         | —       | Start recording draw commands             |
| `dlEnd`       |                                                         | —       | Sort by layer, flush all draws, and clear |
| `dlSpr`       | `layer, idx, x, y, w?, h?, flipX?, flipY?`              | —       | Queue a sprite draw at the given layer    |
| `dlSspr`      | `layer, sx, sy, sw, sh, dx, dy, dw, dh, flipX?, flipY?` | —       | Queue a stretch-blit at the given layer   |
| `dlNineSlice` | `layer, sx, sy, sw, sh, dx, dy, dw, dh, border?`        | —       | Queue a nine-slice draw (see `nineSlice`) |
| `dlSprRot`    | `layer, idx, x, y, angle?, cx?, cy?`                    | —       | Queue a rotated sprite draw               |
| `dlSprAffine` | `layer, idx, x, y, originX?, originY?, rotX?, rotY?`    | —       | Queue an affine sprite draw               |

---

## `map` — Tilemaps

| Function         | Parameters                                | Returns                 | Description                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ----------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get`            | `cx, cy, layer?, slot?`                   | `int` or `undefined`    | The tile in a cell: 0 for an empty cell, and otherwise the sprite's number plus one, so sprite 0 is tile 1. `undefined` outside the map, on a layer of objects, or with no such layer or map                                                                                                                                                                              |
| `set`            | `cx, cy, tile, layer?, slot?`             | —                       | Put a tile in a cell: 0 empties it, and a sprite's number plus one puts that sprite there                                                                                                                                                                                                                                                                                 |
| `flag`           | `cx, cy, f, layer?, slot?`                | `bool`                  | Whether the sprite in a cell has flag `f`. `false` for an empty cell and outside the map                                                                                                                                                                                                                                                                                  |
| `hits`           | `x, y, w, h, f, layer?, slot?`            | `bool`                  | Whether a rectangle, in pixels, is over a tile whose sprite has flag `f` (see below)                                                                                                                                                                                                                                                                                      |
| `draw`           | `sx, sy, dx, dy, tw?, th?, layer?, slot?` | —                       | Draw a map region. `tw`/`th` default to the full map size                                                                                                                                                                                                                                                                                                                 |
| `width`          | `slot?`                                   | `int`                   | Map width in tiles                                                                                                                                                                                                                                                                                                                                                        |
| `height`         | `slot?`                                   | `int`                   | Map height in tiles                                                                                                                                                                                                                                                                                                                                                       |
| `layers`         | `slot?`                                   | `string[]`              | Array of layer names                                                                                                                                                                                                                                                                                                                                                      |
| `list`           |                                           | `string[]`              | The names of the cart's maps. Each is at the index that is its `slot`                                                                                                                                                                                                                                                                                                     |
| `current`        |                                           | `string`                | Name of the map in use. At start it is the one `startMap` in `cart.json` gives, or the first                                                                                                                                                                                                                                                                              |
| `load`           | `name`                                    | `bool`                  | Switch to the map of a name; `false` if none has it                                                                                                                                                                                                                                                                                                                       |
| `objects`        | `name?, slot?`                            | `object[]`              | Get map objects, optionally filtered by name                                                                                                                                                                                                                                                                                                                              |
| `object`         | `name, slot?`                             | `object` or `undefined` | First object matching name                                                                                                                                                                                                                                                                                                                                                |
| `objectsIn`      | `x, y, w, h, slot?`                       | `object[]`              | AABB query for objects overlapping a rectangle                                                                                                                                                                                                                                                                                                                            |
| `objectsWith`    | `prop, value?, slot?`                     | `object[]`              | Filter objects by type or custom property                                                                                                                                                                                                                                                                                                                                 |
| `create`         | `w, h, name?`                             | `bool`                  | Create a blank map with one tile layer. `false` for a side over 1024                                                                                                                                                                                                                                                                                                      |
| `resize`         | `w, h, slot?`                             | `bool`                  | Resize all tile layers (preserves existing data). `false` for a side over 1024                                                                                                                                                                                                                                                                                            |
| `addLayer`       | `name?, slot?`                            | `int`                   | Add a tile layer, returns index (-1 on error)                                                                                                                                                                                                                                                                                                                             |
| `removeLayer`    | `idx, slot?`                              | `bool`                  | Remove a layer (must keep at least one)                                                                                                                                                                                                                                                                                                                                   |
| `renameLayer`    | `idx, name, slot?`                        | `bool`                  | Rename a layer at the given index                                                                                                                                                                                                                                                                                                                                         |
| `layerType`      | `idx, slot?`                              | `string`                | Layer type: `"tilelayer"` or `"objectgroup"`                                                                                                                                                                                                                                                                                                                              |
| `addObjectLayer` | `name?, slot?`                            | `int`                   | Add an object layer, returns index (-1 on error)                                                                                                                                                                                                                                                                                                                          |
| `layerObjects`   | `idx, slot?`                              | `object[]`              | All objects in a specific layer                                                                                                                                                                                                                                                                                                                                           |
| `addObject`      | `layerIdx, obj, slot?`                    | `int`                   | Add an object to a layer, returns object index (-1 on error, or when the layer holds 2048, `sys.limit("maxMapObjects")`); `props` (an object) is kept                                                                                                                                                                                                                     |
| `removeObject`   | `layerIdx, objIdx, slot?`                 | `bool`                  | Remove an object from a layer (shifts remaining objects)                                                                                                                                                                                                                                                                                                                  |
| `setObject`      | `layerIdx, objIdx, fields, slot?`         | `bool`                  | Update object fields (name, type, x, y, w, h, gid, props); new `props` (an object) replace all the old ones                                                                                                                                                                                                                                                               |
| `data`           | `slot?`                                   | `object` or `null`      | Full map data for serialization: `name`, `width`, `height`, `tileW`, `tileH` and `layers`. `tileW` and `tileH` are the size of a tile in pixels, `sprites.tileW` and `tileH` of the cart. A tile layer carries its tiles in `data`, with `width` and `height`; an object layer carries `objects`. A map with rooms also has `roomW` and `roomH`, the size of one in tiles |

A cell holds a tile number: 0 for an empty cell, and otherwise the number of a
sprite plus one. The editor's Map tab names a tile by its sprite, so what it
calls tile 3 is 4 to `map.get` and `map.set`. `map.flag`, `map.hits` and
`map.draw` take care of the difference themselves. A place between two cells is
rounded down, so `map.get(x / 8, y / 8)` is the tile under a pixel, on both sides
of 0. `layer` is 0, the first, where it is left out.

`map.hits` is for walls: ask it whether something would be in one where it is about to
go, one direction at a time, so that it slides along the wall.

```js
const SOLID = 0; // the flag of the sprites that are walls

export function _update(dt) {
    const step = 60 * dt;
    let dx = 0;
    let dy = 0;
    if (input.btn("left")) dx -= step;
    if (input.btn("right")) dx += step;
    if (input.btn("up")) dy -= step;
    if (input.btn("down")) dy += step;

    if (!map.hits(x + dx, y, 8, 8, SOLID)) x += dx;
    if (!map.hits(x, y + dy, 8, 8, SOLID)) y += dy;
}
```

Its rectangle is the pixels that a sprite of that size covers when it is drawn at
`x, y`, so something 8 pixels wide fits through a gap of one tile of 8. Outside the
map there are no tiles, and nothing to hit: put walls around it, or check that with
`map.width` and `map.height`.

An object's `props` are plain data. A hot reload (and Play in the editor)
copies them to the new code as JSON would, but without running any code: own
properties that hold `null`, booleans, numbers, strings, arrays and objects
are kept; a getter, a `toJSON`, a function, a Proxy and a module (the `ns` of
`import * as ns`) are left out. Props nested deeper than 32 levels or holding
more than 65536 values are dropped.

**Map object shape:**

```ts
{
    name: string,
    type: string,
    x: number, y: number,
    w: number, h: number,
    gid: number,
    props: object
}
```

```js
// Draw the whole map at its place in the world: the camera scrolls it, and cells off
// the screen are skipped
map.draw(0, 0, 0, 0);

// Draw only some of it: the cell to start at, its place in pixels, and how many cells
map.draw(10, 5, 10 * 8, 5 * 8, 20, 12);

// Read and modify tiles: a tile is a sprite's number plus one, and 0 is an empty cell
const id = map.get(10, 5); // tile at column 10, row 5
if (id === 3 + 1) map.set(10, 5, 0); // sprite 3 is there: clear the cell

// Query objects placed on an object layer
const spawn = map.object("player_spawn");
if (spawn) {
    player.x = spawn.x;
    player.y = spawn.y;
}
const coins = map.objectsWith("coin");

// Add an object layer and place objects at runtime
const li = map.addObjectLayer("runtime_objs");
map.addObject(li, { name: "chest", type: "loot", x: 64, y: 32, w: 16, h: 16 });
const objs = map.layerObjects(li);

// Update and remove objects
map.setObject(li, 0, { x: 80, y: 48 });
map.removeObject(li, 0);
```

---

## `scene` — 3D Scenes

Scenes are made of blocks and flat tiles with sprites on them. Their files are listed in `scenes` in
`cart.json` ([Scenes](cart-format.md#scenes)). A cell of a scene is 1 wide, high and deep: `x` goes
right, `y` up, and `z` towards a camera that is not turned.

| Function      | Parameters                             | Returns    | Description                                                                                                                                                                                                                                                                                              |
| ------------- | -------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load`        | `name`                                 | `bool`     | Use the scene with this name from now on. It works out the light first, which takes some milliseconds in a large scene, so call it between rooms. `false` if none has the name                                                                                                                           |
| `list`        | —                                      | `string[]` | The names of the cart's scenes, in the order of `scenes`. A file that could not be read is left out                                                                                                                                                                                                      |
| `current`     | —                                      | `string`   | The name of the scene in use: the first, until `load`. `""` if there is none                                                                                                                                                                                                                             |
| `look`        | `x, y, z, yaw?, pitch?, zoom?`         | —          | Put the camera at a point, and start a new picture: what is drawn from now on is not hidden by what was drawn before. `yaw` turns it to the left and `pitch` up, in radians. At 0 it looks along `-z`. With `zoom` 1, the default, something 1 high fills the screen from 1 away, and with 2 from 2 away |
| `draw`        | —                                      | —          | Draw the scene in use, and the pictures of its objects                                                                                                                                                                                                                                                   |
| `spr`         | `idx, x, y, z, w?, h?, flipX?, flipY?` | —          | Draw a sprite that stands in the scene and turns to the camera. `x, y, z` is the middle of its foot, and `w` and `h` its size in tiles (default 1), each as large as a cell                                                                                                                              |
| `shadow`      | `x, y, z, r?`                          | —          | Draw a round shadow on the ground under a point, `r` cells in radius (default 0.5). It is weaker the lower it falls, and ends 4 below the point. Call it after `draw` and before `spr`                                                                                                                   |
| `move`        | `part, x, y, z, turn?`                 | `bool`     | Move a part by so many cells from where the file has it, and turn it to the left about its pivot by `turn` radians, until the next `move`. `false` if none has the name                                                                                                                                  |
| `show`        | `part, on?`                            | `bool`     | Show a part (the default), or hide it with `false`: it is not drawn, throws no shadow and stops nothing                                                                                                                                                                                                  |
| `get`         | `x, y, z, part?`                       | `number`   | The block at a point: its number in `blocks` of the file, from 1 on, or 0 for none                                                                                                                                                                                                                       |
| `set`         | `x, y, z, block, part?`                | `bool`     | Put a block in the cell at a point, or 0 for none. `false`, with nothing changed, if no part reaches there or there is no such block                                                                                                                                                                     |
| `tile`        | `x, y, z, side, part?`                 | `number`   | The tile on a side of the block at a point, or 0. It is one more than its sprite, as on a map                                                                                                                                                                                                            |
| `setTile`     | `x, y, z, side, tile, part?`           | `bool`     | Change that tile, or take it away with 0. `false` if there is no block there, or there are 16,384 kinds of block already                                                                                                                                                                                 |
| `flag`        | `x, y, z, side, f, part?`              | `bool`     | Whether that tile has flag `f`                                                                                                                                                                                                                                                                           |
| `hits`        | `x, y, z, w?, h?, d?, f?`              | `bool`     | Whether a box touches a block or a loose face with flag `f` (default 0) on one of its tiles. `x, y, z` is the middle of its foot, and `w, h, d` its width, height and depth, in cells (default 0: a point)                                                                                               |
| `walk`        | `x, y, z, w, h, dx, dy, dz, step?, f?` | `object`   | Move a box `w` wide and deep and `h` high by `dx, dy, dz`, and return where it comes to: `{x, y, z, ground, wall, roof}`. It stops at what has flag `f` (default 0), slides along walls, and while it stands goes up and down slopes, and steps of up to `step` cells (default 0.5)                      |
| `ray`         | `x, y, z, dx, dy, dz, far?, f?`        | `object`   | The first face that a line from a point meets, or `undefined`. `far` is how long the line is, in cells. With `f`, only tiles with that flag stop it                                                                                                                                                      |
| `pick`        | `sx, sy`                               | `object`   | The face that is drawn at a pixel of the screen, or `undefined`: for a click or a tap                                                                                                                                                                                                                    |
| `project`     | `x, y, z`                              | `object`   | `{x, y, scale}`: where a point is on the screen, and how many pixels a cell is there. `undefined` behind the camera                                                                                                                                                                                      |
| `objects`     | `name?`                                | `object[]` | The scene's objects, or those with a name: `{id, name, type, x, y, z, tile, w, h, light, tint, reach, lightY, props}`                                                                                                                                                                                    |
| `object`      | `name`                                 | `object`   | The first object with a name, or `undefined`                                                                                                                                                                                                                                                             |
| `objectsWith` | `prop, value?`                         | `object[]` | The objects of a type, or with a property named `prop`. With `value`, only those whose property is that                                                                                                                                                                                                  |
| `setObject`   | `which, fields`                        | `bool`     | Change some fields of an object, by its name or its `id`: its place, tile, light or `props`. Those left out stay as they are, and new `props` take the place of all the old ones. `false`, with nothing changed, if there is none or a number is out of range                                            |

`ray` and `pick` return `{x, y, z, dist, nx, ny, nz, cx, cy, cz, side, tile, part}`:

| Member            | Description                                                                                                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x, y, z`, `dist` | The point, and how far it is from the start of the line, or from the camera                                                                                                               |
| `nx, ny, nz`      | What the face is turned to, 1 long: `ny` is 1 on a floor                                                                                                                                  |
| `cx, cy, cz`      | The middle of its block. `scene.set(hit.cx, hit.cy, hit.cz, 0, hit.part)` takes it away, and with `cx + nx` and so on a block goes in front of a cube. For a loose face, the point itself |
| `side`            | `scene.RIGHT` (`+x`), `LEFT`, `TOP` (`+y`), `BOTTOM`, `FRONT` (`+z`) or `BACK`, as it is in the scene. -1 for a loose face                                                                |
| `tile`, `part`    | Its tile, and the name of its part                                                                                                                                                        |

- **Order.** Call `look` once a frame, then `draw` and `spr` in any order: what is nearer hides what is
  behind it. What `gfx` draws before `draw` is the sky, and what it draws after is in front of
  everything, such as a score.
- **Light.** The light of the scene shows once `gfx.shades` has set a table, as for
  [`gfx.tline`](#gfx--drawing-palette-sprites). Without one, everything has its own colors. Sprites drawn with `spr`
  have the light of the place they stand at.
- **What applies.** `gfx.clip`, `gfx.pal` and `gfx.palt`. Not `gfx.camera` or `gfx.fillp`.
- **Walls and floors.** Nothing stops a player by itself. Give the tiles of walls and floors flag 0, and
  move the player with `walk`. `y` is 0.5 on half a slope: the middle of the foot is on the ground. A
  player who starts inside something stays there, unless a step or slope up gets them out.
- **Walls nobody sees.** A loose face stops a player like a block does, also if its tile has no picture.
  Put some round a tree, or where the land ends, with a tile that is empty and has flag 0.
- **A light that moves.** `setObject` with another `x, y, z` carries a lamp about, such as a lantern.
  The light round it is worked out again in the next `draw`. At a `reach` of 3 that takes 0.4 to 0.7 ms
  on an M3 Pro, and at 5.5 about 2 ms. Objects with no light cost nothing to move.
- **Parts.** What a game can move, turn or hide has to be a part of its own in the file. `hits`, `ray`,
  `pick`, `get` and the shadows take it where it is now. Its light and its shadow go by the nearest whole
  cells and quarter turns. A part that stands in many places moves, and changes, in all of them.
- **What a change costs.** Only the light near it is worked out again, in the next `draw`: about a
  millisecond for a block in a scene with few lamps. A large part that moves, a hundred blocks at once,
  or many lamps that reach far can take as long as `load`. `move` itself costs next to nothing until the part is on other cells.
- **Half-size cubes.** `get`, `tile` and `setTile` take the one at the point, and `set` puts a whole
  block in place of all eight.
- **How long it lasts.** What `move`, `show`, `set`, `setTile` and `setObject` change stays so, also after `load`,
  until the cart is loaded again (`sys.restart`, `cart.reloadAssets`).
- If a number of `look` is `NaN` or infinite, the camera stays as it was. `move`, `set` and `setTile`
  change nothing then, and the others find nothing.

```js
// Look at the scene from behind the player, as they turn
export function _draw() {
    const backX = Math.sin(player.yaw);
    const backZ = Math.cos(player.yaw);

    gfx.cls(SKY);
    scene.look(player.x + backX * 5, player.y + 3, player.z + backZ * 5, player.yaw, -0.4);
    scene.draw();
    scene.shadow(player.x, player.y, player.z, 0.4);
    scene.spr(HERO, player.x, player.y, player.z, 1, 2);
    for (const bat of bats) scene.spr(BAT, bat.x, bat.y, bat.z);
    gfx.print(`${coins}`, 4, 4, WHITE);
}
```

```js
export function _update() {
    // Walk, and fall: each frame a little faster, until the ground stops it
    player.fall += 0.005;
    const to = scene.walk(player.x, player.y, player.z, 0.6, 1.8, dx, -player.fall, dz);
    if (to.ground) player.fall = 0;
    if (to.ground && key.btnp(key.SPACE)) player.fall = -0.12; // Jump
    player.x = to.x;
    player.y = to.y;
    player.z = to.z;

    // The gate goes up
    if (opening && gateUp < 3) gateUp += 0.05;
    scene.move("gate", 0, gateUp, 0);

    // Dig away the block that is clicked
    if (mouse.btnp(mouse.LEFT)) {
        const hit = scene.pick(mouse.x(), mouse.y());
        if (hit && hit.dist < 4) scene.set(hit.cx, hit.cy, hit.cz, 0, hit.part);
    }
}
```

---

## `key` — Keyboard

| Function | Parameters | Returns  | Description                                                       |
| -------- | ---------- | -------- | ----------------------------------------------------------------- |
| `btn`    | `keycode`  | `bool`   | Is the key currently held?                                        |
| `btnp`   | `keycode`  | `bool`   | Was the key just pressed this frame?                              |
| `btnr`   | `keycode`  | `bool`   | Just pressed **or** auto-repeating (350 ms delay, 40 ms interval) |
| `name`   | `keycode`  | `string` | Human-readable key name                                           |

### Constants

`key.UP` `key.DOWN` `key.LEFT` `key.RIGHT` `key.Z` `key.X` `key.C` `key.V`
`key.SPACE` `key.ENTER` `key.ESCAPE` `key.LSHIFT` `key.RSHIFT`
`key.A` `key.B` `key.D` `key.E` `key.F` `key.G` `key.H` `key.I` `key.J`
`key.K` `key.L` `key.M` `key.N` `key.O` `key.P` `key.Q` `key.R` `key.S`
`key.T` `key.U` `key.W` `key.Y`
`key.NUM0` … `key.NUM9`
`key.F1` … `key.F12`
`key.BACKSPACE` `key.DELETE` `key.TAB` `key.HOME` `key.END`
`key.PAGEUP` `key.PAGEDOWN` `key.LCTRL` `key.RCTRL` `key.LALT` `key.RALT`
`key.LGUI` `key.RGUI` `key.LBRACKET` `key.RBRACKET` `key.MINUS` `key.EQUALS`
`key.GRAVE` `key.SLASH` `key.BACKSLASH` `key.COMMA` `key.PERIOD` `key.SEMICOLON`
`key.APOSTROPHE`

```js
// Move a character with arrow keys
if (key.btn(key.LEFT)) player.x -= speed;
if (key.btn(key.RIGHT)) player.x += speed;

// Jump on first press only
if (key.btnp(key.Z)) player.vy = -4;

// Text-style repeat for menu navigation
if (key.btnr(key.DOWN)) menu.next();
```

---

## `mouse` — Mouse

| Function    | Parameters | Returns | Description                                                                |
| ----------- | ---------- | ------- | -------------------------------------------------------------------------- |
| `x`         |            | `int`   | Mouse X in framebuffer coordinates                                         |
| `y`         |            | `int`   | Mouse Y in framebuffer coordinates                                         |
| `dx`        |            | `int`   | X movement since last frame. While locked, the mouse's own, with fractions |
| `dy`        |            | `int`   | Y movement since last frame. While locked, the mouse's own, with fractions |
| `wheel`     |            | `int`   | Scroll wheel delta                                                         |
| `btn`       | `button?`  | `bool`  | Is button held? Default `mouse.LEFT`                                       |
| `btnp`      | `button?`  | `bool`  | Was button just pressed?                                                   |
| `show`      |            | —       | Show the system cursor                                                     |
| `hide`      |            | —       | Hide the system cursor                                                     |
| `locked`    |            | `bool`  | Whether the game has the mouse locked                                      |
| `setLocked` | `on: bool` | —       | Ask for the mouse lock, or let go of it (see below)                        |

### Constants

`mouse.LEFT` (0) &ensp; `mouse.MIDDLE` (1) &ensp; `mouse.RIGHT` (2)

```js
// Draw a crosshair at the mouse position
gfx.circ(mouse.x(), mouse.y(), 3, 7);

// Detect click and drag
if (mouse.btnp()) {
    drag.startX = mouse.x();
    drag.startY = mouse.y();
}
if (mouse.btn()) {
    gfx.line(drag.startX, drag.startY, mouse.x(), mouse.y(), 12);
}
```

### Locking the mouse

To look round with the mouse, a game locks it:

```js
if (mouse.btnp()) mouse.setLocked(true); // "click to look"
if (mouse.locked()) angle += mouse.dx() * 0.002;
```

`setLocked(true)` asks for the lock, and `locked()` says whether the game has it: from the next frame on
the desktop, on the web perhaps a moment later, or never.

While the mouse is locked:

- The pointer is hidden, and `mouse.x()` and `mouse.y()` stay where they were.
- `mouse.dx()` and `mouse.dy()` never stop at an edge. They count the mouse's own movement, with
  fractions, however large the window is.

Read them in `_update`, which has the movement of each frame once. `_fixedUpdate` can run twice in a
frame, or not at all, so a turn made there jumps or misses some.

**The lock ends** when the game calls `setLocked(false)`, stops or fails, when its window loses the
focus, and when the player presses Esc. The game sees that Esc, so it can open its menu. `locked()`
is then `false` until the game asks again. After Esc, or a lost focus, it gets the lock only once the player
has pressed a key or a button again, so no game can keep the pointer from the player. Ctrl, Shift, Alt
and Cmd alone don't count, and `sys.restart()` doesn't change it.

- **On the web** the browser gives the lock only after a press. A game that asks as it starts has
  it from the first click or key. The browser may keep Esc to itself: watch `locked()`
  to pause the game. A page that shows the game in an `<iframe>` with `sandbox` has to
  add `allow-pointer-lock` to it.
- **In the editor's GAME tab** Esc also gives the keyboard back to the editor, and the game does not see it.
- **Without a mouse**, as on a phone, `setLocked` does nothing and `locked()` stays `false`.

---

## `touch` — Touch Input

Up to 10 simultaneous fingers are tracked. The `index` parameter (0–9)
selects which finger slot to query.

| Function   | Parameters | Returns | Description                                      |
| ---------- | ---------- | ------- | ------------------------------------------------ |
| `count`    |            | `int`   | Number of fingers currently touching             |
| `active`   | `index?`   | `bool`  | Is finger slot active (touching)?                |
| `pressed`  | `index?`   | `bool`  | Did finger touch down this frame?                |
| `released` | `index?`   | `bool`  | Did finger lift this frame?                      |
| `x`        | `index?`   | `float` | Finger X in framebuffer coordinates              |
| `y`        | `index?`   | `float` | Finger Y in framebuffer coordinates              |
| `dx`       | `index?`   | `float` | X movement since last frame (framebuffer pixels) |
| `dy`       | `index?`   | `float` | Y movement since last frame (framebuffer pixels) |
| `pressure` | `index?`   | `float` | Finger pressure 0.0–1.0 (device dependent)       |

### Constants

`touch.MAX_FINGERS` (10)

```js
// Simple touch-drag movement
if (touch.active(0)) {
    player.x += touch.dx(0);
    player.y += touch.dy(0);
}
if (touch.pressed(0)) {
    sys.log("finger down at " + touch.x(0) + "," + touch.y(0));
}
```

---

## `pad` — Gamepads

Up to 4 gamepads are supported. The `index` parameter (default 0) selects
which pad to query.

| Function      | Parameters                   | Returns  | Description                                                                                                                                                                                          |
| ------------- | ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `btn`         | `button?, index?`            | `bool`   | Is button held?                                                                                                                                                                                      |
| `btnp`        | `button?, index?`            | `bool`   | Was button just pressed?                                                                                                                                                                             |
| `axis`        | `axis?, index?`              | `float`  | Axis value from −1.0 to 1.0                                                                                                                                                                          |
| `connected`   | `index?`                     | `bool`   | Is a gamepad connected at this index?                                                                                                                                                                |
| `count`       |                              | `int`    | Number of connected gamepads                                                                                                                                                                         |
| `name`        | `index?`                     | `string` | Controller name                                                                                                                                                                                      |
| `deadzone`    | `index?`                     | `float`  | How far a stick moves before it counts (0.15 at the start)                                                                                                                                           |
| `setDeadzone` | `value, index?`              | —        | Set the deadzone, 0 to 1                                                                                                                                                                             |
| `rumble`      | `lo?, hi?, seconds?, index?` | —        | Shake the gamepad. `lo` and `hi` are how strong its slow and its fast motor turn, 0 to 1 (default 1), for `seconds` (default 0.2). With more than 60 it only warns, as those are likely milliseconds |

### Button constants

`pad.UP` `pad.DOWN` `pad.LEFT` `pad.RIGHT` `pad.A` `pad.B` `pad.X` `pad.Y`
`pad.L1` `pad.R1` `pad.L2` `pad.R2` `pad.START` `pad.SELECT`

### Axis constants

`pad.LX` `pad.LY` `pad.RX` `pad.RY` `pad.TL` `pad.TR`

`pad.TL` and `pad.TR` are the left and right analog triggers.

```js
// Move with the left stick, jump with A
const lx = pad.axis(pad.LX);
const ly = pad.axis(pad.LY);
player.x += lx * speed;
player.y += ly * speed;

if (pad.btnp(pad.A)) player.vy = -4;

// Rumble on hit
pad.rumble(0.5, 1, 0.15);
```

---

## `input` — Virtual Actions

Map abstract action names to physical bindings. Bindings can come from
`cart.json`, where they are strings such as `"KEY_Z"` and `"PAD_A"`, or be set at
runtime with `input.map()`, which takes objects. There can be 32 actions, each with a
name of up to 31 characters.

| Function | Parameters         | Returns  | Description                                                                                                                                                                                                                              |
| -------- | ------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `btn`    | `action`           | `bool`   | Is the named action held?                                                                                                                                                                                                                |
| `btnp`   | `action`           | `bool`   | Was the named action just pressed?                                                                                                                                                                                                       |
| `axis`   | `action`           | `float`  | Analog axis value for the named action                                                                                                                                                                                                   |
| `map`    | `action, bindings` | —        | Map an action to an array of binding objects `{type, code, threshold?}`. `threshold` is how far an axis moves before the action is pressed, 0 to 1 (default 0.5). Anything that is not an object is skipped. Up to 8 bindings per action |
| `get`    | `action`           | `array`  | The bindings of an action, as `input.map` takes them, wherever they were set. Empty for an action that has none                                                                                                                          |
| `name`   | `binding?`         | `string` | The name of a binding, to show to the player (see [Showing and keeping the controls](#showing-and-keeping-the-controls))                                                                                                                 |
| `clear`  | `action?`          | —        | Clear one action or all if no argument                                                                                                                                                                                                   |

```js
// Set up bindings and check them
input.map("jump", [
    { type: input.KEY, code: key.Z },
    { type: input.PAD_BTN, code: pad.A },
]);
if (input.btnp("jump")) {
    player.vy = -4;
}
```

### Binding type constants

`input.KEY` `input.PAD_BTN` `input.PAD_AXIS` `input.MOUSE_BTN` `input.TOUCH`

### Showing and keeping the controls

`input.name` gives the name of a binding: a key's own, as `key.name` does, and for the
others the device they are on too, so that `A` on a gamepad is not taken for the key.

| Binding                          | Name                 |
| -------------------------------- | -------------------- |
| `key.Z`, `key.SPACE`             | `Z`, `SPACE`         |
| `pad.A`, `pad.START`             | `PAD A`, `PAD START` |
| `pad.LX` or `pad.LY`             | `LEFT STICK`         |
| `pad.RX` or `pad.RY`             | `RIGHT STICK`        |
| `pad.TL`, `pad.TR`, the triggers | `PAD L2`, `PAD R2`   |
| `mouse.LEFT` and the others      | `MOUSE LEFT`         |
| A finger                         | `TOUCH`              |
| None, or one there is not        | `NONE`               |

With `input.get` a prompt shows what the action is set to, also after it is changed:

```js
// "Press Z to start", or "Press PAD A to start" with a gamepad
const all = input.get("start");
const best =
    all.find(
        ({ type }) => pad.connected() === (type === input.PAD_BTN || type === input.PAD_AXIS),
    ) ?? all[0];
if (best) gfx.print(`Press ${input.name(best)} to start`, 4, 4, 7);
```

A phone has no keys to press. A game that is played there too can ask for a tap instead, for
an action that has a binding of the type `input.TOUCH`.

A player's own controls can be kept for the next time as they are:

```js
function setJump(bindings) {
    input.map("jump", bindings);
    cart.save("jump", JSON.stringify(input.get("jump")));
}

export function _init() {
    const kept = cart.load("jump");
    if (kept) input.map("jump", JSON.parse(kept));
}
```

---

## `evt` — Event Bus

| Function | Parameters       | Returns | Description                                           |
| -------- | ---------------- | ------- | ----------------------------------------------------- |
| `on`     | `name, callback` | `int`   | Subscribe to an event. Returns a handle               |
| `once`   | `name, callback` | `int`   | Subscribe for one firing, then auto-remove            |
| `off`    | `handle`         | —       | Unsubscribe by handle                                 |
| `emit`   | `name, payload?` | —       | Queue an event for dispatch at the next frame's start |

Events are queued by `emit()` and dispatched during the engine's flush at the
start of the next frame, before input is read.

> **Capacity:** Up to 128 handler registrations and 256 queued events.
> Excess handlers return −1 from `on()`/`once()`; excess events are silently
> dropped. Event names must be shorter than 48 bytes; `on`, `once` and `emit`
> throw a `RangeError` for a longer one.

```js
// Simple event-driven scoring
evt.on("coin_collected", (e) => {
    score += e.value;
});

evt.emit("coin_collected", { value: 10 });
```

---

## `sfx` — Sound Effects

Plays the synth sound effects a cart loads from `audio.sfx` in `cart.json`
(see [Cart Format](cart-format.md#sound-and-music)), or defines with
`synth.set`. There are four channels, shared with `mus` and `synth`.

| Function    | Parameters         | Returns | Description                                                                                                                                                                                                                                                             |
| ----------- | ------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play`      | `sound?, channel?` | `int`   | Play a sound effect, by its number (0–255) or its name, and return the channel used, or −1. `channel` −1 (default) picks a channel the music is not using, a silent one if it can. On a channel the music is using, the next pattern or `mus.stop()` cuts the sound off |
| `stop`      | `channel?`         | —       | Stop a channel. −1 (default) stops every channel the music is not using                                                                                                                                                                                                 |
| `playing`   | `channel?`         | `bool`  | Is the channel playing? −1 (default) checks the channels the music is not using                                                                                                                                                                                         |
| `volume`    |                    | `float` | How loud the sounds are, 0 to 1 (see [Volume](#volume))                                                                                                                                                                                                                 |
| `setVolume` | `vol`              | —       | Set how loud the sounds are, 0 to 1                                                                                                                                                                                                                                     |

```js
// Play the sound named "jump" on any free channel
sfx.play("jump");

// Or by its number
sfx.play(0);

// Keep an engine hum on channel 3 (a sound effect with a loop plays until stopped)
sfx.play(2, 3);
sfx.stop(3);
```

The names are those given on the editor's SFX and Music tabs. A name is matched
as it is written, capitals and spaces included, and when two sounds have the
same one, the one with the lowest number plays. Text is always a name:
`sfx.play("3")` plays the sound called `3`, not sound 3. A name that no sound has plays
nothing: `sfx.play` returns −1, `mus.play` returns `false`, and a warning is
logged. A name stays with its number when `synth.set` or `mus.set` changes what
is there.

A sound effect plays from its first note. One with a loop plays the notes
before the loop once, then goes round the loop until it is stopped or its
music pattern ends. The notes after the loop are never heard.

---

## `mus` — Music

Plays the music patterns a cart loads from `audio.music` in `cart.json`.
Each pattern plays up to four sound effects at once, one per channel, and
moves on to the next pattern when its slowest sound effect ends. A pattern
flagged loop-back jumps back to the nearest earlier loop-start pattern (or
pattern 0), and one flagged stop ends the music.

The audio keeps the music's time, not the frame rate. The next pattern
starts on the sample the last one ends, on all four channels at once, so
the music keeps its tempo whatever the frame rate. `mus.current()` reports
the new pattern from the frame after it starts. A `mus.set` on the pattern
that plays next is heard when it starts.

| Function    | Parameters        | Returns  | Description                                                                                                                                       |
| ----------- | ----------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play`      | `pattern?`        | `bool`   | Play from a pattern, by its number (0–255) or its name, stopping any music already playing. `false` if that pattern is empty or there is no audio |
| `stop`      |                   | —        | Stop the music and the channels it was using                                                                                                      |
| `playing`   |                   | `bool`   | Is music playing?                                                                                                                                 |
| `current`   |                   | `int`    | The pattern playing, or −1                                                                                                                        |
| `set`       | `n, pattern`      | `bool`   | Set pattern `n` (0–255) from `{ sfx, flags }`. `false`, changing nothing, for a bad index or pattern                                              |
| `get`       | `n`               | `object` | Pattern `n` as `{ sfx, flags }`, or `undefined` for a bad index                                                                                   |
| `mute`      | `channel, muted?` | —        | Silence one of the four channels of the music (`muted` defaults to `true`), or restore it with `false`                                            |
| `volume`    |                   | `float`  | How loud the music is, 0 to 1 (see [Volume](#volume))                                                                                             |
| `setVolume` | `vol`             | —        | Set how loud the music is, 0 to 1                                                                                                                 |

A pattern is `{ sfx, flags }`:

- `sfx`: up to four SFX numbers (0–255), one per channel, or −1 for a silent
  channel. Channels left out are silent.
- `flags`: what happens after the pattern. 0 (the default) goes on to the next
  pattern, 1 does too and marks a loop start, 2 jumps back to the nearest loop
  start above (or pattern 0), and 3 stops the music.

`mus.set` changes the cart's copy only, not `music.json`. A pattern that is
playing is heard with the change the next time it starts. A muted channel
plays on silently, so it is back in time when restored. Muting lasts until it
is changed, across patterns and calls to `mus.play`, and does not silence
sound effects on a channel the music is not using.

```js
// The title theme, from the pattern with that name, then the level music from pattern 8
mus.play("title");
mus.play(8);

mus.stop();

// Build a two-pattern loop: SFX 3 and 4 together, then SFX 5, then back again
mus.set(10, { sfx: [3, 4], flags: 1 });
mus.set(11, { sfx: [5, -1], flags: 2 });
mus.play(10);

// Drop the drums (channel 1) during a quiet part, then bring them back
mus.mute(1);
mus.mute(1, false);
```

### Volume

There are three volumes, each from 0 to 1 and 1 at the start:

- `sys.setVolume` is for everything.
- `sfx.setVolume` is for the sounds: everything but the music, also what
  `synth.play` and `synth.playNote` play.
- `mus.setVolume` is for the music.

`sys.volume()`, `sfx.volume()` and `mus.volume()` give what they are.

A sound is as loud as `sys.volume` times `sfx.volume`, and the music as loud as
`sys.volume` times `mus.volume`. A change is heard at once, also in what is playing.
With a volume of 0 the music plays on silently, so it is back in time when it is
turned up.

Each lasts until it is changed. To have a player's choice the next time, keep it:

```js
export function _init() {
    sfx.setVolume(Number(cart.load("sound") ?? 1));
    mus.setVolume(Number(cart.load("music") ?? 1));
}

function setMusic(vol) {
    mus.setVolume(vol);
    cart.save("music", String(vol));
}
```

---

## `math` — Maths Utilities

### Random number generation (xorshift64)

| Function   | Parameters | Returns | Description                           |
| ---------- | ---------- | ------- | ------------------------------------- |
| `rnd`      | `max?`     | `float` | Random float in [0, max). Default 1.0 |
| `rndInt`   | `max?`     | `int`   | Random int in [0, max)                |
| `rndRange` | `lo?, hi?` | `float` | Random float in [lo, hi)              |
| `seed`     | `s?`       | —       | Seed the PRNG (default 1)             |

### Basic maths

| Function | Parameters  | Returns | Description            |
| -------- | ----------- | ------- | ---------------------- |
| `flr`    | `x`         | `float` | Floor                  |
| `ceil`   | `x`         | `float` | Ceiling                |
| `round`  | `x`         | `float` | Round to nearest       |
| `trunc`  | `x`         | `float` | Truncate toward zero   |
| `abs`    | `x`         | `float` | Absolute value         |
| `sign`   | `x`         | `float` | −1, 0, or 1            |
| `sqrt`   | `x`         | `float` | Square root            |
| `pow`    | `base, exp` | `float` | Exponentiation         |
| `min`    | `a, b`      | `float` | Minimum                |
| `max`    | `a, b`      | `float` | Maximum                |
| `mid`    | `a, b, c`   | `float` | Median of three values |

### Trigonometry

Angles are in **radians** everywhere in dithr, as in JavaScript's own `Math`: `math.TAU` is a
whole turn, and `math.sin` gives what `Math.sin` does. With y growing down the screen, a
growing angle goes round clockwise: 0 points right, and a quarter turn, `math.TAU / 4`,
points down.

| Function | Parameters | Returns | Description                        |
| -------- | ---------- | ------- | ---------------------------------- |
| `sin`    | `angle`    | `float` | Sine                               |
| `cos`    | `angle`    | `float` | Cosine                             |
| `tan`    | `angle`    | `float` | Tangent                            |
| `asin`   | `x`        | `float` | Arc sine                           |
| `acos`   | `x`        | `float` | Arc cosine                         |
| `atan`   | `x`        | `float` | Arc tangent                        |
| `atan2`  | `dy, dx`   | `float` | The direction of `dx, dy`, −π to π |

### Interpolation

| Function     | Parameters      | Returns | Description                    |
| ------------ | --------------- | ------- | ------------------------------ |
| `lerp`       | `a, b, t`       | `float` | Linear interpolation           |
| `unlerp`     | `a, b, v`       | `float` | Inverse lerp: (v−a) / (b−a)    |
| `remap`      | `v, a, b, c, d` | `float` | Remap from [a,b] to [c,d]      |
| `clamp`      | `val, lo, hi`   | `float` | Clamp to [lo, hi]              |
| `smoothstep` | `a, b, t`       | `float` | Hermite smoothstep             |
| `pingpong`   | `t, len`        | `float` | Triangle wave bouncing 0–len–0 |

### Distance and angle

| Function | Parameters       | Returns | Description                                               |
| -------- | ---------------- | ------- | --------------------------------------------------------- |
| `dist`   | `x1, y1, x2, y2` | `float` | Euclidean distance                                        |
| `angle`  | `x1, y1, x2, y2` | `float` | The direction from the first point to the second, −π to π |

### Constants

`math.PI` (3.14159…) &ensp; `math.TAU` (6.28318…) &ensp; `math.HUGE`
(1e308)

### Noise

| Function  | Parameters | Returns | Description                                |
| --------- | ---------- | ------- | ------------------------------------------ |
| `noise2d` | `x, y`     | `float` | Perlin gradient noise in 2D, deterministic |
| `noise3d` | `x, y, z`  | `float` | Perlin gradient noise in 3D, deterministic |

```js
// Random spawn position
const rx = math.rndInt(sys.width());
const ry = math.rndInt(sys.height());

// Smooth camera follow
camX = math.lerp(camX, player.x, 0.1);

// Circular motion, half a turn a second
const angle = (sys.time() * math.TAU) / 2;
const ox = math.cos(angle) * 40;
const oy = math.sin(angle) * 40; // positive = downward

// Move toward the player
const way = math.angle(x, y, player.x, player.y);
x += math.cos(way) * speed;
y += math.sin(way) * speed;

// Clamp health
hp = math.clamp(hp - dmg, 0, maxHp);
```

---

## `cart` — Persistence and Metadata

### Key-value persistence

| Function | Parameters   | Returns                 | Description                  |
| -------- | ------------ | ----------------------- | ---------------------------- |
| `save`   | `key, value` | `bool`                  | Save a string key-value pair |
| `load`   | `key`        | `string` or `undefined` | Load a value by key          |
| `has`    | `key`        | `bool`                  | Check whether a key exists   |
| `delete` | `key`        | —                       | Delete a key                 |

Saves are kept by where the cart is, not by its title: see
[Persistence](cart-format.md#persistence).

A value holds up to 4095 bytes, and a cart up to 64 keys of up to 63 bytes
(a longer key is cut short). `save` returns `true` when the value is kept, and
`false` for a value that is longer, holds a NUL character, or is a 65th key:
nothing is cut short, the
value before it stays, and the first refusal of a run says so in the log and in
the editor's console. Save a game's state as JSON in one key if it fits, or
split it across several keys.

The save file is written at the end of a frame in which a value changed,
once however many changed. Writing a value that is already stored (a high
score set every frame) costs no file write.

### Numeric data slots

| Function | Parameters    | Returns | Description                                                  |
| -------- | ------------- | ------- | ------------------------------------------------------------ |
| `dset`   | `slot, value` | —       | Store a number at a slot index; saved to disk once per frame |
| `dget`   | `slot`        | `float` | Read the number from a slot                                  |

```js
// Save and restore a high score
let hi = cart.dget(0) || 0;
if (score > hi) {
    hi = score;
    cart.dset(0, hi);
}
```

### Metadata

| Function  | Parameters | Returns  | Description                 |
| --------- | ---------- | -------- | --------------------------- |
| `title`   |            | `string` | Cart title from `cart.json` |
| `author`  |            | `string` | Cart author                 |
| `version` |            | `string` | Cart version                |

### Asset management

| Function       | Parameters | Returns | Description                                                                                |
| -------------- | ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `reloadAssets` |            | `bool`  | Reload cart assets from disk. Returns `true` on success. Fires `sys:assets_reloaded` event |

---

## `sys` — System

### Timing

| Function       | Parameters | Returns | Description                    |
| -------------- | ---------- | ------- | ------------------------------ |
| `time`         |            | `float` | Seconds since start            |
| `delta`        |            | `float` | Last frame delta in seconds    |
| `frame`        |            | `float` | Total frame count              |
| `fps`          |            | `float` | Current FPS (1 / delta)        |
| `targetFps`    |            | `int`   | Configured target FPS          |
| `setTargetFps` | `fps`      | —       | Set target FPS (clamped 1–240) |
| `fixedDelta`   |            | `float` | Fixed-update step size (1/ups) |
| `targetUps`    |            | `int`   | Configured updates per second  |
| `setTargetUps` | `ups`      | —       | Set UPS (clamped 15–240)       |

`delta` is rounded to whole frames at the target rate when the measured time
is within 2 ms of them, so a steady 60 fps gives exactly 1/60 s every frame.
The rounding is carried to the next frame, so `time` keeps to the clock. A
slower frame, or one far from a whole number of frames, is given as measured.

### Audio

| Function    | Parameters | Returns | Description                                            |
| ----------- | ---------- | ------- | ------------------------------------------------------ |
| `volume`    |            | `float` | How loud everything is, 0 to 1 (see [Volume](#volume)) |
| `setVolume` | `vol`      | —       | Set how loud everything is, 0 to 1                     |

### Display

| Function        | Parameters      | Returns           | Description                                                  |
| --------------- | --------------- | ----------------- | ------------------------------------------------------------ |
| `width`         |                 | `int`             | Framebuffer width; changes with the window in expand mode    |
| `height`        |                 | `int`             | Framebuffer height; changes with the window in expand mode   |
| `windowSize`    |                 | `{width, height}` | The size of the window                                       |
| `setWindowSize` | `width, height` | `bool`            | Resize the native window; `false` on the web or when invalid |

`sys.config()` reports the cart's configured `display.windowWidth` and
`display.windowHeight`; `sys.windowSize()` reports the window's current size,
which changes when the player resizes it.

### Identity

| Function   | Parameters | Returns    | Description                                                                                                                            |
| ---------- | ---------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `version`  |            | `string`   | Engine version                                                                                                                         |
| `platform` |            | `string`   | `"web"`, `"windows"`, `"macos"`, `"linux"`, or `"unknown"`                                                                             |
| `locales`  |            | `string[]` | The languages the system or browser is set to, the preferred one first, as in `["fr-CA", "en-US"]`. Empty when the system does not say |

[Games in More Than One Language](localization.md) shows how to choose one with `locales`.

### Logging

| Function | Parameters | Returns | Description         |
| -------- | ---------- | ------- | ------------------- |
| `log`    | `msg`      | —       | Log an info message |
| `warn`   | `msg`      | —       | Log a warning       |
| `error`  | `msg`      | —       | Log an error        |

### Lifecycle

| Function        | Parameters | Returns | Description                                                                      |
| --------------- | ---------- | ------- | -------------------------------------------------------------------------------- |
| `quit`          |            | —       | Exit the engine                                                                  |
| `restart`       |            | —       | Restart the cart                                                                 |
| `fullscreen`    |            | `bool`  | Whether the game has the whole screen                                            |
| `setFullscreen` | `enabled`  | —       | Give the game the whole screen, or put it back in its window. Nothing on the web |
| `vsync`         |            | `bool`  | Whether vsync is on                                                              |
| `setVsync`      | `enabled`  | —       | Set vsync                                                                        |

With vsync on (the default, from `display.vsync` in cart.json) the window
shows each frame on the display's refresh, so frames arrive evenly and
without tearing. The game still runs at `timing.fps`, up to the display's
refresh rate: a 30 fps cart on a
60 Hz display shows each frame for two refreshes. When the refresh rate is
not a whole multiple of the target, as with 60 fps on 144 Hz, frames last
two or three refreshes and `sys.delta()` follows them. `sys.vsync()` returns
false when the window does not wait after all: vsync is off, the window is
hidden, or the driver does not wait, in which case a timer paces frames and
the engine tries again a few seconds later. On macOS a window that is not
fullscreen is synced by the system either way. On the web vsync is always on
and `setVsync` does nothing.

Web exports expose a separate browser-shell helper:

```js
DithrWeb.isFullscreen();
DithrWeb.isInstalled(); // whether it was opened from a home screen, or as a program
DithrWeb.enterFullscreen();
DithrWeb.exitFullscreen();
DithrWeb.toggleFullscreen();
DithrWeb.carts(); // the carts the page lists: [{ url, title, cover?, page? }]
DithrWeb.openCart(DithrWeb.carts()[0], { waitForStart: true }); // fetch, then start on a click
```

A page plays only the carts it lists, which the exporter writes into it, and
one cart at a time:

- **One cart** (`dithrkit export --web`): the page fetches it on load and starts
  it. Most browsers keep the sound off until the player taps, clicks or presses a
  key, and until then a crossed-out speaker (`#dithr-sound-off`) is in the
  game's corner. The game runs meanwhile, and that first tap is the game's too, unless it skips the boot screen. On a site of several
  carts, a `back` address beside `carts` in the page's config shows the elements
  with `data-dithr-back`, which go there.
- **Several carts** (the selector): the page shows each cart's title, with its
  `cover` (the address of a picture) above it if it has one, in `#dithr-selector` (made if the page has none), and emits `dithr:selector`.
  Choosing one emits `dithr:chosen` and starts it; that click counts as the
  start. Elements with `data-dithr-back` are shown and go back to the
  selector by reloading the page, so nothing of one cart is left for the next.
  A cart with a `page`, the address of a page of its own, is a link to it
  instead. A list of only such carts needs no player.

`openCart` refuses a cart the page doesn't list, and a second cart. With
`waitForStart` it starts the cart on the first click or key press, and emits
`dithr:waiting` when it is ready for that. The page opens its one cart itself
when it has loaded, so call it before that: from a script right after
`{{{ DITHR_SCRIPTS }}}` in a shell of your own. It emits
`dithr:progress` (`{ loaded, total }`) while the cart downloads and
`dithr:error` (`{ message }`) if it can't be loaded or the player can't start, and the player emits
`dithr:ready` when the cart has started.

Elements with `data-dithr-install` are shown where the game can be
[installed](cli.md#installing-a-web-export), and do that when clicked.

Elements with `data-dithr-fullscreen` are wired automatically. The helper uses
`#dithr-container` as the fullscreen target, falling back to `#canvas`, and
emits `dithr:fullscreenchange` and `dithr:fullscreenerror` events.
The default shell marks its canvas with `data-dithr-fit` to enable automatic
scaling on resize and fullscreen. It follows the cart's `display.scaleMode`,
caps the canvas at `display.windowWidth` × `display.windowHeight` on a
top-level page, and fills the frame when embedded in an iframe (see
[Scaling and window size](cart-format.md#scaling-and-window-size)). Custom
shells omit that marker when they want complete control over canvas CSS.
Its canvas also has `data-dithr-boot`, for the
[boot screen](cart-format.md#boot-screen): it is over the whole page, in `#dithr-boot`, from when
a cart is opened until less than a second after the cart runs. The cart then waits for it, also
after `dithr:ready`. A page can show something of its own in that way: set `window.__dithrHold` to
`true` before the cart opens, and call `Module._dtr_web_go()` after `dithr:ready` to let the cart
go on. `__dithrHold` is `false` at `dithr:ready` if the cart stopped on an error and so did not wait.
On browsers or embedded webviews that block element fullscreen, `DithrWeb`
falls back to an immersive fixed-layout mode sized to the visual viewport.

### Text Input

| Function       | Parameters | Returns  | Description                                                                                                                                                                                                 |
| -------------- | ---------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `textInput`    | `enabled?` | —        | Enable/disable OS text input (triggers `text:input` events)                                                                                                                                                 |
| `clipboardGet` |            | `string` | The system clipboard in the frame the player presses V with Ctrl or Cmd held (the key in the V position of a US keyboard); otherwise the text this cart last set. On the web, always the text this cart set |
| `clipboardSet` | `text`     | —        | Write to the system clipboard. In a browser it works only from a press, on a page served by HTTPS or from `localhost`. A frame from another site needs `allow="clipboard-write"`                            |

### File I/O (sandboxed to cart directory)

| Function     | Parameters      | Returns    | Description                                                                                                                  |
| ------------ | --------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `readFile`   | `path`          | `string`   | Read a text file. Returns `undefined` if not found                                                                           |
| `writeFile`  | `path, content` | `bool`     | Write a text file. Returns `true` on success                                                                                 |
| `deleteFile` | `path`          | `bool`     | Delete a cart-local file. Returns `true` on success                                                                          |
| `listFiles`  | `dir?`          | `string[]` | Everything in a folder: its files, its folders and what is in those, as `"src"` and `"src/main.ts"`. Defaults to the top one |
| `listDirs`   | `dir?`          | `string[]` | The names of the folders in a folder, and nothing below them                                                                 |

All paths are relative to the cart directory, with `/` or `\` between
folders. Absolute paths, `:` (drive letters), control characters and `..`
anywhere in the path are rejected with a `RangeError`. `readFile` returns
`undefined` for a file over 32 MiB.

A path that goes through a symbolic link is refused for every file function,
by every program: `readFile` and the listings return nothing, and the others
throw a `RangeError`. A game (not the editor) may not write, delete or export
(`gfx.exportPNG`, `synth.exportWav`) to a path with a segment starting with `.`,
anything under `node_modules/` or `src/`, anything in the folder of the `code`
file named in `cart.json` (`dist/` by default), the top-level `cart.json`, or,
in any folder, a file a development tool takes its settings or code from:
`package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`,
`pnpm-lock.yaml`, `bun.lock`, `bun.lockb`, `package.yaml`, `package.json5`,
`tsconfig.json`, `jsconfig.json`, `binding.gyp`, `bunfig.toml`,
`pnpm-workspace.yaml`, and `eslint.config.*` and `prettier.config.*` ending in
`js`, `mjs`, `cjs`, `ts`, `mts` or `cts`.
A game may also not use a name with a character beyond ASCII or a `~`, or a
Windows device name (`CON`, `NUL`, `COM1`, ...). It gets a `RangeError` from
`writeFile` and `deleteFile`, and `false` from the exports. `listFiles` and
`listDirs` skip links.
`writeFile` replaces a file whole: it writes a new temporary file in the same
folder, then renames it over the target. The file keeps its permissions; a link,
ACLs and extended attributes on the target are replaced.

A cart run from a cart file (`.dithr`) is read-only: `writeFile` and
`deleteFile` return `false`, and `listFiles` and `listDirs` list the cart file's
entries.

### Configuration

| Function | Parameters | Returns                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ---------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `config` | `path?`    | `any`                   | Read cart config. Dot-separated path (e.g. `"display.width"`). Only eight paths are known, as `cart.json` names them: `display.width`, `display.height`, `display.windowWidth`, `display.windowHeight`, `timing.fps`, `sprites.tileW`, `sprites.tileH` and `audio.enabled`. Any other path returns `undefined`. No argument returns an object with those values                                                                                                                                                                                                                                                                |
| `limit`  | `key`      | `int`                   | Compile-time limit. Keys: `"fbWidth"`, `"fbHeight"`, `"paletteSize"`, `"maxSprites"`, `"maxMaps"`, `"maxMapSize"`, `"maxMapLayers"`, `"maxMapObjects"`, `"maxScenes"`, `"maxFonts"`, `"maxFontSize"`, `"maxFontLetters"` (past ASCII), `"maxChannels"`, `"maxDrawCmds"`, `"maxTweens"`, `"maxParticles"`, `"maxSaveKeys"`, `"maxSaveValue"`, `"jsHeapMB"`, `"jsStackKB"`. `undefined` for any other key, which the types refuse                                                                                                                                                                                                |
| `usage`  | `key`      | `object` or `undefined` | How much of a limit the game uses while it runs: `{now, most, limit}`. `now` is what it uses at the end of the last frame (the draw list: the last list), `most` the most since the game started or its code was last reloaded, and `limit` the most there can be. `most` past `limit` means something was refused or dropped: it counts what was asked for. Keys: `"maxDrawCmds"`, `"maxTweens"`, `"maxParticles"`, `"maxSaveKeys"`, `"maxSaveValue"` (bytes) and `"jsHeapMB"` (MiB, of `runtime.memoryLimitMB`; measured on the call, which walks all the game holds, so not for every frame). `undefined` for any other key |

### Profiling

| Function    | Parameters | Returns                | Description                                                                                                                                                                                   |
| ----------- | ---------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perf`      |            | `object`               | Returns `{cpu, fixedUpdateMs, updateMs, drawMs, fps, frame, markers}`. `fixedUpdateMs` is the time spent in `_fixedUpdate` last frame. `markers` is a label→ms map of user perf markers       |
| `perfBegin` | `label`    | —                      | Start timing a named section (up to 16 markers per frame)                                                                                                                                     |
| `perfEnd`   | `label`    | `float` or `undefined` | Stop timing, returns elapsed ms. Appears in `perf().markers`                                                                                                                                  |
| `drawFps`   |            | —                      | Draw a color-coded FPS counter with graph in the top-right corner, on top of the frame in the editor's colors whatever the cart's palette and camera. Green ≥ 90 %, orange ≥ 50 %, red < 50 % |

```js
// Show FPS and frame budget
const p = sys.perf();
sys.log("FPS: " + math.flr(p.fps) + "  CPU: " + math.flr(p.cpu * 100) + "%");

// Measure a custom section
sys.perfBegin("physics");
updatePhysics();
sys.perfEnd("physics");

sys.perfBegin("ai");
updateEnemies();
const aiMs = sys.perfEnd("ai");

// Read all markers
const m = sys.perf().markers;
sys.log("physics=" + m.physics + " ai=" + m.ai);

// Toggle fullscreen
if (key.btnp(key.F)) sys.setFullscreen(!sys.fullscreen());

// Save and load files
sys.writeFile("save.json", JSON.stringify(state));
const data = sys.readFile("save.json");
```

---

## `particles` — Particle System

Fixed-pool particles with velocity, acceleration, drag, color interpolation,
and pixel/rectangle/circle rendering.

| Function | Parameters | Returns | Description                                                                         |
| -------- | ---------- | ------- | ----------------------------------------------------------------------------------- |
| `emit`   | `config`   | `int`   | Spawn particles and return the number emitted: at most as many as the pool has free |
| `update` | `dt?`      | —       | Advance particles; defaults to `sys.delta()`                                        |
| `draw`   |            | —       | Render all active particles                                                         |
| `clear`  |            | —       | Remove all active particles                                                         |
| `count`  |            | `int`   | Return the active particle count                                                    |

Constants for the `kind` field: `particles.PIXEL` (0), `particles.RECT` (1)
and `particles.CIRCLE` (2).

Fields of the `emit` config. All are optional:

| Field                  | Default           | Description                                                          |
| ---------------------- | ----------------- | -------------------------------------------------------------------- |
| `x`, `y`               | 0                 | Where the particles start                                            |
| `vx`, `vy`             | 0                 | Initial velocity in pixels per second                                |
| `ax`, `ay`             | 0                 | Constant acceleration                                                |
| `drag`                 | 0                 | How fast it slows down: 1 loses about two thirds of its speed in 1 s |
| `life`                 | 1                 | Lifetime in seconds                                                  |
| `color`                | the current color | Palette index at birth                                               |
| `color1`               | `color`           | Palette index at death; the color is interpolated between the two    |
| `size`                 | 1                 | Size in pixels                                                       |
| `kind`                 | `particles.PIXEL` | `particles.PIXEL`, `particles.RECT` or `particles.CIRCLE`            |
| `count`                | 1                 | Burst size. Above 1, `spread`, `speedMin` and `speedMax` apply       |
| `spread`               | 0                 | Cone half-angle in radians around the direction of `vx, vy`          |
| `speedMin`, `speedMax` | 0                 | Random speed range for a burst; used when `speedMax > speedMin`      |

```js
particles.emit({
    x: player.x,
    y: player.y,
    vx: 0,
    vy: -30,
    count: 8,
    spread: 1.0,
    life: 0.5,
    color: 10,
    color1: 7,
});
particles.update();
particles.draw();
```

---

## `col` — Collision Helpers

All functions return a boolean: `true` if the shapes overlap, `false`
otherwise. Two shapes that only touch, as two tiles side by side do, don't
overlap. Fractions of a pixel count.

A point on the left or the top edge of a rectangle is in it, and one on the right or
the bottom edge is not, so a point is in one tile of a row, never in two. A shape
with no size overlaps nothing, but a circle with a radius of 0 is a point: it can be in
another shape, though not in another point.

| Function    | Parameters                       | Returns | Description                                  |
| ----------- | -------------------------------- | ------- | -------------------------------------------- |
| `rect`      | `x1, y1, w1, h1, x2, y2, w2, h2` | `bool`  | AABB rectangle vs rectangle                  |
| `circ`      | `x1, y1, r1, x2, y2, r2`         | `bool`  | Circle vs circle                             |
| `pointRect` | `px, py, rx, ry, rw, rh`         | `bool`  | Point inside rectangle                       |
| `pointCirc` | `px, py, cx, cy, r`              | `bool`  | Point inside circle                          |
| `circRect`  | `cx, cy, cr, rx, ry, rw, rh`     | `bool`  | Circle vs rectangle (nearest-point clamping) |

```js
// Check player vs coin overlap
if (col.rect(player.x, player.y, 8, 8, coin.x, coin.y, 8, 8)) {
    evt.emit("coin_collected", { value: 10 });
}
```

---

## `ui` — UI Layout Helpers

Rectangle-based layout utilities for building menus, HUDs, and dialog
boxes. Rects are `{x, y, w, h}` objects.

For ready-made buttons, sliders, lists and pop-ups, built on these functions, use the
SDK's `uikit`: see [Menus and Controls](uikit.md).

| Function    | Parameters                     | Returns                   | Description                                             |
| ----------- | ------------------------------ | ------------------------- | ------------------------------------------------------- |
| `rect`      | `x, y, w, h`                   | `{x, y, w, h}`            | Create a rect from position and size                    |
| `inset`     | `rect, n`                      | `{x, y, w, h}`            | Shrink a rect on all four sides by `n` pixels           |
| `anchor`    | `ax, ay, w, h`                 | `{x, y, w, h}`            | Position a rect using normalized 0–1 screen anchors     |
| `hsplit`    | `rect, t?, gap?`               | `[left, right]`           | Split a rect horizontally at fraction `t` (default 0.5) |
| `vsplit`    | `rect, t?, gap?`               | `[top, bottom]`           | Split a rect vertically at fraction `t` (default 0.5)   |
| `hstack`    | `rect, n, gap?`                | `[{x,y,w,h}, ...]`        | Divide a rect into `n` equal columns (max 64)           |
| `vstack`    | `rect, n, gap?`                | `[{x,y,w,h}, ...]`        | Divide a rect into `n` equal rows (max 64)              |
| `place`     | `parent, ax, ay, w, h`         | `{x, y, w, h}`            | Place a child rect within a parent using 0–1 anchors    |
| `groupPush` | `rect, clip?`                  | `bool`                    | Push a layout group and optional clipping               |
| `groupPop`  |                                | —                         | Pop the current layout group                            |
| `groupRect` |                                | `{x, y, w, h}`            | Return the active group rectangle                       |
| `fit`       | `child`                        | `{x, y, w, h}`            | Fit a child rect inside the active group                |
| `panel`     | `rect, sx, sy, sw, sh, border` | —                         | Draw a nine-slice-style panel                           |
| `withGroup` | `rect, fn, opts?`              | —                         | Execute a callback inside a temporary group             |
| `layout`    | `rect, spec`                   | `{id: {x,y,w,h}}`         | Flexbox-style layout of a node tree (see below)         |
| `press`     | `id, rect, button?`            | `{hover, held, …}`        | What the mouse is doing to a rect (see below)           |
| `scroll`    | `id, view, pos?, opts?`        | `{pos, max, …}`           | Scroll a view with the wheel and a scrollbar            |
| `cell`      | `rect, cellW, cellH?, opts?`   | `{col, row, …}` or `null` | The grid cell under the pointer                         |
| `textField` | `text, opts?`                  | `{text, caret, …}`        | Edit a line of text from the keyboard                   |

```js
// Three-column HUD bar along the bottom of the screen
const bar = ui.anchor(0.5, 1.0, 300, 20);
const cols = ui.hstack(ui.inset(bar, 2), 3, 4);
gfx.rectfill(bar.x, bar.y, bar.x + bar.w, bar.y + bar.h, 1);
gfx.print("HP: 100", cols[0].x, cols[0].y, 7);
gfx.print("MP: 50", cols[1].x, cols[1].y, 12);
gfx.print("LV: 3", cols[2].x, cols[2].y, 10);
```

### Flex layout

`ui.layout(rect, spec)` arranges a tree of nodes the way CSS flexbox does. The
root node fills `rect`, and each node lays out its `children` in a row or a
column. The result maps the `id` of every node that has one to its rect
(`x`, `y`, `w`, `h`) and the size its content needs (`contentW`, `contentH`);
nodes without an `id` take up space but are not returned.

```js
const L = ui.layout(ui.rect(0, 0, 320, 180), {
    dir: "col",
    children: [
        { id: "title", h: 12 },
        {
            dir: "row",
            grow: 1,
            gap: 2,
            children: [
                { id: "sidebar", w: 80 },
                { id: "main", grow: 1, pad: 4 },
            ],
        },
        { id: "status", h: 10 },
    ],
});

gfx.rectfill(L.main.x, L.main.y, L.main.x + L.main.w - 1, L.main.y + L.main.h - 1, 1);
gfx.print("READY", L.status.x + 2, L.status.y + 2, 7);
```

| Property                         | Values                                                                                                      | Default      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------ |
| `id`                             | Key for this node's rect in the result; must be unique                                                      | —            |
| `dir`                            | `"row"`, `"col"`, `"row-reverse"` or `"col-reverse"`: the direction children are laid out in                | `"row"`      |
| `w`, `h`                         | Size including padding: pixels, or a percentage such as `"50%"`. Omit to size to the content                | content      |
| `basis`                          | Size along the parent's `dir` before growing or shrinking, in pixels or percent. Used instead of `w` or `h` | `w` or `h`   |
| `grow`                           | Share of the parent's free space this node takes                                                            | `0`          |
| `shrink`                         | Share of the parent's overflow this node gives up                                                           | `1`          |
| `minW`, `maxW`, `minH`, `maxH`   | Size limits in pixels or percent                                                                            | none         |
| `pad`                            | Inner padding: a number, or `[top, right, bottom, left]`                                                    | `0`          |
| `gap`                            | Pixels between adjacent children, and between lines when wrapping                                           | `0`          |
| `rowGap`, `colGap`               | Pixels between rows and between columns, instead of `gap`                                                   | `gap`        |
| `wrap`                           | `true` continues children that do not fit on a new line, or wraps a `text` node's text                      | `false`      |
| `alignContent`                   | `"stretch"`, `"start"`, `"center"`, `"end"`, `"between"`, `"around"`, `"evenly"`: where wrapped lines go    | `"stretch"`  |
| `justify`                        | `"start"`, `"center"`, `"end"`, `"between"`, `"around"`, `"evenly"`                                         | `"start"`    |
| `align`                          | `"start"`, `"center"`, `"end"`, `"stretch"`                                                                 | `"stretch"`  |
| `alignSelf`                      | Same values as `align`; overrides the parent's `align` for one node                                         | parent's     |
| `scroll`                         | `true` lets children that do not fit keep their size and run past the end                                   | `false`      |
| `aspect`                         | Width divided by height to keep                                                                             | none         |
| `snap`                           | Cell size the node's size inside its padding is rounded down to: a number, or `[width, height]`             | none         |
| `position`                       | `"relative"`, or `"absolute"` to take the node out of the flow                                              | `"relative"` |
| `left`, `top`, `right`, `bottom` | Insets in pixels or percent; may be negative                                                                | none         |
| `hidden`                         | `true` removes the node and its children from the layout                                                    | `false`      |
| `text`                           | Sizes a childless node to this string in the current font                                                   | —            |
| `children`                       | Array of child nodes                                                                                        | —            |

- `justify` shares out free space along `dir`; `align` places children across
  it. A stretched child fills the cross axis unless it sets that size itself.
- The reverse directions start from the right or bottom edge: the first child
  sits there, and `justify: "start"` packs children against it.
- The content size of a node is its children plus gaps and padding, or its
  `text` plus padding.
- A node with `shrink: 0` keeps its size when the children do not fit, and
  overflows the parent instead.
- Give every child `basis: 0` and `grow: 1` for equal shares of the parent
  whatever the children contain.
- All results are whole pixels. Children that grow or shrink always add up to
  exactly the space they share.
- A tree may hold up to 256 nodes, nested up to 16 levels. Going over either
  limit throws a `RangeError`. A duplicate `id`, an unknown `dir`, `justify`,
  `align`, `alignContent` or `position` value, or a string that is not a
  percentage throws a `TypeError`.
- Margins are not supported.

#### Percentages

A percentage is written as a string, `"50%"`, and is taken of the parent's
size inside its padding: widths, `left` and `right` of its width, heights,
`top` and `bottom` of its height, and `basis` of whichever runs along the
parent's `dir`. Each one is rounded to a whole pixel, so use `grow` where
children must add up exactly.

A parent that sizes to its content cannot know its size before its children
are measured. A percentage child counts as its content size for that
measurement, and takes its percentage once the parent's size is settled.

#### Overlays, offsets and hidden nodes

```js
const L = ui.layout(ui.rect(0, 0, 320, 180), {
    pad: 4,
    children: [
        { id: "list", w: "40%", hidden: !showList },
        { id: "view", grow: 1 },
        // Over the top of both, 8 pixels in from the bottom-right corner
        { id: "toast", position: "absolute", right: 8, bottom: 8, w: 96, h: 14 },
    ],
});
```

- An absolute node is skipped when its siblings are laid out and when its
  parent sizes to its content. Its insets and percentages are measured from
  the parent's whole rect, padding included.
- Opposite insets (`left` and `right`, or `top` and `bottom`) give an
  absolute node its size on that axis when it sets none. With a size set,
  `left` and `top` win. On an axis with no inset, the node goes where the
  parent's `justify` or `align` would put a lone child.
- On a relative node, insets move it from where the layout put it without
  affecting its siblings: `left: 4` moves it 4 pixels right, `right: 4` moves
  it 4 pixels left. Its children move with it.
- A hidden node takes up no space and no gap. It and the nodes below it are
  still returned, as zero-size rects at the parent's position, so code that
  reads `L.list` keeps working while the list is hidden.
- The root always fills `rect`: its size, limits, `basis`, `position` and
  insets are ignored.

#### Wrapping

```js
const L = ui.layout(ui.rect(0, 0, 160, 120), {
    dir: "col",
    pad: 4,
    gap: 4,
    children: [
        // As tall as the description is when wrapped to 152 pixels
        { id: "blurb", text: description, wrap: true },
        // Icons flow onto as many rows as they need
        {
            id: "bag",
            wrap: true,
            gap: 2,
            children: items.map((item, i) => ({ id: `item${i}`, w: 18, h: 18 })),
        },
        { id: "hint", text: "Z: use  X: drop" },
    ],
});

gfx.printWrapped(description, L.blurb.x, L.blurb.y, L.blurb.w, 7);
```

- With `wrap: true`, a child that does not fit along `dir` starts a new line:
  a row below in a row, a column to the right in a column. Each line grows,
  shrinks and is justified on its own. A child too big for a line by itself
  shrinks to fit, like any other.
- A line is as large across `dir` as its largest child. `align` and
  `alignSelf` place a child within its line, not within the whole node.
- `alignContent` places the lines within the node. `"stretch"` shares any
  free space out among the lines; the other values work as they do for
  `justify`.
- `gap` separates children and lines alike. `rowGap` and `colGap` replace it
  between rows and between columns.
- On a `text` node, `wrap: true` wraps the text to the node's width the way
  `gfx.printWrapped` does, and the node becomes as tall as the wrapped text.
  Draw it with `gfx.printWrapped`, giving it the node's width inside any
  padding.
- A node that sizes to its content takes the wrapped size of what is inside
  it, so a panel grows with the text or the rows it holds.
- A wrapping node or wrapping text with no size of its own is as large as its
  content on one line, and narrows when its parent has less room: along the
  parent's `dir` it shrinks like any child, and across it it stops at the
  parent's edge. Set `w` or `maxW` on it or on a parent, or let it stretch, to
  choose where it wraps.
- A wrapping column breaks on the heights of its children. If those heights
  themselves depend on the width of the columns, as with wrapping text, the
  result may be a few pixels off; give such children a fixed width.

#### Scroll areas, aspect ratios and cell grids

```js
const L = ui.layout(ui.rect(0, 0, 320, 180), {
    children: [
        {
            dir: "col",
            w: 96,
            children: [
                // Square, as wide as the column
                { id: "preview", aspect: 1 },
                // Rows keep their height; the list scrolls over them
                { id: "list", dir: "col", grow: 1, scroll: true, children: rows },
            ],
        },
        // A whole number of 8-pixel tiles each way
        { id: "tiles", grow: 1, snap: 8 },
    ],
});

const maxScroll = L.list.contentH - L.list.h;
scrollY = math.clamp(scrollY, 0, maxScroll);
// Draw each row at its rect, moved up by scrollY, inside gfx.clip(L.list...)
```

- Every returned rect has `contentW` and `contentH`: the size of the node's
  children and gaps, or of its `text`, plus padding. They are never less than
  `w` and `h`; where they are more, the content overflows by the difference.
  Absolute children do not count.
- By default children shrink to fit (`shrink: 1`), so content only overflows
  if it cannot shrink. `scroll: true` stops the node's children shrinking, and
  keeps overflow after the start of the node whatever `justify`, `align` or
  `alignContent` say, so scrolling from 0 to `contentH - h` reaches all of it.
  The layout does not move the children; subtract your scroll position when
  you draw and hit-test them.
- `aspect` is width divided by height. With `w` or `h` set, the other follows.
  With neither, a node that has a `basis` or grows takes its size across the
  parent's `dir` from its size along it, which keeps a row of growing cells
  square. Otherwise a stretched node takes its size along `dir` from the size
  it is stretched to, which makes a square as wide as its column. `minW`,
  `maxW`, `minH` and `maxH` still apply and can break the ratio. A parent that
  sizes to its content measures such a node by its content, as it does a
  percentage.
- `snap` rounds a node's size down so that what is inside its padding is a
  whole number of cells, however the size was decided. `snap: 8` snaps both
  axes; `snap: [8, 0]` only the width. A minimum size still wins. When a
  growing node gives up pixels this way, siblings that grow take them.

Each call rebuilds the whole layout, so compute it once and keep the result
while the rect and the spec stay the same, not on every frame.

### Pointer input

`ui.press(id, rect, button?)` reports what the mouse is doing to a rect this
frame. It draws nothing: use the result to decide what to draw and what to do.

```js
const SAVE = ui.rect(4, 4, 40, 12);

export function _update() {
    const save = ui.press("save", SAVE);
    if (save.clicked) saveGame();
    saveCol = save.held ? 5 : save.hover ? 6 : 13;
}
```

| Field      | True when                                               |
| ---------- | ------------------------------------------------------- |
| `hover`    | The pointer is over the rect and no other rect is held  |
| `held`     | The button went down on the rect and is still down      |
| `pressed`  | The button went down on the rect this frame             |
| `released` | The button came up this frame after a press on the rect |
| `clicked`  | `released`, and the pointer was still over the rect     |

The result also says where the pointer is, in whole pixels:

| Field            | Value                                                           |
| ---------------- | --------------------------------------------------------------- |
| `x`, `y`         | Pointer position counted from the rect's top-left corner        |
| `dragX`, `dragY` | How far the pointer has moved since the press began on the rect |
| `clicks`         | Presses in a row on the rect: 2 for a double click, 3 for three |

```js
const pan = ui.press("map", VIEW, mouse.MIDDLE);
if (pan.pressed) camAtPress = camX;
if (pan.held) camX = camAtPress - Math.floor(pan.dragX / TILE);
```

- A press belongs to the rect it started on until the button comes up. While
  dragging, `held` stays true after the pointer leaves the rect, and every
  other rect reports no `hover` and takes no press.
- `x` and `y` are reported whether or not the pointer is over the rect, so
  they can be negative or past its size. `dragX` and `dragY` are set while
  `held` and on the frame of `released`, and are 0 otherwise. Working from
  the whole distance, as above, keeps slow drags from being rounded away.
- `clicks` is 1 for a single press, 2 for a double click, 3 for a triple
  click, and so on. It is set with `pressed`, so a double click can act as
  soon as the button goes down, and stays until the frame of `released`; it
  is 0 otherwise. The system decides how quick and how close together
  presses must be, with the player's own double-click setting. The count
  starts again at 1 when the press before went to another rect or to none.

    ```js
    const text = ui.press("text", TEXT);
    if (text.pressed && text.clicks === 2) selectWordAt(text.x, text.y);
    ```

- `id` is a string or a number that names the rect from one frame to the
  next. The rect itself may move or change size between frames. Give each
  rect on screen its own id, such as `"row" + i` for the rows of a list.
- `button` is `mouse.LEFT` (the default), `mouse.MIDDLE` or `mouse.RIGHT`.
  Each button is tracked on its own, so one rect can take a left drag and a
  right click.
- When rects overlap, the first one asked in a frame takes the press, so ask
  about a dialog before what it covers.
- Inside `ui.withGroup` or `ui.groupPush`, a rect can only be hit where it
  overlaps the group, so a list row that runs past the end of its list is not
  clickable there.
- Call it once per frame for each rect, from `_update` or `_draw`. A hold
  ends by itself if its rect is not asked about for a whole frame after the
  button comes up.

#### Scrolling

`ui.scroll(id, view, pos, opts?)` moves a scroll position with the mouse wheel
and an optional scrollbar, and keeps it within the content. You own the
position: pass in the current one and store the one that comes back.

```js
const L = ui.layout(ui.rect(0, 0, 120, 90), {
    children: [
        { id: "list", dir: "col", grow: 1, scroll: true, children: rows },
        { id: "bar", w: 3 },
    ],
});

export function _update() {
    const s = ui.scroll("list", L.list, scrollY, { bar: L.bar });
    scrollY = s.pos;
    thumb = s.thumb; // null when everything fits
}

export function _draw() {
    gfx.clip(L.list.x, L.list.y, L.list.w, L.list.h);
    // draw each row at its layout y minus scrollY
    gfx.clip();
    if (thumb) gfx.rectfill(thumb.x, thumb.y, thumb.x + thumb.w - 1, thumb.y + thumb.h - 1, 6);
}
```

| Option     | Default                         | Meaning                                         |
| ---------- | ------------------------------- | ----------------------------------------------- |
| `dir`      | `"col"`                         | `"col"` scrolls up and down, `"row"` sideways   |
| `size`     | `view.h` (`view.w` for `"row"`) | How much shows at once                          |
| `content`  | `view.contentH` (or `contentW`) | Total amount of content                         |
| `step`     | an eighth of `size`, at least 1 | Distance per wheel notch                        |
| `bar`      | none                            | Scrollbar track rect; makes the thumb draggable |
| `minThumb` | `4`                             | Shortest the thumb gets, in pixels              |

The result has `pos` (the new position, from 0 to `max`), `max` (the furthest
position, 0 when everything shows), `thumb` (where to draw the scrollbar
thumb, or `null`) and `dragging`.

- The position, `size`, `content` and `step` share one unit. By default that
  is pixels, with the sizes taken from a `ui.layout` result. To scroll by
  rows, give all three in rows: `{ size: 12, content: 64, step: 1 }` with the
  position as the first visible row. A plain `ui.rect` has no content size,
  so give `content` with it.
- The wheel works while the pointer is over `view` or `bar`. When scroll areas
  overlap, the first one asked in a frame that has something to scroll takes
  the wheel. A `"row"` area follows a sideways wheel, or the ordinary wheel if
  there is none. For a view that scrolls both ways, call `ui.scroll` once per
  direction with the `"col"` one first: a trackpad then moves both, and a
  plain wheel moves it up and down.
- The position always comes back as a whole number. Parts of a step from a
  trackpad are carried over to the next frame, so slow scrolling still moves
  a list that steps a row at a time.
- A press on `bar` drags the thumb, with the same hold rules as `ui.press`. A
  press beside the thumb centers the thumb on the pointer first. The thumb
  runs along the height of `bar`, or its width for `"row"`.
- Inside `ui.withGroup` or `ui.groupPush`, the wheel only works where `view`
  overlaps the group.
- `id` is separate from the ids given to `ui.press`. Call it once per frame
  for each scroll area.

#### Grid cells

`ui.cell(rect, cellW, cellH?, opts?)` finds the cell of a grid that the
pointer is over: a palette swatch, a list row, a tile. It returns `null` when
the pointer is not on a cell. It keeps no state and takes no id.

```js
const first = ui.scroll("items", LIST, firstRow, {
    size: ROWS,
    content: items.length,
    step: 1,
}).pos;
const row = ui.cell(LIST, LIST.w, 10, { firstRow: first, count: items.length });

if (row) gfx.rectfill(row.x, row.y, row.x + row.w - 1, row.y + row.h - 1, 1);
if (row && ui.press("items", LIST).pressed) selected = row.index;
```

| Field              | Value                                             |
| ------------------ | ------------------------------------------------- |
| `col`, `row`       | The cell's column and row in the grid             |
| `index`            | `row * columns + col`, the usual index of a cell  |
| `x`, `y`, `w`, `h` | The cell on screen, to draw a highlight or cursor |

| Option                 | Meaning                                                  | Default            |
| ---------------------- | -------------------------------------------------------- | ------------------ |
| `firstCol`, `firstRow` | The column and row showing at the top-left of `rect`     | `0`                |
| `cols`                 | Number of columns in the grid                            | As many as fit     |
| `count`                | Number of cells; a cell at this index or later is `null` | No limit           |
| `x`, `y`               | A point to test instead of the pointer                   | The mouse position |

- Cells count from the top-left corner of `rect`. `cellH` defaults to
  `cellW`, so `ui.cell(rect, 8)` is a grid of 8 × 8 cells.
- Without `cols`, the grid has as many whole columns as fit across `rect`,
  and spare pixels at the right edge belong to no cell. Give `cols` for a
  grid that scrolls sideways.
- A column or row before 0 is `null`, which is what a scrolled map needs
  past its top and left edges.
- A cell size of 0 or less gives `null`.
- Inside `ui.withGroup` or `ui.groupPush`, only the part of `rect` that
  overlaps the group can be hit.

#### Text fields

`ui.textField(text, opts?)` applies this frame's typing to a line of text and
returns the result. It draws nothing and keeps no state: you hold the text
and the caret, and call it only for the field that has the keyboard.

```js
let name = "";
let caret = 0;

export function _init() {
    sys.textInput(true);
}

export function _update() {
    const f = ui.textField(name, { caret, max: 12 });
    name = f.text;
    caret = f.caret;
    if (f.submitted) saveAs(name);
    if (f.cancelled) closePrompt();
}

export function _draw() {
    gfx.print(name, 8, 8, 7);
    const x = 8 + gfx.textWidth(name.slice(0, caret));
    gfx.line(x, 8, x, 14, 7);
}
```

| Field       | Value                                           |
| ----------- | ----------------------------------------------- |
| `text`      | The text after this frame's typing              |
| `caret`     | Where the caret is now, as an index into `text` |
| `changed`   | `true` when the text itself changed             |
| `submitted` | `true` on the frame Enter is pressed            |
| `cancelled` | `true` on the frame Escape is pressed           |

| Option  | Meaning                                                  | Default         |
| ------- | -------------------------------------------------------- | --------------- |
| `caret` | Where the caret is, as an index into `text`              | The end of text |
| `max`   | Longest the text may get, as `text.length`               | No limit        |
| `allow` | The only characters that may be typed, such as `"01234"` | Any             |

- Typed characters go in at the caret. Left and Right move it, Home and End
  jump to the ends, Backspace and Delete remove a character. Left, Right,
  Backspace and Delete repeat while held.
- Typing needs `sys.textInput(true)`, which is what makes the system send
  typed text. Without it only the keys above work.
- Leave `caret` out for a field that is only typed into at its end.
- `caret` and `max` count the way `text.length` does, so
  `text.slice(0, caret)` is the part before the caret. The caret never stops
  inside a character that takes two places, such as an emoji.
- Text typed while Ctrl or the Command key is held is ignored, so a shortcut
  such as Ctrl+S does not type an "s". Ctrl together with Alt still types,
  because that is how AltGr arrives on some keyboards.
- Control characters, such as a line break, are never typed in.
- Two fields called in the same frame both receive the typing. Call it once
  per frame, from `_update` or `_draw`.

---

## `tween` — Tweening Engine

Managed value interpolation with easing functions and Promise-based
completion. Call `tween.update()` once per frame in `_update()` to advance
all active tweens.

### Managed tweens

| Function    | Parameters                     | Returns                    | Description                                                                                                       |
| ----------- | ------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `start`     | `from, to, dur, ease?, delay?` | `{id: int, done: Promise}` | Start a tween. Returns a handle with `id` and a `done` Promise                                                    |
| `update`    | `dt?`                          | —                          | Advance all tweens by `dt` seconds, `sys.delta()` unless given. Resolves finished Promises                        |
| `sequence`  | `steps[]`                      | `{id: int, done: Promise}` | Run up to 8 tweens, each `{from, to, dur, ease?}`, one after the other                                            |
| `parallel`  | `steps[]`                      | `{id: int, done: Promise}` | Run up to 8 tweens at the same time                                                                               |
| `val`       | `handle, default?`             | `float`                    | Current interpolated value, or `default` (0) if the tween is inactive. For a sequence, that of the step it is at  |
| `vals`      | `handle`                       | `float[]`                  | The current value of every step of a parallel or a sequence, in the order they were given. `[]` if it is inactive |
| `done`      | `handle`                       | `bool`                     | `true` if the tween, or every step of the sequence or parallel, has finished                                      |
| `cancel`    | `handle`                       | —                          | Cancel a tween, a sequence or a parallel. Rejects its Promise with `"tween cancelled"`                            |
| `cancelAll` |                                | —                          | Cancel all active tweens                                                                                          |

```js
// Slide a menu in, both ways at once
const move = tween.parallel([
    { from: -80, to: 20, dur: 0.4, ease: "easeOutBack" },
    { from: 0, to: 60, dur: 0.6 },
]);

const [x, y] = tween.vals(move); // in _draw
```

### Standalone easing

| Function | Parameters | Returns | Description                                |
| -------- | ---------- | ------- | ------------------------------------------ |
| `ease`   | `t, name`  | `float` | Apply a named easing function to `t` (0–1) |

### Easing names

`"linear"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`, `"easeInQuad"`,
`"easeOutQuad"`, `"easeInOutQuad"`, `"easeInCubic"`, `"easeOutCubic"`,
`"easeInOutCubic"`, `"easeOutBack"`, `"easeOutElastic"`, `"easeOutBounce"`

The pool supports up to **256** concurrent tweens. A finished tween keeps its slot
(and `tween.val` keeps returning its end value) until the pool is full; then a new
tween takes the slot that finished longest ago. Sequences and parallels work the
same way, with room for **16** of them. A tween that finds no room does not start,
which the log says once: its `id` is −1, `done` returns `true` for it and its Promise
is resolved already, so a game that waits for it goes on. An `id` is opaque (a small
integer that is not the slot number): keep the handle, and once its slot has been reused
`val` returns its default, `done` returns `true` and `cancel` does nothing.

```js
let fadeIn;

export function _init() {
    fadeIn = tween.start(0, 255, 1.0, "easeOutQuad");
    fadeIn.done.then(() => {
        // animation complete
    });
}

export function _update(dt) {
    tween.update(dt);
}

export function _draw() {
    const alpha = tween.val(fadeIn, 0);
    gfx.cls(0);
    gfx.print("Hello!", 140, 87, 7);
}
```

---

## `cam` — Camera Helpers

Convenience wrappers around `gfx.camera()`. Call `cam.follow()` each frame
in `_update()` for smooth tracking.

| Function | Parameters       | Returns  | Description                                                                                                   |
| -------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `set`    | `x, y`           | —        | Set the camera position, as `gfx.camera` does. `follow` goes on from there                                    |
| `get`    |                  | `{x, y}` | Return the current camera position as an object                                                               |
| `reset`  |                  | —        | Set the camera to (0, 0), to draw what does not move with the world. `follow` does not start again from there |
| `follow` | `tx, ty, speed?` | —        | Lerp the camera toward a target, from where the last `follow` or `set` put it. `speed` defaults to 0.1 (0–1)  |

```js
export function _init() {
    // Start at the player, not on the way there from 0, 0
    cam.set(player.x - 160, player.y - 90);
}

export function _update(dt) {
    // Smoothly follow the player, centered on screen
    cam.follow(player.x - 160, player.y - 90, 0.08);
}

export function _draw() {
    gfx.cls(0);
    map.draw(0, 0, 0, 0);
    gfx.spr(1, player.x, player.y);

    // The HUD stays where it is on the screen
    cam.reset();
    gfx.print(`score ${score}`, 4, 4, 7);
}
```

After `cam.reset()` it is the next `cam.follow` that puts the camera back over the world. In a
frame that has none, as in a paused game or with the `follow` in `_fixedUpdate`, call
`cam.follow(0, 0, 0)` before drawing: with a speed of 0 it goes back to where it was, and no
further.

---

## `synth` — Procedural Sound Synthesis

Create, edit and play back procedural sound effects at runtime. Each SFX
slot holds a 32-note pattern with per-note waveform, volume and effect
settings. Up to 256 SFX slots and 4 simultaneous playback channels are
supported. The channels are the same ones `sfx` and `mus` play on.

### Definitions

| Function | Parameters                                                                                  | Returns                                                                                          | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set`    | `idx, notes, speed?, loopStart?, loopEnd?, envAttack?, envDecay?, envSustain?, envRelease?` | `bool`                                                                                           | Define an SFX. `notes` is an array of `{pitch, waveform, volume, effect}` objects (max 32). `speed` defaults to 8 and is clamped to 1–32. `loopStart` and `loopEnd` are the first and last note of the loop, and a `loopEnd` of 0 (the default) is none; the notes before the loop play once. The four envelope arguments shape the loudness of every note. They are 0–255 and default to 0: attack, decay and release are times (0 is instant, 255 is the full note) and sustain is a level (0 is silent, 255 is full volume). With the three times 0 there is no envelope, and a release that does not fit after the attack and the decay is cut short |
| `get`    | `idx`                                                                                       | `{notes, speed, loopStart, loopEnd, envAttack, envDecay, envSustain, envRelease}` or `undefined` | Read back the full SFX definition at slot `idx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `count`  |                                                                                             | `int`                                                                                            | Number of defined SFX slots (highest index + 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Playback

| Function   | Parameters                                                                                             | Returns | Description                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play`     | `idx, channel?, sampleOffset?`                                                                         | —       | Play SFX `idx` on `channel` (0–3, default 0). If `sampleOffset` > 0 and the same SFX is already playing on that channel, the call is ignored (useful for live-editing without restarting playback) |
| `playNote` | `pitch, waveform, volume?, effect?, speed?, channel?, envAttack?, envDecay?, envSustain?, envRelease?` | —       | Play a single note on `channel` (0–3, default 0), where it cuts off the note before it. `volume` default 5, `speed` default 8. The envelope is as in `set`                                         |
| `stop`     | `channel?`                                                                                             | —       | Stop a channel and the note `playNote` plays on it. Omit `channel` to stop all of them                                                                                                             |
| `playing`  | `channel?`                                                                                             | `bool`  | Is the given channel playing? (default channel 0)                                                                                                                                                  |
| `noteIdx`  | `channel?`                                                                                             | `int`   | Current note index (0–31) or −1 if not playing                                                                                                                                                     |

### Rendering

| Function    | Parameters  | Returns       | Description                                                                           |
| ----------- | ----------- | ------------- | ------------------------------------------------------------------------------------- |
| `render`    | `idx`       | `ArrayBuffer` | Render the full SFX to PCM S16 mono 44 100 Hz: one with a loop is up to a minute long |
| `exportWav` | `idx, path` | `bool`        | Write a WAV file (relative to cart directory; `false` for a cart file)                |

### Utilities

| Function    | Parameters | Returns    | Description                                   |
| ----------- | ---------- | ---------- | --------------------------------------------- |
| `noteName`  | `pitch`    | `string`   | Human-readable name, e.g. `"C-4"`             |
| `pitchFreq` | `pitch`    | `number`   | Frequency in Hz for pitch index 0–96          |
| `waveNames` |            | `string[]` | Names of the built-in waveforms (indices 0–7) |
| `fxNames`   |            | `string[]` | Effect names (indices 0–7)                    |

### Waveforms (0–15)

| Index | Name                                                                               |
| ----- | ---------------------------------------------------------------------------------- |
| 0     | triangle                                                                           |
| 1     | tiltsaw                                                                            |
| 2     | saw                                                                                |
| 3     | square                                                                             |
| 4     | pulse                                                                              |
| 5     | organ                                                                              |
| 6     | noise: a low note rumbles, a high one hisses                                       |
| 7     | phaser                                                                             |
| 8–15  | the cart's own: drawn in the editor, or set with `setWave`. An empty one is silent |

The cart's own waves come from `sfx.json`, and code can change them:

| Function  | Parameters   | Returns                   | Description                                                                                                                                                                                                                                                              |
| --------- | ------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `setWave` | `idx, steps` | `bool`                    | Set wave `idx` (8–15). `steps` is one turn of it: an array of 64 whole numbers from −127 to 127, where 127 is as loud as the peak of the triangle. Others are rounded and kept in that range. `false`, and nothing changed, for another `idx` or another number of steps |
| `getWave` | `idx`        | `number[]` or `undefined` | The 64 steps of wave `idx` (8–15), all 0 for an empty one                                                                                                                                                                                                                |

```js
// A sine wave, played as wave 8
const steps = Array.from({ length: 64 }, (_, at) =>
    Math.round(127 * Math.sin((at / 64) * 2 * Math.PI)),
);
synth.setWave(8, steps);
synth.playNote(57, 8);
```

### Effects (0–7)

| Index | Name     |
| ----- | -------- |
| 0     | none     |
| 1     | slide    |
| 2     | vibrato  |
| 3     | drop     |
| 4     | fade in  |
| 5     | fade out |
| 6     | arp fast |
| 7     | arp slow |

```js
// Define a simple laser SFX and play it
synth.set(0, [
    { pitch: 72, waveform: 2, volume: 7, effect: 3 },
    { pitch: 60, waveform: 2, volume: 5, effect: 0 },
]);
synth.play(0);

// Preview a single note
synth.playNote(49, 0, 5); // C-4 triangle
```

---

## System Events

The engine emits the following events on the `evt` bus. Subscribe with
`evt.on("sys:event_name", callback)`.

| Event                 | Payload | Description                                        |
| --------------------- | ------- | -------------------------------------------------- |
| `sys:cart_load`       | —       | Cart has been loaded (or reloaded)                 |
| `sys:cart_unload`     | —       | Cart is about to be torn down                      |
| `sys:quit`            | —       | Engine is shutting down                            |
| `sys:fullscreen`      | —       | Fullscreen toggled (F11)                           |
| `sys:focus_lost`      | —       | Window lost focus                                  |
| `sys:focus_gained`    | —       | Window gained focus                                |
| `sys:resize`          | —       | Window was resized; in expand mode, screen resized |
| `sys:assets_reloaded` | —       | Assets were reloaded (F6 or `cart.reloadAssets()`) |
| `text:input`          | string  | Text input character (from `SDL_EVENT_TEXT_INPUT`) |

---

## Dev Keybindings (dev runtime only)

`dithrkit dev` opens [the editor](editor.md). Keys go to the editor or to the game,
whichever has the keyboard: Play gives it to the game, and a click gives it to
the editor or the game under the pointer.

| Key              | Editor has the keys        | Game has the keys                                                       |
| ---------------- | -------------------------- | ----------------------------------------------------------------------- |
| F5               | Play, or play again        | The same                                                                |
| Shift+F5         | Stop the game              | The same                                                                |
| F6               | Pause the game, or go on   | The same                                                                |
| F7               | One frame of a paused game | The same while it is paused, else the game's own                        |
| Ctrl+1 to Ctrl+7 | Go to a tab                | The same; the game's own in its own window                              |
| Ctrl+R, Ctrl+.   | As F5, as Shift+F5         | The game's own                                                          |
| F4               | —                          | Undo last hot reload (revert to previous JS code)                       |
| Esc              | Used by the editor         | Give the keyboard back to the editor; in its own window, the game's own |
| F11              | Toggle fullscreen          | Toggle fullscreen                                                       |

The editor's pause is the editor's: the game stands still without knowing.

A cart run directly by the dev runtime, `dithr-dev path/to/cart.json`, or by a
development build has these keys instead:

| Key | What it does                                              |
| --- | --------------------------------------------------------- |
| F5  | Force hot reload (re-evaluate JS source from disk)        |
| F6  | Reload assets only (sprites, maps, SFX, music) without JS |
| F4  | Undo last hot reload (revert to previous JS code)         |
| F11 | Toggle fullscreen                                         |
