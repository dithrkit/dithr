# Games in perspective: design and order of work

Status: **agreed** on 2026-12-28, and built: `gfx.tline`, its light, the mouse lock and
`gfx.texMap`, the four steps of [section 6](#6-order-of-work). Undercroft is measured again in [section 1](#1-why).

Two additions to the JS API, so that a cart can draw a scene in perspective fast enough
for the web, and look round in it with the mouse:

- **`gfx.tline`** draws a row or a column of pixels from the sprite sheet, stretched and
  lit. First-person walls, floors and ceilings are made of such lines. So are the track of a
  Mode 7 racer, water and warped backgrounds.
- **Mouse lock** keeps the pointer inside the game and reports only how far the mouse moved.

The cart format doesn't change, and no existing game behaves differently. The roadmap called
dithr a 2D console, so [section 5](#5-the-roadmap) has a new wording for that.

## 1. Why

![A stone hall in first person, lit by a brazier and torches, with a robed skeleton by the fire and puddles on the floor](first-person/undercroft.png)

A scratch cart called Undercroft, kept outside this repository, showed what such a game could look like: one dungeon room
at 320×180, with torches, moonlight, puddles and dithered shadows. It worked with the
API of the time, one `gfx.poke` for each pixel. That is what made it slow.

Milliseconds a frame, averaged over stretches of a tour through the room, on an M3 Pro. At
60 frames a second there are 16.7 to spend.

|                                     | Native   | Chromium |
| ----------------------------------- | -------- | -------- |
| Before                              | 10 to 13 | 16 to 28 |
| With `gfx.tline`, estimated         | 4 to 8   | 7 to 16  |
| of which `tline` drawing the pixels | 0.5      | 0.6      |
| Measured after step 2               | 4 to 6   | 6 to 10  |

**How the estimate was made.** In a copy of the cart, each line of pixels was replaced by a
`gfx.sspr` call that draws one pixel. That gives the cost of everything else, the calls
included. The drawing was timed in a stand-in written in C, outside the engine, and in the
same code built for wasm. The two were then added.

**After step 2** Undercroft draws walls, floor, ceiling, reflections and sprites with lit lines, on
the same tour. It looks the same, but for a little less pattern in the darkest places. The slowest
frames take up to 18 ms in Chromium, when a light moves close by. Most of a frame is now the
cart's own work on its light.

![The same hall drawn with lit lines, seen past a pillar: the skeleton in red and the brazier behind it](first-person/undercroft-lines.png)

What it doesn't show:

- **Other phones.** On an iPhone 17 Pro it mostly runs at 60 frames a second, and falls into the 50s
  with several lights moving at once. No other phone was tried.
- **Larger screens.** At 640×360 the drawing takes 2.0 ms native and 2.3 ms in wasm. The rest
  of the frame was not measured at that size.

## 2. `gfx.tline`

```ts
gfx.tex(x, y, w, h); // the part of the sheet that lines are drawn from
gfx.tline(x0, y0, x1, y1, u, v, du, dv);
```

`tline` draws the line from `x0, y0` to `x1, y1`, both ends included, as `gfx.line` does. Its
first pixel takes its color from `u, v`, in pixels from the corner of the texture. Each
pixel after it moves on by `du, dv`.

```ts
// A wall: one column of the screen
gfx.tex(0, 0, 64, 128);
gfx.tline(x, top, x, bottom, wallU, 0, 0, 128 / (bottom - top + 1));

// A floor: one row of the screen
gfx.tex(64, 0, 128, 128);
gfx.tline(0, y, 319, y, floorX * 64, floorY * 64, stepX * 64, stepY * 64);
```

- **The texture repeats** in both directions, whatever its size. `gfx.tex()` with no
  arguments goes back to the whole sheet.
- **`u, v, du` and `dv` may have fractions.** The ends of the line are whole pixels.
- **A line far off the screen is cheap.** A wall right in front of the player is thousands of
  pixels tall. The engine works out where the visible part starts and doesn't walk to it.
- **`camera`, `clip`, `pal`, `palt` and `fillp` apply,** as for `gfx.spr`. A transparent color
  leaves the pixel alone.
- **A line in any direction works,** so a view can also tilt.
- **A number that isn't finite draws nothing.** Dividing by a distance of 0 gives those.

It follows Pico-8's `tline`, which takes its pixels from the map. [Section 3](#3-light) and
`gfx.texMap` below are where dithr goes its own way.

### Lines from the map

`gfx.texMap(layer?, slot?)` makes `tline` read a map layer instead of the sheet, in map
pixels. A racing track or a floor can then be painted on the MAP tab. An empty cell, or one
outside the map, draws nothing.

It is a step of its own because it can wait: a first-person game does without it, and a
Mode 7 game doesn't.

## 3. Light

Without light, textures look flat. One level for a whole line isn't enough either: a torch
lights part of a floor row, and a shadow crosses it. So the light can change along the line.

### What a light does to a color

```ts
gfx.shades(table, levels, tints?, dither?);
```

`table` is a `Uint8Array` that says which color each color becomes, for each level of light:
`table[(tint * levels + level) * 256 + color]`. Level 0 is the darkest.

- **The cart makes the table,** as only it knows what its palette is for. The guide would have
  a function to copy that finds the nearest palette color for each entry.
- **`tints` are whole sets of levels,** 1 unless given. Undercroft would use three: warm, plain
  and cold. That is how a blue light turns red cloth purple.
- **Up to 64 levels and 8 tints.**
- **`dither` is on unless you pass `false`.** A light between two levels is drawn as a 4×4
  pattern of both, and so is one between two tints. Off gives flat bands, as in 1993.
- **`gfx.shades()` turns light off.** That is how a cart starts.

### Where the light comes from

```ts
gfx.light(level, tint?); // one light for the whole line, 0 to 255

gfx.lightMap(w, h, levels, tints?); // or a picture of the light
gfx.lightFrom(x, y, step);
```

A **light map** holds the light at points of the scene, 0 to 255, in one `Uint8Array` for the
level and one for the tint. `tline` reads it at `u * step + x, v * step + y` and blends
smoothly between points. With textures of 64 pixels a cell and 8 points of light a cell,
`step` is 1/8.

- **One map holds the whole scene:** floor, ceiling and each wall side by side. `lightFrom` picks
  the place, so it is called once for a floor and once for each wall face.
- **`lightMap` copies what it is given.** For fire that flickers, the cart changes its array and
  calls it again, once a frame. The engine never keeps hold of the cart's memory.
- **At most 512×512 points.** Undercroft needs about 41,000, which fit in 256×256.
- **Outside the map, the nearest edge counts.**
- **`light` and `lightFrom` replace each other:** the last one called applies.

Only `tline` is lit. Lighting `spr` and `sspr` too would help a game like Cinderdeep, but
`spr` is the engine's most tuned code and is better left out of this.

### Drawing without a test for each pixel

The cart must never look at single pixels, or the time is lost again. This order needs none:

1. The walls' reflections, as columns below each wall, darker.
2. The floor, in full rows. Water is a transparent color, so the reflections show through.
3. The ceiling, in full rows.
4. The walls, over both.
5. Sprites from far to near, a column at a time where a wall may hide them.

## 4. Mouse lock

```ts
mouse.setLocked(true);
if (mouse.locked()) angle += mouse.dx() * 0.002;
```

`setLocked` asks for the lock. `locked` says whether the game has it, which on the web can be a
moment later, or never. The names follow `sys.setFullscreen` and `sys.fullscreen`.

**While it is locked:**

- The pointer is hidden, and `mouse.x()` and `mouse.y()` stay where they were.
- `mouse.dx()` and `mouse.dy()` never stop at an edge.
- **They count the mouse's own movement, with fractions.** Today they are whole game pixels. In a
  window 4 times the game's size, moving 3 pixels a frame reads as 0, so a slow turn would be
  lost. Turning would also get slower in a larger window. When the mouse isn't locked they stay as
  they are now.

**The lock ends** when the game says so, stops or fails, when its window loses focus, and when
the player presses Esc. Then `locked()` is `false` until the game asks again. Best is to ask on
a click: "click to look". Esc always works, so no game can trap the pointer: after Esc or a lost
focus, a game that asks gets the lock only once the player has pressed something again. In the
editor, pausing the game ends the lock too.

| Where                    | What is different                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Exported desktop game    | The game still sees the Esc that ended the lock, and can open its menu                       |
| The editor's GAME tab    | Esc also gives the keyboard back to the editor, as now. While locked, the game has the mouse |
| Web                      | The browser gives the lock only after a press, and may keep Esc to itself                    |
| Phones, no mouse at hand | `setLocked` does nothing and `locked()` stays `false`                                        |

**On the web, SDL needs help.** Its source shows that it doesn't tell the program when the browser
has ended the lock, and takes the lock again at the next press by itself. The engine has to ask
the browser each frame, and turn SDL's mode off when the lock is gone.

## 5. The roadmap

In "Goal", the first sentence becomes:

> dithr is a pixel-art game console in the spirit of Pico-8, without Pico-8's limits, with
> games written in TypeScript instead of Lua. It draws in 2D: sprites, maps, shapes and lines
> of texture. A game may use those lines to draw a scene in perspective.

And "Not planned" gets:

> - **A 3D engine.** No models, textured triangles, depth buffer or camera in space.
>   `gfx.tline` draws the lines, and the game does the maths. Anything more would need its own
>   editors, and would make dithr a different tool.

## 6. Order of work

Each step is a pull request, with its tests, types, `docs/api-reference.md` and a
`CHANGELOG.md` entry.

1. **`gfx.tex` and `gfx.tline`,** and the roadmap's new wording. Useful alone.
2. **Light:** `shades`, `light`, `lightMap` and `lightFrom`, with a chapter in the guide.
3. **Mouse lock.** It depends on nothing else and can come first.
4. **`gfx.texMap`.**

**How they are checked**

- C tests compare lines with pixels worked out one by one: off-screen starts, repeats, clipping,
  fractions below 0, tables and maps of the wrong size.
- `fuzz_graphics` gets the new calls, since the numbers and arrays come from the cart. The
  `asan` preset runs over all of it.
- `tests/perf` gets a full screen of lit lines. The target is under 1 ms at 320×180 on an
  M-series Mac.
- Undercroft is the testbed: each step is tried in it. After step 2 it is measured again, on a phone
  too. If Chromium stays above 16 ms, the estimate was wrong, and we look again before going on.
- The lock needs hands: macOS, Safari and Chrome can be tried here. Windows, and Linux under X11
  and Wayland, need a machine.

## 7. Turned down

- **A call that copies a cart's own array of pixels to the screen.** Simple and general, but the
  pixels must still be worked out in the cart. In a test it saved 0.6 of 4.5 ms.
- **A ready-made first-person renderer,** `gfx.raycast(map, x, y, angle)`. Fastest of all, but
  every game would look the same, and it could do nothing else.
- **Many lines in one call,** as `sprBatch` does. All the calls of a frame, about 800, are already
  in the estimate. It can be added if phones need it.
- **Textured triangles.** They lead to models, a depth buffer and a model editor.

## 8. Decided

All on 2026-12-28:

1. **dithr takes this on,** with the roadmap's new wording. "No 3D engine" is written down in the same
   change as `gfx.tline`.
2. **Light is part of it.** It is most of the new API, but dithered light is what sets this apart
   from other fantasy consoles.
3. **`gfx.texMap` is in the plan,** last, so it can still be dropped.
4. **Esc always ends the lock,** in an exported game too.
5. **Undercroft is the testbed, not an example.** Each step is tried in it first. A real game is
   built after that, with a design of its own.
