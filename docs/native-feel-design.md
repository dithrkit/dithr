# The editor at home on your system: design and order of work

Status: **agreed** on 2026-12-28. All four parts are built.

The editor keeps its own pixel look. This makes it match the system in four places where
people notice: the pointer, the theme, the title bar, and where the window opens.

Nothing here needs a new library, changes the cart format or adds to the JS API that games
use. Exported games don't change.

## 1. What happened before

- **The pointer was always the arrow.** The engine could only show or hide it.
- **A game could hide the editor's pointer.** `mouse.hide()` hid the system's pointer for
  the whole program, so a game in the GAME tab also hid it over the top bar.
- **The theme was Dark until you chose another.** Light and High contrast were built in. The
  system's own setting was not read.
- **The title bar said `Coin Room - dithr editor`.** It was set once, as the editor opened. It
  didn't follow a new name given on the CART page, or say that code was unsaved.
- **The editor opened at its default size every time.** Only the game's own window was
  remembered, in the project's `.dithr/editor.json`.

## 2. The pointer

| Where                                                   | Pointer               |
| ------------------------------------------------------- | --------------------- |
| Code, and every field that takes text                   | Text beam             |
| The edge of a side pane, and while it is dragged        | Left and right arrows |
| The top edge of the panel, and while it is dragged      | Up and down arrows    |
| The map, while it is panned with Space or middle button | Four arrows           |
| The sprite canvas                                       | Hidden, as now        |
| Everything else, buttons included                       | Arrow                 |

- **Buttons keep the arrow.** That is what desktop programs do. The hand is for web links.
- **A drag keeps its pointer** when the mouse gets ahead of the edge.
- **Under a menu, a question or the help tour**, what is covered doesn't change the pointer.
- **Each program has a pointer of its own.** The host shows the one that belongs to the
  program under the mouse: the game's over its panel, the editor's everywhere else. This
  fixes the game that hides the editor's pointer.

How it is built:

- `dev.cursor(name)` takes `"arrow"`, `"text"`, `"resizeX"`, `"resizeY"` or `"move"`. Only
  the editor has `dev`, so games don't get it.
- The editor collects what is asked for during a frame and calls it once, at the end.
- `uikit` is shared with games and can't call `dev`. It only reports that the pointer is
  over a text field, and the editor acts on it.
- The host makes each system pointer when it is first needed. If the system has none, the
  arrow stays.

## 3. The theme

THEME gets a first line, **Match the system**: Light when the system is light, Dark when it
is dark. It changes at once when the system does.

- **It is saved as `"theme": "system"`** in your personal settings, for every project. An
  older editor doesn't know the name and shows Dark.
- **When the system doesn't say, it is Dark.** That happens on Linux desktops without a
  light or dark setting.
- **High contrast is still chosen by hand.** SDL reports only light and dark.
- **The button reads `MATCH THE SYSTEM`,** not the theme it picked, so that it is clear why
  the editor changed.

`dev.systemTheme()` returns `"light"`, `"dark"` or `null`. SDL keeps the value up to date,
so the editor can ask every frame, next to its check of the themes folder.

## 4. The title bar

The title becomes `* Coin Room - dithr editor` while something is unsaved.

- **What counts as unsaved:** code files with edits, an asset whose save failed, one
  with edits whose file did not load, as the editor does not save over that, and one
  waiting on a question about a change on disk. Assets save themselves half a second after
  an edit, so counting those would make the mark flicker.
- **The name follows `title` in `cart.json`** when it is saved. `Untitled` stays for a
  project with none.
- **It is a reminder, not a warning.** Unsaved code is already kept when the editor closes.

`dev.windowTitle(text)` sets it. The editor calls it only when the text changes.

Left out: the dot that Mac programs show in the close button. SDL has no call for it, so it
would need the engine's first macOS-only window code. The `*` works on every system.

## 5. Where the window opens

The editor reopens at the size and place it had, and maximized if it was.

- **It is kept for each project,** in `.dithr/editor.json`, as the game's window is. Two
  projects open side by side each go back to their own place.
- **A project opened for the first time** gets the default size, as now.
- **The title bar must be within reach.** If the display is gone, or the window would open
  with its title bar off screen, it opens at the default place. A window too large for the
  display is made to fit.
- **A place out of reach is still kept** until you move the window, so it goes back there
  once the display does.
- **Fullscreen is not remembered.** The window's last ordinary size is.
- **On Wayland only the size comes back,** and whether it was maximized. Wayland doesn't let
  a program place its own window. X11 does.

`dev.editorWindow()` reads the size and place, and sets them when given some, as
`dev.gameWindow()` does. Two things need care:

- **The window is shown before the editor reads its settings,** so it would open and then
  jump. It has to stay hidden until the editor has started, and still appear if the
  editor's code throws. This is the riskiest part: the display's scale is read from the
  window, and that has to be right while it is hidden.
- **Settings are written as soon as they change.** Dragging the window would write the file
  again and again, so its place is saved half a second after it stops moving.

## 6. Order of work

Each step is a pull request, with its tests, `docs/editor.md` and a `CHANGELOG.md` entry.

1. **The pointer.** The one you notice most, and it fixes the bug.
2. **Match the system.** Small. Needs new pictures of the settings page for the guide.
3. **The title bar.** Small.
4. **Where the window opens.** The largest, and the only one that changes how the editor
   starts.

They don't depend on each other, so any of them can be dropped or moved.

**How they are checked.** The C tests can check which pointer, title and window place the
host chose, but not what the system then shows. That needs a look on a real desktop. macOS
can be tried here. Windows, and Linux under both X11 and Wayland, need a machine: CI only
builds and runs the tests there.

## 7. What could follow

Each is a decision of its own.

- **Dropping files on the window** to import a PNG sheet or a font.
- **A menu bar on macOS,** built from one list of the editor's commands. That list would
  also let GO TO (Ctrl+P) find commands by name, on every system.
- **The Mac's dot for unsaved work.**

## 8. Decided

All on 2026-12-28:

1. **Dark stays the default.** It is how dithr looks in its guide and on its website, and
   matching the system would turn the editor light for anyone on a light desktop who never
   chose a theme.
2. **The window's place is kept for each project.** Two open projects would otherwise
   overwrite each other's place. A new project opens at the default size.
3. **`*` marks unsaved work on every system.** The Mac's dot is left for later.
