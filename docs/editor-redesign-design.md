# Editor redesign: design and order of work

Status: **phase 1 is built.** Its seventeen steps (section 9) were merged in
December 2026. It is not the whole of the wireframes: what is left is listed in
section 1, and the first of that, pause and step, is built too. The decisions
taken along the way are at the end.

This is the record of the design and its order of work, written before the
code. "Today" means before step 1, and what was decided while building is
in the pull request of its step. For the editor as it is, see
[the user's guide](editor.md) and `docs/architecture.md`.

The editor's game panel and console leave the right-hand column. The game gets
a tab of its own, the console becomes a panel that opens over the foot of any
tab, and the five editing tabs use the freed width. Every screen was drawn and
agreed as wireframes in December 2026. This document says how to build what
was agreed, and in what order. It does not reopen the layouts.

**The pictures.** [editor-redesign/](editor-redesign/) holds ten of the
wireframes, each the editor's 960×500 screen drawn at 1.6 times its size. They
show the whole agreed design, so some panes on them come after phase 1
(section 1).

| Picture                                              | Shows                                 |
| ---------------------------------------------------- | ------------------------------------- |
| [code.png](editor-redesign/code.png)                 | The Code tab                          |
| [code-search.png](editor-redesign/code-search.png)   | Code: the SEARCH tab beside FILES     |
| [code-replace.png](editor-redesign/code-replace.png) | Code: SEARCH with its replace field   |
| [sprites.png](editor-redesign/sprites.png)           | The Sprites tab                       |
| [map.png](editor-redesign/map.png)                   | The Map tab                           |
| [sfx.png](editor-redesign/sfx.png)                   | The SFX tab                           |
| [music.png](editor-redesign/music.png)               | The Music tab                         |
| [game.png](editor-redesign/game.png)                 | The GAME tab, playing                 |
| [game-failed.png](editor-redesign/game-failed.png)   | The GAME tab after a failed build     |
| [panel.png](editor-redesign/panel.png)               | The panel open on PROBLEMS, over Code |
| [keys.png](editor-redesign/keys.png)                 | Every key, in one table               |
| [states.png](editor-redesign/states.png)             | The empty and error states            |

## What the code looked like before

- **Size.** The editor is about 15,600 lines of TypeScript in
  `packages/editor/src`. Four files hold most of it: `map_editor.ts` (2,546),
  `sprite_editor.ts` (2,469), `sfx_editor.ts` (1,727) and `music_editor.ts`
  (841).
- **A frame.** `_update` and `_draw` in `main.ts` call `updateEditor` and
  `drawEditorScreen`. Both pick the tab by comparing `st.activeTab` with
  `TAB_CODE` to `TAB_MUSIC` (`config.ts`). `drawEditorScreen` also draws the
  tab bar and the right column: `drawGamePanel`, then `drawConsolePanel`.
- **Layout.** One module, `layout.ts`, gives every rectangle, using the
  engine's `ui.layout`. The sizes are constants in `config.ts` (`SIDE_W`,
  `GAME_H`, `MIN_TABS_W`). The tabs already lay themselves out from the
  rectangle they are given, because the window resizes.
- **Controls.** There is no shared set. `toolbar.ts` has tool buttons, tips and
  steppers. `prompt.ts`, `question.ts`, `close_ask.ts`, `palette.ts`,
  `settings_screen.ts`, `sheet_strip.ts` and `dividers.ts` each draw their own.
  Under them the editor calls the engine's `ui.press` (43 places), `ui.rect`,
  `ui.cell`, `ui.scroll`, `ui.layout` and `ui.textField`.
- **Colours.** The interface is drawn on its own layer in 16 fixed colours,
  set inside the engine (`dtr_overlay_color_t` in `graphics.h`). `config.ts`
  names them and ties about 30 interface names (`BG`, `HEADBG`, `SELBG`, …) to
  them. Four of the 16 are neutral darks: black, `#111111`, `#222222` and
  `#333333`.
