# Light for 2D games in one call: design

Status: **agreed** on 2026-12-28. The call is built, and the three games use it.

One new function, `gfx.relight`, darkens what is already on the screen, except where lights reach.
Before it, Lamplighter, Cinderdeep and Gravebell each did this in their own code.

## 1. Why

Lamplighter and Cinderdeep draw their map once for the dark, and then again in brighter colors for every
two rows that a light reaches. Gravebell lays black patterns over its dark rooms, cell by cell.

A scratch prototype of the call ran in all three games, next to their own code in the
same frame. Milliseconds a frame in Chromium on an M3 Pro:

| What was timed                      | Today        | With the call | The picture                               |
| ----------------------------------- | ------------ | ------------- | ----------------------------------------- |
| Lamplighter, map and its light      | 0.8 to 1.2   | 0.13 to 0.23  | About 2% of pixels differ, at light edges |
| Cinderdeep, floor and its light     | 0.53 to 0.77 | 0.30 to 0.33  | Under 0.1% differ, at light edges         |
| Gravebell, a dark room (test scene) | 0.27 to 0.30 | 0.03 to 0.07  | Looks much the same, with another pattern |
| Gravebell, two street lamps         | 0.10 to 0.17 | 0.07 to 0.10  | Smoother edges                            |

![Lamplighter's cavern twice, each lamp's light in three rings: its own code on the left, the call on the right](light/lamplighter.png)

![A dark room in Gravebell twice: its own code on the left, the call on the right, with a rounder light](light/gravebell.png)

**How much that matters.** None of these games is slow on a fast computer, which has 16.7 ms for a
frame. The gain is for slow phones, where scripts take many times longer, and for new games: light
becomes one line instead of a file of its own. No phone was tried.

A heavy case, 640×480 with 32 large lights, takes 0.37 ms.

## 2. The call

```ts
gfx.relight(lights, rings, step?);
```

```ts
// Once: what each color becomes in each level of light, the darkest first
gfx.shades(table, 4, 1, false);

// Each frame
drawMap();
gfx.relight(lights, [0.95, 0.77, 0.56], 2); // dim, middle, bright
drawPlayer(); // drawn after the light, so always bright
drawHud();
```

- **`lights`** is an array of `{ x, y, r }`, with the middle and the reach in pixels. The games already have
  such objects. An optional `ry` is the reach up and down, for a flat pool of light on the ground.
- **`rings`** says how far each step of the light reaches, as a share of `r`, from the outer one in.
  Outside all of them is the table's level 0. The innermost is its last level, and the others are spread
  evenly between.
- **`step`** is the size of the blocks at a light's edge, 1 unless given. A block is lit if its middle is
  in reach. Lamplighter and Cinderdeep use 2, Gravebell's dark rooms 6.
- **Where lights overlap,** the brighter one counts.
- **The camera and the clip apply.** A game that lights only part of the screen sets the clip first.
- **It uses the table of `gfx.shades`,** which `gfx.tline` has now. There is no second kind of table.
  Without one, `relight` does nothing.
- **At most 256 lights and 16 rings.** More throws a `RangeError`.

### Three looks from the same call

| Look                                | Table                                 | Rings | `dither` |
| ----------------------------------- | ------------------------------------- | ----- | -------- |
| Bands of color (Lamplighter)        | 4 levels, one for each bank of colors | 3     | `false`  |
| Seen, but dim outside (Cinderdeep)  | 3 levels, the first is dim, not dark  | 2     | `false`  |
| Fading to black in dots (Gravebell) | 2 levels, black and unchanged         | 4     | `true`   |

### Things that glow

A color that the table leaves as it is glows in the dark. Lamplighter's mushrooms already have such colors.
Cinderdeep's remembered cells work the same way: they are drawn in dark colors that the table doesn't
touch, so light never brightens them.

## 3. What it doesn't do

- **Walls don't stop the light.** They don't in these games either. Cinderdeep hides what is out of
  sight by not drawing it.
- **It has one order: draw, light, draw on top.** Something lit unevenly can't be in front of something
  that is always bright. Lamplighter's Moth Queen is such a thing: she flies over the bright player with
  her own edges in the dark. She keeps today's code.
- **No colored light.** `shades` can hold several tints, but `relight` uses the first. A `tint` for each light
  could be added later without breaking anything.
- **It doesn't tell a game how lit a place is.** `levelAt` and `litAt` stay in the games.

## 4. The roadmap

The `postfx` namespace was removed in 0.10.0 and does not come back, and this call also changes
pixels that are already drawn. It is different enough: it is one drawing call with the cart's
own colors, there is no chain of effects, and it runs only when called. "Post-processing" in the roadmap
gets one more sentence:

> `gfx.relight` lights a scene, and is not a way back to effects over the whole screen.

## 5. Order of work

1. **The call,** with C tests, a fuzz target, a benchmark, types, the API reference, a section on light in the
   guide and the roadmap's sentence.
2. **Lamplighter and Cinderdeep** use it, with before and after pictures. Cinderdeep loses its row-by-row
   drawing. Lamplighter keeps it for the Moth Queen and its title.
3. **Gravebell's dark rooms** use it. Its street lamps stay as they are: they gain next to nothing and would lose
   their uneven edges.

## 6. Turned down

- **Shapes that recolor what is under them,** such as a circle that lightens. Two lights that overlap
  would lighten the same pixel twice, and a color that has turned black can't be brought back.
- **Lit sprites and maps,** where `spr` and `map.draw` look up the light. Those are the engine's most tuned
  code, and every game would pay for the test.
- **Flat arrays of numbers for the lights,** as `sprBatch` takes. Faster for thousands, but a game has a
  few dozen lights at most, and objects are easier to read.
- **Light that walls stop.** It needs the game's idea of a wall. The light map of `gfx.lightMap` could become a
  way to do it, as a design of its own.

## 7. Decided

All on 2026-12-28:

1. **It fits the roadmap,** with the sentence in section 4.
2. **It is called `gfx.relight`.** `gfx.light` is taken by the lines of texture.
3. **All three steps,** as the games are how the call gets tested.
