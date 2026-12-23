# Controls for games: design and order of work

Status: **done**, December 2026. This is the plan it was built from; the guide for
games is [Menus and Controls](uikit.md).

The aim: a game gets the editor's buttons, lists, sliders and pop-ups by importing
them, and a player can use them with a gamepad, the keyboard, the mouse or a
finger.

```ts
import * as uikit from "@dithrkit/sdk/uikit";
```

Today every example builds its own menus, and none of them can be used with a
gamepad except by the keys the game reads itself.

## 1. What there is now

- **The engine's `ui` namespace** lays out rectangles (`ui.rect`, `ui.hsplit`,
  `ui.layout`, …), tells a game whether the mouse pressed one (`ui.press`), and
  edits a line of text (`ui.textField`). It draws only `ui.panel`, and it has no
  focus: nothing moves from control to control with keys or a pad.
- **The editor's kit** (`packages/editor/src/uikit/`, about 3000 lines in 15
  files) is written on `ui` and draws everything: buttons, toggles, choices,
  tick boxes, steppers, sliders, fields, lists, tabs, menus, panes, pop-ups and
  questions, scroll areas and tips. It imports nothing from the rest of the
  editor and calls only what a game has too (`gfx`, `sys`, `key`, `mouse`,
  `ui`): its header says it is kept so "that the kit can be given to games
  later". It already type-checks under the `strict` settings a new game's
  `tsconfig.json` uses.
- **Its focus is the keyboard's.** A field, a slider or a stepper takes the keys
  when it is pressed, and a question moves between its answers with the arrows
  and Tab. Nothing moves focus from one button to the next.
- **Its colours** are roles (`back`, `panel`, `raised`, `text`, `focus`, …) that
  name the editor's own palette slots, from 17 up. A game's palette has
  nothing at those slots.
- **The examples hand-make their menus:**
    - Gravebell: the CONTINUE / NEW GAME lines on the title, and a PAUSED box with
      nothing to choose.
    - Cinderdeep: a title with a seed field, START and MUSIC, and the pack (300
      lines of its own list).
    - Lamplighter: "Press Z" and PAUSED.

    Code that two carts share is copied between them (`touchstick.ts`).

## 2. How a game gets the kit

- **The kit moves into the SDK**, to `packages/sdk/uikit/`, as TypeScript, and
  the SDK exports it as `@dithrkit/sdk/uikit`. `dithrkit build` bundles it into
  the game with esbuild, as it bundles the game's own files.
- **The editor imports it from there.** There is one copy. A test checks that
  nothing in the kit imports from outside its folder.
- **Nothing changes in the engine, the JS API or the cart format.** The kit is
  code in the game, like any other module. A project uses the kit of the SDK it
  has installed, so a new kit reaches a game only when its maker updates the
  SDK. A change that breaks a game is listed under "Migrating" in the
  CHANGELOG, as SDK changes are.
- **It costs what it uses.** esbuild leaves out what a game doesn't import. The
  title and the pause menu in the pictures below add 9 KB to Gravebell's
  minified code (53 KB to 62 KB).

## 3. Moving focus with a pad

A game turns it on: `uikit.begin({ nav: true })`. The editor doesn't, and keeps its
keys as they are.

1. **Each frame the kit notes every control that can take focus**: its id, its
   rect, and the layer it is on (the screen, a pop-up, a menu).
2. **A direction moves focus to the nearest control that way** on the top layer.
   Nearest is measured along the direction, with the distance to the side
   counted twice, so focus goes to the button below and not to one below and
   far to the right. Where there is none, focus stays. It doesn't wrap: a
   menu laid out in two directions would wrap to surprising places.
3. **Controls that use the sideways keys keep them.** A slider, a choice, a
   stepper and tabs change their value with left and right; up and down leave
   them. A list moves between its rows with up and down, and leaves at its
   first and last.
4. **Confirm presses the control that has focus**: it presses a button, turns a
   toggle over, picks a list's row. **Back** closes the top pop-up or menu. With
   none open, `uikit.back()` is true for that frame, and the game decides what it
   means (unpause, leave a screen).
5. **Held, a direction repeats**, after a pause, as the editor's steppers do. A
   stick pushed more than halfway counts as a direction.
6. **Where focus starts.** With nothing focused, the first control drawn on the
   top layer gets focus, or the one the game names with `uikit.setFocus(id)`. A
   pop-up takes focus to its first control while it is open and gives it back
   to the control that had it when it closes.
