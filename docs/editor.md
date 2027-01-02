# The editor

`npx dithrkit dev` (or `npm start`) opens your project in the editor: code,
fonts, sprites, maps, sound effects and music, with the game playing in the same
window. This page says what is where. On a Mac, Ctrl is Cmd.

Press **F1**, or HELP, for a tour of the tab you are on.

- [The window](#the-window)
- [Playing the game](#playing-the-game)
- [Saving](#saving)
- [Code](#code)
- [Fonts](#fonts)
- [Sprites](#sprites)
- [Map](#map)
- [Sound effects](#sound-effects)
- [Music](#music)
- [Problems and the console](#problems-and-the-console)
- [Settings](#settings)

![The Code tab: files at the left, open files as tabs over the code](editor/code.png)

## The window

- **The top bar** has the tabs at its left (Ctrl+1 to Ctrl+8): the seven
  that edit, then GAME, with **RUN** beside it. A dot on a tab says that something in
  it is not saved. At its right are undo and redo for the tab shown, SAVE ALL,
  HELP and SETTINGS.
- **The window's title** is the game's, with a `*` before it while something is not
  saved: code with edits, or a sprite sheet, a map, a scene or another asset whose file cannot be
  written. What you draw saves itself a moment later, and brings no `*`.
- **The window opens where you left it** in this project, at the same size, and
  maximized if it was. If its title bar would be out of reach, as after a monitor is
  unplugged, it opens in the middle of the main one. On Linux with Wayland only the
  size comes back.
- **The status bar** says where you are at its left. After that it says what the
  pointer can do where it is, such as "Click: draw color 7 · Right-click: draw
  color 0", or, for a few seconds, what was just done. What went wrong is said
  in red, for 3 seconds at least, and until you click or press a key. CONSOLE
  keeps all of it. At its right end are the counts of errors and warnings, and
  PANEL.
- **The panel** (PANEL, or Ctrl+J) opens over the foot of any tab, with the
  problems, the console, the game's performance, the project's limits and the uses
  of a thing.

Rest the pointer on a button for its name, its key and what it does.

**The pointer** is a text beam over the code and every field, two arrows over an edge that
drags, and four while you pan the map. A game that hides the pointer hides it over the game
alone.

A project opens as you left it: on the tab you were on, with the sprite, the
map, the scene, the sound and the pattern that you had chosen.

**In a narrow window** the text keeps its size, and the editor makes room: beside
what you work on there is one side of panes, and the other is folded away to a
strip at the edge. The arrow on the strip opens it, and the side that was open
folds in its place. The arrow in a pane's title folds it too, for more room still.
In a wider window both sides are back as you left them.

**In a wide window**, such as a whole 1440p screen, the panes that can use more
room get it: the sheet on Sprites and Map is shown larger, and FILES and API HELP
on Code are wider.

**Drag the edge** between the panes at a side and what you work on to give them
more room, or less: a wider sheet is shown larger, and a wider palette has more
colors in a row. A double click on the edge puts it back. The project keeps where
you left each edge. In a narrow window the edges stay where they are.

![The tour of the Sprites tab, at its fifth card](editor/help.png)

**HELP** (F1) walks you through the tab. It lights one part at a time, and a
card says what the part is, how to read it and which keys matter there. NEXT and
BACK, or the Right and Left keys, go from part to part, and a click on a
numbered part goes straight to it. ALL KEYS (K) lists every key of the tab.
Esc closes the help, and the next time it opens where you left it.

**GO TO** (Ctrl+P, on every tab and over the settings, but not while the game has the
keys) finds a thing of the project by its name, and goes to it on its tab. Type part of a
name: it lists the functions, classes and types of the game's code, the project's text
files, the fonts, the maps and the objects on them, and the sounds and patterns that have
names. The whole name comes first, then the names that start with what you typed, then
the rest. Each row says the tab it goes to and where the thing is, such as
`player.ts:96`, `sound 049` or `village, tile 181, 47`. A number is also a line of the
file the code shows, and that sprite, sound and pattern.

Objects that share a name on one map are one row, with how many there are: Right, or a
click on its +, shows a row for each, and Left hides them again. Up and Down choose a
row, and Enter or a click goes there: the map scrolls to an object and chooses it. Esc
closes GO TO.

Before you type, GO TO lists the last eight places you went to with it, the last first,
so Ctrl+P, Down, Enter goes back to the one before. A place that is gone is left out,
and so is one that was renamed, or an object that was moved. The list lasts until the
editor closes.

![GO TO with bell typed: the six objects called bell on the tower map in one open row, then the bellheads of two maps, a function, three more objects and a sound, each with where it is](editor/goto.png)

**BACK** and **FORWARD** are the two arrows at the left of the top bar, and Alt+Left and
Alt+Right on every tab (Option on a Mac). They work as a web browser's do. A jump leaves a
mark where it left from: GO TO, Ctrl+G, a click in the outline, a problem gone to, a USES
row, a line of SEARCH's results (or its next match, in another file), GO TO SPRITE, GO TO A
LETTER, and going to another tab. BACK goes to the last mark, as you left it: the file with
its caret and scroll, the map with its view, layer and object, and the sprite, sound,
pattern or letter that was chosen. FORWARD goes to where BACK left, until you make a new
jump. Resting on an arrow says where it goes, and a right-click lists the way: where you
are, ticked, then the marks, the nearest first. A click on one goes there in one step. A
place that is gone, such as a file you deleted, is passed over, and the status bar says so.
One that cannot be gone to yet, such as another map while you draw on this one, says why
and stays. The last 50 marks are kept until the editor closes.

These work on every tab that has a use for them:

| Key                          | What it does                                                   |
| ---------------------------- | -------------------------------------------------------------- |
| F5 or Ctrl+R                 | Save, and play from the start                                  |
| Shift+F5 or Ctrl+.           | Stop the game                                                  |
| F6                           | Pause the game, or go on                                       |
| F7                           | One frame of the game, while paused                            |
| F8 or Alt+Down               | Go to the next problem                                         |
| Shift+F8 or Alt+Up           | Go to the problem before                                       |
| Ctrl+P                       | Go to anything by its name or number                           |
| Alt+Left, Alt+Right          | Back to where you were, and forward again                      |
| F1 or Ctrl+?                 | A tour of the tab, and all its keys                            |
| Ctrl+Z, Ctrl+Y               | Undo, redo                                                     |
| F2, or a double-click        | Rename what is chosen                                          |
| Ctrl+D                       | Duplicate what is chosen                                       |
| Ctrl+Up, Ctrl+Down           | The font, layer or sound before, after                         |
| Ctrl+E                       | Edit the tile (Map) or the cell's sound (Music) on its own tab |
| Ctrl and the wheel           | Zoom what the pointer is on                                    |
| Ctrl+Shift+= or Ctrl+Shift+- | Make the whole editor larger, smaller                          |

## Playing the game

![The GAME tab, with the game playing](editor/game.png)

**RUN** (F5), beside the GAME tab on every tab, saves everything, your code too,
and plays the game from the start on the GAME tab, as soon as the code is built. The game then
has the keyboard: Esc takes it back, and the game goes on. Click the game to give
it the keyboard again. Esc also takes the mouse from a game that has
[locked it](api-reference.md#locking-the-mouse). While the game plays RUN is **STOP**: that, or Shift+F5,
stops the game.

The game pauses when you go to another tab, and goes on when you come back.
Edits to fonts, sprites, maps,
sounds, music and colors reach it at once, and saved code reloads it, keeping its
state if it has [`_save` and `_restore`](api-reference.md). What the game
itself changes, such as a tile it breaks, is gone when it stops: your project
is never changed by playing.

![The game paused, with RESUME and STEP on the bar](editor/game-paused.png)

**PAUSE** (F6) makes the game and its sound stand still, with the picture as it
is. **STEP** (F7) then runs one frame at a time, to look at an animation or a
jump. Hold a key of the game while you step, and the frame sees it: click the
game first, so that it has the keyboard. The status bar counts the frames.

While the game has the keyboard, F5, Shift+F5, F6 and Ctrl+1 to Ctrl+8 still
work, and so do F7 while it is paused and F11, which fills the screen. All other
keys are the game's.

**Scale** shows the game at 1X to 4X, or as large as fits. A game in
[expand mode](cart-format.md#expand-mode) grows to the tab's shape at FIT, as it does
in a window of that shape; at 1X to 4X it has its own size, `display.width` by
`display.height`. **POP OUT** gives it a window of its own, which can go on a second
screen. There it plays on while you work on other tabs, and Esc goes to the game.

The bar also says how the game runs: its frames a second, and the time its code
takes in a frame while that is measured. Click that to open
[PERFORMANCE](#performance) in the panel.

**SET LABEL** puts the picture the game shows on the
[cartridge](cart-format.md#label-art) that the Cartridge row of EXPORT makes, on
the CART page of SETTINGS (or `dithrkit export --png`). PAUSE
and STEP first, to choose the frame. The picture is saved as the file `cart.json`
names as its `label`, or as `label.png`, which `cart.json` then names. The editor
asks before it replaces one. A game in [expand mode](cart-format.md#expand-mode)
draws once more for the picture, at its own size, as it is wider or taller on the tab.

If the code does not build, F5 plays nothing, and the tab shows the first error
with a link to its line. If the game's code throws, it shows that error, and
SHOW CONSOLE opens the panel on all of it.

## Saving

Fonts, sprites, maps, sounds, music and colors are saved on their own, half a second
after you stop. Code is saved with Ctrl+S or SAVE, at the end of the row of open
files, which rebuilds it, and whenever you play. SAVE ALL (Ctrl+Shift+S) saves
every file with edits, and is gray when there is none.

A file that can't be saved, because the disk is full for example, stays on the
status bar of every tab with the reason, until it is saved. TRY AGAIN saves it
once you have put that right.

When another program changes a file, the editor loads it again. If you have
edits to that file that are not saved, it asks which to keep.

The editor makes a file for the sprites, a map, the sounds or the music the
first time it saves them, and names it in `cart.json`, because the game loads
only the files that `cart.json` names. If `cart.json` is open with edits that
are not saved, it waits until you have saved them.

Once it has saved a file of the project, the editor also writes the
[format](cart-format.md#cart-format) it saves in into `cart.json`, as
`"cartFormat": 5`, if `cart.json` says an older one or none. An older dithr
then refuses the project, instead of skipping a file it can't read and losing
what is in it. Opening or playing a project changes nothing.

## Code

**FILES**, at the left, is the project as a tree. Click a file to open it.
`+ NEW` makes a file or a folder, and the three dots rename, move, duplicate and
delete what is chosen. You can also drag a row onto a folder. If `cart.json`
names a file you move, its path there is changed too. The imports in your code
are not.

![The outline under FILES, with the function the caret is in lit](editor/outline.png)

**OUTLINE**, under it, lists the functions, classes and types of the file shown,
in the order they are written. The one the caret is in is lit, and a click on
one goes to it. A `const` is listed when its value is a function, and what is
inside a function or a class is not. The arrow at its title folds it down, which
leaves the column to FILES.

![Replacing a word in every file](editor/search.png)

**SEARCH** (Ctrl+F) finds text in every file. Ctrl+H (Cmd+Option+F on a Mac)
opens a second field for the new text, and the list shows what each line
becomes before you change anything. A replacement is an edit like any other:
undo takes it back, and SAVE ALL writes it.

Most accented letters, Greek and Cyrillic show as they are, in the code and in the names
you type, though dithr's own fonts do not have them: in a game they need
[a font with those letters](localization.md#letters). A character that the editor
has no shape for, such as `漢`, is a gray `?` in the code, and is saved as it is.

Ctrl+G goes to a line, Ctrl+Home and Ctrl+End go to the start of the file and
its end, and Ctrl+B hides the column at the left.

![What gfx has that starts with s, with the arguments of each](editor/complete.png)

Type `gfx.`, or a dot after any other part of dithr's API, and a list shows what
it has. Beside a function are its arguments, with a `?` after one that you can
leave out, and the foot of the list shows every way to call the one chosen. Type
on to make the list shorter, choose with Up and Down, and take a name with Enter,
Tab or a click.

Ctrl+Space lists the names that go on from what you have typed, from every file
of the project, with the file each is in. It opens the list for the API too, as in
a file that has a `map` or a `key` of its own, where a dot alone does not.

![The arguments of gfx.print over its line, with the one being typed lit](editor/arguments.png)

Type the bracket of a call to the API, or a comma in one, and its arguments are
shown over the line, with the one you are at lit. Esc puts them away. Ctrl+Space
shows them for a call that is there already, where there is no name to list.

![API HELP beside the code: what gfx.print does, its arguments, and the functions that go with it](editor/api-help.png)

**API HELP**, at the right, explains dithr's functions. Put the caret on one, or
between its brackets, and it says what the function does, what type each argument
has, and what the fields of an object are. The argument you are at is lit. While a
list of names is open it explains the one chosen there. Under the description are
the functions that go with it, and every part of the API: click one to read about
it. The search field looks through names and descriptions. The arrow at the top
hides the column, and gives the code its room.

Other editors show the same descriptions: they are in the types that come with the
SDK.

![An error in the code, with its message](editor-redesign/code-errors.png)

What the last build or type check found wrong has a wavy line under it, red for
an error and yellow for a warning. The line's number has a mark too, and so does
the small picture of the file at the right. Rest the pointer on the word or on
the number to read the message; the status bar says it while you are on the
line. The marks move with the code as you edit, and are looked at again when
you save.

## Fonts

![The Font tab: the fonts, a letter on the canvas, all the letters, and text to try](editor/font.png)

A cart can have up to 16 fonts of its own, beside dithr's. Your code uses one by
its name, with `gfx.font("talk")`. `+ NEW` in FONTS makes one, with no letters yet
or as a copy of one of dithr's own fonts, for you to change.

- **Draw the letters** on CANVAS: the left button draws, the right one erases. The
  letter stands between the two beside it in the text of TRY IT. LETTERS shows the
  95 of ASCII, with the ones that are still to draw in gray. The arrow keys go from
  one to the next.
- **Drag the green edge** to set how wide the letter is. With **MONO** in FONT every
  letter has the same width, so that columns of numbers line up. Back on VARIABLE,
  each has its own width again.
- **The lines** show how tall capitals and small letters are, and the baseline they
  stand on. Drag one by its name. A letter that is missing in a game shows as a box
  with an X, which stands on the baseline too.
- **Bold** has letters of its own. They start as the regular ones, a pixel thicker.
  **Italic** is your regular letters, leaning: there is nothing more to draw.
- **COPY FROM…** in LETTER starts a letter from another one, as an m from an n.
- **TRY IT** shows any text in the font, as a game draws it. **COPY THE CODE** gives
  you the lines that draw it.

![Adding letters to a font: those in the French texts of the game](editor/font-add.png)

**`+ ADD…`** gives a font letters past ASCII, for games in other languages. Type them, or
paste any text that has them, such as a file of the game's texts: only the letters that the
font does not have are added.
A button adds an alphabet: those of Western Europe or Eastern Europe, Greek, Cyrillic, or
kana. In LETTERS they are in rows of their own under the others, gray until you draw them.

- **`é` starts from your `e`.** The canvas shows the plain letter, faint, to draw over, and
  FROM e in LETTER copies it, so that only the accent is left to draw.
- **LETTERS says how many more your game uses:** the letters in the texts of your code, as
  last saved, that the font has neither itself nor as a capital. THE 6 IT USES in the
  pop-up lists them, and ADD puts them in the font. Texts the game reads from a file are
  not counted: paste those.
- **A letter that is only in gray is not in the game yet.** It shows the capital of a small
  letter, or the box. A kanji's place shows its code, not its shape.
- **Take the letter out**, in the menu of LETTERS, removes one from the font.

See [games in more than one language](localization.md) for the rest.

A font has one size. Draw another for a title, or use the `scale` of `gfx.print`.
Each is a [JSON file](cart-format.md#fonts) that `cart.json` lists.

![A new font, as a copy of mavee](editor/font-new.png)

## Sprites

![The Sprites tab: palette, canvas, sheet, and an animation along the foot](editor/sprites.png)

- **Each mouse button has a color.** Click a color in PALETTE for the left
  button, right-click one for the right. The right button starts with color 0,
  which is see-through, so it erases. Alt+click picks a color up from the
  canvas.
- **SHEET** chooses the sprite. Faint lines mark the sprites that have nothing
  drawn yet. On a sheet with more cells than the engine draws as sprites (4096),
  the cells past the limit are shaded, here and in the MAP tab's sheet, and the
  box shown over one says it is not drawn. Its three dots go to a sprite by its number, and export the sheet
  as a PNG. **SPRITE** sets how many tiles you draw on at once, up to 4×4,
  turns it, and sets its flags. A sprite has 16, each a yes or a no that your
  code reads by its number, with `gfx.fget`. NAMES… names them, so that a
  button says `0 solid`; the names are kept in `cart.json`.
- **PALETTE** edits the cart's colors: EDIT opens a color picker, `+ NEW`
  adds a color, and the three dots delete one.
- **ANIMATION** plays a run of sprites, to see how they look in motion. Your
  code chooses its own frames.
- **The tiled view** (T, on the rail) shows the sprite with copies of itself at
  every side, to see how a tile meets itself. You draw on the one in the
  middle, which is marked, and the copies follow.
- **Onion skin** (Shift+O, on the rail) shows the frame before, where the
  sprite is empty, as every other pixel. The frames are those of ANIMATION, and
  the top of CANVAS says which one is under the sprite. The frame before the
  first is the last when the animation goes round, and the second when it goes
  back and forth.

![The tiled view: a water tile among copies of itself](editor/sprites-tiled.png)

![Onion skin: the pole and the coat of the frame before show round the sprite](editor/sprites-onion.png)

## Map

![The Map tab: maps and layers, the map, and the sheet](editor/map.png)

- **Choose a tile in SHEET and paint.** As with colors, each mouse button has
  its own: the right button starts empty, so it erases. Drag over the sheet
  with Shift for a stamp of several tiles. Alt+click picks a tile up from the
  map.
- **Move** with the arrow keys, the wheel or Space and a drag. Ctrl and the
  wheel zoom, and so do `-` and `=`.
- **FIT** (0) shows the whole map, with its tiles as large as that lets them
  be. That is seldom a whole zoom, so the pixels of a tile are not all the
  same size there: Zoom says how many times its size a tile is, such as 1.5,
  and `-` and `=` pass through the fit on their way between the zoom's steps.
- **Below zoom 1** are a half, a quarter and an eighth, as far as a tile is still
  a pixel or more, and FIT goes as small as a pixel a tile: only a map too large
  even then has no fit. Where a
  tile is smaller than 4 pixels, the grid and the flag marks are left out.
- **LAYERS** are drawn from the bottom of the list up. Drag one to move it, and
  click its dot to hide it.
- **Objects** are named rectangles on an object layer, for what is not a tile,
  such as where the player starts. With the object tool, drag on an empty place
  to draw one, and give it a name and a type in OBJECT. Your code finds it with
  `map.object("player_spawn")`.
  Under its size are its **properties**: values of your own, each with a name,
  such as how fast a moth flies or where a door goes. Your code reads one as
  `obj.props.speed`. `+ NEW` adds one, and offers the names that the other
  objects of the cart have, those of the same type first; the arrow beside Type
  offers their types the same way. A value is a number when it reads as one,
  `true` or `false` when it says so, and text otherwise: put text such as `5` in
  double quotes to keep it text. The cross takes a property away.
- **MAPS** has the project's maps. `map.load(name)` goes to one by its name.
  A project with no map has none until you press `+ NEW`.
- **The game starts on** the first map. To start on another, show it, press
  `SETTINGS…` and turn **Start** on. With more than one map, a flag in MAPS
  marks it.
- **Rooms** are for a map that your game shows one screen at a time. Give them a
  size in tiles in `SETTINGS…`: green lines show where each room ends, the bar at
  the bottom names the room you point at, and a click on the minimap goes to a
  whole room. `+ LEFT`, `+ RIGHT`, `+ UP` and `+ DOWN` make the map a room larger
  at that side. Shift+G hides the guides. They restrict nothing: your code reads
  the size from `map.data()`.
- **Flags** (Shift+F, the flag on the rail) marks the tiles whose sprite has a
  flag, so that you see where the walls are, or what hurts. Each flag has a
  color: an edge round the tile, with dots in it for flags 0 to 7. A tile with
  several flags is divided among them. The line at the foot of the map names
  the flags that are shown: click it to show some and not others.

![The flags of the tiles shown on the map, with the list of them open](editor/map-flags.png)

![An object with three properties, and the names the other object has](editor/map-object.png)

## 3D

![The 3D tab: scenes and parts, a village seen from above, and the sheet over the block that is drawn with](editor/scene.png)

A scene is a place in 3D, built of blocks with tiles of your sheet on their sides. Your
code puts a camera in it with `scene.look` and draws it with `scene.draw`. A project with no
scene has none until you press `+ NEW` and give it a name and a size.

- **Place blocks.** Choose a tile in SHEET, then press the grid to stand a block on it, or a
  side of a block to put another next to that. A drag goes on in the same layer, for a floor
  or a wall in one go. The white outline shows where the next block goes.
- **Take them away** with the right button, or with Erase (E) and a drag. Alt+click picks up
  the block that is there, to place more of the same.
- **Look around** with a drag of the right or the middle button, and with Shift to move
  instead. The wheel goes nearer. The arrow keys move over the ground, and with Shift turn
  the view. **FIT** (0) shows the whole scene, and Home does so from the front.
- **BLOCK** has the shape: a cube, a slope for a roof or a ramp, a wall that is cut off at a
  corner, or a small cube. R turns the slope and the wall. Eight small cubes fill a cell, and
  each goes where you press and shows a quarter of its tile. **Paint** says which sides the next tile you choose is
  for, so that grass can lie on top of earth.
- **Paint** one side of the blocks that are there with the Tile tool (P). Its right button
  picks up the tile of a side.
- **Select many blocks** with the Select tool (S): drag from one block to another for the box
  between them, or over the grid for cells that are empty. Shift+click goes as far as the block
  you press, and Ctrl+A takes all of the part. SELECT has where the box is and its size, to make
  it higher, say. What is selected is of one part.
- **Move them** with a drag, and with Alt up and down. They stay inside their part. What they
  lie over is still there, and comes back when you move them on, until you select or change
  something else. R turns them a quarter, Delete takes them away, and each is one step to undo.
- **FILL** (F) puts the block you draw with in every cell that is selected, for a wall or a
  floor. **PAINT** gives the blocks that are there its tiles, on the sides that Paint says, and
  leaves their shapes.
- **Copy** with Ctrl+C, or cut with Ctrl+X, and Ctrl+V puts the blocks where the pointer is: in
  this scene or in another.
- **Flat tiles** are for what is thin: a fence, a plant, a banner, a sign, water. With the Flat
  tool (T), **Stands** says how the next one is placed: against the side that you press, on the
  edge of the cell nearest to the pointer, upright in the middle of the cell, or as two that
  cross, which makes a plant of a picture. The outline shows where it goes, R turns it, and a
  drag makes a row. Drag over several tiles in SHEET for a larger one, such as a tree.
- **A press on a flat tile** chooses it. Drag it to move it in halves of a cell, or with Alt up
  and down, and R turns it a quarter. FLAT TILE has its place in numbers, to a sixteenth of a
  cell, so that water can lie a little below the grass. Delete or the right button takes it
  away, and the Tile tool gives it another picture. Shift+click places one over or behind it.
  Flat tiles are in the part that is chosen in PARTS, and can be anywhere round it. Select does
  not take them, so they stay where they are when you move blocks.
- **Level** (PageUp and PageDown) is how high the grid lies. Higher up, it is a floor in the
  air to stand blocks on, for a bridge or a roof. G hides it.
- **Hide above** (H) leaves out everything over the level, so that you can build in a house under
  its roof: PageDown takes off one floor after another, and PageUp puts them back. Walls that are
  cut off show the tops of their blocks, and rooms are lit as if they were open. At the highest
  level all of the scene shows. What is hidden is still there, for the game, the file and Walk, and
  nothing is placed where you would not see it. A flat tile or an object goes by its foot: a tree
  that stands on the level shows whole.
- **Flags** (Shift+F, the flag on the rail) marks the blocks and the flat tiles that have a
  [flag](#sprites), each flag in its color: a line round every side, with dots in it for flags
  0 to 7. With the flag that your game gives to what is solid, it shows where a player is stopped.
  A block has a flag when one of its tiles does, as for `scene.hits` and `scene.walk`, so grass
  without the flag on top of earth with it is solid too. (`scene.ray` goes by the side it meets.)
  The line at the foot of the view names the flags that are shown: click it to show some and not
  others. They are the same ones as on the map. Walk shows the marks too.
- **Light** (L) shows the scene in the light of its sun, its sky and its lamps. It is white
  until you RUN the game: its colors are in your code, as `gfx.makeShades` or `gfx.shades` sets
  them, and from then on the tab has those. A change to the palette makes it white until the
  next run. Without Light every tile has the colors of the sheet.
- **Walk through it** with W: you stand where the pointer is and see the scene as a player
  does. W, A, S and D walk, a drag looks round, the left and right arrows turn, Shift runs,
  Space jumps over one block, and Esc ends it, with the view where you stood. You move as
  `scene.walk` moves a player. **Tall** and **Wide** are your size in cells, to see whether a
  door is large enough, and **Flag** is the flag of the tiles that stop you. If you fall
  through a floor, its tiles do not have that flag, and a player would fall too. Where no
  floor has it, all blocks stop you.
- **SCENES** has the scenes of the project, each in a file of its own. Its menu, at the right of
  the title, renames the one that is open, makes a copy of it, or deletes it with its file.
- **PARTS** has what the scene is made of. Each part is a box of cells, such as the ground or
  a house, that your code can move or hide by its name. Blocks go only inside a part:
  `SIZE…` makes one larger, and `+ NEW` makes another. The dot hides a part while you work
  behind it, and the game still shows it.
- **Move and turn parts** with the Part tool (M). Drag one over its level, or with Alt up and
  down, and R turns it a quarter. PART has its name and its place in numbers. One part can
  stand in many places, such as a tree: `+ PLACE` adds one, or Shift+click where it goes, and
  what you build in one is in all of them. **DUPLICATE** makes a part with blocks of its own.
  **Pivot** is what `scene.move` turns the part about, in cells from its corner: a yellow line
  shows where it is. A door has it at its hinge, and `MIDDLE` puts it back.
- **Place objects** with the Object tool (O): a sign, a key, or a point where the player
  starts. Shift+click puts a new one there, or a copy of the one chosen. Drag it to move it in
  halves of a cell, or with Alt up and down. OBJECT has its name, which `scene.object` finds it
  by, its type and its properties, as for the objects of a map. Click a tile in SHEET for its
  picture, or drag over several.
- **Lamps** are objects with **Light** above 0. Reach is how far one shines, High how far above
  its place the light is, and Tint its color in the game, as `gfx.makeShades` sets them. The
  scene lights up as you move it. Delete takes away the part or the object that is chosen.

- **Sky and sun** is first in the list of the Object tool, and is shown while no object is
  chosen. Sky is the light that is everywhere, and Sun that of the sun or a moon, which throws
  shadows. **From** is the side it is at and **High** how high it stands: a yellow mark in the
  view points to it. Tint is as for a lamp. **DAY**, **DUSK** and **NIGHT** give you light to
  start from. What is behind the scene is not in its file: your code draws that before
  `scene.draw`.

![A house with what is above level 2 hidden: its roof is off, and its rooms are open](editor/scene-above.png)

![The village with flag 0, solid, marked: the ground and the walls have it, and the flowers and the water do not](editor/scene-flags.png)

![The Select tool: part of a house that is selected, and what can be done to it](editor/scene-select.png)

![Walking through the village: a stair up to the castle's gate, seen from the ground](editor/scene-walk.png)

![The sky and the sun of the village: a low sun from the right, with long shadows](editor/scene-sky.png)

![The Object tool: the objects of the village with their names, and the lamp that is chosen](editor/scene-objects.png)

![The Flat tool: a fence, flowers that cross, and a banner on a stack of crates, chosen](editor/scene-flat.png)

The file calls flat tiles the `faces` of a part. They can have any four corners there, and the
tab keeps those as they are.
Saving writes the whole file anew, without what the engine does not know, such as a key of your own. [Scenes](cart-format.md#scenes) says how
the file has them.

## Sound effects

![The SFX tab: the sounds, the notes of one, and the brush](editor/sfx.png)

A cart has 256 sounds of 32 notes. `sfx.play(0)` plays sound 0, and with a name
given in SOUND, `sfx.play("jump")` plays the one called `jump`. When two have the
same name, the one with the lowest number plays, and the other is marked in
SOUNDS.

- **Draw the notes** with the mouse: higher is a higher pitch. **BRUSH** sets
  their wave, volume and effect. The right button clears a note, and Alt+click
  picks one up.
- **Draw waves of your own.** Click an empty one under Yours in BRUSH: draw one
  turn of it with the mouse, or start from a shape and change that. Waves 8 to 15
  are yours, and every sound of the cart can use them. Point at one and click its
  pen to change it: all the sounds that use it change along.
- **Or play them** on KEYS, the piano, whose white keys are Z to M.
- **Drag along the row marked Loop** to make a part repeat. What is before it
  plays once, and what is after it never does.
- **Envelope**, in SOUND, shapes every note of the sound: how fast it swells
  (attack), falls (decay) to the level it keeps (sustain), and dies out at its
  end (release). Drag the handles of the line, or type the numbers, which are in
  percent of the note and of its volume. OFF and ON let you compare.
- Space plays the sound. **IN PATTERN** plays it in the music that uses it.

![Drawing a wave: its 64 steps, the shapes to start from, and the sound that uses it](editor/wave.png)

## Music

![The Music tab, playing: the song, a lane for each channel, and the sounds](editor/music.png)

Music is made of the sounds you have: a pattern plays up to four of them at the
same time, one on each channel, and a song is patterns one after another. A cart has 256 patterns.
`mus.play(0)` plays from pattern 0, and `mus.play("theme")` from the one that
PATTERN names `theme`. When several have the same name, as the choruses of a song
may, it plays from the one with the lowest number.

- **Choose a sound in SOUNDS**, then click a cell of SONG or a lane to put it
  in. The right button takes it out.
- **PATTERN** says what happens when a pattern ends: go on to the next, start a
  loop, go back to where the loop starts, or stop. SONG shows a loop with a
  bracket.
- **MUTE** and **SOLO** are for listening only, and are not saved.

## Problems and the console

![The panel, with two errors and three warnings](editor/problems.png)

**PROBLEMS** lists the errors and warnings of the last build, type errors, and
files that `cart.json` names but the project does not have. It also lists a
[screen size](cart-format.md#scaling-and-window-size) that a game can't have,
a [key of `cart.json`](cart-format.md#keys-dithr-doesnt-know) that dithr doesn't
know or no longer reads, with the key it was likely meant to be, and what is in a map or the music but is not seen or heard: tiles that are not
on the sprite sheet, an object drawn with such a tile, a pattern that plays a
sound with no notes. And it lists a name your saved code asks for that
nothing has: `sfx.play('lampp')` when no sound is named that, and the same for
`mus.play`, `map.load` and a font of your own in `gfx.font`. If a name is close,
the row offers it. And it lists a [limit](#limits) that the project has used 90% of
or more, or that a map has gone past. A row that has a place says what it is in (CODE, CART, MAP, MUSIC or
LIMIT) and where. Click one, or press F8, to go to it: the line of the file, the cell of
the map with a mark around it, or the pattern. Type errors do not stop the game
from playing.

**CONSOLE** shows those as they come, with what your game logs with `sys.log`
and the errors it throws. Its tab counts the errors your game has thrown, or
logged with `sys.error`, since it started or took your new code, and while
there are any a red dot stands after PANEL on the status bar: click it to read
them. What the status bar said is there too, as the editor's lines. The bin
clears what the game and the editor said.

The funnel at the right of PROBLEMS and CONSOLE chooses what the page lists:
errors and warnings on PROBLEMS, and on CONSOLE the levels and who said it: the
game, the build or the editor. It is lit while it leaves something out. The counts and F8 are of
every problem, listed or not, and the editor starts with everything listed.

### Performance

![PERFORMANCE: a bar for each frame, and the table of what they took](editor/performance.png)

**PERFORMANCE** shows what the frames of your game take. It measures nothing
until you ask: press **START** on the page, and it counts from the game's next
frame, on every tab, until you stop it with the round button in the panel's
head. That button starts it again, with numbers that begin anew, and the editor
starts with it off.

A frame's time is that of your code: `_update`, the `_fixedUpdate` steps and
`_draw`. At the left each
of the last frames is a bar, stacked from those three, under a line at the time
one frame may take at the game's rate (16.7 ms at 60 frames a second). A bar
over the line is a frame that came late.

The table has the same as it is now, on average and at its worst, the frames a
second, and the memory your code holds of what it may
([`runtime.memoryLimitMB`](cart-format.md)). A frame's time over the line is yellow.
To measure a part of your code, put `sys.perfBegin('name')` before it and
`sys.perfEnd('name')` after it: each name gets a line under **Markers**.

Stopped, the page keeps its numbers, to read them while the game runs on. The
button beside the round one counts the averages and the worst from now. A game
that is paused or has stopped leaves its last numbers, dimmed. The numbers are those of
the editor's own player: an exported game on another machine has its own.

### Limits

![LIMITS: how much of each of the engine's limits the project uses, and what the game playing reaches](editor/limits.png)

**LIMITS** shows how close the project is to each of the engine's
[limits](cart-format.md#limits): a line for each, with a bar and how much of it is
used.

| Line        | What is counted                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------- |
| Sprites     | The tiles the sprite sheet holds, of the sprites the engine can draw. Past it, the cells and how many are drawn |
| Maps        | The maps                                                                                                        |
| Largest map | The longer side of the largest map, in tiles                                                                    |
| Layers      | The layers of the map that has the most                                                                         |
| Objects     | The objects of the fullest object layer                                                                         |
| Sounds      | The sounds that have a note                                                                                     |
| Patterns    | The patterns that play a sound                                                                                  |
| Fonts       | The fonts of your own                                                                                           |
| Buttons     | The buttons the game has on the CART page                                                                       |
| Cart file   | The cart as export packs it, as a cartridge picture, the largest file it makes, of the 4 MiB the player opens   |

A bar is gray while there is room, yellow from 80% (a limit used to the full is
allowed), and red past the limit: the engine leaves out what is past it, such as
the sprites of a sheet past the last it draws. From 90% on, PROBLEMS lists the limit
too, and a press on its row shows the map it is of, or this page. The limits of one
map (Largest map, Layers and Objects) it lists only past the limit: a map may use all
of them, and the editor gives it no more.

The cart file is counted by [`dithrkit dev`](cli.md#dithrkit-dev-cart-dir) when
the project opens and a second after a file is saved, as building and packing it
takes a moment. Its tip has the size of the `.dithr` file too. An editor started
without `dithrkit dev` shows no count.

Beside it, **GAME** shows what the playing game reaches of the limits it meets
while it runs: for each, the most since it started, or since its code was last
reloaded. Its tip says how much is used now. With no game playing, the column says
to play it.

| Line       | What is counted                                                       |
| ---------- | --------------------------------------------------------------------- |
| Draw list  | Sprites queued between `gfx.dlBegin` and `gfx.dlEnd`                  |
| Tweens     | Tweens running at once                                                |
| Particles  | Particles alive at once                                               |
| Save names | Names `cart.save` keeps                                               |
| Save value | Bytes of the longest value `cart.save` keeps                          |
| Memory     | What the game's code holds, of `runtime.memoryLimitMB` in `cart.json` |

A red line there is something the engine refused or dropped, which CONSOLE says
too: the count is what the game asked for. PROBLEMS does not list these. A game can
show the same counts itself with [`sys.usage`](api-reference.md#configuration).

### Uses

![USES: where a sprite is used, in the map and in the code](editor/uses.png)

**USES** lists where one thing is used. Press **USES** beside a sprite's number on
the SPRITES tab, in the TILE panel of the MAP tab, or beside the name of a sound or
a pattern, and the panel opens on its list:

- For a sprite or a tile: the cells of each map's layers that have it, the objects
  drawn with it, and the lines of your code that draw it. A sprite of more than one
  tile (its Size) is used where any of its tiles is.
- For a sound: the patterns that play it, and the lines of your code that do.
- For a pattern: the lines of your code that play it.

The uses are in groups, one for each layer and each file. A press on a group's
heading folds it, and a group of more than 20 starts folded. A press on a row goes
to the cell, the pattern or the line, and a press on the first line goes back to
the thing itself. Of a layer's cells the first 500 are listed, under the count of
all of them.

In the code a use is a call of `gfx.spr`, `gfx.sprRot`, `gfx.sprAffine`, `sfx.play`
or `mus.play` whose first argument starts with a number, a name in quotes, or a
constant that is one of those: after `const S_MOTH = 24`, the line
`gfx.spr(S_MOTH + frame, x, y)` is a use of sprite 24. A number that your game works
out while it runs is not found, so a list with no lines does not prove that nothing
draws a sprite. The code is read as it is saved.

## Settings

SETTINGS (Ctrl+,) has two pages.

**EDITOR** has the size of the code's text, the indent, how the game is
shown and the scale of the editor. Beside each setting is whom it is for: you
in every project, you in this one, or everyone who works on the project.
[The CLI reference](cli.md#dithrkit-dev-cart-dir) says where they are kept.

**Theme**, under WINDOW, is the editor's colors: DARK, its own; LIGHT, for a
bright room; and HIGH CONTRAST, white on black with the strongest colors. It
changes every tab at once, and is kept for every project. Your game and its
sprites, maps and palette keep their own colors.

MATCH THE SYSTEM is LIGHT while your system is light and DARK while it is dark,
and changes when the system does. Where the system has no such setting, as on
some Linux desktops, it is DARK.

![The EDITOR page of the settings in the Light theme](editor/theme-light.png)

**Your own theme** is a file in the `themes` folder, beside the file of your
settings. The last line of THEME, "Open the themes folder", makes the folder
and opens it. A file there named `dusk.json` might say:

```json
{
    "name": "Dusk",
    "from": "dark",
    "colors": {
        "back": "#101820",
        "bar": "#2b1d53",
        "on": "#53257e"
    }
}
```

It starts from a built-in theme (`dark`, `light` or `high-contrast`; Dark if
it does not say) and changes the colors it names. THEME lists your themes by
their names, after the built-in ones. While yours is in use, the editor changes
as soon as you save the file.

The colors are named by what they are for:

| Names                                                    | What they color                                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `back`, `panel`, `raised`, `over`, `held`, `bar`         | The window, a pane, a control, a control under the pointer, one held down, the bars |
| `edge`, `edgeStrong`                                     | Lines between panes, and around fields and pop-ups                                  |
| `text`, `textDim`, `textOff`                             | Text, names beside controls, and what cannot be pressed                             |
| `on`, `onText`                                           | A chosen row or a switch that is on, and its text                                   |
| `focus`, `ok`, `error`, `warning`                        | What has the keys, the bright button, errors, warnings                              |
| `mark1` to `mark6`                                       | Things told apart by color: sound waves, music channels, flags, bracket pairs       |
| `tipBack`, `tipText`                                     | Tips                                                                                |
| `codeKeyword`, `codeString`, `codeNumber`, `codeComment` | Code                                                                                |
| `shadow`                                                 | The shadow under pop-ups and menus                                                  |

Text has to stand out from what it is drawn on. Where it is too faint, or the
file has a mistake, the theme is still used, and a warning beside THEME says
what is wrong: `Dusk: textDim on bar is 3.7 to 1. 4.5 is asked for.` That is
the contrast of the two colors, from 1 (the same) to 21 (black and white), and
text asks for 4.5. A file with a mistake in its JSON keeps the colors it had
until it is fixed.

![THEME open, with a theme of your own that has a warning](editor/theme-own.png)

**CART** is a form for what `cart.json` says about the game: its title, author,
version, app id and description; the size of the game and of its window, how
the game fills a window of another size, and whether it starts fullscreen,
frames wait for the display and it opens with dithr's
[boot screen](cart-format.md#boot-screen); how many frames it draws a second, and how often `_fixedUpdate` runs; the game's buttons; and its web page.

![The CART page of the settings](editor/settings-cart.png)

Each value is written into `cart.json` as you change it, and the rest of the
file is left as it is. A text is written when you press Enter or go to another
field; Esc puts back what it was. The game has the new values when it is next
run. A text longer than the game keeps is marked `too long`, and is not cut.

The game can be 64×64 to 640×480 pixels, either way up, and the steppers stop
there. What you have drawn was drawn for the size the game had, so once you
change it a line under the form says what it was: UNDO puts it back, and while
a game plays, RESTART THE GAME starts it again at the new size. 3X and 4X make
the window that many times the game.

**BUTTONS** has the names your code asks for, as in `input.btn('jump')`, and
what presses each. `+ NEW` under the list adds a button, and its name is typed
in its row.
`+` in a row waits for what is to press it: press a key, a button of a pad,
push a stick, or press a button of the mouse in the box of the pop-up. Esc
gives the wait up, so Esc itself is bound in `cart.json`. The cross of a
binding deletes it, and the red cross at the end of a row deletes the
button. A game has 32 buttons at the most, each with up to 8 bindings, and a
name is not a number alone.

**WEB PAGE** is for a web export. Toolbar says when the bar under the game
shows, with its Fullscreen button and the "Made with Dithr" link: AUTO shows it
unless the page is inside another page, as on a games site; ON shows it there
too; OFF never shows it. Page is the page the game is put on. It is the
built-in one until CUSTOMIZE gives the project a copy to change,
`web/shell.html`, which FILES on the CODE tab then lists. After that the row
has the file's path, and DEFAULT goes back to the built-in page and keeps the
file. A file the project already has there is used as it is, not written over.
Icon is the picture in the browser's tab and on the home screen of a phone that
[installs the game](cli.md#installing-a-web-export). It is dithr's own until CHOOSE names one of the project's:
the menu lists the square PNGs with 16 to 512 pixels a side. Draw one in any paint program
and save it in the project's folder. A path can be typed too, and is marked with what is
wrong with the picture. DEFAULT goes back to dithr's.

**EXPORT** makes the game into something to share, without a terminal. Each
row is one of the things [`dithrkit export`](cli.md) makes, written where the
command writes it:

| Row       | Writes                                                              | For                                                       |
| --------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| Cart file | `build/<title>.dithr`                                               | Anyone who has dithr: one file with the whole game        |
| Cartridge | `build/<title>.dithr.png`                                           | The same file in a picture of a cartridge, with the label |
| Web page  | `build/web/`, a folder with the page, the player and the game       | A website: the game plays in the browser                  |
| Desktop   | `build/desktop/`, the player for the system you are on and the game | People on that system, with nothing to install            |

A press saves everything first, as RUN does, and the row then says what was
written and how large it is, or why nothing was. SHOW, at the end of a row
that was written, opens its folder in Finder, Explorer or the file manager of
the system. TRY, on the Web page row, opens the page in the browser: the
folder is served on this machine, at `http://127.0.0.1:8080` or at another
port when that one is taken, until the editor closes. A page that is open
gets a later export when it is loaded again. Code that does not build is
not exported: PROBLEMS on the CODE tab lists what stops it. A game that is
playing plays on, and its code is not touched. The web page and the desktop
program are made with players that are packages of their own, which come with
the SDK: a row whose package is not there says what to install, and can be
pressed once it is. A desktop program for another system is the command's:
`dithrkit export --desktop --target`. The export is the work of
`dithrkit dev`, which started the editor; an editor started any other way says
so in the pane.

While `cart.json` is open on the CODE tab with edits that are not saved, the
form waits: SAVE CART.JSON on the page saves them.
[The cart format](cart-format.md) has every field, with those the page does
not show. The size of a sprite's tile is one of them: a change to it gives
every sprite another number, and maps and flags go by number, so it is set in
`cart.json` before anything is drawn.
