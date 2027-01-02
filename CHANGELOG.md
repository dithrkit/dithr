# Changelog

## Unreleased

### Migrating from 0.18

The cart format is 5. The editor saves a project as format 5, and dithr 0.18 and earlier refuse to
open one. Update everyone who works on the project with
`npm install --save-dev @dithrkit/sdk@latest`. Older projects and carts open as before.

### Added

- **3D scenes.** A cart can have scenes of blocks, half-size blocks, slopes, diagonal walls and flat tiles,
  with your sprites on them. `scene.look` places a camera, `scene.draw` draws the scene and `scene.spr` a
  sprite that stands in it, each hidden by what is in front. Light comes from the sky, the sun and up to 128
  lamps, and blocks throw shadows. [Scenes](docs/cart-format.md#scenes) says what is in a scene's file. A
  scene of 9,184 faces takes 2 to 4 ms a frame in the web player at 640×360, in Chrome on a Mac.
- **What a game needs to play in a 3D scene.** `scene.hits` says whether a box touches a wall, `scene.ray`
  what a line meets, `scene.pick` what is at a pixel and `scene.project` where a point is on the screen.
  `scene.move` and `scene.show` move, turn and hide parts, and `scene.set` and `scene.setTile` change blocks
  while the game runs. Only the light near a change is worked out again: 1.2 ms for a block in that scene,
  where all of it takes 47 ms. `scene.objects`, `object` and `objectsWith` are as on `map`.
- **Walking, lamps and shadows in a 3D scene.** `scene.walk` moves a player through the scene in one call: along
  walls, up and down slopes and steps, and down when nothing holds them. `scene.setObject` moves and changes the
  objects of a scene, also a lamp: a lantern of reach 3 takes about 0.7 ms a frame on an M3 Pro. `scene.shadow` draws a
  round shadow under a sprite.
- **A 3D tab in the editor** builds scenes. Press the grid or the side of a block to place the next one, drag
  for a wall or a floor, and paint each side with a tile of the sheet. Blocks are
  cubes, slopes, diagonal walls and half-size cubes. Make parts, move and turn them, say what a door turns about,
  and have one part stand in many places. Select many blocks at once to move, turn, copy, fill, paint or delete them. Place objects and lamps, with names and properties for your code, and
  see their light as you move them, in the game's own colors once it has run. Set its sky and its
  sun, from noon to a moonlit night. Walk through the scene to see it
  as a player does, and what would stop one. Rename, copy and delete scenes. It
  has undo and saving as the other tabs do. Stand flat tiles on the ground or hang
  them on walls, for fences, plants, signs and water. Hide what is above a level, to build in a house
  under its roof. Mark what has a flag, to see what is solid.
  SFX, MUSIC and GAME are now Ctrl+6, Ctrl+7 and Ctrl+8.
  [3D](docs/editor.md#3d) says how it works.
- **A stepper of the control kit takes numbers with a point** when its `step` has one, and `grain` lets a typed
  number be finer than a step.
- **`gfx.makeShades` makes the light's table from your palette**, for 3D scenes, lit lines and `gfx.relight`.
- **Curfew, a new example**: a small adventure in a 3D scene. The gate shut at dusk, the inn is behind it, and the
  key to its lever is somewhere in the village, among moths as large as your head. It plays with keys, a gamepad,
  a mouse or two thumbs. `make/village.js` builds its scene, block by block. Its code is under the MIT License,
  its art, scene and sound under CC BY-NC 4.0.
- **Puppy Capers, a new example**: a stealth game seen from above. Ruby, a cavapoo with a pink bow, robs a
  French museum while her cousin Mavee, a corgi, waits in the car for three minutes, and cousin Rory, a guard,
  looks the other way. Guards see as far as their lamps shine, hear her run, and can be lured with a baguette. Its code is
  under the MIT License, its art and sound under CC BY-NC 4.0.
  [Play it in the browser](https://dithrkit.com/dithr/puppy-capers/).

### Changed

- **Noise follows its note's pitch.** A low note rumbles and a high one hisses, and slide, vibrato, drop and
  the arpeggios are heard in it. Every noise note was the same white hiss before, whatever its pitch.
  **Your game's noise will sound different:** softer and lower, most of all in low notes. For the old hiss,
  set the note to B-7, the highest, and take off a slide, a drop or an arpeggio.
- Lamplighter's caverns have a longer tune, eleven of its sounds are new, and its gates take turns between two.
- Lamplighter's Moth Queen has a new tune, slower, lower and quieter than the old one, and four of the sounds
  in her fight are quieter.
- Cinderdeep's escape has a new tune that repeats after 55 seconds, not 9, and its hits, kills, fire bolts and
  blasts are quieter, so they no longer distort over the music.
- The snare in Ritekeeper's night tunes is a little brighter.
- The mothership's tune in Keybreaker no longer has a drum on the beat; its bass and cymbals stay.

### Performance

- Lamplighter no longer skips a frame when it digs a cavern. It digs a little in each frame while the title card
  shows: the slowest frame of a recorded game went from 19.0 ms to 5.8 ms in the web player, and from 11.0 ms to
  3.5 ms on a Mac. The caverns are the same.

### Fixed

- **`input.btnp` no longer misses a quick press.** A key, a button or a tap that went down and up between two
  frames was lost for actions, more often the lower the frame rate. `key.btnp` and the others already had it.
- **`synth.playNote` plays on the channel it is given.** All channels shared one note, so each note cut off the
  one before it. In Keybreaker, an explosion no longer cuts off the note of a key, nor a key an explosion.
  `synth.stop(channel)` also stops the note on that channel.
- **The editor deletes only the map it asked about.** When `cart.json` and a map file changed on disk while the
  MAP tab asked whether to delete a map, as when you check out another branch, DELETE could take another map and
  its file. Renaming, the settings of a map, and renaming or deleting a layer are safe from it too.
- **On a Mac, the editor no longer crashes as it opens** when its window was maximized the last time.

## 0.18.0

### Migrating from 0.17

The cart format is 4. The editor saves a project as format 4, and dithr 0.17 and earlier refuse to
open one. Update everyone who works on the project with
`npm install --save-dev @dithrkit/sdk@latest`. Older projects and carts open as before.

Two things about your game may need a look:

- **It opens with dithr's boot screen**, for about four seconds or until a press. To leave it out, turn off
  "Boot screen" on the CART page, or set `"bootScreen": false` in `display` in `cart.json`.
- **Letters past ASCII take up room.** A letter that a font does not have, such as an `é` in dithr's own, was a
  gap and is now a box with an X in it, and text with such letters has another width. Draw them in a font of
  your own on the FONT tab, or use other letters.

### Added

- **Games open with dithr's boot screen.** Stars come out, and a shooting star writes the logo to a chime,
  in about four seconds. Any key, button or tap skips it, and the game does not see that press. It shows in
  `dithrkit run`, in desktop exports and on web pages, and not in the editor or after a reload or
  `sys.restart()`. On a web page it plays while the game loads, and dots show when that takes over four seconds.
  "Boot screen" on the CART page, or `"bootScreen": false` in `display` in `cart.json`, leaves it out. A web
  shell of your own keeps its loading screen, unless you give its canvas `data-dithr-boot`.
- **`gfx.tline` draws a line of texture**, for first-person views, Mode 7 floors, water and warped
  backgrounds. `gfx.tex(x, y, w, h)` picks the part of the sprite sheet, which repeats, and
  `gfx.tline(x0, y0, x1, y1, u, v, du, dv)` draws a line from it that starts at `u, v` and moves on by
  `du, dv` a pixel. The rows and columns of a first-person view at 320×180 take 0.12 ms on an M3 Pro,
  without the cart's own work.
- **Light for `gfx.tline`.** `gfx.shades` takes a table of what each color becomes in each level of light,
  and in up to 8 tints. `gfx.light` lights a whole line, and `gfx.lightMap` with `gfx.lightFrom` lights it from a
  picture of the light, smoothly. Between two levels it draws a 4×4 pattern of both. The same view lit
  takes 0.45 ms.
- **`gfx.relight(lights, rings?, step?)` lights a 2D scene** that is drawn already: dark but for what the
  lights reach, by the table of `gfx.shades`. The light grows in rings, as bands of color or as a pattern
  that fades to black. A screen of 320×180 with 8 lights takes 0.05 ms on an M3 Pro.
- **A guide to [light for 2D games](docs/light.md)**, with a small dark room to copy.
- **`mouse.setLocked` locks the mouse to the game**, to look round with it. The pointer is hidden, and
  `mouse.dx` and `mouse.dy` count the mouse's own movement, with fractions and without an edge to stop at.
  `mouse.locked` says whether the game has it. Esc always ends the lock, on the web after the browser's
  own rules.
- **`gfx.texMap(layer?, slot?)` makes `gfx.tline` draw from a map**, so a Mode 7 track can be painted on
  the MAP tab. It draws the map in use, or the one given, in pixels of the map. The map does not repeat, and
  empty cells draw nothing. A screen of 320×180 from a map takes 0.19 ms on an M3 Pro.
- **A guide to [first-person and Mode 7 views](docs/perspective.md)**, with a small lit room and a race
  track to copy.
- **Letters past ASCII in a cart's fonts**, so a game can print French, Russian or Japanese. Each is
  one more line in the font's file, such as `"é": { "width": 4, "rows": "20 40 00 60 90 f0 80 70 00" }`, up to
  4096 in a font. A small letter that is missing uses its capital, as in ASCII. `sys.limit("maxFontLetters")` gives the most there can be.
- **The FONT tab draws them.** `+ ADD…` in LETTERS takes any text and adds the letters in it that the font
  does not have, or those of an alphabet: Western or Eastern Europe, Greek, Cyrillic or kana. They are gray
  until they are drawn. `é` can start from the font's own `e`, which shows faintly under it. Letters still to
  draw are in the font's file as `"more": "âçî"`, which the engine ignores.
- **The FONT tab says which letters the game needs.** It reads the texts in the game's code, but not its
  comments, counts the letters past ASCII that a font does not have, and lists them for you to add.
- **`sys.locales()`** gives the languages the player's system or browser is set to, the preferred one
  first, as in `["fr-CA", "en-US"]`.
- **The editor shows letters past ASCII.** Most accented letters, Greek and Cyrillic are readable in the
  code, in every field and in names, where they were a `?` or a box. A character that takes more room
  than one place in the code, such as `か`, is still a `?` there. In a game a letter still needs a font that has it.
- **A guide to [games in more than one language](docs/localization.md)**, with a small game to copy.
- **Lamplighter speaks five languages**: English, French, German, Spanish and Brazilian Portuguese. It
  starts in the player's own, and Left and Right or a tap at the bottom right of the title screen change
  it. It has two fonts, dithr's own letters with accents, which are MIT and may be copied into another game.
- **Knavefall, an example that is a solo card game.** A dungeon is a deck of cards, and each room deals four:
  face three of them and leave one for the next room. The rules are based on Scoundrel by Zach Gage and Kurt
  Bieg. Descent leads down three floors, with gold for kills in a row, a market of relics between the
  floors, and doors that each have a danger and a reward. Classic is one dungeon, and Daily is the same
  one for everybody that day, with a result to copy and share. It plays with a mouse, keys, a gamepad
  or a finger, also on a phone held upright. Its art and sound are under CC BY-NC 4.0.
- **Ritekeeper speaks the same five languages.** It starts in the player's own, and a button in Settings changes
  it. Its black letter has the accented letters too, and the dot of its small `i` and `j` is straight, so
  that it does not look like an accent.
- **Gravebell speaks them too**, with every sign, letter and villager. It starts in the player's own language,
  and a button in the title's OPTIONS changes it. Its text has new letters, larger and easier to read, in
  English as well. They are dithr's own with accents, and MIT.
- **Cinderdeep speaks them as well**, in its journal, its pack and all it says of a creature or a thing. It
  starts in the player's own language, and a button beside MUSIC on the title changes it. Its small text has
  new letters, larger and easier to read, in English as well: dithr's own with accents, and MIT.
- **Knavefall speaks them too**: its cards, relics, doors, rules and the daily result to share. It starts in
  the player's own language, and a button at the end of the title's second row changes it. Its small text is
  in narrower letters, in English as well: dithr's own with accents, and MIT.
- **The editor's pointer says what it can do.** It is a text beam over the code and every field, two
  arrows over an edge that drags, and four while the map is panned.
- **The editor can match the system's light or dark.** "Match the system" is the first line of THEME, in the
  settings: Light or Dark, and it changes when the system does. Dark is still what a new user gets.
- **The editor's title bar shows a `*` while something is not saved**, as in `* Coin Room - dithr editor`. The
  name changes when you give the game a new title.
- **The editor opens where you left it**, at the same size and maximized if it was, for each project. If its
  title bar would be out of reach, as after a monitor is unplugged, it opens in the middle of the main one. On
  Linux with Wayland only the size comes back.

### Changed

- dithr has a website, [dithrkit.com](https://dithrkit.com/), with an arcade to play the example games
  in. The games' own pages moved to `dithrkit.com/dithr/`, and their old addresses lead there. A game saved
  at `dithrkit.github.io` starts anew, as a browser keeps saves by the address.
- The "Made with Dithr" link under a game on the web leads to dithrkit.com instead of the code on GitHub. On
  the example games' pages, "All carts" leads to the arcade.
- The npm packages and the README of a new project lead to the guides on dithrkit.com, which are the ones for
  the newest release. They led to the files on GitHub, which can describe what is not released yet.
- **Lamplighter is redrawn.** Its tiles are 16×16 where they were 8×8, on a screen of 480×270, so the view
  shows less of the cavern at a time. A lamp's light now falls off in clear steps, each in colors of
  its own, and lights the rock, the water and whoever stands in it. The cavern, the lamplighter, the moths
  and the cartridge's cover are new, and on the title screen he runs through the dark with moths behind
  him.
- **Lamplighter fills a phone held upright**, and any other screen, in `expand` mode. Upright, its title and
  status strip have places of their own, and the camera leans toward the Moth Queen so that both she and the
  lamplighter show. Rock goes on past a cavern's edges, so a wide window no longer shows where it ends. At
  480×270 it looks as before.
- **Gravebell fills a phone held upright**, in `expand` mode. The view follows the apprentice across a room,
  and leans toward the Werewolf, Lord Mourne or the Banshee so that both show. Red arrows at the edges point to
  enemies out of view, and in a creature's den yellow ones to its bells and cold sconces. The status strip has
  two rows, and what is said and larger buttons are under the room. The title, the pages before a game, the
  ledger and the dawn have an upright layout too, and the phone can be turned at any time. On a wide screen
  the game is as it was.
- **Lamplighter has five stages, and a boss.** Four caverns, each larger than the last and with a color
  of its own, are dug anew for every game, by `src/cavern.ts`. Below them waits the Moth Queen, who dives
  at your light: she burns when a lit lamp is in her way. The old cavern is gone, and best times start
  anew. Oil jars have a bright outline and glint in the dark, the lamplighter goes behind a lamp or before
  it instead of over it, and he slips round the corners of the rock.
- **Gravebell says where to go next.** The pause box has the keeper's ledger, which tells how each of the
  three graves is and what to do now. The villagers have new lines after each burial, the burials themselves
  hint at the next place, and the stones drowned in the mere say why they cannot be walked. Black briar closes the
  bell tower until you have the lantern to burn it, as nobody could finish the tower without one. A
  saved game goes on as before.
- **Lamplighter's new art and map have a license of their own,** CC BY-NC 4.0, which does not allow
  commercial use. `examples/LICENSE.md` lists the files. Its older art, up to 0.17.0, stays MIT, as do
  its code and sound.
- **Cinderdeep is redrawn.** Light falls off in round steps from the lantern, fires, the hearth and
  the Warden, over near-black rock and water with a shore. Creatures stand up out of their cells,
  turn to where they go and lunge into a blow, and the Warden is five cells tall with its sword.
  The floors have three looks by depth: mossy slate, an old fortress with roots and claw marks, and
  basalt that glows in its cracks. The cover, the title screen, the icon and the lettering are new, and the
  sidebar shows the weapon and the armor. Its key list goes away after the first floor.
- **Cinderdeep's new art has a license of its own,** CC BY-NC 4.0, as Lamplighter's has. Its older art,
  up to 0.17.0, stays MIT, as do its code and sound.
- Text is drawn, measured and wrapped by character instead of by byte. `é` took the room of two letters
  and `か` of three, with nothing drawn. Now each takes the room of one, and `gfx.printWrapped` breaks a
  line between them.
- A character that a font does not have is a box with an X in it, in dithr's own fonts and in a cart's.
  Text in a game that had gaps there shows boxes. The no-break space (U+00A0) is a space, where
  `gfx.printWrapped` does not break the line.
- `first` in `gfx.font(sx, sy, charW, charH, first, count)` can be any character's code point:
  `gfx.font(0, 64, 8, 8, 0x410, 64)` uses a grid of Russian letters on the sprite sheet.

### Fixed

- A new version of a web game no longer hangs on "loading…" for somebody who still has the page of the
  old one open. The browser could put the old player's script together with the new player. The page now asks
  for both with their version in the address, `dithr.js?v=…`. This also works for the first upload over a
  game exported with 0.17.
- When the web player can't start, because one of its files is missing or it can't run the cart, the page
  says so instead of loading forever, and emits `dithr:error`.
- The FONT tab keeps fewer steps to undo for a font with thousands of letters. A hundred of them could use up
  the editor's memory and stop it. If saving fails as the editor closes, unsaved code is still kept.
- A game that hides the pointer with `mouse.hide()` no longer hides it over the editor around the game.
- Cinderdeep's vaults have their keys. None was ever placed, so no vault could be opened.
- The boxes at the end of a game of Cinderdeep are as wide as their text.
- Thick gas in Cinderdeep no longer hides the stairs and the items under it.
- A long message on the screen for a runtime error goes on to the next line where the screen ends. On a
  320-pixel screen the last 16 letters of each full line were past its edge.
- `sys.clipboardSet` did nothing in a browser, except that the cart could read the text back. It now writes to
  the browser's clipboard, from a press of a key, a button or a finger. A game still never reads the
  browser's clipboard.
- On a web page, `window.__dithrFramebufferWidth` and `window.__dithrFramebufferHeight` follow the screen of a
  game with `scaleMode: "expand"`. They kept the size it had when it started.
- Cinderdeep needs far less of a slow machine. Each step worked out the ways across the floor many times
  over, and a new floor was made in a single frame, which could break up the sound. With a browser slowed
  down four times, the middle frame of a walk takes 8 ms where it took 67 ms, and going to a new floor
  17 ms where it took 306 ms. A seed still makes the same dungeon.
- The first game of Cinderdeep after it is loaded is no longer always in the same dungeon.
- A function that calls itself without end no longer stops the web player for good in Chrome. The game gets a
  `RangeError`, as on the desktop. For that a script's stack in a browser is 256 KB instead of 512, and
  `sys.limit("jsStackKB")` says so. Functions can still call each other deeper there than on the desktop.
  An existing WASM build folder keeps the old limit until it is configured with `-U DTR_JS_STACK_KB`.
- Data nested very deep, such as a saved list where each item holds the next, no longer stops the web player
  for good either. In a browser `JSON.parse` and `JSON.stringify` take up to about 4,000 levels, and past that
  throw a `RangeError`. So does `flat(Infinity)` for a list that contains itself, and a file of a cart that is
  nested so deep is refused, as on the desktop. A reviver or a `toJSON` can go about 150 calls deep there.

### Performance

- **Games on the web need less time for each frame.** The web player's JavaScript engine is compiled for
  speed instead of size. A first-person test scene that is mostly script takes 8.1 ms a frame instead of 9.2 in
  Chromium, and 4.3 instead of 5.2 in Firefox, on an M3 Pro. The player is 76 KB larger to download, 654 KB
  gzipped.
- Lamplighter and Cinderdeep light their maps with `gfx.relight`, where they drew them again for every two rows
  of light. With several lamps lit a frame of Lamplighter is drawn in 0.17 ms where it took 1.5 ms,
  and one of Cinderdeep in 0.30 ms where it took 0.51 ms. The edges of the lights are a little rounder.
- Gravebell's dark rooms use `gfx.relight` too. A frame in one takes 0.13 ms to draw where it took 0.18 ms.

## 0.17.0

### Migrating from 0.16

Update a project with `npm install --save-dev @dithrkit/sdk@latest`. Two things may need a look:

- **The value of a tween's Promise.** `await tween.start(…).done` gives nothing now, where it gave the
  tween's `id`. Take `id` from what `tween.start` returns. `npm run typecheck` finds code that uses
  the value, as its type never had one.
- **What a web game does first.** It runs as soon as it is loaded, without sound until the
  player's first tap or key press. If yours goes straight into play or opens with music that has to be heard,
  give it a title screen that waits for the player. To have the page wait for a click as before,
  call `DithrWeb.openCart(DithrWeb.carts()[0], { waitForStart: true })` in a shell of your own, in a
  script right after `{{{ DITHR_SCRIPTS }}}`.

A shell of your own, from `dithrkit export --web --init-shell` or by hand, works as it is. To show the
new Install button in it, add `<button type="button" data-dithr-install hidden>Install</button>`.

### Added

- **Keybreaker, an example that teaches touch typing.** Enemy ships carry words, and each right key
  shoots a letter off. A short typing test finds where to start. Eight sectors then add the keys a few at a
  time, from the home row to capitals and punctuation, and their words use only the keys learned so
  far. The enemies come as fast as the player types, and keys that go badly come back more often.
  Every sector ends with a mothership that has whole sentences in its windows, and the flagship waits after
  the last one. There are three-minute patrols for a score, a ship's log that shows progress, and a
  cruise mode with no danger. It needs a real keyboard, and teaches QWERTY for now.
  [Play it in the browser](https://dithrkit.github.io/dithr/keybreaker/).
- **Each example has an address of its own.** On the project's GitHub Pages site,
  [Gravebell](https://dithrkit.github.io/dithr/gravebell/) is at `/dithr/gravebell/`, and so on, so
  you can share one game rather than the list. A link to it is previewed in a chat with the
  game's title, description and cover. The front page links to the games, and a game's page has
  **All carts** to go back. Saves made on the site are still there. A page of your own that lists several
  carts can give each a `page`, and a cart's page can say where the list is with `back`.
- **Web games can be installed.** A player can put a game on a phone's home screen, where it opens
  without the browser's bars: fullscreen on Android, and on an iPhone, which gives a page no real
  fullscreen, with only the status bar above it. The page has a button for it. On an iPhone the button
  says how, as a page can't install itself there. Every `dithrkit export --web` has this, and so has each example on
  the project's site. The installed game fills the window and has no toolbar. See
  [Installing a web export](docs/cli.md#installing-a-web-export).
- **Web games start without a connection** once they have been played with one, installed or not.
  While the site can be reached, the page loads as it did before, so a new version reaches players
  as soon as it did.
- **`web.icon` in `cart.json`** names a square PNG for the browser's tab and the home screen. Without one, a
  game has dithr's icon. Eight of the examples have their own. In the editor it is the Icon
  row on the CART page of SETTINGS, which lists the project's pictures that can be it.
- **Links to a web export show its title and description** in a chat.
- **`DithrWeb.isInstalled()`** says whether the game was opened as an app, and elements with
  `data-dithr-install` in a custom shell are the button.

### Changed

- **A web game starts as soon as it is loaded,** and shows its title screen, where it waited for a click before.
  Browsers still keep the sound off until the player taps or presses a key, so a crossed-out speaker
  is in the game's corner until then. The first tap turns the sound on wherever it lands, and the
  game gets it too. A page of your own can still have its game wait, with
  `DithrWeb.openCart(cart, { waitForStart: true })`.
- **A page of `dithrkit serve` loads seconds sooner.** The server took about 4 seconds to
  compress the player each time the page was loaded, on a slow processor core. It takes 0.04 now, for a
  download a fifth larger.
- **`dithrkit serve` answers for a folder inside the export** with the `index.html` in it, as web
  hosts do.
- **The Promise of a tween gives no value,** as its type says. **Breaking:** it gave a
  number, the tween's `id`, or for a sequence and a parallel the `id` of one of their steps, which
  was of no use. Take `id` from what `tween.start` returns.

### Fixed

- **The window, the sound and the input are SDL 3.4.22,** where they were 3.4.20. It knows more
  gamepads by their buttons, among them the 8BitDo Micro and SNES30, the GameSir G7 Pro and the
  Flydigi Vader 5S Pro. On a Mac it keeps a game running while its window is moved, and sees keys
  such as Shift that were held down before the window had the keyboard.
- **Type checking works with TypeScript 7** in a project of yours. `dithrkit dev` said that TypeScript
  was not installed. It also stops version 7's compiler when you close the editor.
- **`dithrkit export --cart --source` puts your own web page in,** the one that `web.shell` in
  `cart.json` names. The project that `dithrkit unpack` made from such a cart named a page that it
  didn't have.
- **A place on the sprite sheet is rounded down as one on the screen is,** in `gfx.sspr`,
  `gfx.nineSlice`, `gfx.dlSspr` and `gfx.dlNineSlice`. One between -1 and 0 was taken for 0.
- **`sys.listFiles` puts `/` between folders on Windows too,** as in `"src/main.ts"`. It gave
  `"src\main.ts"` for a cart in a folder, and `/` for one in a cart file.
- **A schema that `$schema` in `cart.json` names in your project stays out of exports.** Only its line
  was left out.

## 0.16.0

### Migrating from 0.15

Update a project with `npm install --save-dev @dithrkit/sdk@latest`. Nothing in a game needs to
change. Once this version's editor has saved a file of a project, its `cart.json` says
`"cartFormat": 3`, and this version's exports say so too. dithr 0.15 refuses such a project or
cart file and says to update, so update everyone who works on a project together.

### Added

- **Ritekeeper, an example in the manner of Vampire Survivors.** You hold a seal in a dark
  forest for ten minutes while monsters come at you, up to 230 at a time. Your lantern swings by
  itself, and all you do is walk. Orbs give levels, and each level offers three spells to pick
  one from: five more weapons and six charms, of which a run holds four each. Once all of them are
  full, the weapons can turn golden. At ten minutes a light burns every monster away, the seal
  opens and the shade of the stag climbs out. When it falls, the seal shuts and breaks, and the
  rite is done. The game is 480×270 in `expand` mode,
  so a wide window or a phone shows more of the forest, and it plays with keys, a gamepad or
  touch. Its game logic runs in `_fixedUpdate`, its menus are made with `uikit` in a theme of ink
  and parchment with a black-letter font of its own, and `cart.save` keeps the best run, the
  settings and the keys. With 165 monsters about, a frame takes 2.7 ms in a desktop browser.
- **Covers in the cartridge selector.** The project's GitHub Pages site shows a picture of
  each game above its title. It is the game's label art, and every example has some now. A page
  of your own that lists several carts can give each a `cover`, the address of a picture.
- **`gfx.sspr` and `gfx.dlSspr` can flip.** Both take `flipX` and `flipY` as their last
  arguments, as `gfx.spr` does, and mirror the picture in its place. A creature larger than a sprite
  needs to be on the sheet only once: the stag in Ritekeeper takes 176 rows of its sheet, not 264.

### Changed

- **A game has up to 4096 sprites,** where it had 1024. A full sheet of 1024×1024 pixels now
  draws every one of its 16×16 sprites, not only the top quarter. With 8×8 sprites, 4096 are a
  sheet of 512×512. `sys.limit('maxSprites')` gives the new number, and the editor follows it.
  The flags file, and `gfx.flagsData()`, still list 1024 sprites until one past those has a flag;
  then they list all 4096. The [cart format](docs/cart-format.md#cart-format) is 3 for this.
- **Gravebell is redrawn.** Its tiles are 12×12 where they were 8×8, on a screen of 480×270, and
  a room is still 40 by 20 tiles. The sky, the graveyard, the village, the rooms indoors, the three
  dungeons, the apprentice and every creature have new art in a palette of 252 colors, 1360 sprites
  in all. The moon casts shadows, lamps light the ground round them, and the apprentice and what
  walks pass behind the tops of headstones or before them. The three coffins are ajar until what was
  taken from them is back: then the lid shuts, the earth goes over it, and the carving on the
  headstone glows. The title shows the graveyard as your save has left it. The quest and the save
  are as they were.
- **Some example art has a license of its own.** Ritekeeper's art, map, sound and fonts, and
  Gravebell's new art and maps, are under CC BY-NC 4.0, which does not allow commercial use.
  `examples/LICENSE.md` lists the files. Gravebell's older art, up to 0.15.0, stays MIT.
  All code, the SDK's templates and the other examples stay MIT.
- **A map has no tile size of its own.** Map files had a `tileW` and a `tileH`, which nothing but
  `map.data()` read: a map is drawn, and its flags are tested, in the cart's tiles. The files don't
  have them now, and in older files they are not read. `map.data()` still gives `tileW` and `tileH`,
  always the cart's, where it could give a size the map wasn't drawn in. Older versions of dithr read
  the new files as well.

### Fixed

- **The JavaScript engine is QuickJS-NG 0.19.0,** where it was 0.18.0. It fixes memory errors that a
  cart's code could cause, such as memory used after it was freed in `clear()` of a `Map` or a `Set`,
  in taking a regular expression's matches out of a string, and in `Array.find`.

### Performance

- **A `Map` or a `Set` with whole numbers as keys is much faster.** Filling a `Map` with 1000
  numbers takes 0.09 ms, not 1.1 ms, and 40,000 reads from one take 2.7 ms, not 33 ms. Looking up text
  is a little slower than it was. A game of Ritekeeper takes as long per frame as before, on the
  desktop and in a browser.

## 0.15.0

### Migrating from 0.14

Update a project with `npm install --save-dev @dithrkit/sdk@latest`. This version changes
the API more than the last ones did, so most games need an edit or two: run
`npm run typecheck`, which finds most of them. It can't find the ones that only mean
something else now. Search for those: angles given to `math.sin`, `math.cos`, `math.tan`
and `math.atan2`, and calls of `pad.rumble` and `pad.deadzone`. Each is below.

A game that calls `sys.stat` no longer runs: use the function that has the value by
name.

| Was            | Is now                                            |
| -------------- | ------------------------------------------------- |
| `sys.stat(1)`  | `sys.perf().cpu`                                  |
| `sys.stat(7)`  | `sys.fps()`                                       |
| `sys.stat(32)` | `mouse.x()`                                       |
| `sys.stat(33)` | `mouse.y()`                                       |
| `sys.stat(34)` | `mouse.btn(0)`, `mouse.btn(1)` and `mouse.btn(2)` |
| `sys.stat(36)` | `mouse.wheel()`                                   |
| `sys.stat(90)` | `sys.time() * 1000`, or `performance.now()`       |

Three of them are not quite what they were. `mouse.x()`, `mouse.y()` and `mouse.wheel()`
give whole numbers, where `sys.stat` gave the fraction too. `sys.time()` counts from the
start of the game, not of the program, and moves once a frame: to time something within
a frame, use `performance.now()`, or `sys.perfBegin` and `sys.perfEnd`.

A sprite sheet is at most 1024×1024 pixels, where it could be 4096×4096. A larger
sheet is not loaded, and `gfx.sheetCreate` and `gfx.sheetLoad` return `false` for one:
make the sheet smaller. With sprites of 32×32 pixels or less that loses nothing, as a
sheet of 1024×1024 holds the 1024 sprites there can be. With larger sprites it holds
fewer than a larger sheet did: 256 of 64×64, the largest `cart.json` takes. Art that a
game draws from a large sheet with `gfx.sspr` has to fit the smaller one too.

A cart file is at most 4 MiB, picture and all, where an export could be 16 MiB with the
picture left out and the player ran a larger one. `dithrkit export` refuses to write a
larger cart file and names its largest files: make them smaller, or leave some out.

The engine no longer pauses a game. Esc is a key like any other, and `sys.pause`,
`sys.resume`, `sys.paused` and the `sys:pause` and `sys:resume` events are gone. A game
that wants a pause keeps a flag, skips its own updates while it is set, and draws its
own pause screen; the key, button or touch that sets it is the game's choice. A cart
that set `"pauseKey": false` to use Esc itself needs nothing: the field is ignored.

```ts
let paused = false;

export function _update(_dt: number): void {
    if (key.btnp(key.P) || pad.btnp(pad.START)) paused = !paused;
    if (paused) return;
    // ... the game
}

export function _fixedUpdate(_dt: number): void {
    if (paused) return;
    // ... the game's physics
}
```

Esc makes a poor pause key on the web, where it also leaves fullscreen, and on the
editor's GAME tab, where it gives the keyboard back to the editor.

`cam.follow` goes on from where the last `cam.follow` or `cam.set` put the camera, not from
wherever it is. A game that put the camera at a place with `gfx.camera` or `cam.reset` for
`cam.follow` to start from uses `cam.set(x, y)` for that.

`-1` is a place like any other. A game that gave `gfx.print` `-1, -1` to print at the text
cursor, or gave `gfx.sprRot` and `gfx.dlSprRot` a pivot of `-1` for the middle of the
sprite, leaves them out, or gives `undefined`.

The type of `map.get` says that it gives `undefined` outside the map, as it always did, and
`sys.limit` takes only the names it knows. Where a type check now stops at a `map.get`, use
`map.get(cx, cy) ?? 0` for a cell that is empty outside the map.

`col.rect` and `col.pointRect` count fractions of a pixel, so two boxes that share half a
pixel now overlap: where only whole pixels should count, give them `math.flr` of the
places. `col.circ`, `col.pointCirc` and `col.circRect` say `false` for shapes that only touch,
and so for two points at the same place.

Places are rounded down to a pixel, where they were rounded toward 0: what is drawn at -0.5
is at -1 now, not at 0. A game that took that into account, by adding 1 left of 0 or above
it, leaves that out. One that rounds places itself, with `math.flr` or `math.round`, draws
what it drew. For `gfx.sprBatch`, use `math.flr` on what goes into its `Int32Array`, which
rounds toward 0 itself.

These have other names, or take something else:

| Was                                                  | Is now                                                 |
| ---------------------------------------------------- | ------------------------------------------------------ |
| `sys.volume(vol)`                                    | `sys.setVolume(vol)`                                   |
| `sys.fullscreen(on)`                                 | `sys.setFullscreen(on)`                                |
| `sys.vsync(on)`                                      | `sys.setVsync(on)`                                     |
| `sys.windowSize(w, h)`                               | `sys.setWindowSize(w, h)`                              |
| `pad.deadzone(value, index)`                         | `pad.setDeadzone(value, index)`                        |
| `pad.deadzone(undefined, index)`                     | `pad.deadzone(index)`                                  |
| `pad.rumble(index, lo, hi, ms)`                      | `pad.rumble(lo / 65535, hi / 65535, ms / 1000, index)` |
| `tween.tick(dt)`                                     | `tween.update(dt)`                                     |
| `tween.seqVal`, `tween.seqDone`, `tween.seqCancel`   | `tween.val`, `tween.done`, `tween.cancel`              |
| `sys.perf().fixed_update_ms`, `update_ms`, `draw_ms` | `sys.perf().fixedUpdateMs`, `updateMs`, `drawMs`       |
| `sys.limit("max_sprites")` and the like              | `sys.limit("maxSprites")`                              |
| `sys.limit("js_heap_mb")`, `"js_stack_kb"`           | `sys.limit("jsHeapMB")`, `"jsStackKB"`                 |
| `sys.limit("targetFps")`                             | `sys.targetFps()`                                      |

A type check finds all of them but `pad.rumble` and `pad.deadzone` with one value. Without one,
the log warns of the first seven the first time each is called, `tween.tick` and the `seq`
functions stop the game with an error, and the old names of `sys.perf()` and `sys.limit` give
`undefined`. Nothing finds two calls that mean something else now: `pad.deadzone(0)` or
`pad.deadzone(1)` reads the deadzone of that gamepad, and `pad.rumble(0)` or `pad.rumble(1)`,
which shook that gamepad, gives the strength of the slow motor of gamepad 0. For gamepad 1, write
`pad.rumble(1, 1, 0.2, 1)`.

`map.flag` takes a layer as its fourth argument, as `map.get` does, and the map after it. A
game that gave it a map passes 0 before that: `map.flag(cx, cy, f, 0, slot)`.

`math.sin`, `math.cos`, `math.tan` and `math.atan2` are in radians, as `Math`'s own are and as
`math.angle` and `gfx.sprRot` were. They counted turns, and `math.sin` was turned over. A game
that uses them the old way runs without an error and moves differently, so search it for
`math.sin(`, `math.cos(`, `math.tan(` and `math.atan2(`:

| Was                  | Is now                                                            |
| -------------------- | ----------------------------------------------------------------- |
| `math.sin(t)`        | `-math.sin(t * math.TAU)`                                         |
| `math.cos(t)`        | `math.cos(t * math.TAU)`                                          |
| `math.tan(t)`        | `math.tan(t * math.TAU)`                                          |
| `math.atan2(dy, dx)` | `math.atan2(-dy, dx) / math.TAU`, and 1 more when that is below 0 |

An angle that comes from `math.atan2` and goes only to `math.cos` and `math.sin` needs none of
this: together they give what they gave.

Two members of `cart.json` have new names: `input.default_mappings` is `input.mappings`,
and `audio.channels` is `audio.enabled`, `true` or `false`. The old names still load,
and the editor writes the new ones the next time it changes `cart.json` itself (the CART
page, a file it names, the format); 0.14 and earlier don't know the new names, so a
project they open after that has no buttons, and plays sound even with `"enabled": false`. `sys.config`
takes the paths as `cart.json` names them: `sprites.tileW`, `sprites.tileH` and
`audio.enabled` (`true` or `false`), where it took `sprites.tile_w`, `sprites.tile_h` and
`audio.channels`, which now give `undefined`; `sys.config()` has the same names.

Once this version's editor has saved a file of a project, its `cart.json` says
`"cartFormat": 2`, and this version's exports say so too. Later versions refuse a project
or cart file that says a newer format than they know, rather than skip the files they
can't read. 0.14 and earlier refuse such a cart file but still open such a project
folder: update everyone who works on a project together.

### Added

- **The editor's controls, for games.** `import * as uikit from '@dithrkit/sdk/uikit'` gives a
  game the buttons, lists, sliders, menus and pop-ups the editor is made of, bundled by
  `dithrkit build` with the game's own code. With `uikit.begin({ nav: true })` the arrows or a
  gamepad move from control to control, and a button presses the one that has the focus;
  `uikit.navInput` names the game's own actions for it. The kit follows the game's font, and
  `uikit.setTheme` takes six colours of its palette, `uikit.setSizes` its sizes. [Menus
  and Controls](docs/uikit.md) is the guide, with a pause menu to copy. Gravebell's title and pause box, and
  Cinderdeep's title and pack, are made with it.

- **Sprite cells the engine doesn't draw.** A sprite sheet can have more cells than the
  1024 sprites the engine draws, as a 1024×1024 sheet of 8×8 tiles does. The sheet in
  the SPRITES and MAP tabs shades the cells past the limit, and the box over one says
  it is not drawn. The LIMITS page's Sprites row says how many cells there are and how
  many are drawn, such as `1280 cells, 1024 drawn`.
- **The cart format's promise.** `docs/cart-format.md` says what 1.0 will hold to: a
  cart made with any 1.x version runs, and opens in the editor, in every later one, and
  an older version refuses a newer cart instead of losing what it can't read. It says
  too when the format number rises. Tests hold dithr to it for formats 1 and 2: a fixed
  project of each, in the forms of its time, must load as it did, and format 1's must
  load the same after the editor has saved every file of it.
- **How near a game comes to its limits.** `sys.usage(key)` returns `{now, most, limit}`
  for the limits a game meets while it runs: the sprites of a draw list, tweens,
  particles, saved names, the longest saved value and the memory its code holds. `most`
  is the most since the game started, and past `limit` when something was refused or
  dropped, so a game can show its own counts. `sys.limit` knows the new names too. The
  LIMITS page has a GAME column beside PROJECT with the same counts for the game playing.
- **The cart file's size.** The LIMITS page has a Cart file row: the cart as export packs
  it, as a cartridge picture (the largest file it makes), of the 4 MiB the player opens.
  `dithrkit dev` counts it when the project opens and a second after the editor saves a
  file, and PROBLEMS lists it from 90%. `dithrkit build` prints the size after a build,
  with a warning past 4 MiB, and `dithrkit export` says it on each cart file it writes.
- **Warnings of keys of `cart.json` that dithr doesn't know.** A key spelt wrong, or in
  the wrong section, did nothing and said nothing. The editor's PROBLEMS page and
  `dithrkit build`, `run` and `export` now warn of each one, and name the key it was
  likely meant to be (`timing.fsp is not a setting dithr knows: is it timing.fps?`).
  They warn too of a key that dithr no longer reads, such as `display.scale`. A cart is
  never refused for one: a cart made for a later version may have a key this one
  doesn't know.
- **A JSON Schema of `cart.json`**, `schema/cart.schema.json` in `@dithrkit/sdk`. A
  project made by `dithrkit create` names it in `$schema`, so VS Code and other editors
  complete the keys of `cart.json`, describe them and mark a value it can't take. An
  export leaves `$schema` out of the cart. To use it in a project made before, add
  `"$schema": "./node_modules/@dithrkit/sdk/schema/cart.schema.json"` to its `cart.json`.
- **LIMITS, a page of the editor's panel.** How much of each of the engine's limits the
  project uses, with a bar for each: the sprites of the sheet, the maps, the largest map,
  the most layers of a map, the most objects of a layer, the sounds, the patterns, the
  fonts and the game's buttons. A bar is dim while there is room, amber from 80% (a limit
  used to the full is allowed) and red past the limit. PROBLEMS lists a limit from 90% on,
  and a limit of one map (its size, its layers, the objects of a layer) once past it; its
  row goes to the map it is of, or to the page.
- **Themes of your own.** A theme is a JSON file in the `themes` folder beside the
  editor's settings file. It starts from Dark, Light or High contrast and changes the
  colours it names, by role. THEME lists your themes after the built-in ones, and its last
  line opens the folder, making it first. A theme in use changes the editor as soon as its
  file is saved. Where its text is too faint to read (under 4.5 to 1 against what it is
  drawn on) or the file has a mistake, the theme is still used and THEME says what is wrong.
- **The Light and High contrast themes.** THEME, in the WINDOW group of the settings'
  EDITOR page, chooses the editor's colours: DARK, LIGHT for a bright room, or HIGH
  CONTRAST, white on black. It changes every tab at once and is kept for every project.
  The text of a chosen row is drawn in the colour made for it, so it can be read in each.
- **GO TO, in the editor (Ctrl+P).** A pop-up that finds a thing of the project by part of
  its name, and goes there on its tab, from every tab and from the settings: a function, a
  class or a type of the code, a file, a font, a map, an object on a map, a sound or a
  pattern. The whole name comes first, then the names that start with what was typed,
  then the rest, each with where it is (`player.ts:96`, `sound 049`). Objects of one name
  on a map are one row that opens to show each. A number is also a line of the file the
  code shows, and that sprite, sound and pattern. Before anything is typed, it lists the
  last eight places gone to with it.
- **BACK and FORWARD, in the editor (Alt+Left, Alt+Right).** Two arrows at the left of the
  top bar go back to where you were before a jump, and forward again, as in a web browser.
  GO TO, Ctrl+G, the outline, a problem gone to, a USES row, SEARCH's results, GO TO
  SPRITE, GO TO A LETTER and a change of tab each leave a mark, which keeps the caret and
  scroll of the code, the view of a map, and what was chosen on the other tabs. A
  right-click on an arrow lists its way, and a click on a line goes that far.
- **PROBLEMS checks the maps and the music.** It lists a map's tiles that are not on the
  sprite sheet (one row a layer, with the first cell and how many more there are), an
  object drawn with such a tile, and a pattern that plays a sound with no notes. A row
  with a place names what it is in (CODE, CART, MAP or MUSIC) and where. A click, or F8, shows the cell
  on the Map tab with a mark around it, or the pattern on the Music tab.
- **A funnel on PROBLEMS and CONSOLE.** It opens a menu of what the page lists: errors
  and warnings on PROBLEMS; errors, warnings and info on CONSOLE, and who said it, the
  game or the build. The funnel is lit while it leaves something out, and an empty list
  says so and can list all again. The counts and F8 stay those of every problem.
- **The game's errors, counted.** The CONSOLE tab counts the errors the game has thrown,
  or logged with `sys.error`, since it started or took new code, and a red dot after PANEL
  on the status bar says there are some from any tab: a click opens the console.
- **PERFORMANCE, a page of the panel.** Nothing is measured until START is pressed on it;
  from then, on every tab and until it is stopped, it draws the last frames of the game as bars,
  stacked from the time of `_update`, of the `_fixedUpdate` steps and of `_draw`, under a
  line at the time one frame may take at the game's rate. Beside them a table has each as
  it is now, on average and at its worst, the frames a second, the memory the game's code
  holds of its limit, and the game's own markers (`sys.perfBegin`, `sys.perfEnd`). The
  round button in the panel's head stops and starts it, and the button beside it counts
  from now. A game that is paused or stopped leaves its last numbers.
- **USES, a page of the panel.** USES beside a sprite's number, in the MAP tab's TILE
  panel, and beside the name of a sound or a pattern lists where that thing is used: the
  cells of each map layer that have the sprite and the objects drawn with it, the
  patterns that play the sound, and the lines of the code that draw or play it (a call of
  `gfx.spr`, `gfx.sprRot`, `gfx.sprAffine`, `sfx.play` or `mus.play` that starts with a
  number, a name in quotes, or a constant that is one). The uses are in groups that fold,
  and a press on a row goes to the cell, the pattern or the line.
- **The time of a frame on the GAME tab's bar.** While PERFORMANCE measures, it says beside
  the frames a second the milliseconds the game's code takes in a frame
  (`60 fps · 8.4 ms`). It is a button now:
  a press opens PERFORMANCE, and another shuts the panel.
- **PROBLEMS lists the names that nothing has.** `sfx.play('lampp')` with no sound of that
  name plays nothing, and said so only in the log, when its line ran. The saved code is now
  read for the names it gives `sfx.play`, `mus.play`, `map.load` and `gfx.font` in quotes:
  one that no sound, pattern, map or font has is a warning at its place in the code, with
  the name that is close to it if there is one ("did you mean lamp?"). Names of maps are not
  checked in a game that makes maps with `map.create`.
- **The properties of a map's object, in the editor.** OBJECT on the Map tab has a row for
  each property of the object chosen: its name, its value and a cross that takes it away.
  `+ NEW` under them adds one and offers the names the cart's other objects use, those of
  the same type first, and an arrow beside Type offers their types. A value is a number,
  `true` or `false` when its text is one, and text otherwise; text such as `5` goes in
  double quotes. A value that is a list, or has values of its own, is shown and kept as it
  is. The pane is taller on an object layer to hold the rows. Before, an object's
  properties could only be written in the map's file.
- **`map.setObject` takes `props`.** New `props` take the place of all the old ones; left
  out, they stay as they are. Before, only `map.addObject` could give an object its props.
- **An outline of the code.** OUTLINE, under FILES on the Code tab, lists the functions,
  classes, types and enums of the file shown, in the order they are written. The one the
  caret is in is lit, and a click on one goes to it. A `const` is in the list when its
  value is a function; other variables, and what is declared inside a function or a
  class, are not. The arrow at its title folds it down to leave the column to FILES,
  which the editor's settings keep.
- **Gravebell, an example top-down adventure**, in place of the `platformer` example. Its
  village is one map of 48 rooms, each a screen of 40 by 20 tiles of 8 pixels: the view holds
  on a room and slides to the next when you walk off an edge, and the game reads the room
  size from the map, where MAP SETTINGS keeps it. The map uses all six layers a map may have:
  the ground, what stands on it, one layer for each of the village's two hours, what is drawn
  over the player, and the objects. Striking the hour bell changes the hour: another layer is
  drawn and walked on, and the screen's colors change with `gfx.pal`. A second map holds the
  rooms indoors; a door is an object that names an object of the other map, and `map.load`
  takes the game there. Signs, gravestones, villagers and the lost names to dig up are
  objects too, read a room at a time with `map.objectsIn`. The game is kept with `cart.save`
  each time a room is entered, and the title offers CONTINUE. Its sprites are 8×8, and the
  large things (a house, a tree, an open grave) are blocks of them side by side on the sheet.
  What is solid, what the spade cuts, where it digs and what bridges water are sprite flags.
  Six kinds of enemy are objects as well, 261 of them in the village's 330: each names the
  hour it is about in and how deep the night must be before it rises, so one room holds
  different things at different times, and a room's enemies rise again each time it comes
  into view. The first dungeon, the Barrow, is a third map of twelve rooms. Its keys, locks,
  lever, gate, cracked walls and chest are objects, each with a `flag`: a lock lies over
  solid tiles of the map, and when its flag is set the game takes those tiles off with
  `map.set`. The save keeps the flags, so what is opened stays open. The chest holds the
  bell hammer, on X, whose peal brings down cracked stone and rings the hour bell; the den
  holds the Werewolf, three sprites by two, and what he leaves is buried in its grave in the
  village. The second, Mourne Manor, is a fourth map, with cellars that are dark: an object
  over a room says so, and the game lays the dark over it in 4×4 cells with `gfx.fillp`, as
  Lamplighter does, around the grave lantern and each sconce lit. The lantern keeps off the
  Gloom, lights sconces and burns cobwebs and briar; the Vampire is bats and dark until all
  four sconces of his hall burn. The last, the bell tower, is a fifth map with hour layers
  of its own: a stair is a tile of one hour's layer with the `bridge` flag over a stairwell
  of solid ground, so it can be climbed in that hour only, and each floor has a bell to
  change the hour by. In its belfry the Banshee's wail is drowned by ringing a bell, which
  turns the hour: in the waking hour the spade reaches her and in the dead hour the
  hammer's peal. With the third grave filled the Gravebell tolls, the dawn comes, and the
  time is kept as the best if it is. Its 50 sounds and five tunes are in `sfx.json` and
  `music.json`, played by name, with two waves of the cart's own for its bells; they take 91
  of the 256 sounds, a tune's lines among them. Each tune keeps to two channels and leaves
  two for sounds. The village's tune is there twice, step for step, and `mus.current` lets
  it go on from the same step in the other arrangement when the hour turns. M turns the
  music off or on. A new game opens with six pages that say what has happened, what is
  asked of the player and the keys, drawn from the sprite sheet at two and three times its
  size with `gfx.sspr`; X passes them over. On a touch screen a drag on the left half walks, with
  Lamplighter's stick, Z and X are buttons at the right, and a tap turns a page, closes what
  is read and chooses a line of the title. The missing gravekeeper is held in a cell in the manor's
  cellar, behind cracked stone that a stain leads to. Freeing him gives a candle more, he
  lights the candles again when he is met at home in the hut, and the dawn and the title say
  whether he was found.
- **A tiled view and onion skin on the Sprites tab.** Two new switches on the rail. The
  tiled view (T) shows the sprite with copies of itself at every side, to see how a tile
  meets itself; you draw on the one in the middle. Onion skin (Shift+O) shows the frame
  before under the sprite, where the sprite is empty, as every other pixel: the frames
  are those of ANIMATION, and the top of CANVAS says which one it is. O alone is still
  the circle. The canvas no longer draws its grid where a pixel of the sprite is less
  than 6 pixels of the screen: there the lines hid more of the sprite than they showed.
- **The Map tab shows the flags of the tiles.** A new switch on the rail (Shift+F)
  marks every tile whose sprite has a flag: an edge in the flag's colour, with dots in
  it for flags 0 to 7, and a tile with several flags divided among them. A line at the
  foot of the map names the flags shown, and a click on it opens the list of all 16, to
  show some and not others. F alone is still the fill tool.

- **EXPORT in the editor.** The CART page of SETTINGS has an EXPORT pane with a row for
  each thing `dithrkit export` makes: the cart file, the cartridge picture, the web page
  and the desktop program for the system you are on. Each is written where the command
  writes it, under `build/`, without a terminal. A press saves everything first; the row
  then says what was written and how large it is, or why nothing was. A row whose player
  is not installed says what to install. SHOW on a row that was written opens its folder
  in Finder, Explorer or the system's file manager, and TRY on the Web page row opens
  the page in the browser, served on this machine until the editor closes. The export is
  made by `dithrkit dev`, which the editor now asks for it, and it does not touch the
  `dist/main.js` a playing game runs from. A desktop program for another system is still
  the command's (`--target`). [Your first game](docs/first-game.md) now shares the game
  from this pane.

- **Exports carry the notices of what is in the player.** The web export, the desktop
  export and each desktop archive now have a `NOTICES.txt` with the licenses of dithr,
  QuickJS-NG, SDL and, for the web player, Emscripten and musl: those licenses ask that
  their notices go with every copy of the program, and an export had none. Keep the file
  with the game when you publish it. It covers the player, not your game. A cart file
  alone, or a PNG cartridge, holds no player and has no notices. The release archives
  and the npm packages with the player in them (`@dithrkit/wasm` and the four for a
  desktop system) have the file too.
- **A CART page in the editor's settings.** SETTINGS has two pages now: EDITOR, with
  what it had, and CART, a form for what `cart.json` says about the game. It has the
  title, author, version, app id and description; the size of the game and of its
  window, how the game fills a window, and whether it starts fullscreen and it waits
  for the display's refresh; the frames a second and the fixed updates a
  second; the game's buttons, where a new binding is taken from the key, the button or
  stick of a pad, or the mouse button that is pressed next; and the web export's
  toolbar and page, where CUSTOMIZE gives the project its own copy of the built-in
  page, `web/shell.html`. Each value is written
  into `cart.json` as it is changed, within the limits the engine has, and the rest of
  the file is left as it is. After the game's size is changed, the page says what it
  was, with UNDO, and RESTART THE GAME while one plays. While `cart.json` is open on the
  CODE tab with edits that are not saved, the form waits for them to be saved.
- **FIT on the MAP tab shows the whole map.** Beside the Zoom stepper is a FIT button,
  with the key 0: the whole map in view, with its tiles as large as that lets them be,
  up to the most the view zooms to. That is seldom a whole zoom (a 40 by 22 map of
  8-pixel tiles fits at 12 pixels a tile, zoom 1.5, in the window the editor opens
  with), so the pixels of a tile are not all the same size there. Zoom shows how many
  times its size a tile is, and `-`, `=`, the stepper and Ctrl+wheel pass through the
  fit on their way between the whole zooms, so `-` no longer goes from a map that is
  cut off straight to one at its smallest. While the map is fitted, the view starts
  under the zoom's box when the map's corner would lie behind it. The fit follows the
  window and the columns as they are resized, and is kept with the project's other
  choices. The first-game guide uses it for its room, and its picture of the Map tab is
  retaken.
- **The MAP tab zooms out below 1.** Below zoom 1 are a half, a quarter and an eighth,
  as far as a tile is still a pixel or more, and FIT goes down to tiles a pixel
  across: Gravebell's village, 320 by 120 tiles, shows whole. Each layer is shrunk in one call to the engine, which picks the
  pixels `gfx.sspr` would. Where a tile is smaller than 4 pixels, the grid and the flag
  marks are left out.
- **Lamplighter and Gravebell pause themselves**, now that the engine has no pause. P or
  a pad's START (a `pause` action in each `cart.json`) pauses and goes on, and so does
  a pause button at the right of the status strip on a touch screen, where a tap
  anywhere goes on. A game in play also pauses when its window loses focus
  (`sys:focus_lost`). Paused, nothing moves and the clock stops; the music plays on. The
  title screens say P pauses. Esc is left alone, as on the web it leaves fullscreen.

- **`map.hits` tells whether something is in a wall.** `map.hits(x, y, w, h, f)` is true where
  a rectangle of pixels is over a tile whose sprite has flag `f`. It takes the place of the
  corners that each game worked out for itself, and it finds a tile between the corners of
  something larger than a tile, too.
- **`map.flag` takes a layer.** It looked only at the first. **Breaking:** the layer is its
  fourth argument, as in `map.get`, and the map is its fifth.
- **A game can read its controls**: `input.get("jump")` gives what the action is set to, as
  `input.map` takes it, and `input.name` the name of a key or a button for the player, such
  as `Z`, `PAD A` or `LEFT STICK`. So a prompt can say what to press, and a game's settings can
  show the controls and keep them.
- **The sounds and the music have a volume each**: `sfx.setVolume(0.5)` and
  `mus.setVolume(0.5)`, under `sys.setVolume`, which is for both. A game's settings can have a slider for each, as
  Gravebell's do now. Changed while something plays, they don't click.
- **`tween.vals` reads every step of a parallel**, or of a sequence, as a list in the order
  they were given: `const [x, y] = tween.vals(move)`. `tween.seqVal` gave only the first
  that had not finished.

### Changed

- **Every angle is in radians.** `math.sin`, `math.cos`, `math.tan` and `math.atan2` counted
  turns, with `math.sin` turned over, and the rest of dithr and JavaScript's `Math` took radians,
  so `math.cos(math.angle(...))` was wrong without a word. **Breaking:** the four give what
  `Math`'s give now. The previews of two waves in the `synth_demo` example, which passed radians
  all along, are right for the first time, and the coins of the platformer template pulse more
  slowly.
- **`tween.val`, `tween.done` and `tween.cancel` take a sequence or a parallel too.** They
  took its handle without a word, but `done` was true while it ran, `val` gave the default
  and `cancel` did nothing. **Breaking:** `seqVal`, `seqDone` and `seqCancel`, which did only
  this, are gone.
- **The plain name reads, and `set` changes.** `sys.volume`, `sys.fullscreen`, `sys.vsync`,
  `sys.windowSize` and `pad.deadzone` read a setting or changed it, by whether they were given
  a value, where `sys.targetFps` had `sys.setTargetFps`. **Breaking:** they only read now, and
  `sys.setVolume`, `sys.setFullscreen`, `sys.setVsync`, `sys.setWindowSize` and
  `pad.setDeadzone` change them. A call made the old way says so once in the log.
- **`pad.rumble` counts as the rest of dithr does**: strengths from 0 to 1 and seconds, with the
  gamepad last. **Breaking:** it took the gamepad first, strengths up to 65535 and milliseconds.
  A call made the old way with strengths shakes nothing and says so once.
- **`tween.update(dt)` was `tween.tick(dt)`**, and takes `sys.delta()` when it is given nothing,
  as `particles.update` does. **Breaking:** `tween.tick` is gone.
- **One way to write names.** **Breaking:** `sys.perf()` has `fixedUpdateMs`, `updateMs` and
  `drawMs`, and `sys.limit` takes `"maxSprites"`, `"fbWidth"`, `"jsHeapMB"` and so on, where
  they had underscores. `sys.limit("targetFps")` is gone: it gave the default and not the game's
  own rate, which `sys.targetFps()` gives.
- **`input.mappings` and `audio.enabled` in `cart.json`**, which were
  `input.default_mappings`, the one name in snake case, and `audio.channels`, a number
  of which only 0 meant anything (off): the synth always has 4 channels. The old names
  still load, with the new one read when a section has both, and the editor gives a
  member its new name, where it is, the next time it changes `cart.json` itself. New projects
  and the examples have the new names. **Breaking:** `sys.config` takes `cart.json`'s
  own paths, `sprites.tileW`, `sprites.tileH` and `audio.enabled`, in place of
  `sprites.tile_w`, `sprites.tile_h` and `audio.channels`.
- **Every project says the format of its files**, as `cartFormat` in `cart.json`, which
  only exports did. An older dithr skipped a file it couldn't read, and its editor could
  then save the file without what it skipped: with 16 flags, sounds over 63 and waves of
  your own in 0.13, and 256 sounds now. `dithrkit create` writes `"cartFormat": 2`, the
  editor writes it once it saves a file of the project, and exports say 2. The player,
  the editor and `dithrkit build`, `run`, `dev`, `export` and `unpack` refuse a project
  with a newer format and say to update. Opening or playing a project changes nothing.
  See [Cart format](docs/cart-format.md#cart-format).
- **A cart has 256 sounds and 256 music patterns**, where it had 128 of each. A pattern
  plays any of the 256 on each channel. The files are as they were, as each sound and
  pattern is kept with its number, and a cart made before plays as it did. The SFX and
  MUSIC tabs list all 256. Earlier versions skip an `sfx.json` or a `music.json` that uses
  number 128 or above, and their editor leaves such a file as it is: update everyone who
  works on a project together.
- **A `cart.save` value holds 4095 bytes**, where it held 255, so a game's state fits in
  one key as JSON. A longer value, or a 65th key, is refused where it was cut short
  without a word: `cart.save` returns `false` and keeps the value before it, and the
  first refusal of a run says so in the log and in the editor's console. A save file is
  loaded up to 2 MiB, where it was 1 MiB, so the largest one a cart writes (about
  1.6 MiB) loads again. A value longer than 4095 bytes in a save file edited by hand is
  cut between characters, as a key is. A value with a NUL character in it is refused
  too, where it was cut at the NUL. Earlier versions cut a value over 255 bytes when
  they load the save: a game played by an older player and this one keeps the cut value.
- **The draw list holds 4096 sprites**, where it held 1024: one for each object of a full
  object layer, twice over. `gfx.dlEnd` says once a run, in the log and in the editor's
  console, how many did not fit, where each was printed to standard error alone.
- **A cart has 32 buttons in `input.mappings`**, where it had 16, as many as
  `input.map` takes. The CART page adds up to 32.
- **256 tweens run at once**, where 64 did. A `tween.start` past that still gives an id of
  -1, and the first of a run now says so in the log and in the editor's console.
- **An object layer holds up to 2048 objects**, where it held 512. A map file with more
  in a layer is still refused, and `map.addObject` returns -1 for a full layer
  (`sys.limit("maxMapObjects")`). A build folder made before keeps 512 in its CMake
  cache until it is configured with `-DDTR_MAX_MAP_OBJECTS=2048`.
- **Breaking:** **A cart file is at most 4 MiB, picture and all.** The player refuses a
  larger `.dithr` or `.dithr.png` before reading it, and says how large it is.
  `dithrkit export` refuses to write one, counting the picture, where it allowed 16 MiB
  without it, and `dithrkit unpack` refuses one too. The limits on what a cart holds
  unpacked are the same: 32 MiB a file, 64 MiB in all and 4096 entries.
- **The editor is drawn in the wireframes' colours.** Its panes are blue-greys, and every
  tab asks for a colour by what it is for (30 roles: surfaces, lines, text, states, six
  marks, tips, code and shade), never by number. The roles' colours are the interface
  layer's own, after its fixed 16, so a theme can change them all; Dark is the first.
  The colour picker's square is 13 cells across, not 14, to leave them room.
- **The status bar does one job in each place, the same on every tab.** At its left it
  says where you are, CODE's line and column too, from the left edge. After that, dim, it
  says what the pointer can do where it is, and only that: the canvas says what its
  buttons draw ("Click: draw color 7 · Right-click: draw color 0"), the palette what its
  own clicks do, all in one voice. A hint that does not fit loses whole items, never part
  of one. A status message stands there in its place, and where you are stays. GAME says
  the game's state at the left and its keys after it, and an empty tab says what it lacks
  ("No font", "No file open", "No map"). What went wrong is said in red, after the error
  mark, and stays for 3 seconds at least, and until a click or a key comes. CONSOLE keeps
  all the status bar says, as the editor's lines, and its funnel has a line to leave them
  out.
- **The console's CLEAR is a bin.** The right of the panel's head has pictures only: the
  funnel, the bin on CONSOLE, the two buttons of PERFORMANCE, and the cross.
- **Breaking:** **A sprite sheet is at most 1024×1024 pixels.** It was 4096×4096. A
  sheet larger than that, as a PNG or a `.hex` file, is refused when the game loads,
  `gfx.sheetCreate` refuses a sheet or a tile with a side over 1024, and
  `gfx.sheetLoad` a text with more rows or longer ones. Reading a
  PNG of the old largest size took up to 224 MiB of the web player's 512 MiB; the
  new largest takes 14 MiB.
- **The editor's lists say the same thing the same way.** A thing that goes is deleted,
  and a slot that stays is cleared: the palette's menu has "Delete the color…" where it
  had "Remove the colour…", and PATTERN's has "Delete" where it had "Take it out". A menu
  line that asks before it acts ends in "…", which FILES' "Rename…" and "Delete…" now do.
  `+ NEW` in FONTS is under the list, as in FILES, MAPS and LAYERS. SHEET on the Sprites
  tab has a menu, with "Go to a sprite…" (N) and "Export PNG" (Ctrl+Shift+E), which had
  keys alone.
- **Keys that mean the same on every tab.** Three keys moved, so that one key does one
  thing wherever it applies:
    - **Ctrl+E edits a thing on its own tab.** On Music it shows the cell's sound on the
      SFX tab, which Tab did: Tab no longer leaves the Music tab. On Map it shows the
      tile on the Sprites tab, as EDIT IN SPRITES does, which had no key.
    - **Ctrl+Up and Ctrl+Down go through the tab's list.** They chose the font on Font
      and the sound on SFX already. On Music they now choose the sound that a click
      puts in, the same list as on SFX, and on Map the layer above and below, as `]`
      and `[` do. Ctrl and an arrow no longer moves the map's view.
    - **Page Up and Page Down go eight patterns** on Music, which Ctrl+Up and Ctrl+Down
      did.
- **The editor is in US English.** Its buttons, tips, status lines and help say "color",
  "gray" and "canceled", and so do the API's descriptions in API HELP and in
  `dithr.d.ts`, the API reference, the editor guide and the first-game guide. The
  spelling of names in the API is as it was: a `ui.textField` result still has `cancelled`.
- **SHEET shows where its empty sprites are.** A sprite with nothing drawn has faint
  lines at its left and top, on the Sprites tab and on the Map tab, so a new project's
  sheet is a grid of squares to click and not a black box. No line is drawn over a
  sprite that has a drawing. The guides' pictures of the two tabs are retaken.
- **A project opens with what you had chosen.** The editor already came back on the tab
  you left, with the panel and the zooms as they were. It now also chooses the sprite,
  the map and its layer, the sound, the SFX brush (wave, volume and effect) and the
  pattern that were chosen when the project was closed, and scrolls SHEET to that
  sprite. One that is no longer there, as a map since deleted, leaves the first one
  chosen. They are kept with the editor's other choices for the project, in
  `.dithr/editor.json`, which is not shared.
- **Ctrl+Home and Ctrl+End in the code.** They go to the start of the file and to its
  end, and with Shift they select up to there. Before, they did nothing.
- **A new project has no empty `assets/` folders.** `dithrkit create` made
  `assets/sprites/` and `assets/maps/`, which the editor never writes to: it saves the
  sheet, the maps and the sounds beside `cart.json`. A project made before can delete
  them if they are empty. `assets/` is still the place for other files a game ships.
- **The first-game guide says what its reader has to find out.** Mistakes in the code
  are looked for when it is saved, and the game's title and buttons are on the CART
  page of SETTINGS.
- **Cinderdeep has new art.** The knight, every creature, every item but the Ember, the
  bones, floor, pebbles, rubble and rock are redrawn. The art now shows what the game says:
  the ogre has its club, the Warden is a knight, and the cultist holds the blue light of the
  blades it calls. Potions and staffs are shaded in their own colour, where the shade was
  always dark red. The floor is laid in slabs, which makes its squares easy to count, and
  now and then a slab is cracked, chipped or split.
- **Cinderdeep has cover art.** Its cartridge picture (`dithrkit export --png`) shows the
  Warden over the Eternal Ember, from `cover.png`.

### Fixed

- **X runs in the `platformer` template.** The game read a button named `run`, which the
  project's `cart.json` never had: it reads `action` now, which X and the pad's B press.
- **Two samples in the guides did not work.** The one for a scrolling map moved the map
  twice as far as the camera, and the `_save` and `_restore` of a hot reload were not
  exported, so they were never called.
- **The editor could save a map with parts missing over its file.** When the project's first
  map was one that dithr refuses, as with more than 2048 objects in a layer or a layer of a
  kind it doesn't know, the editor read the file again in a way that kept what it could,
  and the next save wrote only that. Such a map is not shown now: the status bar says that
  it did not load, the file is left as it is, and the project's next map is shown if there
  is one. The same goes for a refused map that is not the first, whose file could be
  written over when another map had its name.
- **The first save of a PNG sheet could change its colors without a word.** A sheet with
  colors that the palette doesn't have is drawn in the nearest ones, and a save writes
  those. The editor asked about them only when the file changed while it was open. It now
  asks when the Sprites tab is first shown too, and Ctrl+S there writes the sheet and the
  flags only when they have edits. While `palette.hex` does not load, a PNG sheet is not
  saved.
- **EXPORT could leave out edits that were not saved.** When a sheet, a map or a sound
  could not be saved, the export was made without its last edits and said it was done. It
  now stops, and says which file could not be saved.
- **`col` goes by one rule.** `col.rect` and `col.pointRect` dropped the fractions of what
  they were given, so a small box could miss what it was on, and a point just outside was
  in; the other three counted them. **Breaking:** they all count them now, and shapes that only
  touch don't overlap, where circles that touched did. A place or a size that is `NaN` is in
  nothing, where `col.circRect` could say it was, and `col.pointRect` is right for a rectangle
  that ends past 2147483647.
- **What moves past 0 keeps its pace.** A place between two pixels was rounded toward 0, so
  everything from -0.9 to 0.9 was drawn at 0: a sprite, a camera or a particle that crossed the
  left or the top edge of the world stood still for twice as long there, and one that moved
  with the camera shook by a pixel. **Breaking:** `gfx`, `cam`, `map`, `mouse`, particles
  and the rectangles of `ui` round down everywhere, and so do the cells of `map.get`,
  `map.set` and `map.flag`: the cell left of the first is outside the map, where it was the
  first. A place too far out for 32 bits is off the screen, where it could come round to the
  middle of it.
- **`cam.follow` in a game with a HUD.** It went on from wherever the camera was, so putting
  the camera back at 0, 0 to draw a score started it again in every frame, and it never got
  further than the first step. It keeps its own place now. **Breaking:** `gfx.camera` and
  `cam.reset` no longer say where it starts from; `cam.set` does.
- **`gfx.print` at -1, -1** printed at the text cursor, so text that moved over the corner of
  the screen jumped away. A pivot of -1 for `gfx.sprRot` and `gfx.dlSprRot` was the middle of
  the sprite in the same way. **Breaking:** only leaving them out means those now. `x` and `y`
  of `gfx.print` can be left out one at a time.
- **`done` of a tween that did not start** was `undefined` when all 256 were running, so
  `tween.start(...).done.then(...)` threw. It is a Promise that is resolved already, for
  `tween.sequence` and `tween.parallel` too, which now warn in the log as `tween.start` does.
- **The types of `map.get` and `sys.limit`** said they always give a number. `map.get` gives
  `undefined` outside the map, and the type says so; `sys.limit` takes only the names it knows.
  `DithrUiGroup`, the type of a `ui.group()` there never was, is gone.
- **Opening somebody else's project could run its programs.** A `dithrkit` installed
  elsewhere, as with `npm install --global`, ran the TypeScript compiler in the
  `node_modules` of the project `dithrkit dev` opened, and loaded the players of other
  systems from there for `dithrkit export --desktop --target`. It now does so only when it
  was started from the project's own `node_modules`, as `npm start` and `npx dithrkit` do
  when the SDK is installed there, or with the new `--trust-project`. Otherwise type
  checking is off, with a message, and the players are downloaded. A project in a monorepo
  that has the SDK in a folder above it needs the option too.
- **On Windows, SHOW and TRY could start a program of the project's.** The editor started
  `explorer.exe` by its name alone, which Windows may look for first in the folder it is
  started in. It now uses Explorer's full path.
- **Breaking:** **`dithrkit export` no longer downloads players over plain http.** The
  registry gives both the player and the hash it is checked against, so whoever could
  change one on the way could change both. `npm_config_registry`, and any address the
  registry sends it to, must be https, or http on this machine, as for a local proxy.
- **A cart could make a `map` function use a map that was gone.** Turning a symbol or a
  BigInt into a number throws, and making that error can call the cart's own code. The
  `map` functions looked up the map first and read their arguments after, so that code
  could remove the map or a layer in between. A cart made for it could use this to reach
  memory it should not. They now read their arguments before they look up the map, and
  take a symbol or a BigInt given for a number as left out, as they do an object. A
  result that there is no memory left to make no longer calls the cart's code either.
- **A hot reload could run the old code while it copied the objects of a map.** An
  object's `props` are copied without running any code, but a module in them (the `ns` of
  `import * as ns`) with an export that had no value yet threw an error, and making that
  error can call the cart's own code. Modules are left out of the copy now, as functions
  are. The editor's own functions, which no cart can call, no longer hold on to a map while
  code can run either.
- **Marks on the MAP tab keep all four sides with the grid on.** The grid was drawn
  over the outlines of objects on another layer, of tiles' flags and of a selection,
  so where they lay on a tile's edges only their right and bottom sides showed. The
  grid is now drawn under them.
- **`dithrkit serve` opens the page it serves.** It printed and opened
  `http://localhost:8080` while it listened on `127.0.0.1`. On a Mac that name can
  lead to `::1`, so when another program held the same port there, the browser
  showed that program's page. The address is now the number: `http://127.0.0.1:8080`,
  or `http://[::1]:8080` when it listens there. With `--host 0.0.0.0` or `::` it is
  this machine's own address, and with another address or name the one that was
  given. The browser is started with no shell, and the page is served without
  waiting for it.
- **Two names that some disk reads as one are one name in a cart file.** `export`
  refuses two files whose names differ only in case, and `unpack` refuses a cart
  that holds such a pair. Two kinds of pair got past both: `ß` beside `ẞ`, which
  are one name on a Mac, and a Georgian name in the old capitals beside the same
  name in modern letters, which are one name on an older Mac disk (HFS+). Both are
  refused now. They were found by making a file for every name on each kind of
  disk, which is now a test that CI runs on Windows, macOS and Linux.
- **A cart that saves nothing leaves no save folder.** Opening a cart made its folder in
  the user settings folder (`dithr/<title>-<hash>/`) at once, so each cart ever opened,
  and each place it was opened from, left an empty one. The folder is now made when the
  cart first saves. Saves are where they were, and empty folders from before can be
  deleted.
- **A `web.shell` written with `\` between its names is found on macOS and Linux.** The
  web export took `web\shell.html` for the name of one file there, and failed, where the
  engine and the editor read it as `web/shell.html`.
- **The first Backspace or Delete after a click in the code did nothing.** A click left
  an empty selection behind, and the key spent itself on deleting it; the file was also
  marked as changed. A click now chooses nothing, and neither does a drag that ends
  where it began, so the first key takes a character. Ctrl+D after a click no longer
  leaves the copied line half chosen.
- **A number box kept its old number when a new one was typed.** A press on a number, or
  Tab into it, put the caret after the old digits, so `40` typed into a box that said
  `64` made `6440`, and a box that was full, as a sound's Speed of 16 is, took nothing.
  The whole number is now chosen when typing starts, as a name is, and what is typed
  takes its place. A second press, or Home, End or an arrow key, leaves the number to be
  changed digit by digit; Ctrl+A or a double press chooses it again. This is every
  number box in the editor.
- **A tip stayed up while the pointer was over the game.** With the game beside the
  editor, the editor was told nothing of the pointer once it was over the game's
  picture, so a button the pointer had left stayed lit and its tip stayed over the
  game. The editor now hears where the pointer is there too; clicks, the wheel and the
  position the game reads are as they were.
- **The MAP tab of a project with no map showed two drag handles.** They were the edges
  of the side columns, which are not there until the project has a map, and a drag on
  one changed a width that nothing showed. They come with the first map.
- **FLAG NAMES gave `gfx.fget(n, 1)` as its example whichever flag was named.** The note
  under the names now follows the flag that has the keys, and has the question a map
  is asked too: `gfx.fget(n, 3), or map.flag(cx, cy, 3) on a map`.
- **A font on the sprite sheet with a huge cell drew the wrong letters.** With a cell
  so large that a letter's place on the sheet did not fit in 32 bits, `gfx.font` wrapped
  round and drew pixels from elsewhere on the sheet. Such a letter is past the sheet, and
  now draws nothing.
- **The edge of a filled circle of a huge radius could be a pixel off.** `gfx.circfill`
  with a radius past 16384 lost the last digits when it worked out how wide a row is,
  which showed on the rows by the top and bottom of the circle.
- **The fuzz jobs did not fail on undefined behaviour.** The sanitizer printed an integer
  overflow and went on, and the job passed. It now stops there, as it does on a bad
  memory access. `fuzz_graphics` also draws sprites, batches, maps, text, draw lists and
  the overlay, under any camera, clip and palette, where it drew only shapes, and
  `fuzz_synth` fills all eight of the cart's own waves.
- **Cinderdeep's magnifier shows the colours of potions and staffs.** Held under a finger,
  every potion and every staff's orb was red.
- **`pad.btnp` works for the triggers.** `pad.btnp(pad.L2)` and `pad.btnp(pad.R2)` were
  never true, though `pad.btn` was. A trigger is also held from the frame it is pulled in,
  where it was a frame late. It goes down past half way and up below 0.4, so one held near
  half way is not pressed over and over.
- **`pad.axis` keeps to the dead zone in every frame.** In a frame where a stick had moved
  it gave the stick's own value, so one that drifts at rest was not at 0, and
  pressed an `input` action with a `threshold` of 0. A new `pad.setDeadzone` counts at once
  too, also for a stick that is held still.
- **The error screen shows the line an error is on.** It has a place for it at the top
  right, which stayed empty; the text that Ctrl+C copies starts with the line too.
- **On Windows, `dithr --version` gives the version.** The released players printed
  `$VERSION` in its place.

### Performance

- **Writing a save file is about six times quicker.** Bytes that need no escaping are
  copied as they are, not formatted one at a time. With 64 values of 4095 bytes, the
  largest save a cart can make, a write took 8.5 ms and takes 1.5 ms (debug build, Apple
  M-series); one such value took 0.41 ms and takes 0.25 ms.
- **Copying or deleting a layer of objects, and undoing the delete of an object, take
  time in step with the objects.** The editor read the whole layer again for each object
  it kept, so a layer of 2048 objects took 1.7 s to copy in a release build; it now
  takes 6 ms. The OBJECT pane learns the cart's types and property names from one entry
  for each kind of object, with how many there are, not from a copy of every object.
- **Lamplighter lays its dark about seven times faster.** Each lamp is asked only about
  the cells of a row it reaches, as Gravebell's dark rooms do, not every cell of the screen
  about every lamp. Drawing a frame took 0.95 ms and now takes 0.13 ms, and 1.60 ms with
  more lamps in view and now 0.17 ms (release build, Apple M3 Pro). The screen is the same
  to the pixel.

### Removed

- **Breaking:** **The engine's pause is gone.** Esc paused any game, which took the key
  from games and, on the web, fought with Esc leaving fullscreen; gamepads and touch had
  no way to pause at all. Esc is now the game's, and `sys.pause`, `sys.resume`,
  `sys.paused`, the `sys:pause` and `sys:resume` events, the PAUSED screen and
  `display.pauseKey` are gone. A game pauses
  itself, as shown under Migrating above.

- **Breaking:** **`sys.stat` is gone.** It gave a value by a number, as Pico-8's `stat`
  does, and most numbers gave nothing: 0, the memory in use, was always 0, 30 and 31, the
  key pressed, always `false` and `""`, and 80, the year, gave the milliseconds since the
  program started (the year is `new Date().getFullYear()`). Each number that worked has
  a function with a name, listed under Migrating above.

- **The `platformer` example** is gone: `gravebell` takes its place. The `platformer`
  template of `dithrkit create` stays.

## 0.14.0

### Migrating from 0.13

Update a project with `npm install --save-dev @dithrkit/sdk@latest`. Games run
unchanged: this version changes the editor and the examples, not the API or the cart
format.

- **PLAY and STOP** moved from the GAME tab's bar to **RUN** in the top bar, on every
  tab. F5 still plays the game.
- **A UI scale on a scaled Mac display** shows the editor a little larger than the same
  number did, as it now counts the panel's own pixels. Choose a smaller one in the
  settings if it is too large.
- **The `tilemap` example** is gone: `cinderdeep` takes its place.

### Added

- **Cinderdeep, an example roguelike** in the manner of Brogue, in place of the `tilemap`
  example. Each of its eight floors is made from the run's seed and kept as it was left: rooms
  grown out of one another, with loops, doors and stairs set into the walls. It moves in turns
  and has sight that walls block, remembered cells drawn in dark blues, a click to travel along
  a route it shows, and a key that explores the floor. Its art is 16×16 on a 640×360 screen:
  the view follows the player, moving only when they come near its edge, a larger window shows
  more of the floor, and V (MAP on a touch screen) shows all of it. Nine kinds of monster sleep,
  wander or hunt; a blow on one that hasn't noticed you does triple damage, and some shoot,
  split, summon or steal. There is no experience: power comes from what you find. Potions
  and scrolls are unknown until used, with colours and titles new to each seed; weapons
  strike in their own shapes, armour may be better or worse than it looks, staffs are aimed
  and recharge, and scrolls of enchanting make one item better each. Fire spreads through
  grass and burns doors to ash, caustic gas spreads and poisons, methane from vents explodes
  when lit, and lakes of deep water put fire out but may take what you carry. Half the
  floors have a vault, opened by a key found elsewhere on the floor, with three items on
  altars, of which you may take one. Some hold a captive who fights beside you once freed,
  and follows you up and down the stairs. The last floor is drawn by hand: the Eternal Ember
  lies in its hearth, guarded by the Warden, which fire cannot hurt, which leaves fire where it
  walks and is slowed by water, and which rises again after it falls. Then comes the climb
  out: the Ember lights far but hides nothing, sets the grass behind you alight, and draws
  deeper monsters up to each floor you come back to, while the Warden follows you up the
  stairs and the colours turn warm. Carry it out of the first floor to win. Its sounds and
  music are in the editor's format, played by name: a slow theme for the way down, a quick one
  for the climb out, and M or the title screen turns the music off.

### Changed

- **The editor's top bar is in three parts.** The tabs lost their numbers; the keys
  are the same, and a tab's tip names its key. GAME is set apart from the six tabs
  that edit, with **RUN** beside it on every tab: it saves everything and plays the
  game, as F5 does, and is STOP while the game plays. The GAME tab's own bar no
  longer has PLAY and STOP. Undo and redo are pictures at the right, beside SAVE
  ALL, which is grey when nothing has edits to save. SAVE, for the file shown, is at
  the end of the code tab's row of open files: the other tabs save what they hold by
  themselves, and Ctrl+S still saves it at once.
- **The editor folds a pane before its text shrinks.** In a window too small for its
  full screen at 2x, the editor's screen now gets narrower, down to 640 pixels, and
  the text stays the size it was: half of a 2560×1440 display shows it at 2x, where
  it was 1.33x, and half of a 1920×1080 one at 1.5x, where it was 1x. Under 800 wide
  each tab has one side of panes open and the other folded to a strip; opening that
  one folds the first. UI scale 1X in the settings gives the full layout back. The
  window can be made as small as 640×480, and a larger UI scale can be chosen in one
  of any size.
- **A wide editor window gives its panes more room.** From 1200 editor pixels across,
  such as a whole 1440p screen, the sheet on Sprites and Map shows at 3x, and FILES and
  API HELP are wider; from 1800 the sheet shows at 4x. A zoom chosen by hand stays.
- **The panes at the sides of each tab can be made wider.** Drag the edge between them
  and what you work on; a double click puts it back. A wider SHEET shows the sheet
  larger, unless you chose a zoom, and a wider PALETTE has more colours in a row. The
  middle keeps its room, and the project keeps where you left each edge.
- **The editor is sharper on a Mac whose display is not at its default size.** At
  "More Space" and the like, macOS draws a larger picture and shrinks it to the
  panel, which left the strokes of the editor's text uneven. The editor now finds the
  panel's own pixels, and gives each of its pixels, and those of the game on the GAME
  tab, a whole number of them. A UI scale counts those too, so the same number is a
  little larger than it was. The default display size is still the sharpest.
- **Lamplighter, the example game, has a fixed screen of 320×180** again, with bars
  around it in a window of another shape. It grew to the window, which on a wide one
  showed past the walls of its cavern.
- **1X to 4X on the GAME tab show a game in `expand` mode at its own size**,
  `display.width` by `display.height`. They showed the screen it has at FIT, smaller:
  on an ultrawide monitor a 320×180 game was a 640×187 strip with black around it. FIT
  still grows it to the tab's shape.

## 0.13.0

### Migrating from 0.12

Update a project with `npm install --save-dev @dithrkit/sdk@latest`: `npm update`
stays on 0.12. Most games run unchanged; these are the changes that can need a hand.
Each is described in full below.

- **Update everyone who works on a project together.** Version 0.12 can't read a
  `flags.hex` this version saved, nor an `sfx.json` or a `music.json` that uses the
  numbers above 63 or a wave of your own.
- **Screens over 640×480** play at 320×180. Give `display.width` and
  `display.height` in `cart.json` a size up to 640×480, or 480×640.
- **`gfx.fset(n, mask)`** keeps 16 bits of `mask`. For the old result write
  `gfx.fset(n, mask & 0xff)`.
- **`gfx.flagsData()`** gives four hex digits for each sprite, not two.
- **The editor's tab keys** moved up by one after CODE: FONT is on Ctrl+2,
  SPRITES on Ctrl+3, and GAME on Ctrl+7.

### Added

- **16 flags for each sprite**, up from 8: `gfx.fget`, `gfx.fset` and `map.flag`
  take flags 0 to 15.
- **Flag names.** NAMES… in the Sprites tab names the flags, and the editor shows
  a flag with its name wherever it shows one. The names are kept in `cart.json`,
  as `sprites.flagNames`. Code uses the numbers.
- **128 sounds and 128 music patterns**, up from 64 of each. Earlier versions skip an
  `sfx.json` or a `music.json` that uses number 64 or above, and their editor drops
  those numbers when it saves the file: update everyone who works on a project
  together. The editor shows the numbers with three digits, also in the names of
  the WAV files it exports.
- **Carts as pictures.** `dithrkit export --png` writes `<title>.dithr.png`: a
  picture of a cartridge with the title and the author on it, and the whole
  game inside. The player runs it and `dithrkit unpack` opens it, like any cart
  file. Share it as a file: many sites and chat programs save pictures again, which
  removes the game, and the player then says so.
- **Art for the cartridge.** `label` in `cart.json` names a PNG, best at 320×180
  pixels and at most 640×360, for `dithrkit export --png` to draw on the cartridge.
  SET LABEL on the GAME tab takes it from the running game. Without one it draws a
  sunset in colours picked by the title.
- **Longer names for sounds and patterns**: up to 31 characters, from 12. A name too
  long for its place is cut, and its tip has all of it.
- **A note envelope for sounds.** SOUND in the SFX tab has an envelope: how fast each
  note swells, falls and dies out, drawn as a line with handles. It is saved as
  `env` in `sfx.json`. Earlier versions play the sound without it, and their editor
  drops it when it saves the file. `synth.playNote` takes the four numbers too.
- **Waves of your own.** A cart can have eight, numbers 8 to 15, beside the built-in
  ones. Draw them in the SFX tab, under Yours in BRUSH: one turn of the wave in 64
  steps, from a shape or from nothing. They are saved in `sfx.json`, and code has
  `synth.setWave` and `synth.getWave`. Earlier versions skip an `sfx.json` that has
  one: update everyone who works on a project together.
- **Map rooms.** Give a map a room size in MAP SETTINGS, and the editor shows where
  each room ends, names the room you point at, and goes to a whole room from the
  minimap. The map can be made a room larger at any side: at the left or the top,
  its tiles and objects move along. The size is kept in the map's file as `roomW`
  and `roomH`, and `map.data()` returns it.
- **Fonts of your own.** A cart can have up to 16 fonts, each in a JSON file that
  `fonts` in `cart.json` lists. `gfx.font("talk")` uses one by its name, and
  `gfx.font("talk", "bold")` in a style it has. Letters can be up to 32×32 pixels,
  each with a width of its own or all with the same. Text that is measured,
  wrapped, scaled or laid out with `ui` works as with the built-in fonts. The file
  is described in [Fonts](https://github.com/dithrkit/dithr/blob/main/docs/cart-format.md#fonts).
- **The FONT tab** of the editor draws them, letter by letter: with a width that is
  dragged, or the same for every letter, a bold of its own, an italic made from the
  regular letters, and any text to try it on. A font starts empty, or as a copy of
  one of dithr's own. The game that plays shows each change at once. See [Fonts](https://github.com/dithrkit/dithr/blob/main/docs/editor.md#fonts).
- `sys.limit` knows `"max_fonts"` and `"max_font_size"`.
- **The code tab knows dithr's API.** Type `gfx.`, or a dot after any other part of
  it, and a list shows what it has, with the arguments of each function. Ctrl+Space
  lists the names of every file of the project, each with its file, where it listed
  the words of the open file. The list gets shorter as you type, and a click takes
  a name too. As you type a call, its arguments are shown over the line, with the one
  you are at lit.
- **API HELP** in the code tab: a column at the right that explains the function the
  caret is on, with the type of each argument and the fields of the objects it takes.
  It has a search, lists the functions that go together, and folds away.
- Every function in the SDK's types has a description, so other editors show one too:
  about 250 functions and values had none.

### Changed

- The FONT tab is the editor's second, on Ctrl+2. The tabs after it move up by one:
  SPRITES is on Ctrl+3, and GAME on Ctrl+7.
- **Project files that are easy to read and to compare.** The editor lays out the
  `map.json`, `sfx.json` and `music.json` it saves in lines: a line for each row of a
  map, and a few notes to a line. They were each one long line. Files in either layout
  load, and one is laid out anew the next time the editor saves it.
- The `spritemark` example draws dithr's own sprites in place of Kenney's.
- **Breaking:** a game's screen is at most 640×480 pixels, or 480×640 for a game held
  upright, down from 1920×1080. A cart with a larger `display.width` or
  `display.height` plays at 320×180. The editor lists it in PROBLEMS, and
  `dithrkit build`, `run` and `export` stop with an error. A game in `expand` mode
  still grows to fill the window, up to twice its size on each side. A size
  with one side out of range now has both sides replaced, where it kept the other.
- **Breaking:** `flags.hex` has four digits for each sprite, up from two, and so
  does `gfx.flagsData`. A file with two still loads, as flags 0 to 7, and the
  editor writes it with four the next time it saves the flags. Earlier versions
  skip a file with four: update everyone who works on a project together.
- **Breaking:** `gfx.fset(n, mask)` keeps the low 16 bits of `mask`. It kept the
  low 8, so a mask over 255 now sets flags it used not to.
- `synth.set` takes a `waveform` up to 15 for a cart's own waves. It used to read a
  number over 7 as 7.
- A game's window opens no larger than the display. One that doesn't fit, such as the
  1920×1440 a 640×480 game gets by default, opens at the largest whole multiple of the
  game's screen that does. A size given with `--window` is kept.
- SONG in the Music tab no longer marks patterns that repeat a name in yellow, as a
  song often has several called `chorus`. PATTERN still says which of them
  `mus.play` plays.
- New projects have a `.prettierignore`, so that `npm run format:check` passes with the
  files the editor saves. Copy it to an older project from a new one.
- `dithrkit export` warns of each file `cart.json` names that is not in the cart.

### Fixed

- `dithrkit export` stopped with a stack trace when `cart.json` had an error in it. It
  and `build`, `run` and `dev` now say in one line that the error is in `cart.json`.
- `dithrkit create` ignored a second name, and now stops. A name with spaces needs quotes.
- In the SDK's types, `border` of `gfx.dlNineSlice` can be left out, as it always could.
- A game in `expand` mode was not itself on the GAME tab at a scale smaller than fits: its
  screen grew to twice its size, larger than the game is at FIT, with nothing to fill it.
  1X to 4X now show the picture FIT shows, smaller.
- With another file named in `cart.json` for the sprites, the palette, the flags, the
  sounds or the music, the editor wrote the old asset over that file at the next edit.
  It now loads the file, and saves what was not saved yet to the old one.
- With an error in `cart.json`, the editor saved the assets under their default names.
  It keeps to the files it had until the error is fixed.
- An asset's file open in the code tab kept its old text when the asset was saved from
  its own tab, and saving it there undid that work. It now follows, or
  asks first if you have edits to the text there.
- The editor dropped the sounds and patterns it could not read from `sfx.json` and
  `music.json` when it saved them. It now says that the file did not load, and leaves
  it alone.
- F5 closed a pop-up of the tab shown, with the wave or the colour made in it.
- A sound ended with a faint tick if its last note dies out or fades.
- The player said nothing of a sprite sheet, a `flags.hex` or a `fonts` in `cart.json`
  it could not use. The log now names the file and what is wrong.
- A number typed into a pop-up of the editor, such as the width in NEW MAP, was
  dropped when you clicked the pop-up's button without pressing Enter first.
- A sound with an envelope, set with `synth.set`, could click between two notes, where
  its release was too long to fit after its decay, and when it was changed as it played.
- `cam.follow` stopped up to 9 pixels short of its target at the default speed, and
  further at a slower one. It now gets there, and moves smoothly on the way.
- An action bound to a stick with `input.map` was never pressed if its binding had no
  `threshold`. It is now pressed past 0.5.
- `synth.playNote` played nothing without a `volume` and an `effect`, which can be left
  out.
- An optional argument passed as `undefined` counts as left out, as in JavaScript.
  Most functions read it as 0 or as NaN: `gfx.print("HI", 4, 4, undefined, 2)` printed in
  colour 0 and now prints in the current colour. `sys.volume(undefined)` muted the game
  and `sys.fullscreen(undefined)` left fullscreen; both now only return the setting. The
  `math` functions no longer return NaN for `undefined`.

### Removed

- The CMake option `DTR_SPRITE_FLAGS`: a sprite always has 16 flags.

## 0.12.0

### Migrating from 0.11

0.12 redesigns the editor. Most games run unchanged; these are the changes that
can need a hand. Each is described in full below.

- **Sounds with a loop** play the notes before the loop once. They used to skip
  them. Remove the notes before a loop to keep the old sound.
- **Sounds by name.** `sfx.play("3")` and `mus.play("3")` look for a sound or a
  pattern called `3`. Pass the number: `sfx.play(3)`.
- **Map functions.** `map.levels()` is now `map.list()`, and
  `map.currentLevel()` is now `map.current()`. Rename them in your code: a game
  that calls an old one stops with an error.
- **Text at `sm` to `xl`** is drawn in a new font, with the same spacing.
- **`sprites.hex` and `flags.hex`** are saved with line breaks, which earlier
  versions can't read. Update everyone who works on a project together.
- **Large maps.** A map is at most 1024×1024 tiles with 6 layers. One over that
  no longer loads: split it into several maps, or use larger tiles.
- **Exports** leave your source out and minify the code. To share a project that
  others can open, use `dithrkit export --cart --source`.
- **Exported carts** are compressed, so people who play them need dithr 0.12.
- **The window waits for the display** before showing a frame (vsync). Set
  `display.vsync` to `false` in `cart.json` to turn that off.
- **The editor's keys.** Some do something else now: see the table under
  "The editor is redesigned".
- **Auto-tile** is gone from the Map tab for now. The tiles it painted stay.
- **On the web**, a game in `integer` mode, the default, is shown larger on
  touch screens and on many high-density ones.

### Added

- **The map a game starts on.** `startMap` in `cart.json` gives the file of one
  of the cart's `maps`. Without it a game starts on the first, as before. In the
  editor, show the map, open its SETTINGS and turn Start on. A flag in MAPS marks
  it when there are more maps than one.

- `display.scaleMode: "expand"`: the game's resolution follows the screen's
  shape, so it fills a phone held either way, a tablet or an ultrawide monitor
  with no bars, cropping or stretching. The cart's size becomes the smallest
  screen the game gets, turned to the screen's shape so that a game pixel is
  the same size upright or sideways; it is shown at a whole-number scale and
  grows to fill, up to twice the cart's size on each side. A 320×180 cart is
  422×195 on a phone held sideways and 195×422 upright. Games read
  `sys.width()` and `sys.height()`, and `sys:resize` fires when the size
  changes. It works natively, on the web and on the editor's GAME tab.

- The `lamplighter` example plays on touch screens: dragging anywhere,
  the black bars around the game included, walks with a floating on-screen
  stick, and the prompts say how to play by touch too. The stick is cart code
  built on the `touch` API, in `examples/lamplighter/src/touchstick.ts`, and
  can be copied into other games.

- `gfx.font(size, family, style)` draws the built-in font in `"bold"`,
  `"italic"` or `"bold italic"`, at `sm` and larger. `xs` is too small for bold
  or italic, and asking for one throws a `RangeError`.

- A variable-width font for dialogue and menus: `gfx.font("md", "mavee")`. Each
  letter has its own width, so most text takes about a sixth less room. Digits are
  all one width, so a score does not move as it counts. It comes in `sm`, `md`,
  `lg` and `xl`, in every style. The default family is still `"mavee mono"`,
  where every letter has the same width in every style.

- `sfx.play` and `mus.play` take a name, as well as a number:
  `sfx.play("jump")` plays the sound called `jump` on the editor's SFX tab, and
  `mus.play("theme")` plays from the pattern called `theme`. A name that nothing
  has plays nothing and logs a warning. When two sounds have the same name, the
  one with the lowest number plays, and the editor marks them. A new name reaches the game while it
  plays. **Breaking:** text used to be read as a number, so a game that passes
  `"3"` for sound 3 has to pass `3`.

- `dithrkit export --desktop --target <key>` exports a desktop build for
  another operating system. Keys are `win32-x64`, `linux-x64`, `linux-arm64`
  and `darwin` (a universal build, also spelled `darwin-arm64` or
  `darwin-x64`); repeat `--target` or give a comma list. It writes one archive
  per target in `build/desktop/`: `<name>-<target>.zip` for Windows and
  `<name>-<target>.tar.gz` for the rest, so the player keeps its executable
  bit. The player comes from the installed `@dithrkit/<target>` package when
  it is the SDK's version, or else is downloaded from the npm registry at that
  version (`npm_config_registry` is honoured), checked against the registry's
  sha512 integrity hash before use, and kept in your own user cache folder
  (`DITHRKIT_CACHE_DIR` moves it). A cached copy is checked against the
  recorded integrity for corruption; the folder is trusted as yours, and
  one that is a link or writable by others is not used. With no
  `--target`, the export is the folder for this system, as before.

### Changed

- **Exported carts are compressed.** The Lamplighter example was 163 KB and is
  now 7 KB, and its web page downloads that much less. Project folders stay
  plain text. Carts from earlier versions still run. **Breaking:** earlier
  players refuse a compressed cart, with a message to export it again, so they
  need to be updated. An exported cart may take at most 16 MiB, compressed.

- **Breaking: `dithrkit export` leaves the source out**, and minifies the code,
  for every target. To share a project so that others can open and edit it, use
  `dithrkit export --cart --source`, which writes `<title>-source.dithr` for
  `dithrkit unpack`. `--sealed` is accepted and does nothing, as the default does
  what it did. A cart no longer carries `package-lock.json`.

- **Breaking:** `map.levels()` is now `map.list()`, and `map.currentLevel()` is
  now `map.current()`. They give the same names as before, and the old functions
  are gone.

- **Breaking: a map is at most 1024×1024 tiles, with at most 6 layers**, down
  from 4096×4096 and 8. A map near the old limits could be drawn in the editor
  and then not load, as its tiles had to fit in the game's memory twice over.
  Now every map within the limits saves and loads, in the editor and in the
  game. A map over them is skipped, with a message in the log, and its file is
  left as it is. `sys.limit("max_map_size")` gives the limit. A file in a cart
  may be 32 MiB, up from 16 MiB, to leave room for the largest map.

- `sprites.hex` has a line for each row of pixels, and `flags.hex` has 16
  sprites to a line. Both were one long line, so git showed any edit as a change
  to the whole file; now it shows the rows that changed, and can merge edits to
  different rows. The lines also give the sheet its size, so `sprites.sheetW`
  and `sprites.sheetH` matter only for a sheet on one line. Files from earlier
  versions load as before, and the editor writes the new layout when it next
  saves them. **Earlier versions of dithr can't read the new layout**: they run
  such a cart with no sprites or flags. `gfx.sheetLoad` and `gfx.flagsLoad`
  read it.

- The built-in font is dithr's own, `mavee mono`, at every size. Text at `sm`, `md`,
  `lg` and `xl` looks different, and takes the same room as before. These sizes
  were letters from the X11 misc-fixed fonts. `xs`, the default for games, is
  unchanged.

- **The editor is redesigned.** Every tab has a new layout on a larger screen,
  and the game has a tab of its own. Your project's files keep their formats,
  apart from the line breaks in `.hex` files above.
  [The Editor](https://github.com/dithrkit/dithr/blob/main/docs/editor.md) is a new guide to it, with a picture of each tab.
    - The game and the console leave the right-hand column. The game plays on
      the GAME tab, and the console is in a panel at the foot of any tab, beside
      a list of problems that `F8` goes through.
    - The Code tab has the project's files as a tree, where files and folders
      are made, moved and deleted, and it finds and replaces in every file.
    - The Sprites and Map tabs draw with both mouse buttons: each has a colour,
      or a tile, of its own.
    - On the SFX tab notes and loops are drawn with the mouse, and on the Music
      tab sounds are put in with it. The Music tab shows how the patterns follow
      one another.
    - The game can be paused (`F6`) and run a frame at a time (`F7`), and it
      pauses by itself while you are on another tab.
    - `F5` saves your code as well, and plays it once it is built. Before, it
      played the code as last saved.
    - There is a colour picker, a settings page, undo for layers, flags and
      every sound.
    - `F1`, or HELP, is a tour of the tab you are on: it lights one part after
      another, with a card that says what the part is and its keys. ALL KEYS on
      a card lists every key of the tab.
    - Below 2× the editor fills the window at a fraction, so its text is larger
      on a 1080p monitor.

    These keys and clicks do something else now:

    | Tab     | Was                                        | Is now                                                                                          |
    | ------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
    | Game    | `Esc`: stop the game                       | Takes the keyboard back; the game goes on. `Shift+F5` stops it                                  |
    | Game    | `F5`, with the keyboard: load the code     | Plays from the start. Saving the code loads it, as before                                       |
    | Game    | `F6`, with the keyboard: load the assets   | Pauses. Edits to assets reach the game by themselves                                            |
    | Code    | `Ctrl+F`, `Ctrl+H`: a prompt for this file | The SEARCH pane, for every file                                                                 |
    | Code    | `Ctrl+O`: a list over the code             | The FILES tree takes the keys                                                                   |
    | Sprites | `-` and `=`: the colour before and after   | Zoom. The colours are on `,` and `.`                                                            |
    | Sprites | Right click: pick a colour up              | Draws in the right button's colour. `Alt`+click picks up                                        |
    | Map     | Right click: pick a tile up                | Paints the right button's tile, or erases. `Alt`+click picks up                                 |
    | Map     | `W`, `A`, `S`, `D`: move the view          | `S` selects. The arrow keys, the wheel and `Space`+drag move the view                           |
    | Map     | `Ctrl+L`: the list of maps                 | MAPS, at the left                                                                               |
    | Map     | `Shift`+click: place an object             | Drag draws one; `Shift`+click copies the one chosen                                             |
    | SFX     | `1` to `8`: volumes 0 to 7                 | `0` to `7`, the volume itself                                                                   |
    | SFX     | `[` and `]`: the note down or up an octave | The octave the piano keys write in. `Shift+Up` and `Shift+Down` on the octave row move the note |
    | SFX     | `Backspace`: clear the note                | Takes it out, and the notes after it move along. `Delete` clears                                |
    | Music   | `N`: name the pattern                      | `F2`                                                                                            |
    | Music   | `Ctrl+Shift+Delete`: take the row out      | Clears the pattern, after asking                                                                |

    In detail:

- The editor's smallest screen is **960×500** editor pixels, up from 800×450,
  and its window opens at that size times the UI scale. The tabs have 160 more
  pixels across and 50 more down.
- The editor's **UI scale can be a fraction below 2×**. A window with no room
  for the 960×500 screen at 2× used to drop to 1×, with small text on a 1080p
  monitor. It now shows that screen at the fraction that fills the window,
  1.6× in a 1536×800 window, with the edges of its pixels smoothed. With room
  for 2× or more nothing changes: whole pixels, and a larger window gives the
  editor more room.
    - The UI scale setting, and `Ctrl+Shift+=` and `Ctrl+Shift+-`, step
      through 1×, 1.25×, 1.5×, 1.75× and the whole numbers from 2×. A chosen
      1× still gives the most room.
    - The window leaves room for its title bar when it opens, where the
      system reports the bar's size.
    - The game keeps a whole number of window pixels for each
      game pixel at any UI scale.
- The editor has a **new shell**. The right column is gone, and every tab has
  the whole window.
    - **GAME is a sixth tab** (`Ctrl+6`), where the game plays. Its bar has
      PLAY or STOP, the scale (FIT, 1X to 4X) and POP OUT. `F5` on any tab
      saves, plays from the start and shows the GAME tab; with the game in
      its own window you stay on the tab you are on. The GAME tab's label
      carries a green mark while the game plays. Closing the game's own window
      shows it on its tab. A game that is not shown keeps the size of its
      screen and does not have the keyboard. The editor opens next time on the
      last tab that was not GAME.
    - **PAUSE and STEP.** PAUSE (`F6`) makes the game and its sound stand
      still, with the picture as it is, and STEP (`F7`) runs one frame, which
      sees the keys you hold. The game does not know that it is paused:
      `sys.paused()` is the game's own pause, as before. Leaving the GAME tab
      pauses the game, and so do the help and a question over it; it goes on
      when it is shown again. In its own window it plays on. A game that starts
      or goes on on its tab has the keyboard, and `Esc` takes it back without
      stopping the game. While the game has the keyboard, `F5`, `Shift+F5`,
      `F6`, `F7` while it is paused, and `Ctrl+1` to `Ctrl+6` are still the editor's; in its own window
      `Esc` and `Ctrl+1` to `Ctrl+6` are the game's.
    - **The GAME tab says what the game is doing.** Its bar gains RESTART
      and the game's frames a second. With no game playing the tab says so,
      with PLAY. When the build has errors, `F5` plays nothing, stops a game
      that was playing, and the tab shows "Not started", the first error
      with a link to its place, and SHOW PROBLEMS: the code of the build
      before is no longer played as if it were the new one. When the game's
      code throws, the tab shows the error in the editor's own text in place
      of the game, with a link to the place its stack names and RESTART. The
      tab's label carries a red mark in both cases.
    - **The code tab has a FILES pane** at its left: the project's folders
      and files as a tree, in place of the list that `Ctrl+O`
      put over the code. A press on a file opens it, a press on a folder
      shuts or opens it, and a file with edits that are not saved carries a
      dot. A folder is shut until it is opened, by a press or because the
      file the code shows is in it, and the folders left open are open the
      next time the project is (kept in `.dithr/editor.json`). `Ctrl+O` now
      gives the tree the keys, on the file shown: Up and
      Down choose, Enter opens, Esc gives the keys back to the code. Folders
      that tools fill (`node_modules`, `build`, `dist`) and names that start
      with a dot are left out. The open files' tabs above the code are the
      redesign's tabs: a cross on each closes it, as a middle click does.
    - **Files and folders are made, renamed, moved, copied and deleted in the
      editor.** `+ NEW` under the FILES tree makes an empty file or a folder,
      in the folder chosen: the one last pressed, or the one of the file
      shown. The three dots at the pane's head rename what is chosen (`F2`
      while the tree has the keys), move it to another folder, duplicate a
      file as it is on disk (`enemy.ts` gives `enemy-copy.ts`), or delete it.
      Dragging a row onto a folder moves it too. Delete always asks, says how
      many files go with a folder, and says when edits that are not saved go too. A
      file that is renamed or moved keeps its tab and its edits; the imports
      in the code are yours to change, and the build says which.
    - **The cart's own files can be moved too.** Rename or move the palette,
      the sheet, the flags, a map, the sounds, the music or the web export's
      page, or a folder with some of them in it, and `cart.json` gets the new
      path, with the rest of it as it was; the pop-up says so first. Where a
      file is found by its name alone, as `src/main.ts` is, the pop-up says
      what stops working. A delete says what the file is to the cart. Only
      `cart.json` itself stays as it is.
    - **PROBLEMS lists the files that are missing**: each one that `cart.json`
      names and the project does not have, and `src/main.ts`, with what the
      game goes without. A press goes to the line of `cart.json` that names it.
    - **Finding and replacing is a SEARCH pane**, a tab beside FILES at
      the head of the code tab's left column, in place of the prompt at the
      tab's foot. `Ctrl+F` shows it, looking for what the code has chosen.
      What is typed is looked for in every text file the tree shows, open
      files as they are in the editor, and the matches are listed file by
      file, each line with its number and the match marked. A press on a
      line shows it in the code; Enter in the field, or `F3`, goes to the
      next match and Shift with either to the one before, through the files
      and round. Three switches beside the field: match case (`Aa`), whole
      word (`ab`) and regular expression (`.*`). The matches in the file
      shown are marked in the code while the pane shows.
    - **Replacing is in the same pane.** `Ctrl+H` (`Cmd+Option+F` on a Mac),
      or the arrow beside the field, opens a second field for the new text,
      and each line of the list then shows what it becomes: the old text
      struck out, the new beside it. Enter in that field replaces the match
      the code has chosen and goes to the next, a button on the line under
      the pointer replaces that line's matches, and ALL (`Ctrl+Enter`)
      replaces every match in every file, after asking when a file other
      than the one shown would change. `AB` gives the new text the case of
      the old (`Lamp` to `Lantern`, `LAMP` to `LANTERN`); with `.*` on,
      `$1` in the new text is the expression's first group. Nothing is
      written: a replacement is an edit that undo takes back in its file, a
      file that was not open is opened with it, and SAVE ALL writes them. A
      file with unsaved edits kept from the last run is searched and
      replaced in as those edits have it; one that waits for an answer
      about a change on disk is left alone until it has one.
    - **The code tab's left column folds away** to a strip, with the arrow
      at its head or `Ctrl+B`, and that is kept with the project's personal
      settings. It is wider while SEARCH shows. `Ctrl+Shift+E` shows FILES
      with the keys in the tree.
    - **The console is in the panel**, a drawer above the status bar that is
      the same on every tab. The PANEL button at the right end of the status
      bar, or `Ctrl+J`, opens and shuts it; it never opens by itself. The tab
      shown makes room for it. Its top edge drags, and a double click puts it
      back. Whether it is open, its page and its height are kept in
      `.dithr/editor.json`.
    - **PROBLEMS is the panel's first page**: the errors and warnings of the
      last build and the last type check, each with its file, line and
      column. A click on one opens the file there, and `F8` and `Shift+F8`
      step through them from any tab. The status bar counts them beside the
      PANEL button; a click on the counts opens the panel on PROBLEMS, or
      shuts it when that is the page it shows.
    - **Errors show in the code.** A wavy line is under what the last build or
      type check found wrong, the line's number is in its colour with a mark
      beside it, and the small picture of the file has a mark there too. The
      pointer on the word or the number brings up the message, and the status
      bar says it while the caret is on the line. The marks move with the code
      as it is edited, and `F8` goes to where they are now. The line numbers
      are one character wider for the mark.
    - The small picture of a short file shows all of it, a pixel to a line. It
      showed only the first lines of a file with fewer lines than the view has
      pixels.
    - **A save that fails stays in view.** The status bar of every tab says
      which file could not be saved and why, with TRY AGAIN, until it is saved.
      It was a message that went away by itself, with no reason.
    - **A tab with nothing to show says so**, with the button that mends it:
      no file open (SHOW FILES), no match (TURN MATCH CASE OFF, where that is
      why), and no map (`+ NEW`). An empty sound and a song with no sounds say
      how to begin.
    - A project with no map has none until you make one. The editor made an
      empty one when the Map tab was opened. The first one made is `map.json`,
      or the file that `cart.json` names.
    - A map file that changes on disk to have the name of another map is not
      loaded, and the editor says why. One of the two could be saved over the
      other's file.
    - A console line that names a place now ends in it, as a link that opens
      the file there, in place of starting with it.
    - **The top bar** has the six tabs, UNDO and REDO, SAVE for the tab shown
      (it is dim when that tab has nothing to save) and SAVE ALL, and at the
      right HELP, which is the tour that `F1` opens, and SETTINGS. A
      button shows its name, its key and what it does when the pointer rests
      on it. A tab's dot now says that any of its files is not saved: for
      CODE, any open file.
    - **The sprite tab is panes**: PALETTE at the left, then a column of
      tool buttons, the CANVAS, SHEET over SPRITE at the right, ANIMATION
      and PREVIEW along the foot. They take
      the place of the left panel.
        - PALETTE has three sizes of swatch, S, M and L. Until one is picked
          the palette's size chooses. Colour 0, which sprites are seen
          through at, has checks on its swatch. Removing a colour is in the
          menu behind the three dots.
        - SHEET shows the sheet at the zoom its stepper or Ctrl+wheel sets,
          and has a bar each way when the sheet is larger than the pane. The zoom is
          the map tab's too.
        - SPRITE has the sprite's number, which can be typed; its size, any
          from 1×1 to 4×4 tiles in place of seven fixed ones; flip and
          rotate; and its flags. **A flag is now set or cleared on every tile
          of the block chosen**, where it was the first tile's alone. One
          that only some of the tiles have is hatched, with a line that says
          on how many, and MAKE SAME sets it on them all. Undo takes a change of
          a flag back, which it did not.
        - ANIMATION shows its frames as pictures: a press chooses one, and
          the place after the last adds one. A frame is a whole block of the
          size chosen, so 16×16 sprites of 8×8 tiles play as they are, where
          frames went a tile at a time. It can play once or round and round,
          and back and forth. PREVIEW beside it plays them. The two fold away
          with the arrow in PREVIEW's title.
        - **Each mouse button draws in a colour of its own**: the left in L,
          the right in R, with every tool that draws. Click a swatch for L,
          right-click it for R; `X` or SWAP swaps the two. R starts as colour
          0, so the right button erases. Alt+click on the canvas picks a
          colour up for the button pressed, where a right click did.
        - The keys `-` and `=` zoom the canvas, as they do the map. They went
          through the colours, which `,` and `.` now do. Space plays the
          animation and stops it, as `P` does.
        - When some tiles of the block have a flag and others do not, the
          canvas outlines the ones that have it. With the pointer on a flag
          in SPRITE, it outlines that flag's tiles.
        - The status bar says the tool, the sprite, the pixel under the
          pointer, the zoom when it is not the automatic one, and what each
          button draws.
        - The size of the swatches and the fold are kept in
          `.dithr/editor.json`.
    - **The map tab is panes** too: MAPS over LAYERS at the left, then the
      tool buttons, the map, and SHEET over TILE at the right. The zoom and
      the minimap lie over the map's right corners. They take the place of
      the right panel, which had the tile picker over the layer list.
        - MAPS lists the project's maps with their sizes: a press shows one.
          `+ NEW` asks for a name and a size; the three dots rename the map
          shown, duplicate it or delete it with its file, after asking.
          SETTINGS (`Ctrl+Shift+R`) has its name and its size. A map keeps
          its file's name when it is renamed. The list that `Ctrl+L` opened is gone.
        - LAYERS lists the layers, the one drawn last at the top. Its dot
          shows a layer or hides it, a drag moves it in the stack, and the
          three dots rename it, duplicate it, move it or delete it. Undo takes
          every one of these back, where a layer's new name stayed.
        - **Each mouse button paints a tile of its own**: the left in L, the
          right in R, with every tool that paints. A press on the sheet
          chooses for the button that makes it, and a drag with Shift a stamp.
          `X` or SWAP swaps the two. R starts empty, so the right button
          erases.
        - Alt+click picks a tile up from the map for its button, where a right
          click did, and Alt+drag a stamp of any tiles of the map, which need
          not lie together on the sheet.
        - TILE has the two tiles, L's size, which can be set there as well as by
          a drag over the sheet, its flags, and the tiles and stamps painted
          with lately, up to twelve, to choose again. EDIT IN SPRITES shows it
          in the sprite tab.
        - OBJECT takes TILE's place on an object layer: the name and type of
          the object chosen, which could not be edited, its place and size, which
          could only be dragged, and DELETE. With the object tool a drag from an empty place draws a new
          object, and Shift+click puts a copy of the one chosen at the
          pointer, with its properties.
        - `S` selects, as in the sprite tab; `V` still does. WASD no longer
          moves the view: the arrow keys, the wheel and Space+drag do.
        - The layers that are not chosen show from the start, where `H` had to
          be pressed, and for an object layer the minimap shows the tiles
          under it.
        - The status bar says the map, the layer, the tool, the tile under the
          pointer and what each button paints.
        - The map scrolls past its right and lower edges by half a view, and
          what is past the edge is striped. `Ctrl`+wheel zooms about the
          pointer, and `-` and `=` about the middle.
        - The minimap shows each tile in the colour most of it has, and a drag
          on it goes along. It hides while the whole map is in view.
        - Auto-tile is gone until it is designed again, and so are its keys,
          `Ctrl+A` and `Ctrl+Shift+A`. The tiles it painted stay as they are.
        - MAPS and LAYERS fold away together, and that is kept in
          `.dithr/editor.json`.
    - **The SFX tab is panes** too: SOUNDS over KEYS at the left, then the
      tool buttons, the notes, and BRUSH over SOUND at the right. All 32 notes show
      at once, where the grid had to be scrolled.
        - **Notes are drawn with the mouse**: a press or a drag on the
          pitches writes the wave, the volume and the effect set in BRUSH, and
          the right button clears. Shift+drag, or the line tool, draws a line,
          and Alt+click picks a note up into BRUSH. The volumes are drawn the
          same way, in a row of their own below. A drag over notes that were
          there gave them a new pitch only, as the keys still do.
        - **The loop is a bar over the notes**: drag along it to make one, and
          drag its ends to change it. SOUND has its ON and OFF and its first
          and last note. Notes the loop keeps from playing are marked. `Ctrl+L`
          starts it at the cursor and `Ctrl+Shift+L` ends it there.
        - KEYS is a piano: it shows which key writes which note, plays with the mouse, and
          `[` and `]` change its octave. The keys write a note whichever row
          the cursor is on.
        - With notes selected, by a drag over their values or Shift+arrows,
          BRUSH shows what they have in common, and changes all of them.
          `Ctrl+Shift+Up` and `Down` move them by a half tone.
        - Enter puts a rest in at the cursor and Backspace takes a note out,
          and the notes after it move along. Delete clears it.
        - `Shift+Space` plays from the cursor. IN PATTERN plays the music from a
          pattern that has the sound: the one chosen on the Music tab, or else the
          first. SOUND lists those patterns: a press
          shows one in the music tab. Keep playing starts the sound again when
          it ends, and Hear the notes can be switched off.
        - A sound's name is typed in SOUND, up to 12 characters, or after a double-click in
          SOUNDS or `F2`. Duplicate (`Ctrl+D`) copies the sound to the next
          empty one, and Clear asks first.
        - **Undo covers every sound**, and goes to the one it changes. It was
          forgotten when another sound was chosen.
    - **The Music tab is panes** too: SONG at the left, the pattern chosen in
      the middle, and SOUNDS over PATTERN at the right.
        - **SONG says how the music goes.** Each run of patterns has a heading:
          it plays round and round, plays once, or goes on at another pattern.
          A bracket shows a loop.
        - **The pattern shows its sounds' notes**, a lane for each channel, all to
          the same time: a ruler in seconds, where a loop starts again, and
          from when a channel is silent.
        - **The mouse puts sounds in**: choose one in SOUNDS, the same one as
          on the SFX tab, and press a cell of SONG or a lane. A drag down
          SONG fills the cells, the right button clears them, and Alt+click picks
          a sound up. The arrow beside a sound plays it.
        - PATTERN, or Shift+Space, plays the pattern chosen round and round.
          With Follow on, the tab shows the pattern that plays. Choosing
          another one switches Follow off.
        - Each lane has MUTE and SOLO, and a menu. What happens when a pattern
          ends is chosen from a list, and `F` still goes through it.
        - A pattern's name is typed in PATTERN, up to 12 characters, or after
          a double-click in SONG or `F2`. `N` no longer does that.
        - Duplicate (`Ctrl+D`) copies the pattern to the next empty one.
          `Ctrl+Shift+Delete` clears the pattern, after asking. It took the
          row out, which is now "Take it out" in PATTERN's menu. Insert says
          there is no room when the last pattern is in use, where it dropped
          that pattern.
        - Undo shows the pattern it changes. SONG folds away, and that is kept
          in `.dithr/editor.json`.
    - **EDIT on a colour opens a colour picker**, in place of a field for its
      six digits: a square of every strength and brightness, a bar of hues,
      the colour as it was and as it is now, the digits, and sliders for RGB
      or HSV. The digits have the keys as it opens, so typing a colour and
      Enter works as it did.
    - **Removing a colour shows the palette in the pop-up**, to choose which
      colour takes its place with a press or the arrow keys.
    - **Questions and prompts are pop-ups of one kind.** What lies behind is
      dimmed, and every answer is a button. Left, Right and Enter choose one,
      and the keys from before (`S` and `D`, `K` and `L`, `A` and `N`) still
      answer. `Esc` is CANCEL, where there is one. "Go to line" (`Ctrl+G`) and
      "Go to sprite" (`N`) say which numbers there are, and a number that is
      not one of the sprites is refused with the reason.
    - **The settings are a page** that fills the window, in place of a box
      over the tab. CODE, GAME and WINDOW have a pane each, every value a
      setting can have is shown and chosen with one press, and beside each
      setting is whom it is for: you in every project, you in this one, or
      everyone on the project. The foot lists the file each of those is kept
      in. With UI scale on AUTO the page says what it comes to. The arrow
      keys work as they did, and the cross, `Esc` or `Ctrl+,` closes it.
    - **`F5`, `Shift+F5`, `F1`, `F8` and `Shift+F8` have a second key**: `Ctrl+R`
      plays and `Ctrl+.` stops, `Ctrl+?` opens the help, and `Alt+Down` and
      `Alt+Up` go to the next problem and the one before. Tips name both. While
      the game has the keyboard, `Ctrl+R` and `Ctrl+.` are the game's. On a Mac,
      Ctrl is Cmd.
    - **`F2` or a double-click renames** on every tab that has something with a
      name. `F2` in the code renames the file shown, or what is lit in FILES,
      and a double-click on a row of FILES renames it. `Ctrl+D` duplicates the
      layer on the map tab, and the file while FILES has the keys; in the code
      it copies the line, as before. (On the Music tab a double-click on a
      sound still shows it on the SFX tab.)
    - **ALL KEYS, the help's list of keys, is made from the buttons themselves**, so it
      and the tips say the same. The keys of every tab are in a box at the
      left, the keys of the tab shown beside it, and the list scrolls where
      the panel leaves it too little room. It covers the tab only: the top bar
      and the status bar stay.
    - The list of completions (`Ctrl+Space`) stays until a name is taken or
      the caret moves. It closed again at once, before it could be seen.
    - On the map tab, the keys that change or add a layer wait while a stroke
      is drawn: the rest of the stroke went to the other layer.
    - The dividers of the right column are gone. Where they were left
      (`sideW`, `gameH` in `.dithr/editor.json`) is no longer read or
      written.

- The editor's sprite and map tabs choose sprites and tiles from the **sheet
  as it is**, in a SHEET pane (as above), in place of the small panels at the
  side. A sprite of several tiles stays in one piece, at the largest
  whole-number zoom that fits every column of the sheet, up to 32 pixels a tile.
    - Ctrl+wheel over the sheet zooms it, from 1x to 8x. The wheel scrolls it,
      sideways with Shift or a trackpad when the sheet is wider than the pane.
      The zoom is kept in `.dithr/editor.json`, and is the same in the two tabs.
    - It scrolls to the sprite chosen with the arrow keys or `N`, and to a
      tile picked up from the map.
    - The sprite under the pointer is outlined, and shows enlarged in a box
      with its number and flags, left of the pane.
    - Tab opens the sheet view: the sheet alone, filling the tab, at the
      largest zoom that shows the whole sheet, or the one chosen if that is larger. Choosing a sprite, a tile or
      a stamp there closes it, and so do Tab and Esc.
    - A stamp, Shift+drag in the map tab, is a rectangle of the sheet.
- The editor's status bar has a **hint line** at its right end: it says what
  the pointer can do where it is, such as `Alt+click: pick up
Space+drag: pan` over the map, or how a divider drags. A status message is
  shown in its place while it is up, in the map tab too, where there was no
  room for one.
- The editor's map view opens zoomed in, at the largest zoom at which a tile
  is 24 pixels a side or less: 3x for 8-pixel tiles, where it opened at 1x. The zoom chosen is kept in
  `.dithr/editor.json`, and Home goes back to the opening zoom.

- The `lamplighter` example uses `display.scaleMode: "expand"`, so it fills a
  phone held either way. Its HUD, title and end screens lay out to the screen's
  size, the cavern is centred when the screen is larger than it, and turning
  the phone mid-run keeps playing.
- In fullscreen, the web player's ✕ button fades out after three seconds
  without input, so it doesn't cover the game's corner, and comes back on a
  tap or a mouse move. It can't be pressed while faded.
- New projects from `dithrkit create` use `display.scaleMode: "expand"`, so
  they fill phones held either way by default. The templates read
  `sys.width()` and `sys.height()`: the platformer's camera follows the player
  and centres a level smaller than the screen, and its HUD sits at the top.

- The web player hides its toolbar in fullscreen, so the game gets the
  screen's whole height, and shows a small, faint ✕ button in the top right
  corner to leave fullscreen. There, a phone held sideways now shows a 16:9 game
  edge to edge from top to bottom, at about 693×390 CSS pixels.
- On the web, `display.scaleMode: "integer"` also counts whole steps in device
  pixels, and takes them when they give a larger image than whole CSS pixels.
  A 2x screen with room for 2.6x now shows the game at 2.5x (800×450) rather
  than 2x, still crisp.
- On a touch screen, integer mode on the web fills the available space like
  letterbox. With the toolbar showing, a phone held sideways shows the game
  at about 615×346 CSS pixels instead of 320×180, and in portrait it spans the screen's width.

- **Breaking:** a sound with a loop plays the notes before the loop once, then
  goes round the loop, as in PICO-8. It used to start at the loop, so those
  notes were never heard. A sound whose loop starts at note 0 plays as before.
  To keep the old sound of one whose loop starts later, remove the notes before
  the loop, so that it starts at note 0.

- `_fixedUpdate` runs the nearest whole number of steps a frame, carrying
  the rest, instead of every whole step that has built up. When `ups`
  equals `fps`, the cart now gets one step a frame where frames are uneven,
  where it used to get 0, 2, 0, 2. 60 fps on a 144 Hz display is such a
  case: frames there last two or three refreshes. Moving objects no longer
  stutter there.
- On the desktop the window now waits for the display's refresh before
  showing a frame (vsync), as on the web, so a 60 fps cart on a 60 Hz display
  no longer doubles or drops a frame every few seconds. The game still runs
  at `timing.fps`, up to the display's refresh rate. `display.vsync: false` in cart.json turns it off, and
  `sys.vsync()` and `sys.setVsync()` read and change it at run time, so a
  game can offer it as an option. When the driver does not wait, or the
  window is hidden, a timer paces frames as before.

### Fixed

- A game whose functions are exported, as in `export function _draw()`, runs when
  its code is minified. `export --sealed` made carts of such games that stopped
  with "unsupported keyword: export".

- **An exported game had none of the sprites, flags, sounds or music of a
  project made with `dithrkit create`**, nor its first map, until its
  `cart.json` was edited by hand. The editor saved them to files that
  `cart.json` did not name. It now adds the names when it saves, and when the
  game is played. A project made before gets them the same way: open it, press
  `F5` and export again.
- The `platformer` example's `cart.json` named a sprite sheet it does not have.
- In the editor's SFX tab, `Ctrl+Shift+L` ended the loop one note after the
  cursor.
- In the editor's music tab, a space typed in a pattern's name also started or
  stopped the music.

- The editor's UI scale can be stepped back up to the largest that fits after
  choosing a smaller one. At a scale that doesn't divide the window evenly,
  such as 3x in a window opened at 4x, the settings screen and Ctrl+Shift+=
  stopped one short of it.

- On a screen whose device pixel ratio is not 1, the web player's canvas
  buffer stayed at the cart's window size times the ratio whatever size the
  page showed the game at, so the game was drawn too large and shrunk by the
  browser, losing pixels unevenly. The page now sizes the canvas with a style
  rule that SDL's own inline sizes cannot override, and the buffer matches
  the canvas on every screen.

- Music moves on to the next pattern on the sample the last one ends, counted
  by the audio, on all four channels at once. It used to move on at the first
  frame after the end, which left a gap of up to a frame at every pattern
  change. Over a song those gaps added up, so the music ran slow, and the four
  channels could start a pattern a few milliseconds apart.
- Inside `_fixedUpdate`, `mouse.btnp`, `pad.btnp`, `touch.pressed`,
  `touch.released` and `key.btnr` repeats now work as `key.btnp` and
  `input.btnp` already did. A press on a frame that runs no fixed step is
  seen on the next one, and a frame that runs two steps reports it once.
- In the map editor, a stamp is made of the tiles dragged over with Shift, now in
  the SHEET pane. The tile picker of 0.11 cut it from the sheet's own columns
  instead, so unless the sheet had as many columns as the picker (13 at 8 by 8,
  where a sheet is usually 16 wide) it painted other tiles than the ones
  dragged over, and the highlight showed the wrong cells.

- On Windows, a cart in a OneDrive folder (or other cloud, dedup or app-alias
  reparse point) no longer has its files refused as links. Only symbolic links,
  junctions and WSL links count.
- The editor saves a code file with the line ending most of its lines have.
  A file of LF lines with one CRLF line was saved with CRLF on every line once
  it was edited, so the whole file showed as changed. A file with as many of
  each keeps the first kind; a file with no line break is saved with LF.
- `dithrkit create my-game --help` (and `npm create @dithrkit my-game -- --help`)
  shows the usage text. It printed "Unknown option: --help" when `--help` or
  `-h` came after the project name.
- Frame times reached the cart with the jitter of the frame-rate limiter, so
  at 60 fps `sys.delta()` varied between about 16.2 and 17.1 ms and
  `sys.drawFps` flickered between 59 and 60. A frame time within 2 ms of a
  whole number of the display's refreshes (with vsync off, of frames at the
  target rate) is now handed out as exactly that, and the difference is carried to the next frame, so `sys.time()`
  still follows the clock. `_fixedUpdate` at the same rate as the frames now
  runs once per frame instead of 0 or 2 times on a late or early one.
- `sys.drawFps` rounds the frame rate instead of truncating it.
- `sys.drawFps` averaged 1 / frame time, which reads high whenever frames
  differ in length: 60 fps on a 144 Hz display, where frames last 2 or 3
  refreshes, showed 62 or more. Its label now counts frames over each
  second and changes only between them, and its graph follows the inverse
  of the average frame time.

### Performance

- The editor draws the map, when it is zoomed in, and the sprite canvas with
  fewer calls.

## 0.11.0

### Security

- **Breaking:** on desktop, `sys.clipboardGet` hands a game the system
  clipboard only in the frame the player presses V with Ctrl or Cmd held. At
  any other time it returns the text the game last passed to
  `sys.clipboardSet`. A game could read whatever the player last copied (a
  password, say) on every frame. Read it when `key.btnp(key.V)` is true. The
  editor is not affected.
- `dithrkit export` and `export --init-shell` no longer write through
  symbolic links. A project folder from someone else could hold a link where
  an output file belongs (`build/web/index.html` pointing at a file in your
  home folder), and the export overwrote what the link pointed to. A link
  where an output file belongs is now replaced by the new file.
- **Breaking:** `export` refuses an output folder inside the project that is,
  or sits under, a symbolic link. To export through a linked `build/`, pass
  `--out` with a folder outside the project.
- A cart no longer packs files reached through a linked folder inside the
  project (`"sprites": "data/secret"` with `data` a link). The WASM stage and
  watch tools follow the same rule.
- `dithrkit serve` and the WASM dev servers no longer hand out files reached
  through a link.
- **Breaking:** `serve` and the dev servers answer 403 to a request whose
  `Host` header does not name this machine (`localhost`, `127.0.0.1`,
  `[::1]`, or the address given with `--host`), which is how a web page on
  another site reads a local server (DNS rebinding). Reaching the server by
  a host name on your network stops working; use its IP address.
- **Breaking:** `web.shell` in `cart.json` must be a file inside the project,
  not reached through a link. `--web-shell <path>` on the command line is
  not restricted.
- **Breaking:** `dithrkit unpack` and cart export refuse files named like
  Windows devices (`NUL`, `COM1`, `aux.txt`, and so on) and names holding
  `< > " | ? *`, as the engine already does for files a game writes.
- The `cd` line `dithrkit unpack` prints is quoted, so a cart file named
  `$(command).dithr` cannot put a command in a line you paste.
- A cart could hang the player for good, past the 5 second script limit, in
  three ways. All three now end in the error screen:
    - by throwing a value whose `toString`, `stack` or `lineNumber` never
      returns: the engine read the error after it had stopped timing;
    - by making `_update`, `_draw` or another callback name a getter that
      never returns;
    - with `particles.emit({ count: 300000000 })`, a loop in the engine that
      the limit could not stop. A burst is now at most the pool's size.
- One `gfx.sprBatch` call, or a loop of them, could run for minutes: the
  limit stops script code, not an engine function it called. `sprBatch` now
  looks at the limit itself.
- `gfx.sheetCreate` refuses a tile side over 4096, and a tile over 128×128
  pixels is batched straight from the sheet: `sprBatch` kept remapped copies
  of tiles, 512 MiB of them for a tile the size of the largest sheet.
- The dev runtime (`dithrkit dev`) could read freed memory, or hang, when a
  project's code was reloaded. A map object's `props` were copied to the new
  code through `JSON.stringify`, which runs the project's own code when they
  have a `toJSON`, a getter or a Proxy, and that code could remove the object
  being copied, loop for good, or leave values of the old code with the new.
  Props are now copied as plain data without running any code.
- **Breaking:** following from that, a map object's `props` that cross a hot
  reload (or Play in the editor) keep only what is plain data: a getter's
  value and what a `toJSON` returns are no longer copied, a `Date` arrives as
  an empty object, and props nested deeper than 32 levels or holding more
  than 65536 values are dropped.
- The dev runtime's file watchers stay out of a folder that is a symbolic
  link. A project with two links to its own folder kept the runtime scanning
  without end, and a link out of the project had it watch whatever was there.
- **Breaking:** a game may not write or delete, in any folder, a file a
  development tool takes its settings or code from: `package.json`, the lock
  files (`npm-shrinkwrap.json`, `yarn.lock`, ...), `tsconfig.json`,
  `jsconfig.json`, `eslint.config.*`, `prettier.config.*` and the others
  listed under `sys.writeFile`. Before, only those at the top
  of the project were refused, and `data/eslint.config.mjs` was not.
- A cart could run past the 5 second script limit, and hang the player for
  good, by looping on an engine call whose argument never finished
  converting (`gfx.pset({ valueOf() { for (;;) {} } })`): the limit stopped
  the `valueOf`, the engine call went on with a default, and the loop went
  round again. Every engine call now ends the script once it is out of time.
  The check adds about 1 ns to an engine call (`math.flr` 18.2 to 19.1 ns on
  an M-series Mac).

### Fixed

- `gfx.sprBatch` ignored the `gfx.fillp` pattern, so a batch drew solid where
  `gfx.spr` drew the pattern. A batch under a fill pattern now draws like
  `gfx.spr`, at that speed.
- Two carts running in one page shared the text of `sys.clipboardSet`. Each
  cart now gets back only its own.
- The editor no longer saves over a project file it could not load. A
  `map.json`, `sfx.json` or `music.json` that is not valid JSON (a merge
  marker, a trailing comma), or a `sprites.hex`, `flags.hex` or `palette.hex`
  of the wrong size, used to leave the editor showing an empty map or a blank
  sheet, and the first edit wrote that over the file. The editor now says
  which file did not load and leaves it alone until it loads or is removed;
  on quit, edits made meanwhile are kept in `.dithr/asset-unsaved-<file>`.
  Saving the file's text in the editor's code tab loads it into its editor.
- `gfx.sheetLoad` and `gfx.flagsLoad` accept whitespace after the last byte,
  as the engine's own loaders do, so a `sprites.hex` or `flags.hex` that a
  text editor ended with a newline loads in the editor. A text that is not
  the whole sheet now changes nothing; before, the pixels up to the first bad
  character were written.
- What an event handler, `_save` or `_restore` throws no longer stays pending
  when its text cannot be read, to turn up later as the error of an unrelated
  call such as `gfx.tilemap`.
- The editor keeps an asset's edits in `.dithr/asset-unsaved-<file>` on quit
  when its file cannot be written, instead of dropping them. The copy has a
  name of its own now: under `unsaved-<file>`, opening the asset's file in
  the code tab took it for unsaved edits to the file's text.
- An asset file saved from the editor's code tab is loaded into its editor
  at once, as one changed by another program is.
- `dithrkit serve` and the WASM dev servers answer 500 when a file cannot be
  read, instead of stopping with an unhandled error.
- Undoing the deletion of a map object in the editor brings back the whole
  object, `props` included, at its old place in the layer. Before, it came
  back without its props at the end of the layer, and earlier undo steps
  then changed the wrong object.
- Undo or redo while a sprite or map selection floats puts the selection back
  where it was lifted from, instead of leaving it both there and floating.
  Autosave waits until a floating selection is put down: it used to write
  the sheet or map with a hole where the selection came from.
- Loading a sheet, level, sounds or music file that changed on disk clears
  that asset's undo history in the editor. Its steps belonged to the old
  content, and undoing one wrote a mixture of the two.
- The editor's undo histories are bounded by size as well as by count: a few
  fills of a large map, or edits to a file of 20000 lines, could use up the
  editor's memory. The newest step is always kept.
- The code cursor no longer lands between the two halves of an emoji (or any
  character outside the BMP) after Up, Down, Page Up, Page Down, a mouse
  click, a find or a deleted line. Typing there saved invalid UTF-8.
- Ctrl+Shift+Up and Ctrl+Shift+Down in the code editor move every line of a
  selection made upwards, not all but one.
- A level whose name is 64 bytes or longer is saved to its own file again.
  The editor did not recognise the shortened name the engine keeps and wrote
  the level to a new file.
- A game that writes a file in its own folder (`sys.writeFile` of a save,
  `gfx.exportPNG` of a screenshot) no longer has its assets reloaded by the
  dev runtime, which stopped its music and put back its maps with every
  save, nor its code when the file is a `.js`. A change another program makes
  to the same file still reloads.
- A tween that reloaded code starts at top level or in `_restore` keeps
  running. It used to be dropped at the end of the reload, and its handle
  then answered for the next tween started. A reload that fails drops the
  tweens the failed code started.
- `tween.cancel`, `tween.cancelAll` and `tween.seqCancel` called by reloaded
  code at top level settle the Promises of the old code's tweens in the
  runtime that made them. They were called through the new one.
- A key pressed while the game was paused or on the error screen no longer
  counts as a new press (`key.btnp`, `input.btnp`) in the first
  `_fixedUpdate` after it resumes.
- On macOS, Cmd+W on the pause or error screen no longer leaves Cmd+Q and
  the close button unable to quit.
- A save file that could not be loaded is no longer overwritten with empty
  data when the game quits. It is kept beside the new one as
  `save.json.damaged-<time>`, and nothing is written at quit unless the cart
  changed its data. Saves are written whole or not at all, so a crash during
  a write no longer leaves a file cut short. A write that fails is tried once
  more when the game quits.
- On the web, when the browser's storage fails to load at start-up (or takes
  over 15 seconds), the game runs without saving for that session. Before,
  its first save could erase every game's saved data on the site.
- A fifth gamepad takes a slot when one of the first four disconnects.
- Very large values and NaN given to the `ui` layout functions, to
  `gfx.textWidth` and `gfx.textHeight` with a custom font, to `gfx.tilemap`
  with a camera near the edge of int32, to `col.rect`, `particles.draw` and
  `math.noise` no longer overflow: a particle far off screen could be drawn
  as a band across it, and `col.rect` could report boxes at the edge as
  touching.
- `ui.withGroup` no longer pops the caller's group when its callback popped
  its own, and pops what the callback left pushed.
- A project's `cart.json` over 16 MiB is refused, as a cart file's is,
  instead of read whole into memory, and the engine stops cleanly when it
  runs out of memory while starting a cart.
- An argument whose `valueOf`, `toString` or getter throws
  (`sys.setTargetFps(obj)`) reads as the argument's default, as it did, but
  the error no longer stays behind in the engine. It surfaced later from an
  unrelated call, `gfx.tilemap` or `mus.set`.
- The map and sprite editors counted sprites in 8 pixel tiles whatever the
  cart's `sprites.tileW` and `tileH`. With other tiles, the map editor
  painted tile ids that the game draws as a different sprite, and the
  sprite editor drew in, and set the flags of, the wrong sprite. Both now
  follow the cart's tile size, also when the tiles are not square. The
  sprite sheet overview shows as many columns as the sheet has, when that is
  fewer than 16, and the editor's own sheet is cut in the cart's tiles.

### Changed

- The environment variable `DITHR_SAVE_DIR` names a folder for every cart's
  saves, in place of the user settings folder. The engine's own tests set it,
  so running them no longer leaves save folders in
  `~/Library/Application Support/dithr` (or its Linux and Windows
  equivalents).
- Save All (Ctrl+Shift+S) in the editor writes only the assets that have
  edits, and those with no file yet. It no longer rewrites unchanged files,
  which re-exported a PNG sheet in the palette's colours and could write over
  a file that had just changed on disk.
- Undo and redo with nothing to undo no longer mark the sheet or map as
  edited.
- **Breaking:** renaming a sound in the editor's SFX tab is F2, not N. N is
  a piano key, and now plays and enters its note like the others.
- A build from source stops at configure if the SDL3 or QuickJS-NG tag it
  fetched is not at the commit recorded in `CMakeLists.txt`. QuickJS-NG's own
  interpreter and test programs are no longer built. CI fetches the
  Emscripten SDK at a fixed commit and runs GitHub's actions by commit.
- **Breaking:** an SFX speed is 1 to 32. `synth.set` and `sfx.json` take a
  larger one as 32: it already played as 32, but music waited for the
  pattern as if it were slower, leaving silence.
- `ui.hsplit` and `ui.vsplit` keep the fraction within 0 to 1 (NaN is 0).

### Performance

Measured with `tests/perf/perf_blit.c` and `perf_primitives.c`, release
build, one Apple M-series core.

- `gfx.spr` of a single tile in the default palette state (no colour
  remapped with `gfx.pal`, only colour 0 transparent, or none) copies its
  rows 16 or 8 pixels at once and looks nothing up per pixel, mirrored or
  not: 1024 scattered 8×8 sprites take 18 µs (36 µs before), 1024 16×16
  sprites 31 µs (108 µs), one 8×8 sprite 15 ns (27 ns). With a colour
  remapped it costs what it did.
- `map.draw` does the same: a 320×180 screen of 8×8 tiles takes 13 µs
  (29 µs before), of 16×16 tiles 6 µs (23 µs), and a 16×16 block of
  all-different 16×16 tiles 4 µs (18 µs). With a colour remapped, a tile is
  prepared only once it comes up a second time in a call: a screen of 8×8
  tiles takes 13 µs (26 µs before), of 16×16 tiles 12 µs (22 µs).
- Showing a frame (the palette flip) reads 8 pixels per load: 7.0 µs for
  320×180 (11.0 µs before), 9.0 µs with the FPS readout over it (14.2 µs).
  The editor's frame, where its interface is laid over the cart, takes 74 µs
  at 800×450 (133 µs), 192 µs at 1280×720 (330 µs) and 440 µs at 1920×1080
  (744 µs).
- `cart.dset`, `cart.save` and `cart.delete` write the save file only when
  they change what is stored. A game that set its high score every frame
  rewrote the file every frame (about 50 µs on an SSD, and a sync to
  IndexedDB on the web). A write that failed is tried again when the
  data next changes, when the game goes to the background and when it
  closes.
- A burst of particles no longer searches the pool from its start for each
  one: filling the 1024-particle pool in one `particles.emit` takes 3 µs
  (153 µs before).
- On the web, the renderer is built for speed and not for size: sprites,
  batches and tilemaps draw 20 to 40% faster, for 18 KB more to download.

## 0.10.1

0.10.1 is a security and bug-fix release. Upgrade if you open project folders
or cart files made by someone else: a stranger's cart could write outside its
project, run code on your machine through `dithrkit unpack` and
`npm install`, or make the player use unbounded memory or hang.

### Migrating from 0.10.0

Most carts need no change. Check these if they apply to yours; each is
described in full below, marked **Breaking**.

- **Files a game writes.** A game may no longer write or delete its own
  source, `cart.json`, package files, dot folders or `node_modules/`. Keep
  game data in other files, such as `data/levels.json`.
- **Sheets.** BMP sprite sheets and 16-bit PNGs are refused. Save the sheet as
  an 8-bit PNG, or draw it in the editor.
- **Limits.** A script that runs for more than 5 seconds is stopped; all maps
  together may hold 64 MiB of tile data; save files over 1 MiB are not loaded.
- **`sprRot`.** With the default pivot a sprite now turns about its centre, as
  documented. A sprite drawn at angle 0 moves 5 px up and left; to keep the
  old place, pass a pivot of `0, 0` and add 1 to x and y.
- **Tween ids** are no longer slot numbers. Keep the id `tween.start` returns
  rather than counting slots.
- **Event names** of 48 bytes or more now throw.
- **Exports** ship only the files `cart.json` names and `assets/`. Put any
  other file the game reads under `assets/`.
- **`dithrkit unpack`** writes a cleaned `package.json` and no lock file, and
  leaves out unexpected root files. Add your own scripts back after
  unpacking, and run `npm install`.

### Security

- **Breaking:** a game run from a project folder may not write, delete or
  export to dot folders, `node_modules/`, `src/`, the folder of its `code`
  file, or the root `cart.json`, `package.json`, `package-lock.json`,
  `tsconfig.json` and `eslint.config.js`. It may not write paths with
  non-ASCII bytes, `~` or Windows device names. Such writes throw a
  `RangeError` and exports return `false`. The editor is not affected.
- Reads, lists, writes and deletes from a project folder refuse paths that go
  through a symbolic link, and `sys.listFiles` / `sys.listDirs` skip links.
- `sys.writeFile`, the editor's settings and hot-reload undo write a new file
  and rename it over the old one, so a crash cannot leave half a file and a
  link cannot redirect the write.
- On the web, `sys.clipboardGet` returns only text the cart itself set, never
  the visitor's clipboard.
- **Breaking:** `dithrkit unpack` trusts nothing a cart says about installing.
  It never writes a lock file. It rewrites `package.json`, keeping only
  `name`, `version`, `description`, `private`, `type`, `license`, `author`,
  the template's own `scripts`, and `dependencies`/`devDependencies` with
  plain registry versions, ranges or dist-tags. It writes `"gypfile": false`
  and adds `@dithrkit/sdk` when the cart names none. At the project root it
  writes only `cart.json`, `package.json`, `tsconfig.json`, README and
  LICENSE-style notes, `.json`/`.hex`/`.png`/`.wav`/`.ogg` files and the code
  file `cart.json` names, and prints what it left out. It refuses carts that
  hold dot files, `node_modules/`, `build/`, `eslint.config.*`,
  `prettier.config.*`, `package.yaml`, `package.json5`, `binding.gyp`,
  `pnpm-workspace.yaml` or `bunfig.toml`, or names that end in `.` or a space
  or hold invisible characters. It refuses a linked destination and unpacks
  through a staging folder that is checked on disk.
- `dithrkit build` refuses a `cart.json` whose `code` is outside `dist/` or
  whose source is outside `src/`, and fails when the bundle reads files from
  outside the project (packages in `node_modules` are allowed).
- `dithrkit dev` runs only a TypeScript compiler inside the project's own
  `node_modules`, and never looks for esbuild in the current folder.
- **Breaking:** `dithrkit export` ships only the files `cart.json` names and
  everything under `assets/` (no dot files), prints the list, and removes
  `editor` and `buildCommand` from the exported `cart.json`.
- `dithrkit serve` treats a flag without a value, an unknown option or a bad
  port as an error, so `--host` with no value no longer binds every
  interface. `--port=<n>` works.
- `gfx.tilemap` no longer reads freed memory when an element's `valueOf`
  frees a typed array's buffer.
- **Breaking:** sprite sheets must be PNG files of at most 4096×4096 pixels
  and 8 bits a channel. BMP files and 16-bit PNGs are refused.
- **Breaking:** all of a console's maps together may hold at most 64 MiB of
  tile data. `map.create`, `map.addLayer` and `map.resize` return `false` (or
  -1) past that, and map files over it are not loaded.
- **Breaking:** a callback, event handler, promise job or module evaluation
  that runs for more than 5 seconds is stopped and shows the error screen,
  with its stack. The editor is exempt.
- **Breaking:** save files over 1 MiB are not loaded, and a cart path of 512
  bytes or more is refused instead of cut short.
- The CI workflows use a read-only token by default, pin the ccache action and
  Emscripten, and pass versions and fuzz target names through the
  environment rather than into shell commands.

### Changed

- **Breaking:** tween and sequence ids carry a generation, so an old handle
  no longer reads or cancels the tween that reused its slot: `tween.val`
  returns its default, `tween.done` returns true and `tween.cancel` does
  nothing. Ids are not slot numbers (the first is 256), and `tween.done`
  promises resolve with the id.
- **Breaking:** the default `gfx.sprRot` pivot is the sprite's centre, as
  documented, and a pivot of -1 means the centre. At angle 0 a sprite used to
  draw at x+1 to x+8 and now draws at x-4 to x+3.
- **Breaking:** `evt.on`, `evt.once` and `evt.emit` throw a `RangeError` for
  names of 48 bytes or more. Handlers for such names never fired.
- `gfx.sprRot` and `gfx.sprAffine` sample at pixel centres, so half-size
  draws pick different source pixels.
- `gfx.tilemap` caps map sides at 4096 and tile sides at 256, draws a
  `Uint8Array` without copying it, and throws when an element or size throws.
- `map.addObject` keeps the object's `props`.
- The frame delta is capped at the larger of 8 fixed steps, 4 target frames
  and 0.1 s, so a hidden tab, a sleep or a reload no longer hands the cart the
  whole gap. Console time is a double.
- Save data is written at the end of the frame in which it changed, and when
  the window is hidden or the app goes to the background or quits. A failed
  write is not retried every frame.
- When the tween pool is full, a new tween takes the slot of the one that
  finished longest ago.
- A `--frames N` run exits with an error when the cart stops on one, instead
  of hanging.
- Added: `dev.loadMap(path, slot?)` replaces the map in a given slot
  (editor-only).
- Added: fuzz targets for PNG import, cart paths and opening a whole cart
  file, and a test that the SDK and the engine accept and refuse the same
  sample cart files.

### Fixed

- Hot reload of code with top-level `evt.on` handlers: the new code's
  handlers are kept and the old ones are released, and a failed reload leaves
  the old game running with its handlers. A failed reload is tried once per
  save. Map object props given to the new code survive the reload.
- Events are delivered, promise jobs run and input ages on pause and error
  screens, so keys held through a pause are not new presses on resume.
- A module that throws while it loads, or after a top-level `await`, is
  reported on the error screen.
- `sys.listDirs("sub")` returns the same as `sys.listDirs("sub/")`.
- `gfx.sprRot` and `gfx.sprAffine` draw their full footprint (an 8×8 sprite at
  scale 2 is 16×16) and no longer repeat column 0 when rotated. An infinite or
  NaN basis draws nothing instead of filling the screen.
- `gfx.clip` and `gfx.sspr` with extreme sizes no longer overflow.
- `tween.start`, `tween.sequence` and `tween.parallel` no longer ignore a
  failed promise creation, and finished tweens no longer use up the pool.
- `ui.groupPop` restores the clip in force at the matching push, and
  `ui.withGroup` at the depth limit no longer pops the caller's group.
- `synth.set(n, null)` no longer leaves an exception pending.
- A window size derived from the aspect ratio stays within the limit.
- Inherited names such as `dithrkit toString` are unknown commands, the web
  shell escapes `'`, `build --watch` cleans up on Ctrl+C, and the CLI help is
  up to date.
- `examples/tilemap` is rebuilt from the editor's own files: a two-layer map,
  a player, a camera and tile queries. It used to name a sheet that no longer
  existed.
- The docs match 0.10: the API reference, `dithr.d.ts`, the architecture,
  cart format, CLI, building, testing and performance guides, and the README.

Editor:

- Each level saves to its own file, listed in `cart.json` `maps`; choosing a
  level no longer marks anything dirty or overwrites the first map. Every
  level file is watched for changes on disk, a renamed level keeps its file,
  and a new level's file never takes the name of one of the project's files.
- Closing a dirty code file asks first, Save All saves every dirty file, and
  quitting keeps unsaved code in `.dithr/`. It is offered back next time, and
  only to the file it was made to; if that file changed, the editor asks.
- Ctrl+S skips an unchanged file, keeps CRLF line endings, checks for changes
  on disk first, and writes back a file that was deleted.
- Undoing a layer delete restores the layer where it was, with its objects,
  their props and its visibility. Undoing a resize restores layers narrower
  than the map.
- Sprite undo and redo mark the sheet for saving; a floating selection is put
  down before quit, Play and tab changes; map resize is undoable; SFX undo no
  longer crosses slots; Escape reverts a stroke.
- The editor says so when a map resize is refused or a map file does not
  load whole, and never saves over such a file.
- An exception in the editor is shown in the console panel instead of
  stopping it, and bad names in `cart.json`, `sfx.json` and `music.json` no
  longer throw.
- Questions are not answered by typing or by a key already held.
- The file browser lists only the open folder; find-previous and matches at
  the cursor work; non-ASCII text no longer misaligns the cursor; Ctrl+Shift+
  Delete deletes a music row, and row inserts, deletes and undo keep pattern
  names; reloading `sfx.json` keeps its size; asset names are re-read when
  `cart.json` changes.

### Performance

- The host converts the palette straight to ARGB, removing a full pass over
  the screen, and the overlay is combined by mask: an editor frame at 800×450
  takes 138 µs instead of 194 µs, and about 790 µs instead of 935 µs at
  1920×1080.
- `map.draw` visits only the columns that can reach the clip rectangle.
- `gfx.sprAffine` with a shrunk or skewed basis is about 20% faster (52 ns to
  41 ns for an 8×8 sprite); `gfx.sprRot` costs the same despite drawing its
  full footprint.
- `cart.save`, `cart.dset` and `cart.delete` write the save file once per frame
  instead of on every call.
- Editor: typing in a 5000-line file takes 5.7 ms a frame instead of 279 ms
  (debug build, 800×450): the code view makes tokens only for the lines shown
  and keeps them while a line is unchanged.
- Editor: the map tab at zoom 1 (128×128 map, 2 layers) takes 1.3 ms a frame
  instead of 8.0 ms, with one `map.draw` per layer, for carts with 8 px tiles.
- Editor: the console panel with 500 messages takes 3.3 ms a frame instead of
  4.5 ms, as its rows are rebuilt only when the entries or width change.
- Editor: the tile picker uses one content window per block of rows, and the
  minimap is redrawn only when the map changes.

## 0.10.0

### Migrating from 0.9

0.10 narrows dithr to an all-in-one TypeScript console: code, sprites, maps,
sound and music are made in the editor, and a game ships as one cart file.
Most carts need some of these changes. Each is described in full below,
marked **Breaking**.

- **Palette.** A cart without `display.palette` now has only black and white.
  Add a `palette.hex`: the 16-colour starter palette that new projects get has
  the old colours 0 to 15.
- **Sound.** Audio files no longer play. Make sound effects and music in the
  editor, name their files in `cart.json` as `audio.sfx` and `audio.music`, and
  play them with `sfx.play(n)` and `mus.play(n)`. Remove the `sfx` and `music`
  file lists, and calls that pass `loops`, `fade_ms` or `channel_mask` or set
  `sfx` and `mus` volumes (use `sys.volume`).
- **Maps and sheets.** `maps` reads only the editor's `map.json`. Tiled and
  LDtk maps and Aseprite sheets no longer load; PNG sheets still do.
- **Effects.** `postfx`, `gfx.fade`, `gfx.wipe`, `gfx.dissolve` and
  `gfx.transitioning` are gone. Fade by changing colours with `gfx.palSet` or
  `gfx.pal`.
- **TypeScript.** Projects in plain JavaScript must move to `src/main.ts`.
  `buildCommand` in `cart.json` is ignored: `dithrkit` builds the code.
- **Tools.** `dithrkit dev` opens the editor (F5 plays the game), and
  `dithrkit watch` is gone: to try a game in a browser, run
  `dithrkit export --web` and `dithrkit serve`. The editor's Vim mode is gone.
- **Exports.** Export again rather than reusing an old export folder. A web
  export is a player page beside `<title>.dithr`, not `dithr.data`; a desktop
  export is the player beside `<title>.dithr`, not a `cart/` folder. Custom web
  shells keep working through `{{{ DITHR_SCRIPTS }}}`.
- **Audio settings.** `audio.frequency` and `audio.buffer` are gone from
  `sys.config()`; the synth always runs at 44100 Hz.
- **Frame rate.** The player runs at `timing.fps` (default 60) rather than as
  fast as it can, so a cart that timed itself by frames runs at that rate.
- **`create --ts`** is now an error: every new project is TypeScript.
- **Saves.** A cart's saves are kept by where the cart is, in
  `<title>-<hash>` rather than `<title>`, so saves from 0.9 are not found. A
  player who wants them can copy the old folder's files into the new one (see
  Persistence in `docs/cart-format.md`).

### Added

- `lamplighter`, the flagship example: a small cave game whose sprites, flags,
  map, sound effects and music are all in the editor's own files
  (`sprites.hex`, `flags.hex`, `map.json`, `sfx.json`, `music.json`), so it
  opens in `dithr-dev --editor` and saves back unchanged. It is on the Pages
  site, and the packaged end-to-end tests export it to the web and the desktop
  on Linux in CI, and on Windows, Linux and macOS when a release is checked.
- Cart files: `dithr game.dithr` and `dithr-dev game.dithr` run a whole cart
  from one `.dithr` file, a zip of uncompressed entries with the project's
  paths. The player checks the whole file before running it, and refuses
  compressed, encrypted, overlapping, duplicate or unsafely named entries, a
  file and a folder of one name, symbolic links, Zip64, and carts over 64 MiB
  unpacked or 4096 entries. A cart
  file is read-only: `sys.writeFile`, `sys.deleteFile`, `gfx.exportPNG` and
  `synth.exportWav` return `false`, and `sys.listFiles` / `sys.listDirs` list its
  entries. See `docs/cart-format.md`.
- `cartFormat` in `cart.json`: a cart with a newer format than the player
  knows is refused with a message, rather than run wrongly, as is one whose
  `cartFormat` isn't a whole number of 0 or more.
- A fuzz target for the cart file reader (`fuzz_cart_zip`).
- Fuzz targets for the save file loader (`fuzz_save`) and the hex sprite sheet
  and flags loaders (`fuzz_sheet_hex`, `fuzz_flags_hex`). `fuzz_cart_import`
  now parses `cart.json` in memory rather than through a file in `/tmp`.
- CI runs every fuzz target for 60 seconds, each in a job of its own, on pull
  requests that change `src/` or `tests/fuzz/`, and uploads any input that
  fails. See `docs/testing.md`.
- `dithrkit export --cart` writes the cart as one cart file,
  `build/<title>.dithr`: the built code, the runtime files, and the project's
  `src/` and package files, without dot files, `node_modules/` or `build/`. It
  refuses a cart the player would refuse, naming the file. `dithrkit export`
  with no target writes the cart file, the web export and the desktop export
  for the system it runs on.
- `dithrkit export --sealed`, for every target, leaves out the source,
  `tsconfig.json` and the package files, minifies the code, and writes
  `"sealed": true` into the exported `cart.json`.
- `dithrkit unpack game.dithr [folder]` makes a project folder from an open
  cart file, checking the whole file as the player does first. It refuses a
  sealed cart, a newer `cartFormat` and a folder that isn't empty, and doesn't
  run `npm install`.
- `dithr-dev --editor` refuses a sealed cart, from a folder or a cart file. It
  still plays without `--editor`.
- `touch_demo` example: each finger draws a coloured trail, and taps are
  logged with their position. The browser smoke test now checks touch
  positions on this cart.
- `cart.json` `maps` loads the editor's `map.json` format (the same object
  `map.data()` returns), so maps drawn in the editor work in a cart without a
  Tiled or LDtk export. Malformed files are skipped with a log message; see
  `docs/cart-format.md`.
- `audio.sfx` and `audio.music` in `cart.json` load the editor's `sfx.json`
  and `music.json` into the synth when the cart starts, and again when they
  change during development. `mus.play(n)` plays the patterns.
- `display.palette` in `cart.json` names a `palette.hex` file, the format
  Lospec palettes are downloaded in: one `rrggbb` colour per line, up to 256.
  Its colours become the cart's palette, the slots after them are black, and
  PNG sprite sheets are matched to its colours only. A malformed file is
  skipped with a log message. Colour 0 is still transparent in sprites by
  default.
- `gfx.palSet(index, rgb)` sets a palette slot's colour while the game runs,
  for fades and colour cycling. It throws a `TypeError` unless both arguments
  are numbers.
- Projects made with `npm create @dithrkit` (or `dithrkit create`) get a
  `palette.hex` with a 16-colour starter palette, Pico-8's colours, named in
  their `cart.json`.
- The game can play in a window of its own, beside the editor or on another
  monitor: POP OUT in the game panel's header, or "Game shown in" on the
  settings screen. The panel's scale choices apply in that window. The
  keyboard follows the window that has focus, and Esc there still stops the
  game. DOCK, or closing the window, brings the game back to its panel, where
  it keeps playing. The editor remembers, per project in
  `.dithr/editor.json`, whether the game plays in its own window and where
  that window was. While the game is in its own window, its
  `sys.setFullscreen` and `sys.windowSize` calls change that window, and F11
  toggles it fullscreen while the game has the keys.
- A console panel in the editor, below the game panel. It lists, in one
  scrolling list, the game's `sys.log`, `sys.warn` and `sys.error` output and
  uncaught errors; notes on the game, such as when it starts or stops, how long
  a code reload took, or a reload that failed; esbuild's errors and warnings;
  and type errors. `dithrkit dev` now checks types in the background with the
  project's own TypeScript compiler (`tsc --noEmit --watch`), which new
  projects already have. Type errors show in the panel and the terminal but
  never stop the build or the game. Without a `tsconfig.json` or TypeScript in
  the project, the panel says type checking is off.
- `mus.set(n, pattern)`, `mus.get(n)` and `mus.mute(channel, muted)`: read
  and change the cart's music patterns, as `synth.set` and `synth.get` do for
  sound effects, and silence one of the four channels while the music plays.
  A muted channel plays on silently, so it is back in time when restored.
- The editor saves sprite, flag, map, sound effect and music edits on its own,
  half a second after the last one, and always before Play and as it closes.
  Code is still saved with Ctrl+S. A PNG sprite sheet is now saved as PNG; it
  used to be left unsaved.
- The editor notices project files changed by other programs. One it has no
  unsaved edits to is loaded again, and pushed into a game that is playing;
  for one it has, it asks whether to keep its version or load the one on disk.
  If the editor is closed while it asks, its edits are kept in
  `.dithr/unsaved-<file>`.
- `gfx.font(size)`: the built-in font in five sizes, `'xs'`, `'sm'`, `'md'`,
  `'lg'` and `'xl'`, with letter advances of 5, 6, 8, 9 and 10 pixels and
  lines of 6, 9, 13, 15 and 20. `xs` is the 4×6 font, still the default. The
  four larger sizes come from the public-domain X11 misc-fixed fonts 6x9,
  8x13, 9x15 and 10x20. A custom font from the sprite sheet still works as
  before. Printing at `xs` costs what it did.
- `gfx.print(text, x, y, col, scale)`: print text at a whole-number scale
  from 1 to 16. Each font pixel is drawn as a `scale`×`scale` block, with
  the built-in font or a custom one. Scale 1 costs what `gfx.print` did.
- The editor's dividers can be dragged: the edge between the tabs and the
  right column, and the line between the game and console panels. A double
  click puts one back. Where they were left is kept with the project's other
  editor settings in `.dithr/editor.json`.
- The sprite editor edits the project's palette. The cell after the last
  colour adds one (up to 256); EDIT changes the current colour's RGB value,
  keeping its number; REMOVE asks which colour replaces it, renumbers the
  colours above it and the sprite sheet, and warns which numbers change, since
  code such as `gfx.color(9)` is not renumbered. Colour 0 cannot be removed.
  Palette edits save to `palette.hex` and reach a game that is playing. When a
  PNG sprite sheet changed on disk has colours the palette lacks, the editor
  offers to add them.
- Editor settings in three places. The UI scale and the size of the code's
  text are personal and the same in every project: they are kept in the
  operating system's user settings folder, in `dithr/editor.json`. Ctrl+= and
  Ctrl+- (Cmd on macOS) change the code's text through the five font sizes,
  leaving the rest of the editor's text as it is, and Ctrl+0 puts it back;
  with Shift they step the UI scale, and Ctrl+Shift+0 makes it automatic
  again. Settings everyone working on a project should share go in a new
  `editor` section of `cart.json`, which the runtime does not read and
  `dithrkit export` leaves out. The first is `editor.indent`, the spaces Tab
  indents code by (1 to 8, default 2).
- A settings screen in the editor, opened with Ctrl+, (Cmd+, on macOS) or the
  SETTINGS label at the right of the tab bar. It lists the UI scale, the code's
  text size, the game panel's scale and the indent, grouped by where each is
  kept, with the file each group is saved in. Up and Down choose a setting;
  Left and Right, or a click on its arrows, change it. A change to the indent
  is written into the `editor` section of `cart.json`, changing nothing else in
  the file.

### Changed

- `dithrkit export` builds the code first, with the same esbuild call as
  `dithrkit dev` and `dithrkit build`, instead of exporting whatever an earlier
  build left in `dist/`. A failed build stops the export; type errors don't.
- The web player starts a cart on the first click or key press, so it can
  play sound from the start, and a page that lists several carts shows a
  cartridge selector: each cart's title, to choose from, with a button beside
  the game that goes back to it. The project's GitHub Pages site is now that
  selector, playing every example from its cart file with one player, instead
  of a page per example.
- **Breaking:** `dithrkit export --web` writes a player page with the cart
  file beside it (`<title>.dithr`) instead of `dithr.data` and
  `dithr.data.js`. The page fetches the one cart it lists and opens it with
  the new `dtr_web_open` entry point; it never plays another. In the browser,
  a cart's saves are keyed by the cart file's address. Custom shells keep
  working through `{{{ DITHR_SCRIPTS }}}`; `DithrWeb` gains `carts()` and
  `openCart()`, and the default shell hides its splash on `dithr:ready`.
- **Breaking:** a cart's saves are kept by where it is, not by its title: in
  the folder `<title>-<hash>`, the hash being of the cart's absolute path. Two
  carts with the same title no longer share saves, and a cart can't read
  another's by taking its title. Saves made by earlier versions, kept under
  the title alone, are not carried over, and moving a cart starts it with
  none.
- **Breaking:** `dithrkit export --desktop` writes the player beside the cart
  file (`<title>.dithr`) instead of a `cart/` folder, and the player started
  with no cart named runs the one `.dithr` file in its folder. With several
  there it runs none and says why; export refuses a folder that already holds a
  cart file under another name. A `cart/` folder beside the player is no
  longer run.
- `dithr-dev --editor` given an open cart file, and `dithrkit dev` given any
  file, say to run `dithrkit unpack`.
- Every export's `cart.json` gains `"cartFormat": 1`. `dithrkit export` refuses
  an option it doesn't know, and `--out` with more than one target.

- Every file a cart reads goes through one check: the sprite sheet, palette,
  maps, sound, code, imported modules and `sys` file calls. A path must stay
  inside the cart. A `:` (drive letter), control character or `..` anywhere in
  it is refused, where some reads only refused a `..` path segment before.
  `\` and `/` both separate folders on every system. `gfx.exportPNG` and
  `synth.exportWav` write under the same rule.
- A file in a cart over 16 MiB is not read, and the reason is logged.
- Each example cart has its own `palette.hex` holding only the colours it
  uses, and its code uses the new colour numbers. The editor's `palette.hex`
  holds the 256 colours of the former built-in palette.
- **Breaking:** the built-in 256-colour palette is removed. A cart without
  `display.palette` gets black (colour 0) and white (colour 1), every other
  slot is black, it draws in white by default, and its PNG sprite sheets are
  matched to those two colours. Add a `palette.hex` to use more colours: the
  16-colour starter palette new projects get has the old colours 0 to 15.
- `particles.emit` without a `color` uses the current drawing colour, as the
  drawing functions do, instead of colour 7.
- The runtime error screen, the pause screen, the hot-reload toast and
  `sys.drawFps` are drawn in the editor's colours on top of the frame, so a
  cart's palette no longer changes them. `sys.drawFps` is no longer cut by
  `gfx.clip` or remapped by `gfx.pal`, and leaves the cart's pixels underneath
  untouched.
- When a `palette.hex` loads, the drawing colour (`gfx.color`) starts as its
  lightest colour instead of 7.
- **Breaking:** `sfx` and `mus` play the synth's sound effects and music
  patterns instead of audio files, on the synth's 4 channels.
  `sfx.play(n, channel?)` plays sound effect `n` and returns the channel used;
  its `loops` argument is gone (a sound effect with a loop plays until
  stopped). `mus.play(n)` plays from pattern `n` and returns whether it
  started; `fade_ms` and `channel_mask` are gone, and `mus.stop()` takes no
  fade. `sfx.volume`, `sfx.getVolume`, `mus.volume` and `mus.getVolume` are
  removed; use `sys.volume` for the master volume. With no channel given,
  `sfx.stop()` and `sfx.playing()` leave out the channels the music is using.
- `sys.limit("max_channels")` is now 4, the synth's channel count.
  `audio.channels` in `cart.json` only turns sound off (0) or on.
- The synth plays through its own SDL audio device instead of SDL3_mixer
  tracks. It sounds the same; this prepares for removing SDL3_mixer.
- The editor draws its text in the `sm` font, 6×9 pixels a letter instead of
  4×6. Its panels, rows and dialogs are measured from the font, so they grow
  with it: the tab bar and footers are 20 and 18 pixels tall, and a line of
  code is 12. The sprite tab's shortcuts take three lines, and its colour line
  shows the colour's value without its number, which the footer shows.
- **Breaking:** carts no longer have a build command. `buildCommand` in
  `cart.json` is ignored; `dithrkit dev` builds the TypeScript in watch mode
  and the runtime reloads the result. Remove the field from existing carts.
- Each runtime package (`@dithrkit/darwin-arm64` and the others) carries two
  binaries: `dithr`, the player used by `dithrkit run` and by exports, and
  `dithr-dev`, the dev runtime with hot reload used by `dithrkit dev`. Exports
  never include `dithr-dev`.
- Hot reload watches the whole cart folder, so assets beside `cart.json` reload
  even when the code is built into `dist/`. A TypeScript file no longer causes
  a reload by itself; the rebuilt `.js` does.
- Sound effects, music and tween Promises belong to each running cart instead
  of the whole process, so two carts can run side by side, as the editor and
  the game will.
- `sys.restart()` keeps the window open instead of closing and reopening it.
  Internally the window, its presentation and window events now belong to a
  host that shows the console, which no longer touches the window.

- The editor is no longer an example cart. It lives in `packages/editor` and
  ships inside `@dithrkit/sdk` under `editor/`. The dev runtime runs it on a
  project with `dithr-dev --editor <editor folder> <project>/cart.json`: it
  shows the project's palette, sprite sheet, maps and sounds, and saves to the
  files the project's `cart.json` names. `dithrkit dev` still starts the game
  alone for now. `examples/` keeps six example carts.
- **Breaking:** `dithrkit dev` opens the project in the editor instead of
  running the game alone; press F5 to play it. The game plays in a panel beside
  the editor, at the largest whole scale that fits or a fixed scale, and takes
  the keyboard until you click the editor; Esc or Stop ends it. While it plays, edits to sprites, flags, maps and
  sound effects show in the game at once, saved code reloads it, and
  everything the game changed is discarded when it stops.
- The editor keeps its settings for a project, now including the game panel's
  scale, in `.dithr/editor.json` instead of `editor-prefs.json` in the project
  folder. `dithrkit create` adds `.dithr/` to `.gitignore`; an old
  `editor-prefs.json` can be deleted.
- The editor's music tab plays patterns through the engine's music player
  (`mus.play`), so they sound exactly as they do in the game, instead of with
  its own JavaScript player. Music edits now reach a game that is playing, as
  other asset edits do.
- The editor shows the project's sprites, tiles and colour swatches in the
  project's own palette, and its interface in a fixed palette of 16 colours, so
  a project palette can use all 256 colours. The engine's own screens (errors,
  pause, the reload toast, `sys.drawFps`) use the same 16 colours.
- The editor's screen follows its window: resizing the window gives the editor
  more room instead of letterboxing a fixed screen. The screen is drawn at a
  whole-number UI scale, chosen for the display (2 on a 1080p display, 4 on
  4K), and is never smaller than 800×450. The window opens at 800×450 times
  that scale.
- The player runs at the cart's target frame rate: `timing.fps` in
  `cart.json` (default 60), or `sys.setTargetFps`. It used to run as fast as it
  could on the desktop, using a whole CPU core, and at the display's refresh
  rate on the web, so the setting did nothing. A cart that relied on more than
  60 frames a second can call `sys.setTargetFps`, which allows up to 240.

### Removed

- Fourteen example carts, as part of narrowing dithr to its core goal (see
  `docs/roadmap.md`): `collision_demo`, `drawlist_demo`, `event_demo`,
  `gauntlet_clone`, `input_demo`, `map_demo`, `palette_fx`, `particles_demo`,
  `persistence`, `raycaster`, `sprite_animation`, `sys_explorer`,
  `tween_showcase` and `ui_demo`. The APIs they showed are unchanged and still
  documented in `docs/api-reference.md`. The demo site lists the remaining
  examples.
- Build presets `relwithdebinfo`, `minsizerel`, `pgo-generate` and `pgo-use`,
  and the `DTR_ENABLE_PGO_GENERATE`, `DTR_ENABLE_PGO_USE` and
  `DTR_PGO_PROFILE_DIR` CMake options. Neither CI nor releases used them;
  `-DCMAKE_BUILD_TYPE=RelWithDebInfo` or `MinSizeRel` still works without a
  preset.
- **Breaking:** `dithrkit watch`, the browser live-reload server, and the
  `watch` script that `dithrkit create` added to new projects. The native
  runtime is the development loop; to check a game in a browser, run
  `dithrkit export --web` and then `dithrkit serve`.
- `tools/create-cart.js`, a copy of `dithrkit create` for use inside this
  repo, and `tools/cart-export.js`, an unfinished exporter whose HTML did not
  run. Use `dithrkit create` and `dithrkit export --web`.
- **Breaking:** post-processing and screen transitions. The `postfx`
  namespace (CRT, scanlines, bloom, aberration, tint and invert effects) and
  `gfx.fade`, `gfx.wipe`, `gfx.dissolve` and `gfx.transitioning` are gone,
  along with the `postfx_demo` and `transition_demo` examples. Carts that
  called them must remove those calls; fade by changing palette colours with
  `gfx.palSet` (see Added) or remapping them with `gfx.pal`.
- **Breaking:** the Tiled (`.tmj`) and LDtk (`.ldtk`) map importers and the
  Aseprite sprite importer. `cart.json` `maps` now reads only the editor's
  `map.json` format, and skips any other file with a log message. The editor's
  "Export .tmj" command is gone too. PNG sprite sheets still load.
- **Breaking:** audio file playback and the SDL3_mixer dependency. The
  `sfx` and `music` file lists in `cart.json` are no longer read, `.wav`,
  `.ogg` and `.mp3` files are no longer hot-reloaded or packaged as runtime
  data, and the `DTR_MAX_CHANNELS` CMake option is gone. Make sounds in the
  editor and load them with `audio.sfx` and `audio.music`. The `audio_demo`
  example is removed; `synth_demo` shows the synth. New projects from
  `dithrkit create` no longer get `assets/sfx` and `assets/music` folders.
- **Breaking:** `audio.frequency` and `audio.bufferSize` in `cart.json`, and
  `audio.frequency` and `audio.buffer` in `sys.config()`, are removed, along
  with the `DTR_AUDIO_FREQ` and `DTR_AUDIO_BUFFER` CMake options. The buffer
  size was never applied, and the synth always renders at 44100 Hz; the audio
  device now opens in the output's own format. Carts that still set the keys
  load as before.
- **Breaking:** plain JavaScript projects. TypeScript is the only supported
  language for carts:
    - `dithrkit create` always makes a TypeScript project, and its
      `--typescript`/`--ts` option is gone; unknown options are now an error.
    - The `blank.js` and `platformer.js` templates are removed.
    - The SDK's shared ESLint config exports only `ts`; `dithrConfig.js` is
      gone. The SDK now tests that config against both templates.
    - `dithrkit build`, `run` and `dev` only build `src/<name>.ts`. A project
      whose only source is `src/main.js` is no longer bundled.
    - The editor opens `src/main.ts`, without falling back to `src/main.js`.
    - The runtime still runs whatever JavaScript file `code` names, since
      that is what TypeScript compiles to.
    - `docs/js-code-style.md` is replaced by `docs/ts-code-style.md`, and the
      other docs show TypeScript.
- **Breaking:** the editor's Vim mode (Ctrl+` or Cmd+`) and its saved `vim`
  preference. The code editor always edits as it does with Vim mode off.

### Fixed

- Code read on hot reload was not checked to stay inside the cart.
- `dithr-dev`'s undo key (F4) wrote the code back by joining paths without
  checking them.
- The fuzz build instrumented only the fuzz harnesses, not the engine code
  they test, so the fuzzers ran without coverage feedback. The palette fuzz
  target also expected the palette size from before 0.10.
- Sprite flags stored as hex with a bad digit were loaded up to that digit and
  then refused. They are now refused whole, leaving the flags as they were.
- A text field with a maximum length could go over it when typed text joined
  broken UTF-8 already in the field into more characters.
- An `import` in a runtime with no cart, such as in the engine's own tests,
  crashed rather than throwing an error.
- `key.COMMA`, `key.PERIOD`, `key.SEMICOLON`, `key.APOSTROPHE` and
  `key.BACKSLASH` were in the types but not in the engine, so they were
  `undefined` and a game checking them never saw the key. They now work, and
  can be named in input bindings (`"KEY_COMMA"`).
- A cart opened as `cart.json` from inside its folder, with no folder in the
  path, read and wrote its files at the root of the file system: hot reload
  looked for `/main.js`, and `sys.readFile`, `sys.writeFile`, `gfx.exportPNG`
  and `synth.exportWav` used `/<file>`. They now use the working folder.
- A PNG sprite sheet pixel whose colour is in the palette loads as that
  colour. Two palette colours that differed only in the lowest three bits of
  each channel could load as the same number.
- Holding Esc pauses once instead of toggling pause with every key repeat.
- Gamepads stay connected after `sys.restart()`. A restarted cart only saw
  gamepads plugged in after it started.
- `dithrkit dev` hot-reloads. It used to launch the player runtime, which is
  built without hot reload, while saying that changes would be picked up.

### Performance

- The engine's overlay (the editor's interface, `sys.drawFps`, the pause and
  error screens) composites about a third faster. A 1920×1080 editor frame,
  palette flip and overlay together, takes 0.91 ms instead of 1.39 ms, and
  800×450 takes 0.15 ms instead of 0.23 ms (release build, Apple M-series).

## 0.9.0

### Added

- `ui.press` results have `clicks`: how many presses in a row the rect has
  taken, 2 for a double click and 3 for a triple click, using the system's
  double-click time and distance.

### Fixed

- Editor: a double click in the code tab selected only from the start of the
  word to the pointer, and a triple click only part of the line, unless the
  button came up within one frame. Both now select the whole word or line,
  dragging afterwards extends the selection by whole words or lines, and the
  double-click speed is the system's.

## 0.8.0

### Added

- `ui.press(id, rect, button?)` reports what the mouse is doing to a rect:
  `hover`, `held`, `pressed`, `released` and `clicked`. A press stays with the
  rect it started on until the button comes up, so drags keep working when
  the pointer leaves the rect and other rects ignore it meanwhile. It also
  returns the pointer position inside the rect (`x`, `y`) and how far the
  pointer has moved since the press began (`dragX`, `dragY`).
- `ui.scroll(id, view, pos, opts?)` moves a scroll position with the mouse
  wheel and an optional draggable scrollbar, clamps it to the content, and
  returns where to draw the scrollbar thumb. It reads the content size from a
  `ui.layout` result, or works in rows or cells when given `size`, `content`
  and `step`.
- `ui.cell(rect, cellW, cellH?, opts?)` finds the cell of a grid that the
  pointer is over (a palette swatch, a list row, a tile) and returns its
  column, row, index and rect on screen, or `null`. Options cover scrolled
  grids, a cell count and testing a point other than the pointer.
- `ui.textField(text, opts?)` applies a frame's typing to a line of text:
  typed characters go in at the caret, and Left, Right, Home, End, Backspace
  and Delete work with key repeat. It reports Enter and Escape, and can limit
  the length and the characters allowed.

### Changed

- Editor example: every list and view scrolls through `ui.scroll`. Small
  trackpad movements now add up instead of being dropped, and scrolling
  sideways pans the map and the SFX note columns.
- Editor example: clicks, drags and the tab bar go through `ui.press`, so a
  drag belongs to the area it started on. Dragging from the palette, the tile
  picker or the tab bar onto the sprite canvas, the map, the SFX note cells or
  the code no longer paints, selects or pans there, and panning the sprite
  canvas with the middle button carries on when the pointer leaves the canvas.
- Editor example: the find, replace, go to line, rename, map resize and go to
  sprite prompts and the Vim command line are edited through `ui.textField`.
  Left, Right, Home and End move a caret, Delete works, and Backspace repeats
  when held in every prompt. The caret is a block, like the Vim cursor in
  the code, instead of an underscore after the text.

### Fixed

- Editor example: search matches stay highlighted only while the find prompt
  is open. They used to stay after Escape, with no way to clear them, and came
  back the next time the editor started.
- Editor example: on macOS, Cmd+Option+F opens find and replace. Cmd+H is
  taken by the system to hide the window; Ctrl+H still works on every
  platform.
- Editor example: the help overlay showed the apostrophe as the key that
  toggles Vim mode. The key is the backtick, and the help now says so.
- Editor example: holding the mouse button on the map's minimap no longer
  paints the tile underneath it.
- Editor example: the map tab's mouse buttons now match its help. The middle
  button drags the view and the right button picks the tile under the
  pointer; they were the other way round.
- Editor example: dragging the map slowly with the middle button or with
  Space held now pans it. Movement of less than a tile per frame used to be
  rounded away, so only fast drags moved the view.

## 0.7.0

### Added

- `ui.layout(rect, spec)` lays out a tree of nodes with flexbox-style rules
  (`dir`, `grow`, `shrink`, `gap`, `pad`, `justify`, `align`, min/max sizes,
  text-sized nodes) and returns a rect for every node with an `id`. See the
  `ui` section of the API reference.
- `ui.layout` nodes also take `basis`, percentage sizes and limits
  (`w: "50%"`), `dir: "row-reverse"` and `"col-reverse"`,
  `position: "absolute"` with `left`, `top`, `right` and `bottom` insets
  (which shift a node in place when it is not absolute), and `hidden: true` to
  drop a node and its children from the layout.
- `ui.layout` nodes can wrap: `wrap: true` continues children that do not fit
  on a new line, `alignContent` places the lines, and `rowGap` and `colGap`
  set the gap on one axis. On a `text` node, `wrap: true` wraps the text to
  the node's width and sizes the node to the wrapped height. A node that
  sizes to its content takes the wrapped size into account.
- `ui.layout` results carry `contentW` and `contentH`, the size each node's
  content needs, and nodes take `scroll: true` (children overflow instead of
  shrinking, for scroll areas), `aspect` (a width-to-height ratio to keep) and
  `snap` (round the size down to a whole number of cells).

### Fixed

- Editor example: the last pattern row of the music tab can be scrolled into
  view, the SFX list no longer scrolls past its last entry, and a click just
  below the last whole row of a list no longer selects a row that is not
  shown.

## 0.6.2

### Changed

- New projects from `dithrkit create` and `npm create @dithrkit` use ESLint 10
  instead of the deprecated ESLint 9, and list `@eslint/js`, which the SDK's
  shared ESLint config needs and ESLint 10 no longer installs. The example
  carts use ESLint 10 too.

### Fixed

- `dithrkit` and `npm create @dithrkit` stop with a clear message on Node.js
  older than 22.14.0. Before, npm skipped installing the runtime on those
  versions and `dithrkit run` wrongly reported the runtime package as missing.

## 0.6.1

### Added

- Windows 11 on ARM support: the SDK installs and runs the x64 runtime
  through Windows' x64 emulation. Windows 10 on ARM, which can't emulate x64,
  gets an unsupported-platform message.
- Intel Mac support. The macOS runtime is now a universal binary (Apple
  silicon and Intel), and `@dithrkit/darwin-arm64` installs on both. The
  release download is renamed `dithr-macos-universal.tar.gz`.

### Changed

- `sfx` follows its documentation: `sfx.play(id)` with no channel (or `-1`)
  plays on the first free channel, and returns the channel used. When all
  channels are busy it reuses one that isn't looping forever, so a background
  loop is never cut off. `sfx.volume(v)` and `sfx.volume(v, -1)` set every
  channel, and `sfx.playing()` / `sfx.playing(-1)` report whether any channel
  is playing. Before, all of these did nothing.
- **Breaking:** `loops` in `sfx.play(id, channel, loops)` is the number of
  extra repeats, as documented: `0` plays once, `2` plays three times, and
  `-1` repeats until stopped. Before, looping never took effect.
- `mus.play`'s `channel_mask` is documented as reserved; it was never used.
- The macOS runtime runs on macOS 11 or later. Before, its minimum was
  whatever macOS version the release machine happened to run.

### Fixed

#### Engine

- Music loops as documented. `mus.play` tracks stopped at the end, because
  the loop count was reset when playback started.
- `map.draw` draws the right tile when a fill pattern is set, or on builds
  without SIMD, for tiles outside the first sprite-sheet column. It previously
  read the wrong pixels (and past the end of the sheet for the last column).
- Saves survive values containing `"`, `\` or control characters, and long
  non-ASCII keys or values, which are now shortened on a character boundary.
  Such values previously produced an unreadable `save.json`, and every slot
  and key was lost on the next launch. `NaN` and `Infinity` slots are saved as
  `0`. A key longer than 63 bytes is found again by the same full key.
- `map.resize` keeps the tiles of levels whose layers are smaller than the
  level, such as LDtk levels, instead of scrambling them.
- LDtk levels report their size in tiles, as documented and as Tiled levels
  do. `map.width()`, `map.height()`, `map.data()` and the default `map.draw`
  extent used to give pixels until the level was resized, then tiles.
  `map.addLayer` on an LDtk level now makes a layer the size of the level.
  Imported Tiled and LDtk levels also report their tile size in
  `map.data().tileW` / `tileH`, which was 0.
- The cart's `runtime.memoryLimitMB` and `runtime.stackLimitKB` apply from
  startup, not only after a hot reload. Values whose byte size is 4 GiB or more
  are clamped, with a warning, instead of wrapping to 0 (no limit).
- `gfx.rectfill`, `gfx.trifill` and `gfx.circfill` with huge coordinates or
  radii return quickly instead of stalling the frame.
- `gfx.line`, `gfx.circ`, `gfx.tri`, `gfx.poly` and `map.draw` with huge
  coordinates or sizes draw only what is on screen. Before, a call such as
  `gfx.line(0, 0, 2147483647, 2147483647, 7)` stepped through every
  off-screen pixel and froze the frame. Lines keep the same pixels when
  clipped.
- Drawing with coordinates or camera offsets near the ends of the 32-bit range
  no longer overflows: shapes, sprites, text, `nine_slice` and `map.draw`
  draw in the right place instead of wrapping around.
- `gfx.circ` with a radius of 0 or less draws a single pixel, as
  `gfx.circfill` does.
- PostFX strength is clamped to 0–1, so out-of-range values no longer corrupt
  colours or differ between SIMD and scalar builds.
- `pad.btn`, `pad.btnp` and `pad.axis` return false / 0 for negative ids.
- `-DDTR_ENABLE_SIMD=OFF` builds the scalar code paths on x86-64 and AArch64;
  CI runs the test suite in that configuration.

#### CLI and exports

- `dithrkit dev` works with TypeScript carts again: esbuild's watch mode no
  longer stops at once, the runtime starts after the first successful build
  (a failed build waits for the fix), and esbuild is run natively where its
  install script replaced the Node wrapper.
- `dithrkit run` and `dithrkit dev` exit non-zero (128 + signal number) when
  the runtime crashes, instead of 0.
- `dithrkit watch` no longer rebuilds in a loop on its own `build/web` output,
  and ignores `node_modules` and dot folders such as `.git`.
- `dithrkit serve`, `dithrkit watch`, `tools/serve-wasm.js` and
  `tools/watch-wasm.js` exit with a message when the port is in use, instead
  of killing whatever process holds it and retrying forever.
- `dithrkit export --web` and `--desktop` package only the cart's runtime
  files: `cart.json`, the `code` entry point, `assets/`, files referenced from
  `cart.json`, and root-level data files. Source code, tooling config, and
  other project files are no longer shipped with the game.
- Desktop exports start on their own: with no cart argument, the runtime
  loads `cart/cart.json` next to the executable when there is one, and
  `./cart.json` otherwise. `dithrkit export --desktop` refuses an `--out`
  folder whose `cart/` would be the cart being exported.
- Web exports wait for `dithr.data` to download before the cart starts. A
  failed download or unreadable data is reported in the console and on the
  default shell's loading screen.
- `dithrkit export --init-shell` writes `cart.json` in Prettier's format, and
  `$` sequences in the cart title are kept as written in the web page.
- `dithrkit run`, `dev` and `export` give the same advice when the runtime is
  missing: the package to install, every runtime package on an unsupported
  platform (including Linux ARM64), or `npm install --force` when the package
  is installed without its binary.
- `dithrkit --help` and `dithrkit <command> --help` exit with status 0.

#### Projects and packages

- Projects from `dithrkit create` pass `prettier --check .` as generated:
  `cart.json` and `tsconfig.json` keep short arrays on one line, and
  `eslint.config.js` uses single quotes. Their `format` and `format:check`
  scripts now cover the whole project instead of only `src/`.
- New carts and the example carts approve esbuild's install script in
  `allowScripts`, so `npm install` on npm 11 no longer warns about it and
  esbuild's install step runs as it does on older npm.
- The Linux runtime packages declare that they need glibc, so npm skips them
  on musl (Alpine) instead of installing a binary that fails with
  `spawn ENOENT`.
- Every published package includes the `LICENSE` file.

#### Docs

- `npm create @dithrkit my-game -- --ts`: npm ignored `--ts` and `--template`
  without the `--`, silently creating a JavaScript project.
- The `@dithrkit/linux-arm64` README's create command, `gfx.fset(n, mask)`
  replacing all flags, and the README's CI table.

### Security

- Hardened the engine against cart code that frees engine data in the middle
  of an API call: removing event handlers while events are being delivered,
  calling `cart.reloadAssets()` from an event handler, and getters or
  `valueOf` on arguments to `map.*` functions. Object-valued numeric arguments
  to `map.*` functions are now ignored instead of converted.
- Hot reload and `sys.restart()` no longer leave tween Promises, synth voices
  or Tiled object properties pointing at the destroyed runtime or mixer.
- `gfx.sheetCreate` and sprite sheet loading reject sizes above 4096 × 4096;
  `tween.seqCancel` ignores out-of-range ids; Tiled and LDtk layers larger
  than 4096 cells per side are skipped.
- ES module imports can no longer load files outside the cart folder.
- **Breaking:** the save folder name comes from the cart title with `/`, `\`,
  `:`, `*`, `?`, `"`, `<`, `>`, `|`, control characters and a leading `.`
  replaced by `_`. Carts whose title contains one of these start with an empty
  save.
- `dithrkit watch` and `tools/watch-wasm.js` only serve the cart's runtime
  files under `/__cart/`, not its source, dotfiles or `node_modules`. All dev
  servers reject request paths containing a NUL byte instead of crashing.
- The release workflow runs with read-only repository access by default; only
  the jobs that create the GitHub release and publish to npm get write or
  publishing permissions, and third-party actions are pinned to commit SHAs.

## 0.6.0

### Added

- Configurable native `display.fullscreen`.
- `/__embed` preview page in `serve-wasm.js` and `watch-wasm.js` that hosts the
  game in a cross-origin iframe of a chosen size (Poki and itch.io presets) to
  check embedded behavior locally.
- `display.windowWidth` and `display.windowHeight` set the native window size
  and cap the web canvas on top-level pages; `sys.windowSize()` reads or
  resizes the window, and `--window WxH` overrides it from the command line.
- `DithrWeb` helpers and a responsive default web shell with user-controlled
  fullscreen, `display.scaleMode` scaling, vertical centering, and Dithr
  attribution.
- Web exports fill the frame and hide the toolbar automatically when embedded
  in an iframe (itch.io, Poki); `web.toolbar` overrides the toolbar.
- Custom web shell exports through `cart.json` or `--web-shell`.
- Opt-in editable web shells through `--init-shell`, with `--force` protection.

### Changed

- Removed JavaScript custom PostFX callbacks. Post-processing uses native
  built-ins, including tint and invert, to keep frame costs predictable.
- **Breaking:** removed `display.scale`, `sys.scale()`, and `--scale`/`-s`.
  Replace `"scale": 3` with `"windowWidth"`/`"windowHeight"` (framebuffer × 3);
  a leftover `scale` key is ignored.
- **Breaking:** `gfx.sprBatch` accepts only `Int32Array` data; other typed
  arrays draw nothing.
- `display.scaleMode` now applies to web builds as well as native windows.
  Integer scaling falls back to smooth downscaling below 1×.
- CLI display overrides are applied before cart initialization and survive
  restarts.
- The engine's WASM shell is generated from the SDK shell and `DithrWeb`
  helper, so engine builds and SDK exports share one implementation.
- The "Made with Dithr" link opens in a new tab.
- Browser builds never enter fullscreen automatically.
- WASM development builds stage only runtime cart files, excluding
  dependencies, source trees, and generated development output.
- npm release reruns skip package versions that are already published.
- Dist-tag verification waits up to 15 minutes for npm registry propagation.
- Published-package verification checks synchronized dist tags before running
  consumer tests.
- Dev servers (`dithrkit serve`/`watch`, `tools/serve-wasm.js`,
  `tools/watch-wasm.js`) bind to `127.0.0.1` by default. Use `--host 0.0.0.0`
  (SDK) or `DTR_SERVE_HOST=0.0.0.0` (tools) to test from other devices.
- `DTR_VERSION_STR` defaults to the CMake project version; set it only to
  override. Existing build directories may need `-DDTR_VERSION_STR=` once.
- `tools/create-cart.js` and `cmake --install` use the SDK templates and
  `dithr.d.ts`; the stale `tools/templates/` copies were removed.
- UBSan builds abort on the first report so sanitizer CI jobs fail on
  undefined behavior.
- Smaller, faster web builds: `dithr.wasm` drops from about 906 KB to 539 KB
  gzipped (2.6 MB to 1.3 MB raw). Dependencies are compiled for size instead
  of `-O3`, QuickJS uses `-Os` (about 25% faster than before in V8), SDL is
  built without libc `iconv` and with `SDL_LEAN_AND_MEAN`.
- Images are loaded and saved with SDL's built-in PNG/BMP support; SDL3_image
  is no longer a dependency.
- Audio supports only the documented WAV, MP3, and Ogg Vorbis formats; the
  undocumented AIFF, AU, and VOC decoders were removed.
- The `spritemark` example keeps sprite state in per-colour `Int32Array`
  batches with fixed-point physics, so `_draw` does no per-sprite work.
- GitHub releases use the version's `CHANGELOG.md` section as their notes,
  followed by the generated list of merged pull requests.
- New carts from `dithrkit create` write `cart.json`, `tsconfig.json`, and
  `package.json` with 2-space indentation, and their `.prettierrc` formats
  JSON the same way, matching the generated `.editorconfig`.

### Performance

- `gfx.sprBatch` remaps each tile through the draw palette once per call and
  draws sprite rows as 16-pixel SIMD masked copies on every platform,
  including the web. The spritemark web demo holds 60 FPS with about 45,000
  sprites, up from about 30,000.
- The screen texture uses `ARGB8888`, which every SDL renderer supports
  natively, so SDL no longer converts each frame before upload (about 3% of
  frame time on the web).
- The screen texture skips alpha blending, which speeds up presentation with
  SDL's software renderer.
- Web builds pace frames with `requestAnimationFrame` instead of `setTimeout`,
  so they no longer render frames the display never shows. The web FPS
  readout now caps at the display refresh rate.

### Fixed

- `gfx.sprBatch` could read past the end of a typed-array view (for example
  `arr.subarray(n)` with an explicit `count`), and a `count` whose `valueOf`
  detached the buffer could cause a use-after-free.
- Draw lists with layers far apart (for example `-2147483648` and
  `2147483647`) overflowed the layer range and wrote outside the counting-sort
  buffer.
- Signed overflow in the dissolve transition's pixel hash.
- `input` mappings with a negative binding count and unchecked layer
  allocations in the Tiled and LDtk importers.
- Docs: binary path for the `debug` preset, namespace count, the API reference
  quick-start `code` field, `dithrkit serve` behavior, missing
  `audio.frequency`/`audio.bufferSize` fields, and the default cart title.

### Security

- Dev servers return 400 for malformed request paths instead of crashing.
- `tools/watch-wasm.js` no longer serves files from sibling directories that
  share the build or cart directory prefix.

## 0.5.8

### Added

- Named custom software post-processing effects through `postfx.define()`.
- Custom effects are discoverable through `postfx.available()` and work with
  `postfx.use()`, `postfx.stack()`, and string-based `postfx.push()`.
- A `tint` post-processing effect.
- `mus.current()` for querying the active music track.
- A dedicated particles demo covering bursts, fountains, interpolation,
  input handling, and all particle render kinds.
- Browser tests for touch input, high-DPI viewports, and custom postfx behavior.
- API parity tests that verify C registrations, TypeScript declarations,
  documentation, and JavaScript examples stay synchronized.

### Changed

- Touch coordinates are normalized correctly after SDL converts pointer events
  into render coordinates, including high-DPI browser viewports.
- Custom effect callbacks avoid recreating parameter arrays for every pixel.
- Custom effect parameter arrays are immutable during each pass.
- Custom effect names are restricted to portable identifiers and reject
  prototype-collision names.
- `postfx.useShader()` explicitly documents and returns `false` because the
  renderer remains software-based across native and WASM targets.
- npm publication and package-visibility checks retry transient registry
  propagation failures.
- Release verification runs published consumer flows on Windows, macOS, and
  Linux, including native and WASM exports.
- Example API documentation now includes particles, UI groups, tween
  sequences, noise, wrapped text, batching, nine-slice drawing, and file
  deletion.

### Performance

- Custom JavaScript effects execute once per framebuffer pixel. Use them
  sparingly and prefer built-in native effects for performance-sensitive carts.
- The optional `perf_postfx` micro-benchmark tracks a full 320×180 custom-effect
  frame for regression comparison.

### Security

- Updated all example lockfiles to `cross-spawn` 7.1.2.
- Added high-severity npm audits to example CI validation.