- **The game.** `game.ts` gives the game a rectangle with `dev.gameView`. The
  `dev` namespace can play, stop, pop the game out and ask whether it is
  playing or has the keyboard. It cannot pause or step.
- **Messages.** `dev.messages` gives the console its lines. Each has a source
  (`game`, `dev`, `build`, `types`), a level, and for build and type errors a
  file, line and column. `dithrkit dev` sends esbuild's results and the
  TypeScript compiler's errors (`packages/sdk/lib/dev-messages.js`).
- **Settings.** A project's view state is in `.dithr/editor.json` (tab, game
  scale, divider positions, zooms, recent tiles). Personal settings are in
  `dithr/editor.json` in the user's settings folder (`codeFont`, `uiScale`).
- **Screen size.** The host gives the editor a screen of at least 800×450
  (`DTR_HOST_EDITOR_MIN_W` and `_H` in `host.h`) and draws it at a whole-number
  scale (`dtr_host_auto_ui_scale`, `dtr_host_fit_editor`).
- **Tests.**
    - `tests/js` has eight suites of editor logic with no layout in them.
    - `test_editor_ui.c` drives the real editor. It finds what to click by a
      named area (`prv_area`), so most of it does not depend on the layout.
    - A few places do: the 800×450 settings near the top of the file, the
      console rectangle, the frame buffer size, and the frame hashes of the
      map view.

## 1. What is built first, and what waits

**Phase 1** is the new shell and the new layouts, carrying the features the
editor has today:

- the screen size and scale (section 2);
- `uikit`, the shared controls (section 3);
- the shell: top bar, status bar, and the panel with PROBLEMS and CONSOLE
  (section 4);
- the GAME tab, with play and stop (section 5);
- the five editing tabs, the settings pages and the pop-ups in their new
  layouts (section 6);
- the agreed keys (section 7).

Phase 1 changes no file format and no part of the game API. It makes one
change to the host, for the dev runtime only (section 2).

**After phase 1.** This list was made again on 2026-12-18 from every board and
note of the wireframes, as the first one had left out work that was agreed.
Each item is drawn there, and none is designed in detail here. Fonts, and side
panes that can be dragged, were added later the same day and are not drawn.

First, in this order:

1. Pause and step, the game pausing when you leave its tab, and Esc handing
   the keyboard back without stopping the game. _Built (#223 and #224)._
2. **The help tour** for each tab. HELP and F1 dim the tab and light one pane,
   and a card says what it is, how to read it and its keys. BACK, NEXT and the
   numbered panes step through them. The list of keys that phase 1 built is the
   card's ALL KEYS. _Built._
3. **What phase 1 missed.**
    - The empty and error states of the states board that are not there: no
      file open, no match, no map, an empty sound, no pattern with a sound,
      and a save that failed, with TRY AGAIN. _Built._
    - SHOW CONSOLE where the game stopped on an error. _Built._
    - The minimap hides when the whole map is in view. _Built._
    - Auto-tile leaves the editor until it is designed again. _Done._
4. **Errors in the code**: a line under the text, a dot beside the line number,
   a mark on the small map at the right, and the message in a tip. _Built._

Then these. Their order is not settled, and is agreed before the next one is
begun. The ones marked _cart_ change a file format, the game API or how a
cart sounds, so they are better done before a release than after it.

- Every tab
    - Themes: the editor sets its own interface colours (about 32), then Light,
      High contrast and a theme file of your own. _Built:_ the 30 roles; Dark,
      Light and High contrast, chosen with THEME in the settings; your own theme
      files, with the contrast warning.
    - HISTORY.
    - The panel: PROBLEMS for sprites, maps, sounds and music; USES;
      PERFORMANCE, with the frame's time on the GAME tab's bar; what each page
      lists, chosen from a menu; and a count of errors on CONSOLE. _Built:_
      PROBLEMS for maps and music (a tile that is not on the sheet, an
      object drawn with one, a pattern that plays a sound with no notes), and
      for the names in the code that no sound, pattern, map or font has; the
      menu of what each page lists; the count of errors on CONSOLE, with its
      dot on the status bar; PERFORMANCE, and the frame's time on the GAME
      tab's bar; USES, for a sprite, a tile, a sound and a pattern.
    - Side panes that can be dragged wider or narrower, each between a least
      and a greatest width, so that a wide window gives room to more than the
      canvas, the map or the text.
    - Narrow windows. Below 960×500 at 2×, the screen gets smaller, to 640×480,
      before its text gets smaller, and under 800 one side of each tab folds
      away to a strip: the sheet's side on Sprites, not the palette's. Opening it
      folds the other, so that nothing is covered. _Built._
    - Wide windows. From 1200 the sheet shows at 3× by itself, and at 4× from
      1800, and FILES and API HELP are wider. The SHEET pane gets wider only as
      far as that makes its sheet larger. _Built._
- Fonts: dithr's own, `mavee mono` and the variable-width `mavee`, and a FONT tab.
  The steps are in "Fonts" below. _Cart. Built._
- Code
    - The outline. _Built._
    - API help, in a column at the right. _Built._
    - Completion that knows the API, with its arguments, and the names in every
      file. _Built._
    - A hint with the arguments of the call you are in, as you type them. _Built._
- Sprites
    - 16 flags, with names. _Cart. Built._
    - Onion skin, and the tiled view. _Built._
    - A palette that is loaded: say that its first colour is seen through, and
      offer to put one in before it.
- Map
    - Rooms: a map's room size, the guides, the rooms on the minimap, and making
      a map larger by a room. _Cart. Built._
    - The map that the game starts on. _Cart. Built._
    - `map.levels()` and `map.currentLevel()` are named after maps: they are
      `map.list()` and `map.current()`. _Cart. Built._
    - Flags shown on the map. _Built._
    - An object's properties, with the types and names the cart uses offered. _Built._
- SFX and Music
    - A loop plays what is before it once, then goes round. _Cart. Built._
    - `sfx.play` and `mus.play` take a name. _Cart. Built._
    - 128 sounds and 128 patterns. _Cart. Built._ (256 of each since the version after 0.14.)
    - The note envelope. _Cart. Built._
    - Waves of your own. _Cart. Built._
- Settings
    - The cart's page. _Built._
    - Your defaults, and over them the settings of one project, in a file that
      can be shared.
- `uikit` for games: pad focus, and the four controls drawn for games.

A pane whose feature does not exist yet is left out of phase 1. It is not
drawn empty.

### Fonts

The built-in font is `mavee mono`, drawn for dithr, with a variable-width
family, `mavee`, beside it. It is compiled into the engine
from `src/font.h`, so no system font is used and text is the same on every
platform. It took the place of letters from the X11 misc-fixed fonts in `sm` to
`xl`. Those were in the public domain: the change was for a look of dithr's own.

In this order, each step a pull request or more:

1. **The groundwork.** Each font gets a source file in BDF, a plain-text format
   for bitmap fonts that font editors open, and a script in `tools/` writes
   `src/font.h` from them. The source has a width for every glyph from the
   start, for step 3. `gfx.font(size, family, style)` takes a family and a
   style: bold, italic or both. _Built._
2. **The family, `mavee mono`, in every size**, as the default. Its cells are those
   of the letters it replaces, 6×9, 8×13, 9×15 and 10×20, so no layout changes.
   `xs` (4×6) was dithr's own already and joins the family as it is. _Built,_ in
   one step: the plan was to offer it first as a code font in the settings.
3. **Variable width, for games**, as a second family named `mavee`: the plain
   name is for the variable one, as with most fonts. `gfx.print`,
   `gfx.textWidth` and the wrapping of text use each glyph's width. Digits keep
   one width, so that a score or a timer does not move as it counts.
   `gfx.font(size)` without a family stays `mavee mono`, so no game changes. The
   code editor stays fixed-width, as it counts columns, and so does the editor's
   interface. Most text takes about a sixth less room.
   _Built,_ from `sm` to `xl`. There is no `xs`: its letters are three pixels
   wide, with no width to give up. Bold has widths of its own, as its strokes
   are thicker and would touch in the regular ones.
4. **Fonts in a cart, and a FONT tab.** The fonts are files that
   `cart.json` lists. An author makes them in the tab, from nothing or from a copy
   of a built-in one. _Built._ The plan is in [Fonts in a cart](fonts-design.md).

Every size has the 95 printable ASCII characters. TrueType stays out: see
"Not planned" in [the roadmap](roadmap.md).

The look comes from the chunky letters of the 8-bit home computers, drawn from
scratch and not traced from their fonts:

- Small letters are tall beside the capitals: 5 rows to 6 in `sm`, 7 to 9 in
  `md` and 8 to 10 in `lg`.
- Corners are square with a pixel cut off. `0` has a slash, `I` has bars and
  `l` has a tail, so that no two are mistaken for each other.
- **Regular** has strokes one pixel wide in `sm`, `md` and `lg`, and two in
  `xl`.
- **Bold** is drawn by hand for each size and carries the chunky look, with
  heavier upright strokes.
- **Italic** is the same letters with the rows slanted: those at the top move a
  pixel to the right and those at the bottom a pixel to the left. Where the
  slant starts is set for each size, and `tools/build-font.js` refuses a letter
  that would lose a pixel to it.
- `xs` has no bold or italic. Its letters are three pixels wide, so neither can
  be read, and asking for one is an error.

The first plan made `md` and `lg` chunky in regular, and made bold from the
plain letters by drawing each twice, a pixel apart. Pictures of the result
could not be read at the smaller sizes: the strokes were heavy already, so the
second pass filled the letters in. So regular became lighter, and bold drawn.

The family is named after Mavee, Jake's corgi, who had stubby legs and was a
little chunky too.

## 2. Screen size and scale

- The editor's smallest screen becomes **960×500**. Nothing folds at a smaller
  size. (Since then it is 640×480: see "Narrow windows" in section 1.)
- The window opens at 960×500 times the scale, as it opens at 800×450 times
  the scale today. It cannot be made smaller than 960×500 window pixels.
- **Scale.** When the window is too small for 2×, the host scales the 960×500
  screen by the fraction that fits. It uses SDL's pixel-art scaling, which
  smooths only the edges of each editor pixel, so strokes are even and
  slightly soft. (The first plan was to draw at 2× and smooth the picture
  down; this gives the same result with no second picture.) When 2× or more
  fits, the host uses the largest whole scale, and a bigger window gives the
  editor a bigger screen, as today.
- `dev.uiScale` and the UI scale setting accept 1.25, 1.5 and 1.75 as well as
  whole numbers.
- This is tried first. If the soft text is not good enough on a plain 1080p
  monitor, the fallback is a plain fit at every size. The choice is made in
  `dtr_host_auto_ui_scale` and `dtr_host_fit_editor`, so changing it later is
  small.

In the code: the two constants in `host.h`, the scale fields of `dtr_host_t`
(whole numbers today), the two functions above with their tests in
`test_host.c`, the editor's `cart.json`, and the size-bound places in
`test_editor_ui.c`. The roadmap and `docs/architecture.md` state 800×450 and
whole-number scales; both change in the same pull request.

## 3. uikit

Agreed in outline: TypeScript, written on the engine's `ui` functions;
functions, not a tree of nodes; the editor first, games later.

- **Where it lives.** `packages/editor/src/uikit/`. It imports nothing from
  the rest of the editor, so it can move to the SDK for games later without
  being rewritten. (It has: it is `packages/sdk/uikit/` since December 2026.) Controls only the editor wants (the find field, the key
  field, the drawer, later the suggest list and help tour) live in
  `packages/editor/src/editui/` and call `uikit`.
- **A frame.** `uikit.begin()`, then one call for each control, then
  `uikit.end()`. A control is given an id, a rectangle and its value, and
  gives back what happened. It keeps nothing of the caller's. `end()` draws
  what must be on top: menus and tips. A pop-up is drawn where it is called,
  so it is called last. While a menu or a pop-up is open, the controls under
  it are told nothing. A control asks about the mouse and draws in the one
  call, so controls are called from `_draw`.
- **Placing.** The caller places every control with `ui.layout`, as today.
- **Colours by role.** A control asks for a colour by what it is for (`back`,
  `panel`, `raised`, `text`, `textDim`, `on`, `focus`, …), never by number.
  In phase 1 one table ties the roles to today's 16 colours: `back` is black,
  `panel` is `#111111`, `raised` is `#222222`, and a field's edge is
  `#333333`. The wireframes' blue-greys arrive with themes. Each tab's own
  drawing uses the same roles.
- **Tips and keys.** Every control takes a tip and a key. The list of keys
  that F1 shows is made from what the controls declare.
- **Tests.** Each control that draws registers its named area, so
  `test_editor_ui.c` goes on finding what to click by name.

**The controls**, as drawn on kit sheets 1 to 4. Two pull requests:

1. Button (plain, bright, danger, on, disabled), icon button, toggle, choice,
   stepper (a click on its number lets you type one), check, slider, label,
   tip.
2. Text field, list and fold rows, tabs, pane (title, buttons at its right,
   the three-dots menu), menu, scroll area, form row, pop-up and question, and
   the empty-state line with its one button.

**Sizes, in editor pixels.** These are the rules the wireframes were drawn to.

| What                                  | Size                      |
| ------------------------------------- | ------------------------- |
| A character                           | 6 wide, in a 12 line      |
| Button, field, stepper                | 14 tall                   |
| Top bar · status bar · a pane's title | 20 · 18 · 18              |
| Between panes · inside a pane         | 4 · 6                     |
| Between controls · between groups     | 4 · 10                    |
| Tool rail button                      | 18 square                 |
| The panel                             | 112 tall, 3 rows at least |
| A tip                                 | wraps at 35 characters    |

One font, `sm`, at one size. Panes have no outline: a pane is the `panel`
colour on the `back` colour. Buttons are filled and have no outline. Fields
keep a thin edge. Each tab has one bright button.

## 4. The shell

- **Top bar.** Six tabs (GAME is new, on Ctrl+6), UNDO and REDO, SAVE and
  SAVE ALL, HELP and SETTINGS. _Changed on 2026-12-19, after a look at how the
  editor is laid out: the tabs lost their numbers, GAME is set apart with RUN
  (STOP while a game plays) beside it, undo and redo are pictures at the right
  with SAVE ALL, and SAVE moved to the code tab's row of open files._ HELP shows the tab's keys, as F1 does today.
  HISTORY waits for its own step. The GAME label carries the game's mark:
  playing, or failed.
- **Status bar.** Where you are, one short hint, the counts of errors and
  warnings, and the PANEL button. `hint.ts` already gives the hint.
- **The panel.** A drawer at the foot of the tab, the same on every tab. It
  opens with its button or Ctrl+J and never by itself. Its top edge drags.
  The tab shown makes room for it and lays itself out in what is left, so
  nothing of the tab is covered: a tab that is not yet on `uikit` asks the
  mouse about its areas before the panel does, and would take the presses
  meant for a panel lying over it.
    - CONSOLE is today's console (`console_panel.ts`) without a place column.
      A line that leads somewhere ends in its link.
    - PROBLEMS lists the `build` and `types` messages: level, file, line and
      column, and the text. A click opens the file at that place. F8 and
      Shift+F8 step through them. A row leaves when a new build or check
      clears it, which the messages already say (`clear`).
- **The right column goes.** `sideShell`, the game and console dividers and
  their saved positions (`sideW`, `gameH`) are removed. A saved position in an
  old `.dithr/editor.json` is ignored.

## 5. The GAME tab

- The game has the whole tab. `dev.gameView` gets the largest whole scale that
  fits (FIT), or the one chosen: 1× to 4×.
- The bar: PLAY or STOP, RESTART, the scale, frames a second, POP OUT.
- Three states in phase 1, each with its line and its one button, as on the
  states board:
    - **Stopped.** "The game is not playing", and PLAY.
    - **Playing.**
    - **Failed.** A build that fails shows "Not started", the first error and
      SHOW PROBLEMS. A game that throws shows the error as a link, and
      RESTART.
- F5 on any tab saves the assets and the code, waits for the code to be built,
  plays from the start and shows this tab. With the game
  in its own window you stay where you are.
- **Until pause exists**, the game keeps running when you leave its tab, as it
  runs beside the editor today, and Esc stops it, as today. PAUSE and STEP are
  not drawn until they work.

## 6. The tabs, the settings and the pop-ups

Each is one pull request, except where noted. Each rebuilds the tab's layout
and controls on `uikit` and keeps the tab's own logic: the editing code and
its `tests/js` suite are not rewritten. The wireframe board is the reference
for where things go.

- **Code.** FILES at the left (today's `browser.ts`), the open files as tabs,
  the code, and finding and replacing. Four pull requests are merged: the
  FILES pane and the tabs, making and renaming files, and a find bar at the
  tab's foot. Two things were settled after them, on 2026-12-18:
    - **Folders** start shut. The folders of the file being edited open, and
      the ones left open are remembered with the project's personal settings.
    - **Finding and replacing is the SEARCH tab**, beside FILES at the head
      of the left column, as the two SEARCH boards draw it. It is described
      under "Search" below, and replaces the find bar at the tab's foot.
- **Sprites.** Palette, tool rail, canvas, SHEET and SPRITE at the right,
  ANIMATION and PREVIEW along the foot. The bottom sheet strip
  (`sheet_strip.ts`) goes; SHEET replaces it. Probably two pull requests: the
  panes, then the rail and canvas.
- **Map.** MAPS and LAYERS at the left, the rail, the view with the minimap
  over it, SHEET and TILE at the right. Probably two pull requests.
- **SFX.** SOUNDS and KEYS at the left, the rail, one surface for the notes,
  pitch and volume, BRUSH and SOUND at the right.
- **Music.** SONG at the left, the lanes, SOUNDS and PATTERN at the right.
- **Settings.** The editor's page fills the window (`settings_screen.ts`),
  with the settings it has today. The cart's page is new and comes after
  phase 1.
- **Pop-ups and questions.** The colour picker, the prompts and the questions
  move onto `uikit`'s pop-up.

**Naming and deleting**, the same in every list that grows (files, maps,
layers): one + NEW button, and three dots with rename, duplicate and delete.
Delete always asks. Slots that are fixed (sprites, sounds, patterns, flags)
are cleared, never deleted.

### Search

New work, built as the last parts of the Code step (two pull requests: find,
then replace). The boards are
[code-search.png](editor-redesign/code-search.png) and
[code-replace.png](editor-redesign/code-replace.png). The API HELP column
and the message over the code on those boards came after phase 1.

- **The left column's head has two tabs, FILES and SEARCH**, with the three
  dots and an arrow that folds the column away. `+ NEW` moves under the
  tree, where the Code board draws it. The column is 150 wide on FILES and
  220 on SEARCH, as drawn.
- **The find field** has three switches: match case (`Aa`), whole word
  (`ab`) and regular expression (`.*`). An arrow at its left opens the
  replace field, which has a keep-case switch (`AB`) and ALL.
- **The results** are every match in the project's text files: the files the
  FILES tree shows, so no tool folder and no dot name. A line says how many
  matches in how many files. Each file is a row that folds, with its count;
  under it, each match has its line number and its line, wrapped, with the
  match marked. A press on a match shows that place in the code. The file
  shown is listed first.
- **The matches in the file shown are still marked in the code**, and Enter
  and Shift+Enter in the field, or F3 and Shift+F3, go to the next and the
  one before, as the find bar did.
- **With the replace field open**, each match shows what it becomes: the old
  text struck out, the new beside it. A button on a match's row replaces
  that one, and ALL replaces every match.
- **Replacing never writes a file.** A file with a match that is not open is
  opened as a tab, and the change is an edit there that is not saved: undo
  takes it back, and SAVE ALL writes it.
- **The search runs when its text or a switch changes**, after a short
  pause, and again when a file changes: not every frame. Files that are not
  text, or are very large, are left out, and a very long list of matches is
  cut with a line that says so.
- **Keys**, from the keys board: Ctrl+Shift+F shows SEARCH, Ctrl+Shift+H
  shows it with the replace field, Ctrl+Shift+E shows FILES, Ctrl+B folds
  the column away and brings it back.

### Files and folders

New work, built after the five editing tabs (step 13). The FILES pane today
makes, renames, copies and deletes a file, in the folder it is in, and
refuses all of that for the cart's own files. This step lets an author
arrange the project, and says what a change breaks.

- **Folders** are made (`+ NEW` offers a file or a folder), renamed and
  deleted. Deleting one asks, and says how many files go with it.
- **A file or folder is moved** to another folder: "Move to…" in the three
  dots, and by dragging its row onto a folder.
- **The cart's own files are no longer refused.** These are the files
  `cart.json` names (the palette, sheet, flags, maps, sounds, music, and
  the web shell) and the code's entry, `src/main.ts`.
    - Renaming or moving one changes its path in `cart.json` too, and the
      question says so before it is answered. The entry `src/main.ts` is
      the exception: the build looks for it by that name, so the question
      says the game will not build without it.
    - Deleting one is allowed. The question names what the file is to the
      cart and what stops working.
    - `cart.json` itself stays where it is: it is what makes the folder a
      project.
- **PROBLEMS lists every file the cart names that is not there**: an error
  with the name `cart.json` gives it, and a press goes to that line of
  `cart.json`. It is checked when the project is opened and when a file
  changes, so it also catches a file moved or deleted outside the editor.
  A missing `src/main.ts` is listed the same way.
- **The engine** gains the folder operations the editor needs, in its
  editor-only `dev` namespace, with the same rule as the file ones: nothing
  outside the project's folder.

## 7. Keys

The whole table is on the keys board. What changes from today:

- Each function key gains a second key, and both always work: F5 or Ctrl+R,
  Shift+F5 or Ctrl+., F1 or Ctrl+?, F8 and Shift+F8 or Alt+Down and Alt+Up.
- F2, or a double-click, renames everywhere. Music used N.
- `-` and `=` zoom on Sprites as on Map. The colour before and after moves to
  `,` and `.`.
- Space plays the animation, as it plays a sound and the music.
- Ctrl+6 goes to GAME.

Ctrl is Cmd on a Mac, which `modKey()` already allows. Tips name the Cmd form
there.

## 8. Testing

- **Control logic** is tested in `tests/js` (new suites for `uikit`), which
  `test_editor_js.c` runs.
- **The real editor** stays under `test_editor_ui.c`. Each pull request that
  moves a control keeps its named area, or renames it in the test in the same
  change. New behaviour gets a scripted test: the panel opening on a problem
  and going to its line, the GAME tab's three states, F5 from another tab,
  each changed key.
- **Frame hashes** are set again in the pull request that changes the picture,
  after the frame has been looked at.
- **The flagship's files** must still save back byte for byte. Nothing here
  touches a file format, and that test says so.
- **The host change** has unit tests for the scale rule at 1080p, 1440p, 4K
  and a small laptop screen, and for each fraction.
- **Every pull request**: `npm run lint` and `npm run typecheck` in
  `packages/editor`, `npx prettier --check .`, the debug build with no
  warnings, and `ctest`. The host change also gets the `asan` preset and a
  review of its diff.
- **Looked at before hand-over.** Each pull request that changes a screen
  comes with a picture of it from the headless editor.

## 9. Order of work

All of these are merged. Each pull request left `main` working, with the
editor usable.

1. This document, and a pointer to it in the roadmap.
2. The host: 960×500, the fractional scale, `dev.uiScale`, and the roadmap's and
   `docs/architecture.md`'s lines on size and scale.
3. `uikit`, first set of controls, with the roles tied to today's colours.
4. `uikit`, second set.
5. The shell, part one: the GAME tab takes the game, the right column goes,
   the console moves into the panel, the new top bar and status bar.
6. The shell, part two: PROBLEMS, the counts, F8, the panel's drag.
7. The GAME tab's bar and its three states.
8. Code. Its last parts are the SEARCH tab: find, then replace (section 6,
   "Search").
9. Sprites (two pull requests if it is large).
10. Map (two pull requests if it is large).
11. SFX.
12. Music.
13. Files and folders: moving, folders, the cart's own files, and the
    problems for files that are missing (section 6, "Files and folders").
14. The editor's settings page.
15. Pop-ups and questions.
16. Keys, and the F1 list made from what the controls declare.
17. Clean-up: the old drawing code that nothing calls, the user-facing docs,
    and the `CHANGELOG.md` summary. Each earlier pull request adds its own
    entry under `## Unreleased`.

Steps 3 to 7 change little that a user sees until step 5. From step 5 to step
12 the editor is mixed: new shell, some tabs old. Each old tab still works in
the wider space it is given.

## Risks

- **Soft text below 2×.** To be looked at on a plain 1080p monitor after
  step 2. The fallback is in section 2.
- **Neutral greys, not blue-greys.** Phase 1 will look a little plainer than
  the wireframes until themes.
- **The large tab files.** Sprites and Map are 2,500 lines each, with drawing,
  input and logic mixed. The rule is to move layout and controls and leave the
  logic; where they cannot be parted cleanly the pull request is split.
- **The mixed weeks.** Between steps 5 and 12 the editor has two looks.
- **The game runs unseen** on other tabs until pause exists. This is the first
  thing after phase 1 for that reason. (It pauses there now.)

## Decisions

Jake settled these on 2026-12-17:

1. **Phase 1 uses today's 16 interface colours**, with the neutral greys. The
   wireframes' blue-greys come with themes, and so does the engine change for
   the interface colours.
2. **Until pause exists, the game keeps running when you leave the GAME tab**,
   as it runs beside the editor today. Pause is the first thing after phase 1.
3. **Ten of the wireframes are kept in the repository**, under
   `docs/editor-redesign/`. The two SEARCH boards were added on 2026-12-18.

Jake settled these on 2026-12-18, after the Code step's first pull requests:

4. **The FILES pane's folders start shut**, the folders of the file being
   edited open, and the open ones are remembered.
5. **Finding and replacing is a SEARCH tab beside FILES**, not a bar at the
   tab's foot.
6. **Authors can delete and move any file, and folders**, and the editor
   says what that breaks. It is new work, done after the editing tabs.

Settled with those three, when the owner approved that change:

- Finding in one file moves into SEARCH too. There is one search, of every
  file, with the file shown listed first; Ctrl+F and Ctrl+Shift+F both show
  it. The find bar at the tab's foot goes.
- Replacing never writes a file: a file that is not open is opened with the
  change as an edit.
- The left column is 150 wide on FILES and 220 on SEARCH, and `+ NEW` moves
  under the tree.
- Renaming or moving a file that `cart.json` names changes `cart.json` too.
- The SEARCH tab is built next, before Sprites; files and folders are
  step 13.

Agreed later on 2026-12-18:

7. **dithr draws its own fonts**, in every size from `xs` to `xl`, with a family
   and a style in the API, and with room left for variable width. Editing
   fonts waits for a FONT tab of its own; it is not added to Sprites.

Settled earlier, while the wireframes were drawn: the 960×500 screen with
nothing folding below it, the fractional scale below 2× as a first try, and
phase 1 as section 1 lists it.
