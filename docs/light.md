# Light for 2D Games

`gfx.relight` puts what you have drawn in the dark, but for what your lights reach. This page has a small
game to copy, and how to get other looks from the same call. For light in first person, on
lines of texture, see [First-Person and Mode 7 Views](perspective.md#light).

- [A dark room](#a-dark-room)
- [How it works](#how-it-works)
- [Fading to black, or bands of color](#fading-to-black-or-bands-of-color)
- [Things that glow](#things-that-glow)
- [What it leaves to the game](#what-it-leaves-to-the-game)
- [Speed](#speed)

## A dark room

![A brick floor in the dark. Three torches and a lamp in the player's hand light round parts of it, which fade to black in dots](light/room.png)

The arrow keys walk. The game needs no assets, and works with any palette. It fills 320×180 pixels, so set
`"scaleMode": "letterbox"` in `cart.json`: a new project's `"expand"` makes the screen larger in a window of
another shape.

```ts
// src/main.ts
const RINGS = [0.95, 0.85, 0.7, 0.5];
const player = { x: 150, y: 100 };
const torches = [
    { x: 60, y: 48 },
    { x: 248, y: 48 },
    { x: 216, y: 140 },
];

export function _init(): void {
    // Two levels of light: in the dark all is black, and in the light each color is itself
    const table = new Uint8Array(2 * 256);
    for (let color = 0; color < 256; color++) table[256 + color] = color;
    gfx.shades(table, 2);
}

export function _update(dt: number): void {
    const step = 60 * dt;
    if (key.btn(key.LEFT)) player.x -= step;
    if (key.btn(key.RIGHT)) player.x += step;
    if (key.btn(key.UP)) player.y -= step;
    if (key.btn(key.DOWN)) player.y += step;
}

export function _draw(): void {
    drawRoom();
    gfx.circfill(player.x, player.y, 5, 12);

    // The lamp in the player's hand, and torches that flicker
    const lights = [{ x: player.x, y: player.y, r: 44 }];
    for (const { x, y } of torches) {
        lights.push({ x, y, r: 56 + 2 * Math.sin(sys.time() * 9 + x) });
    }
    gfx.relight(lights, RINGS, 2);

    // After the light: what shines by itself, and text
    for (const { x, y } of torches) gfx.circfill(x, y, 2, 10);
    gfx.print("Mind the dark", 4, 4, 7);
}

function drawRoom(): void {
    gfx.cls(4);
    for (let y = 0; y < 180; y += 12) {
        gfx.line(0, y, 319, y, 2);
        for (let x = (y % 24) - 12; x < 320; x += 24) gfx.line(x, y, x, y + 11, 2);
    }
    for (const x of [100, 190]) {
        gfx.rectfill(x, 52, x + 20, 120, 5);
        gfx.rectfill(x, 52, x + 20, 68, 6);
    }
}
```

## How it works

1. **`gfx.shades` says what light does to colors.** Its table has 256 colors for each level of light,
   from the darkest to the brightest: `table[level * 256 + color]` is what `color` becomes. The table
   is copied, so call it once, when the game starts.
2. **Draw everything as if in full light.**
3. **`gfx.relight(lights, rings, step)` darkens it.** A light has its middle, `x` and `y`, and its reach, `r`, in
   pixels, where the camera is taken into account as in any drawing call. `rings` says how far each step of
   the light reaches, as a share of `r`, from the outer one in. Here half of the reach is fully lit, and
   nothing past 95% of it is.
4. **Draw what is always bright** after that: the score, text, flames.

- **The level grows evenly from ring to ring.** Outside them all it is the table's first, and in the
  innermost its last.
- **Where lights overlap, the brighter one counts.** They don't add up.
- **`step` is the size of the blocks at a light's edge.** A step of 2 or more often looks better than a smooth circle,
  as it goes with the pixels of the art. A block is lit if its middle is in reach.
- **A light with an `ry`** reaches that far up and down, and `r` to the sides. That is a pool of light on ground
  seen at a slant.
- **`gfx.clip` limits it.** Set it to the part of the screen that is dark, such as one room of several.
- **For a light that flickers,** change its `r` a little from frame to frame.

## Fading to black, or bands of color

The game above has two levels, and between two levels `relight` draws a pattern of both. So four rings give a
quarter, a half and three quarters of black, whatever the palette is.

The other look is bands, each with colors of its own, as in
[Lamplighter](https://github.com/dithrkit/dithr/tree/main/examples/lamplighter). For that the palette holds
the game's colors several times over, darker each time. With 4 banks of 64 colors, the first one the
brightest, draw with the first bank only, and let the table move the colors to the others:

```ts
const table = new Uint8Array(4 * 256);
for (let level = 0; level < 4; level++) {
    for (let color = 0; color < 256; color++) {
        // Color 0 and the colors that are darker already stay as they are
        const moves = color > 0 && color < 64;
        table[level * 256 + color] = moves ? color + (3 - level) * 64 : color;
    }
}
gfx.shades(table, 4, 1, false); // false: no pattern between two levels
```

Three rings then match the three lit levels: `gfx.relight(lights, [0.95, 0.77, 0.56], 2)`.

If your palette has some dark colors but no banks, `makeShades` in
[the first-person guide](perspective.md#a-lit-room) finds the nearest color for each level.

## Things that glow

A color that every level of the table leaves as it is doesn't get darker. Keep a few palette colors for
that, and mushrooms, eyes or embers shine wherever they are, in the order you drew them.

## What it leaves to the game

- **Walls don't stop the light.** Hide what the player can't see by not drawing it.
- **There is one order: draw, light, draw on top.** What is drawn on top is not lit. To light a monster that
  walks on top by the place it is in, find how near it is to a light, and use `gfx.pal` for its colors.
- **Whether a place is lit** is for the game to know, such as for a monster that keeps out of the light. The
  distance to each light tells: `math.dist(x, y, light.x, light.y) < light.r * 0.95`.
- **Colored light.** `relight` uses only the first of the table's tints.

## Speed

The cost grows with the size of the screen, and a little with the lights. On an M3 Pro, 8 lights at 320×180
take 0.05 ms. In Chromium, 640×480 with 32 large lights takes 0.37 ms.