7. **The ring shows when it matters.** Focus is drawn while the keys or a pad
   were used last: the control lit as if the pointer were on it, with an edge in
   the `focus` colour, as in the pictures. A mouse press or a touch hides it and
   presses as now; the next key or button brings it back where it was.
8. **The default inputs**:

    | What    | Keys              | Gamepad           |
    | ------- | ----------------- | ----------------- |
    | Move    | Arrows            | D-pad, left stick |
    | Confirm | Enter, Space, Z   | A                 |
    | Back    | Esc, Backspace, X | B                 |

    A game that has its own `input` actions names them instead:
    `uikit.navInput({ confirm: 'swing', back: 'tool' })`. The menus then use the
    game's own keys, and follow them when the game changes them with `input.map`.

9. **A game hears about it.** `uikit.focusMoved()` is true on a frame when focus
   moved, so the game can play its own sound for it. The kit plays none.

A row of sound steps with the focus, and a pop-up that has taken it:

![A menu with the focus around a row of squares](uikit-design/focus.png)

![A pop-up with the focus on its button](uikit-design/focus-popup.png)

## 4. Fitting a game's screen

- **The game's font.** The kit draws in the font in use and measures with
  `gfx.textWidth`, so it already follows `gfx.font`. To centre text in a control
  it needs where the font's capitals sit, which is fixed now for the editor's
  font. The kit gets a table for the built-in fonts, and `uikit.setCaps({ top, h })`
  for a cart's own.
- **Sizes.** `uikit.size` (how tall a control is, its padding, the gaps) is
  already one table. `uikit.setSizes({ ... })` changes it for a game. The
  editor's sizes suit 320×180 as they are: the pictures use them unchanged.
- **Colours.** A game names its colours with `uikit.setTheme`. It must give six
  roles (`back`, `panel`, `raised`, `text`, `textDim`, `focus`), and each role
  it leaves out takes the nearest of those (`over` and `held` from `raised`,
  `edge` from `textDim`, and so on). The engine has no way to read a palette's
  colour back, so the kit can't choose them itself.
- **The shade under a pop-up** dims the whole screen, the game's status line
  too (see the pause picture). A pop-up can be given `shade: false`, and the
  game dims what it likes.

Six colours and the `mavee` font at `sm`, then `mavee mono` at `lg` with larger
sizes and no shade:

![A menu in six colours, in the mavee font](uikit-design/fit-menu.png)

![A pop-up in a larger font, without a shade](uikit-design/fit-large.png)

## 5. Touch

A finger reaches the kit as the mouse: SDL turns a touch into mouse events, and
the kit asks `ui.press`, which reads the mouse. PR 2 checks this on the native
player and on the web player in a phone-sized page. If a tap doesn't reach the
mouse in one of them, the kit reads `touch` itself; the engine stays as it is.

## 6. In the examples

- **Gravebell**: the title's lines become a row of buttons, and the pause box
  gets RESUME, MUSIC, VOLUME, CONTROLS and QUIT TO TITLE.
- **Cinderdeep**: the title (seed field, START, MUSIC) and the pack, which
  becomes the kit's list.
- **Lamplighter** stays as it is: "Press Z" and PAUSED are all it needs.

