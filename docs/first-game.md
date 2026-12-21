# Your first game

This guide makes a small game from nothing, all of it in the editor: you draw
three sprites, paint a room, write about 70 lines of TypeScript, and make a
sound and a tune. Then you export it for the browser. It takes about half an
hour.

![The finished game: a room of brick walls, with coins to collect](first-game/game.png)

The game is Coin Room. You walk around a room and pick up every coin.

You need [Node.js](https://nodejs.org/) 22.14 or newer, and nothing else.
[Getting Started](getting-started.md) has more about each command used here, and
[The Editor](editor.md) more about each tab. On a Mac, Ctrl is Cmd.

- [1. Make the project](#1-make-the-project)
- [2. Draw the sprites](#2-draw-the-sprites)
- [3. Paint the room](#3-paint-the-room)
- [4. Write the game](#4-write-the-game)
- [5. A sound for the coins](#5-a-sound-for-the-coins)
- [6. Music](#6-music)
- [7. Share it](#7-share-it)
- [Where to go next](#where-to-go-next)

## 1. Make the project

```bash
npm create @dithrkit coin-room
cd coin-room
npm install
npm start
```

`npm start` opens the project in the editor. It has seven tabs along the top:
CODE, FONT, SPRITES, MAP, SFX and MUSIC edit the game, and GAME plays it.

Press **F5**, or RUN. The game plays on the GAME tab and says `hello, dithr!`.
The game now has the keyboard. Press **Esc** to get it back, or Shift+F5 to stop
the game.

You never have to save a picture, a map or a sound: the editor saves them half a
second after you stop. Only code waits for Ctrl+S.

## 2. Draw the sprites

Go to the **SPRITES** tab. A sprite is a small picture, 8 by 8 pixels here, and
SHEET at the right holds all of them. Each has a number, counted from 0. This
game leaves sprite 0 empty and starts at sprite 1.

![The Sprites tab, with the player drawn as sprite 1](first-game/sprites.png)

1. **The player.** In SHEET, click the second square, which is sprite 1. Click a
   color in PALETTE, then draw on CANVAS with the left button. The right button
   erases. Draw anything you like that fills most of the square.
2. **A wall.** Click the third square of SHEET, sprite 2, and draw a block of
   bricks or stone.
3. **Make the wall solid.** With sprite 2 still chosen, click **0** under Flags
   in SPRITE. A flag is a yes or a no that your code can ask about. Flag 0 will
   mean "you can't walk through this". If you like, press NAMES… and call
   flag 0 `solid`, so that the button says what it is for.
4. **A coin.** Click the fourth square, sprite 3, and draw a coin.

Ctrl+Z takes back a stroke. F1 walks you through everything on the tab.

## 3. Paint the room

Go to the **MAP** tab. A map is a grid of tiles, and each tile is one of your
sprites. A new project has no map, so press `+ NEW`. Name it `room`, make its
size 40 × 22 tiles, and press CREATE. That is the size of the game's screen:
40 tiles of 8 pixels are 320 pixels across.

![The Map tab, with walls and coins painted](first-game/map.png)

1. **Show the whole map.** Press **FIT**, beside Zoom over the map's corner, or
   the **0** key.
2. **Fill it with wall.** Click the wall in SHEET. Press **R** for the rectangle
   tool, and drag from one corner of the map to the opposite one.
3. **Empty the inside.** The right button paints with nothing, so it erases.
   Drag with the right button from the cell inside one corner to the cell
   inside the opposite corner. A wall one tile thick is left around the room.
4. **Add walls inside.** Press **B** for the pen and paint a few walls with the
   left button. Leave the cell inside the top left corner empty: the player
   starts there.
5. **Put the coins down.** Click the coin in SHEET and click wherever you want
   one. Check that each can be reached.

## 4. Write the game

Go to the **CODE** tab and open `src/main.ts` in FILES, at the left. Replace
all of it with this:

```ts
const TILE = 8; // the size of a tile, in pixels
const SOLID = 0; // the flag you named "solid" on the Sprites tab
const PLAYER = 1; // the player's sprite, by its number on the sheet
const COIN = 3 + 1; // a cell of the map holds a sprite's number plus one: 0 is an empty cell
const SPEED = 60; // pixels a second

// The player starts in the cell inside the top left corner
let x = TILE;
let y = TILE;
let coins = 0;

/** Whether the player, 8 by 8 pixels with its corner at (px, py), touches no wall. */
function free(px: number, py: number): boolean {
    const x0 = math.flr(px / TILE);
    const y0 = math.flr(py / TILE);
    const x1 = math.flr((px + TILE - 1) / TILE);
    const y1 = math.flr((py + TILE - 1) / TILE);

    return (
        !map.flag(x0, y0, SOLID) &&
        !map.flag(x1, y0, SOLID) &&
        !map.flag(x0, y1, SOLID) &&
        !map.flag(x1, y1, SOLID)
    );
}

export function _init(): void {
    // Count the coins that are on the map
    coins = 0;
    for (let cy = 0; cy < map.height(); cy++) {
        for (let cx = 0; cx < map.width(); cx++) {
            if (map.get(cx, cy) === COIN) coins++;
        }
    }
}

export function _update(dt: number): void {
    const step = SPEED * dt;
    let dx = 0;
    let dy = 0;

    if (input.btn('left')) dx -= step;
    if (input.btn('right')) dx += step;
    if (input.btn('up')) dy -= step;
    if (input.btn('down')) dy += step;

    // One direction at a time, so that the player slides along a wall
    if (free(x + dx, y)) x += dx;
    if (free(x, y + dy)) y += dy;

    // Take the coin under the middle of the player
    const cx = math.flr((x + TILE / 2) / TILE);
    const cy = math.flr((y + TILE / 2) / TILE);

    if (map.get(cx, cy) === COIN) {
        map.set(cx, cy, 0);
        coins--;
    }
}

export function _draw(): void {
    gfx.cls(0);

    // The screen can be larger than the room: draw the room in the middle of it
    cam.set(
        -math.flr((sys.width() - map.width() * TILE) / 2),
        -math.flr((sys.height() - map.height() * TILE) / 2),
    );
    map.draw(0, 0, 0, 0);
    gfx.spr(PLAYER, math.flr(x), math.flr(y));
    cam.reset();

    gfx.print(coins > 0 ? `coins left: ${coins}` : 'you got them all!', 4, 4, 7);
}
```

Press **F5**. Walk with the arrow keys or WASD, and pick up the coins. A gamepad
works too.

What the code does:

- **The three functions that dithr calls.** `_init` runs once when the game
  starts, `_update` 60 times a second with the time since the last one, and
  `_draw` after it, to draw the frame. They are exported so that dithr finds
  them.
- **The API needs no imports.** `gfx` draws, `map` reads and changes the map,
  `input` reads the controls, `cam` moves the view, and `sys` and `math` are
  helpers. Type `gfx.` and the editor lists what it has; API HELP, at the right,
  explains the function the caret is on.
- **`input.btn('left')`** is true while a control for `left` is held. Which keys
  and buttons that means is under BUTTONS on the CART page of SETTINGS
  (Ctrl+,): a new project maps the arrow keys, WASD and a gamepad.
- **`map.flag(cx, cy, SOLID)`** asks whether the sprite in a cell of the map has
  flag 0, which you set on the wall. `free` asks it for the four corners of the
  player.
- **`map.get(cx, cy)`** gives the tile in a cell. It is the sprite's number
  **plus one**, because 0 means an empty cell: the coin, sprite 3, reads as 4.
  The Map tab calls it tile 3, after the sprite.
- **`map.set(cx, cy, 0)`** empties the cell where a coin was. The game changes
  its own copy of the map, so the coins are back the next time you play, and
  your project is never changed by playing.
- **`sys.width()` and `sys.height()`** are the size of the screen. A new project
  lets the screen grow to the shape of the window, so the code asks instead of
  assuming 320 by 180, and puts the room in the middle.

The editor looks for mistakes when the code is saved, and F5 saves it. A
mistake then has a wavy red line under it, and PANEL, at the bottom right, lists
what is wrong. F8 goes to the next problem.

Now change something while the game is there. Go to the SPRITES tab, draw on
the player, and come back to GAME: the game has the new picture, and went on
from where it was. Change `SPEED` on the CODE tab and press Ctrl+S, and the
game loads the new code.

## 5. A sound for the coins

Go to the **SFX** tab. A sound is up to 32 notes, played one after another.

![The SFX tab, with a sound of three notes named coin](first-game/sfx.png)

1. Sound `000` is chosen. In BRUSH, click the wave **3 square**.
2. Drag in the large area to draw two or three notes, each higher than the one
   before. Higher on the screen is a higher pitch. The right button clears a
   note.
3. In SOUND, set **Speed** to 4, so that the notes are short, and type `coin` as
   its **Name**.
4. Press **Space** to hear it.

Now play it when a coin is taken. On the CODE tab, add one line to `_update`:

```ts
if (map.get(cx, cy) === COIN) {
    map.set(cx, cy, 0);
    coins--;
    sfx.play('coin');
}
```

Press F5 and take a coin.

## 6. Music

Music is made of sounds too. A pattern plays up to four sounds at the same time,
one on each channel.

1. **Draw a tune.** On the SFX tab, click sound `001` in SOUNDS. Choose the wave
   **0 triangle**, and draw a tune over all 32 notes, with gaps where you like.
   Speed 12 to 16 suits a tune. Space plays it.
2. **Put it in a pattern.** Go to the **MUSIC** tab. Click `001` in SOUNDS, at
   the right, then click the lane of **CH0**.
3. **Name the pattern.** In PATTERN, type `theme` as its Name.
4. **Make it go round.** Under "When it ends", choose **back to the loop, at
   000**. PLAY lets you hear it.

![The Music tab: a tune on the first channel and a bass on the second](first-game/music.png)

For a second voice, draw another sound, such as a few low notes as sound `002`,
and put it in the lane of CH1.

Start the music when the game starts. On the CODE tab, add one line at the end
of `_init`:

```ts
    mus.play('theme');
}
```

Press F5: that is the whole game.

## 7. Share it

Open SETTINGS (Ctrl+,) and go to its CART page. EXPORT, the last pane of the
page, has a row for each thing the game can be made into. Press EXPORT on the
Web page row.

![The CART page of SETTINGS: the Web page row of EXPORT says what it wrote](first-game/export.png)

The row then says what it wrote: `build/web/`, a folder with a page, the player
and your game. SHOW, at the end of the row, opens that folder. Upload it as it
is to any web host, such as itch.io or GitHub Pages, and anyone can play in a
browser.

To try the page before you upload it, open a second terminal in the project's
folder:

```bash
npx dithrkit serve
```

It serves the folder at `http://localhost:8080`.

The other rows are other ways to share the game:

- **Cart file** is one file, `build/<title>.dithr`, for anyone who has dithr.
- **Cartridge** is the same file in a picture of a cartridge.
- **Desktop** is a program for the system you are on, with the game beside it.

The game's title is on the same page, which writes it into `cart.json`.

> Each row is a command too, for a terminal or a script:
> `npx dithrkit export --web`, `--cart`, `--png` and `--desktop`. See
> [the commands](cli.md), which can also make the desktop program for another
> system.

## Where to go next

- **Make it a game you can lose.** Add a timer with `sys.time()`, or an enemy
  that walks between two walls.
- **Start the player where you say.** On the MAP tab, add a layer of objects in
  LAYERS, draw an object on it and name it `start`. `map.object('start')` gives
  your code its place.
- **Animate the player.** Draw a second frame as another sprite, and choose
  between the two by `sys.time()`.
- **A second room.** `+ NEW` in MAPS makes another map, and `map.load(name)`
  goes to it.
- Read the code of [Lamplighter](../examples/lamplighter), which is this kind of
  game grown up: its art, map, sounds and music were all made in the editor.
- Look things up in [The Editor](editor.md) and the
  [API Reference](api-reference.md).
