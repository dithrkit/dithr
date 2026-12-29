# First-Person and Mode 7 Views

dithr draws in 2D, but `gfx.tline` draws a line of pixels from a texture, and rows and
columns of such lines make a floor, a ceiling and walls. This page has a small lit room and a race
track to copy, and what to know about light, sprites and speed.

- [A lit room](#a-lit-room)
- [How the picture is made](#how-the-picture-is-made)
- [Looking round with the mouse](#looking-round-with-the-mouse)
- [Light](#light)
- [Sprites](#sprites)
- [Water](#water)
- [A Mode 7 floor](#a-mode-7-floor)
- [Speed](#speed)

## A lit room

![A brick room with pillars in first person. The tiles of the floor are bright near a lamp and dark in the shadow of a pillar](first-person/room.png)

The arrow keys walk and turn. The game has two files and no assets: it draws its textures when it
starts. It fills 320×180 pixels, so set `"scaleMode": "letterbox"` in `cart.json`: a new project's
`"expand"` makes the screen larger in a window of another shape. The first file has a function to
keep. It makes the table of colors that light needs, from any palette:

```ts
// src/light.ts
/** For each of 2 or more levels of light, the palette color nearest to each color in that light */
export function makeShades(palette: number[], levels: number, tints: number[]): Uint8Array {
    const table = new Uint8Array(tints.length * levels * 256);
    const parts = (rgb: number) => [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
    const colors = palette.map(parts);
    tints.map(parts).forEach((light, tint) => {
        for (let level = 0; level < levels; level++) {
            const power = level / (levels - 1);
            colors.forEach((color, index) => {
                let best = Infinity;
                colors.forEach((other, i) => {
                    let far = 0;
                    for (let k = 0; k < 3; k++)
                        far += (other[k] - (color[k] * light[k] * power) / 255) ** 2;
                    if (far < best) {
                        best = far;
                        table[(tint * levels + level) * 256 + index] = i;
                    }
                });
            });
        }
    });
    return table;
}
```

The second is the game:

```ts
// src/main.ts
import { makeShades } from "./light";

const ROOM = [
    "############",
    "#..........#",
    "#..#....#..#",
    "#..........#",
    "#..........#",
    "#..#....#..#",
    "#..........#",
    "############",
];
const SIZE = 12; // cells along a side of the light map
const TORCHES = [
    { x: 5.5, y: 4, power: 1.5 },
    { x: 1.6, y: 1.6, power: 0.7 },
];
const wall = (x: number, y: number) => ROOM[Math.floor(y)]?.[Math.floor(x)] !== ".";

// Black, then 15 shades each of stone and of brick
const palette = [0];
for (const rgb of [0xffd2a0, 0xe0683c]) {
    for (let shade = 1; shade <= 15; shade++) {
        const part = (up: number) => Math.round((((rgb >> up) & 255) * shade) / 15) << up;
        palette.push(part(16) | part(8) | part(0));
    }
}
const STONE = 0;
const BRICK = 15;

const player = { x: 1.4, y: 3.2, angle: 0.35 };
const POINTS = 8; // points of light along a cell
const lightMap = new Uint8Array(SIZE * POINTS * SIZE * POINTS);

/** Can light go straight from one place to the other? */
function clear(x0: number, y0: number, x1: number, y1: number) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 16);
    for (let i = 1; i < steps; i++) {
        if (wall(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps)) return false;
    }
    return true;
}

export function _init(): void {
    palette.forEach((rgb, i) => gfx.palSet(i, rgb));

    // Two textures of 64×64, side by side: bricks and floor tiles
    gfx.sheetCreate(128, 64, 8, 8);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const grain = (x * 7 + y * 13) % 5 === 0 ? 1 : 0;
            const along = (x + (y & 16 ? 16 : 0)) % 32;
            const gap = y % 16 === 15 || along === 31;
            const edge = y % 16 === 0 || along === 0 ? 3 : 0;
            gfx.sset(x, y, gap ? STONE + 3 : BRICK + 12 + edge - grain);
            const seam = x % 32 === 0 || y % 32 === 0;
            const tile = (x & 32) === (y & 32) ? 13 : 10;
            gfx.sset(64 + x, y, STONE + (seam ? 4 : tile));
        }
    }

    gfx.shades(makeShades(palette, 12, [0xffffff]), 12);

    // The light on the floor, 8 points a cell, with the shadows of the walls
    for (let j = 0; j < SIZE * POINTS; j++) {
        for (let i = 0; i < SIZE * POINTS; i++) {
            const x = (i + 0.5) / POINTS;
            const y = (j + 0.5) / POINTS;
            let light = 0.12;
            for (const torch of TORCHES) {
                const far = Math.hypot(torch.x - x, torch.y - y);
                if (!wall(x, y) && clear(x, y, torch.x, torch.y))
                    light += torch.power / (1 + 0.5 * far * far);
            }
            lightMap[j * SIZE * POINTS + i] = Math.min(255, light * 255);
        }
    }
    gfx.lightMap(SIZE * POINTS, SIZE * POINTS, lightMap);
}

export function _update(dt: number): void {
    const turn = (key.btn(key.RIGHT) ? 1 : 0) - (key.btn(key.LEFT) ? 1 : 0);
    const walk = (key.btn(key.UP) ? 1 : 0) - (key.btn(key.DOWN) ? 1 : 0);
    player.angle += turn * dt * 2.5;
    const x = player.x + Math.cos(player.angle) * walk * dt * 2;
    const y = player.y + Math.sin(player.angle) * walk * dt * 2;
    if (!wall(x + Math.sign(x - player.x) * 0.2, player.y)) player.x = x;
    if (!wall(player.x, y + Math.sign(y - player.y) * 0.2)) player.y = y;
}

export function _draw(): void {
    const cos = Math.cos(player.angle);
    const sin = Math.sin(player.angle);

    // The floor below the horizon and the ceiling above it, one row at a time
    gfx.tex(64, 0, 64, 64);
    gfx.lightFrom(-0.5, -0.5, POINTS / 64);
    for (let y = 90; y < 180; y++) {
        const far = 80 / (y - 89.5); // cells
        const right = far / 160; // cells from one pixel of the row to the next
        const u = (player.x + cos * far + sin * right * 159.5) * 64; // the left end of the row
        const v = (player.y + sin * far - cos * right * 159.5) * 64;
        gfx.tline(0, y, 319, y, u, v, -sin * right * 64, cos * right * 64);
        gfx.tline(0, 179 - y, 319, 179 - y, u, v, -sin * right * 64, cos * right * 64);
    }

    // The walls over both, one column at a time
    gfx.tex(0, 0, 64, 64);
    for (let x = 0; x < 320; x++) {
        const across = (x - 159.5) / 160;
        const wallHit = cast(player.x, player.y, cos - sin * across, sin + cos * across);
        const half = 80 / wallHit.far;
        const top = Math.round(90 - half);
        const bottom = Math.round(90 + half) - 1;
        gfx.light(lightAt(wallHit.x, wallHit.y));
        gfx.tline(x, top, x, bottom, wallHit.u * 64, 0, 0, 64 / (bottom - top + 1));
    }
}

/** Follow a ray from cell to cell until it meets a wall */
function cast(x: number, y: number, dx: number, dy: number) {
    let cellX = Math.floor(x);
    let cellY = Math.floor(y);
    let nextX = (dx > 0 ? cellX + 1 - x : x - cellX) / Math.abs(dx);
    let nextY = (dy > 0 ? cellY + 1 - y : y - cellY) / Math.abs(dy);
    let far = 0;
    let side = false;
    while (!wall(cellX, cellY)) {
        side = nextX < nextY;
        if (side) {
            far = nextX;
            nextX += 1 / Math.abs(dx);
            cellX += Math.sign(dx);
        } else {
            far = nextY;
            nextY += 1 / Math.abs(dy);
            cellY += Math.sign(dy);
        }
    }
    // Just in front of the wall, where the floor's light is
    const hitX = x + dx * (far - 0.05);
    const hitY = y + dy * (far - 0.05);
    const u = side ? y + dy * far : x + dx * far;
    return { far, x: hitX, y: hitY, u: u - Math.floor(u) };
}
const lightAt = (x: number, y: number) =>
    lightMap[Math.floor(y * POINTS) * SIZE * POINTS + Math.floor(x * POINTS)];
```

## How the picture is made

- **A floor is made of rows.** Every pixel in a row of the screen is equally far away, so the floor's
  texture moves by the same step from one pixel to the next. That is what `du, dv` are. The
  ceiling is the same rows, upside down.
- **A wall is made of columns.** A ray for each column of the screen finds the wall, and the nearer it
  is, the taller the column. It may be taller than the screen: what is off the screen costs
  nothing.
- **The rows go first and the columns over them.** Then no pixel has to be tested. A frame of this
  room is about 800 calls.
- **Draw a texture smaller for what is far away.** One of 64×64 seen from afar shows one pixel in ten and
  flickers. Put halves and quarters of it on the sheet too, and pick one by the
  distance. For a half, halve `u, v, du, dv`, and double the `step` of `gfx.lightFrom`, as its light
  is counted in pixels of the texture.

## Looking round with the mouse

`mouse.setLocked` hides the pointer and gives the game all of the mouse's movement. Ask for it on a
click, and turn while the game has it. In `_update` of the room:

```ts
if (mouse.btnp()) mouse.setLocked(true);
if (mouse.locked()) player.angle += mouse.dx() * 0.002;
```

Don't multiply by `dt`: `mouse.dx` is how far the mouse went in this frame, not a speed. Let the player choose
the 0.002, as mice differ.

Esc ends the lock, and the player may also go to another window. So show "click to look", or your pause
menu, while `mouse.locked()` is `false`. On a phone it always is: keep a way to turn by touch
or keys. [The API reference](api-reference.md#locking-the-mouse) has the rest.

To look up and down, move the horizon: draw the picture around another row than 90. The walls stay
upright, which looks right for small angles.

## Light

Light is a table and a number. `gfx.shades(table, levels)` says which color each color becomes in
each level of light, and `gfx.light(level)` how much light there is, from 0 to 255. Only
`tline` is lit by it: for a scene of sprites and maps there is `gfx.relight`, in
[Light for 2D Games](light.md).

- **`makeShades` picks the nearest color in the palette.** So the palette needs dark shades of the
  colors you use. Call it once, when the game starts. For a palette of 256 colors and 12 levels it takes
  about 0.2 seconds on an M3 Pro, and as long again for each further tint. A phone may take several
  times that, and a game that works for more than 5 seconds without a pause is stopped.
- **A light between two levels is a pattern of both.** With 10 to 16 levels the pattern shows, and the
  light looks smooth. With 64 you hardly see it, and the light falls off in bands.
  `gfx.shades(table, levels, 1, false)` turns it off.
- **`gfx.light` is one light for the whole line.** That is enough for a column of wall.
- **`gfx.lightMap` is a picture of the light**, for lines that cross light and shadow, as a row of floor
  does. `gfx.lightFrom(x, y, step)` places it: here the texture has 64 pixels a cell and
  the map 8 points, so `step` is 8 / 64.
- **One map holds the whole game's light.** Put the ceiling next to the floor, and the walls below, and
  call `gfx.lightFrom` with another place for each. Light is blended from one point to the next, so
  give each part a border of one point that repeats its own edge. Otherwise the light of its
  neighbor shows along it.
- **For a fire that flickers**, change the array and call `gfx.lightMap` again. That may be each frame.
- **Light of another color is a tint.** Give `makeShades` several, such as `[0xffd0a0, 0xffffff, 0xa0c0ff]`
  for warm, plain and cold, and `gfx.shades` their number. `gfx.light(level, 255)` is then cold.

A game may look at its own array to know how light a place is, as `lightAt` does here for the
walls, or as an enemy may that sees you only in the light.

## Sprites

A creature or a pillar is a picture that always faces the player. Draw it a column at a time, and
leave out the columns behind a wall. For that, keep how far the wall is in each column when you
draw the walls: `walls[x] = wallHit.far`.

This goes after them, for a picture of 32×32 on the sheet:

```ts
const dx = thing.x - player.x;
const dy = thing.y - player.y;
const far = dx * cos + dy * sin; // straight ahead, as cast measures it
if (far > 0.1) {
    const size = 160 / far; // pixels a cell is wide and tall
    const left = Math.round(160 + ((dy * cos - dx * sin) * 160) / far - size / 2);
    const top = Math.round(90 - size / 2);
    const bottom = Math.round(90 + size / 2) - 1;
    gfx.tex(128, 0, 32, 32); // where its picture is on the sheet
    gfx.light(lightAt(thing.x, thing.y));
    for (let x = Math.max(0, left); x < Math.min(320, left + size); x++) {
        if (walls[x] < far) continue;
        gfx.tline(x, top, x, bottom, ((x - left) * 32) / size, 0, 0, 32 / (bottom - top + 1));
    }
}
```

Draw the farthest first. Color 0 is transparent, as in `gfx.spr`.

## Water

A puddle is a color of the floor that is transparent (`gfx.palt`). Before the floor, draw what it shows:
the walls again, upside down below their lower edge, with a darker table in `gfx.shades`. The
floor then covers all of it but the puddles.

## A Mode 7 floor

![A red car behind the starting line of a gray road with red and white edges, which bends to the right through green fields to the horizon](first-person/mode7.png)

A race track seen from above and behind is the floor of the room without the walls, with the horizon
higher up. After `gfx.texMap()`, `gfx.tline` draws from a map, so the track can be as large as a map.
The arrow keys drive the car. Copy this over `src/main.ts` of a new project, and set
`"scaleMode": "letterbox"` as for the room:

```ts
// src/main.ts
const CELLS = 80; // the track's map is this many tiles along each side
const HORIZON = 64; // the row of the screen where the ground ends
const EYE = 26; // how high the camera is, in pixels of the map
const BEHIND = 44; // how far it is behind the car
const GRASS = 1; // the tiles, as map.set takes them: sprite 0 is tile 1
const KERB = 3;
const ROAD = 5;
const LINE = 6;

const car = { x: 0, y: 0, angle: Math.PI / 2, speed: 0, steer: 0 };

/** The middle of the road at a part of the way round, in tiles */
function road(part: number): { x: number; y: number } {
    const angle = part * Math.PI * 2;
    const far = 27 + 7 * Math.sin(angle * 3);
    return { x: CELLS / 2 + Math.cos(angle) * far, y: CELLS / 2 + Math.sin(angle) * far };
}

/** Put a tile in the cells less than `size` from the middle of the road, all the way round */
function pave(size: number, tile: (x: number, y: number) => number): void {
    for (let part = 0; part < 1; part += 1 / 400) {
        const at = road(part);
        for (let y = Math.ceil(at.y - size); y < at.y + size; y++) {
            for (let x = Math.ceil(at.x - size); x < at.x + size; x++) {
                if (Math.hypot(x - at.x, y - at.y) < size) map.set(x, y, tile(x, y));
            }
        }
    }
}

export function _init(): void {
    // Six tiles of one color each, with a few specks, and the checks of the starting line
    gfx.sheetCreate(48, 8, 8, 8);
    const colors = [11, 3, 8, 7, 5, 7];
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 48; x++) {
            const tile = x >> 3;
            const check = tile === LINE - 1 && ((x >> 2) + (y >> 2)) % 2 === 0;
            const speck = tile === ROAD - 1 && (x * 5 + y * 3) % 23 === 0;
            gfx.sset(x, y, check ? 1 : speck ? 13 : colors[tile]);
        }
    }

    map.create(CELLS, CELLS, "track");
    for (let y = 0; y < CELLS; y++) {
        for (let x = 0; x < CELLS; x++) map.set(x, y, GRASS + (((x >> 2) + (y >> 2)) % 2));
    }
    pave(5, (x, y) => KERB + (((x >> 1) + (y >> 1)) % 2));
    pave(4, () => ROAD);
    const start = road(0);
    for (let x = Math.ceil(start.x - 4); x < start.x + 4; x++)
        map.set(x, Math.floor(start.y), LINE);
    car.x = start.x * 8;
    car.y = start.y * 8 - 12;
}

export function _update(dt: number): void {
    const gas = (key.btn(key.UP) ? 1 : 0) - (key.btn(key.DOWN) ? 1 : 0);
    const turn = (key.btn(key.RIGHT) ? 1 : 0) - (key.btn(key.LEFT) ? 1 : 0);
    // Off the road the car is slow
    const tile = map.get(Math.floor(car.x / 8), Math.floor(car.y / 8)) ?? 0;
    const most = tile >= KERB ? 170 : 50;
    const wish = gas > 0 ? most : gas < 0 ? -30 : 0;
    car.speed += (wish - car.speed) * Math.min(1, dt * (gas === 0 ? 0.8 : 1.5));
    car.steer += (turn - car.steer) * Math.min(1, dt * 8);
    car.angle += car.steer * dt * Math.min(1.7, car.speed / 40);
    const x = car.x + Math.cos(car.angle) * car.speed * dt;
    const y = car.y + Math.sin(car.angle) * car.speed * dt;
    car.x = Math.max(0, Math.min(CELLS * 8 - 1, x));
    car.y = Math.max(0, Math.min(CELLS * 8 - 1, y));
}

export function _draw(): void {
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);

    // Sky, and plain grass, which stays where the map has no tile
    gfx.rectfill(0, 0, 319, HORIZON - 1, 12);
    gfx.rectfill(0, HORIZON, 319, 179, 3);

    // The ground: every row below the horizon is one line through the map
    gfx.texMap();
    for (let y = HORIZON + 3; y < 180; y++) {
        const far = (EYE * 160) / (y + 0.5 - HORIZON); // how far this row is from the camera
        const step = far / 160; // one pixel to the right on the screen, in the map
        const u = car.x + cos * (far - BEHIND) + sin * step * 159.5; // the left end of the row
        const v = car.y + sin * (far - BEHIND) - cos * step * 159.5;
        gfx.tline(0, y, 319, y, u, v, -sin * step, cos * step);
    }

    // The car stands BEHIND away from the camera
    const y = Math.round(HORIZON + (EYE * 160) / BEHIND);
    const lean = Math.round(car.steer * 3);
    gfx.rectfill(142, y - 9, 149, y, 0);
    gfx.rectfill(170, y - 9, 177, y, 0);
    gfx.rectfill(144 + lean, y - 15, 175 + lean, y - 4, 8);
    gfx.rectfill(149 + lean * 2, y - 23, 170 + lean * 2, y - 16, 2);
    gfx.rectfill(151 + lean * 2, y - 21, 168 + lean * 2, y - 17, 12);
    gfx.rectfill(146 + lean, y - 12, 150 + lean, y - 10, 10);
    gfx.rectfill(169 + lean, y - 12, 173 + lean, y - 10, 10);
}
```

- **Paint your own track on the MAP tab.** This game makes its tiles and its map when it starts, so
  that it needs no assets. With a map in the project, `_init` only has to put the car on the road:
  `gfx.texMap()` draws the map in use. Give the sprites of the road a flag, and ask
  `map.flag` in place of `map.get`.
- **`u` and `v` are pixels of the map,** and so is the car's place: divided by the size of a tile, it
  is the cell that `map.get` and `map.flag` take. That is how the car knows it is off the road.
- **The map does not repeat.** An empty cell and what is outside the map draw nothing. This is why
  the game fills the screen with sky and grass first.
- **Rows close to the horizon skip most of the map** and flicker as the car moves. The game leaves out
  the first three. With `gfx.shades`, `gfx.light` can also fade the rows near the horizon into haze.
- **Trees, signs and other cars** are sprites, placed as [Sprites](#sprites) shows. Without walls there
  is nothing to hide them, so draw them from the far ones to the near ones.

## Speed

- **Count calls, not pixels.** A view of 320×180 is about 0.5 ms of drawing, lit, on an M3 Pro. The
  cart's own work for each row, column and point of light is more.
- **Never look at single pixels.** A loop in the cart over every pixel of the screen, with `gfx.pset`
  or `gfx.poke`, costs over 10 ms in a browser.
- **Work out light that moves only where it moves**, and light that doesn't once.
- `gfx.tex`, `gfx.texMap`, `gfx.light` and `gfx.lightFrom` are cheap, and may be called for each line. `gfx.shades`
  and `gfx.lightMap` copy their arrays: call them a few times a frame at most.