![Gravebell's pause menu drawn by the kit](uikit-design/pause.png)

_Gravebell paused, at 320×180 and the kit's sizes as they are. RESUME has focus.
MUSIC is a choice and VOLUME a slider of pips; left and right change them._

![Gravebell's page of its controls](uikit-design/controls.png)

_What CONTROLS shows. On a touch screen it says where the fingers go instead._

![Gravebell's title drawn by the kit](uikit-design/title.png)

_The title, with its lines as a row of buttons: left and right move between them._

![Cinderdeep's title](uikit-design/cinderdeep-title.png)

![Cinderdeep's pack](uikit-design/cinderdeep-pack.png)

_Cinderdeep's title, and its pack: a list with the game's own rows, and buttons._

## 7. Not in this plan

- **Typing with a pad.** A field still needs a keyboard: there is no on-screen
  keyboard. Cinderdeep's seed field stays a keyboard's.
- **Laying controls out.** The game places each control, as the editor does,
  with its own numbers or with `ui.layout`.
- **Sounds and motion** when focus moves or a button is pressed. The game adds
  them (`uikit.focusMoved()`).
- **A theme from the palette.** The engine can't read a colour back (section 4).
- **The engine's `ui` namespace** doesn't change, and doesn't get focus of its
  own.

## 8. Order of work

One PR each, each opened after the one before is merged:

1. **The kit moves into the SDK** (section 2). The editor imports it from
   there, `@dithrkit/sdk/uikit` is exported, and an SDK test makes a project
   that imports it, type-checks it and builds it. The editor doesn't change.
   Done: the kit also type-checks under the stricter settings `tsc --init`
   suggests (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
   `verbatimModuleSyntax` in a `"type": "module"` project), and `dithrkit build`
   takes the kit of an SDK that `npm link` put outside the project.
2. **Focus with a pad** (sections 3 and 5), with tests in `tests/js/` that move
   focus through a frame of controls by key and by pad button, and the touch
   check. Done. Decided on the way:
    - A field is typed into once confirm has pressed it, not as soon as it has
      the focus. Enter, Esc or any button of a gamepad ends the typing, and the
      focus stays on the field.
    - After a mouse press or a touch, the first key or button only shows where
      the focus is. The second one moves or presses. The same goes for a control
      that was scrolled out of view: the first one brings it back.
    - What opened a menu or a pop-up, or is held as it opens or closes, does
      nothing in it until it is let go.
    - When the control that has the focus goes away, the first one gets it, as on
      a new screen.
    - An action bound to the mouse doesn't confirm: the click presses what it is on.
    - The functions that only the kit's own controls need for the focus aren't
      exported. They can be once a game wants to make a control of several parts.
    - Confirm on a choice picks the next option, round to the first.
    - A pop-up's cross never has the focus, since Back closes it.
    - A scroll area scrolls to the control that the focus goes to.
    - `uikit.focusMoved()`, asked right after `uikit.end()`, tells whether it moved.
    - A tap reaches the kit as the mouse in the web player, checked upright and
      sideways in a phone-sized Chromium. It wasn't tried on a real phone.
3. **Fitting a game's screen** (section 4): caps for each built-in font,
   `setSizes`, the roles a game must give, `shade: false`. Done. Decided on the way:
    - The kit tells the engine's fonts apart by how tall their lines are, so it
      follows `gfx.font` by itself. A game that uses `setCaps` for a font of its
      own calls `setCaps(null)` when it goes back to the engine's.
    - Text is measured letter by letter where a font needs it: the kit took every
      letter to be as wide, which `mavee` letters are not.
    - `setTheme` always starts from its six roles, so a role given once and left
      out the next time is taken from them again.
    - Where the theme has no colour of its own for `over`, a button under the
      pointer gets an edge, and a menu's line is drawn as one that is on.
    - `on` is taken from `text` and `onText` from `back`; `ok`, `error` and
      `warning` from `focus`. A game that has fields with names that aren't
      allowed, or buttons that delete, does well to give `error` too.
    - A menu's lines are as tall as a button. The kit's own pictures, as the cross
      of a pop-up, don't grow, so `setSizes` doesn't take the size of an icon.
    - A question takes `shade: false` too.
4. **The examples** (section 6), with lint and type checks, and pictures in the
   PR. Gravebell's waiting playtest fixes go in before it, since both change
   its `main.ts`. Done. Decided on the way:
    - Gravebell has VOLUME where the plan had SOUND: the engine has one volume,
      for the sounds and the music together.
    - An example in this repository finds `@dithrkit/sdk/uikit` through `paths` in
      its `tsconfig.json`, so it needs no copy of the SDK. A project made with
      `npm create @dithrkit` has the SDK installed and needs no such line.
    - With `nav`, a control whose tip would only repeat its label has none: the
      focus rests on every button, and the tip covered what was under it.
    - The kit's list doesn't scroll with a finger dragged over it. Cinderdeep does
      that itself, with `uikit.scrollTo`.
    - The mouse press or the tap that opens a menu presses nothing in it, as a key
      does not. A menu opened with a key shows the focus from the start.
    - On a touch screen both games make the controls taller. They change size only
      while nothing is pressed, so a press meets a button where it was drawn.
5. **The docs**: `docs/uikit.md`, with a pause menu to copy, a line in the
   README and in `docs/getting-started.md`, and the roadmap. The `create`
   template stays as it is: a menu in it would be code every new game deletes.
   Done. An SDK test type-checks the code in the guide, and builds its pause menu.
