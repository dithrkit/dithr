# Menus and Controls (`uikit`)

`uikit` is a set of ready-made controls for a game's menus: buttons, choices,
sliders, text fields, lists and pop-ups. They work with the keys, a gamepad, the
mouse and a finger, and take your game's colours and font. The editor is made of
the same controls.

It comes with the SDK, so there is nothing to install:

```ts
import * as uikit from "@dithrkit/sdk/uikit";
```

**`ui` or `uikit`?** [`ui`](api-reference.md#ui--ui-layout-helpers) is part of the
engine: low-level functions that place rectangles and say what the mouse did to
one, and draw almost nothing. `uikit` is TypeScript built on them: finished
controls that draw themselves. Use `uikit` for a menu, and `ui` to place its
controls or to make one of your own.

Only the controls you use are bundled with your code. The menu below adds 16 KB
of code, which is 7 KB in a cart file.

- [A pause menu to copy](#a-pause-menu-to-copy)
- [How a frame works](#how-a-frame-works)
- [The controls](#the-controls)
- [Keys, gamepad, mouse and touch](#keys-gamepad-mouse-and-touch)
- [Pop-ups and questions](#pop-ups-and-questions)
- [Colours, font and sizes](#colours-font-and-sizes)
- [Typing](#typing)
- [Lists](#lists)

## A pause menu to copy

This is a whole `src/main.ts` for a new project. P, or Start on a gamepad, opens
the menu.

![The pause menu, with RESUME in focus](uikit/pause.png)

```ts
import * as uikit from "@dithrkit/sdk/uikit";

const SPEEDS = [30, 60, 120];

let x = 156;
let speed = 1;
let volume = 6;
let paused = false;
let restarting = false;

export function _init(): void {
    // Numbers of the starter palette
    uikit.setTheme({
        back: 0,
        panel: 0,
        raised: 1,
        text: 7,
        textDim: 6,
        focus: 10,
        error: 8,
    });
}

export function _update(dt: number): void {
    if (key.btnp(key.P) || pad.btnp(pad.START)) {
        paused = !paused;
        restarting = false;
    }
    if (paused) return;

    x = (x + SPEEDS[speed] * dt) % sys.width();
}

export function _draw(): void {
    gfx.cls(1);
    gfx.rectfill(math.flr(x), 86, math.flr(x) + 7, 93, 11);
    gfx.print("P: pause", 4, 4, 6);
    if (paused) drawPause();
}

function drawPause(): void {
    uikit.begin({ nav: true });

    const box = uikit.popup("pause", "PAUSED", 160, 114, (body) => {
        const [resume, speeds, loud, restart] = ui.vstack(body, 4, 6);

        if (uikit.button("resume", resume, "RESUME").pressed) paused = false;

        const speedRect = uikit.formRow(speeds, "SPEED", 50);
        speed = uikit.choice("speed", speedRect, ["LOW", "MID", "TOP"], speed).value;

        const loudRect = uikit.formRow(loud, "VOLUME", 50);
        const level = uikit.slider("volume", loudRect, volume, { min: 0, max: 6, look: "pips" });
        if (level.changed) {
            volume = level.value;
            sys.setVolume(volume / 6);
        }

        if (uikit.button("restart", restart, "RESTART").pressed) restarting = true;
    });
    // The cross, or Back: Esc, Backspace, X, or B on a gamepad
    if (box.closed) paused = false;

    if (restarting) {
        const answer = uikit.ask("sure", "Start again from the left?", [
            "NO",
            { label: "RESTART", kind: "danger" },
        ]);
        if (answer !== null) restarting = false;
        if (answer === 1) {
            x = 0;
            paused = false;
        }
    }

    uikit.end();
}
```

RESTART asks first:

![The question, with NO in focus](uikit/ask.png)

For larger menus, read the examples: `examples/gravebell/src/menus.ts` has a title,
options, a page of the controls and a pause box, and `examples/cinderdeep/src/pack.ts`
a list of items with buttons.

## How a frame works

Call `uikit.begin()`, then one function for each control, then `uikit.end()`, in
every frame the menu is open. A control draws itself and gives back what happened:

```ts
if (uikit.button("play", { x: 120, y: 80, w: 80, h: 14 }, "PLAY").pressed) start();
```

- **Call them in `_draw`.** They draw as they are called, so what is called later
  lies on top.
- **The first argument is an id**, any text that no other control on screen has. It
  is how the kit knows the control from one frame to the next.
- **The second is its rectangle**, `{ x, y, w, h }` in screen pixels: call
  `gfx.camera(0, 0)` first if your game moves the camera. `ui.vstack`, `ui.hstack`
  and `ui.anchor` make rectangles for you.
- **Your game keeps the values.** Give a control its value, and keep the one it
  gives back.
- **A menu is open for as long as you call it.** To close it, stop calling it. The
  press that opened a menu does nothing in it.
- **Stop your game yourself** while a menu is open: `_update` still runs.

## The controls

![A button of each kind, a toggle, a choice, a tick box, a stepper, both sliders, tabs, a field and a list](uikit/controls.png)

| Function                                    | What it is                                         | Gives back                                            |
| ------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------- |
| `button(id, rect, label, opts?)`            | A button. `kind` is `'accent'` or `'danger'`       | `pressed`                                             |
| `toggle(id, rect, label, on, opts?)`        | A button that stays down                           | `value`, `changed`                                    |
| `choice(id, rect, options, index, opts?)`   | One of a few, side by side                         | `value`: its place in `options`; `changed`            |
| `check(id, rect, label, on, opts?)`         | A tick box                                         | `value`, `changed`                                    |
| `slider(id, rect, value, { min, max })`     | A slider, or squares with `look: 'pips'`           | `value`, `changed`                                    |
| `stepper(id, rect, value, { min, max })`    | A number with − and +                              | `value`, `changed`                                    |
| `tabs(id, rect, labels, index, opts?)`      | A row of tabs                                      | `value`: the place of the chosen one; `changed`       |
| `textField(id, rect, text, opts?)`          | A line of text to type into: see [Typing](#typing) | `text`, `entered`, `cancelled`                        |
| `list(id, rect, count, chosen, drawRow)`    | Rows to choose from: see [Lists](#lists)           | `chosen`, `opened`                                    |
| `menuButton(id, rect, label, items, opts?)` | A button that opens a menu under it                | `picked`: the place of the line picked, or `null`     |
| `label(rect, text, opts?)`                  | A line of text, cut with `…` where it doesn't fit  | Nothing                                               |
| `formRow(rect, text, labelW)`               | A dim label at the left of a row                   | The rectangle that is left, for the control           |
| `scrollArea(id, rect, height, draw)`        | Room for more than fits                            | `pos`: how far it is scrolled                         |
| `popup(id, title, w, h, draw, opts?)`       | A box in the middle of the screen                  | `closed`                                              |
| `ask(id, text, answers, opts?)`             | A question                                         | The place of the answer pressed, or `null` until then |

Every control takes these options too:

- `disabled: true` draws it dim and lets nothing press it.
- `tip` is a line about it, shown once the pointer or the focus has rested on it.

A stepper goes by ones, or by `step`. With a `step` such as 0.5 you can type a point, and `grain`
says what a typed number is rounded to where that is finer: `{ min: 0, max: 8, step: 0.5, grain: 0.1 }`.

`buttonW`, `choiceW`, `stepperW` and `tabsW` give the width a control needs for its
text. Your code editor shows what each function and each option is for.

## Keys, gamepad, mouse and touch

The mouse and a finger always work. With `uikit.begin({ nav: true })` the keys and a
gamepad do too: one control has the focus, and a direction moves it to the nearest
control that way.

| What    | Keys              | Gamepad           |
| ------- | ----------------- | ----------------- |
| Move    | Arrows            | D-pad, left stick |
| Confirm | Enter, Space, Z   | A                 |
| Back    | Esc, Backspace, X | B                 |

Left and Right change a slider, a choice, a stepper or tabs that have the focus.
After a press of the mouse or a finger the focus is hidden, and the first key only
shows where it is.

- **Your game's own keys.** `uikit.navInput` names actions of `cart.json` to use
  instead: `uikit.navInput({ up: 'up', down: 'down', confirm: 'jump' })`. One you
  leave out keeps the kit's keys. A direction with an action of its own isn't read
  from the stick.
- **Where the focus starts.** On the first control you call. To start elsewhere,
  call `uikit.setFocus(id)` once as the menu opens, not in every frame.
- **Back.** It closes the pop-up on top. With none open, `uikit.back()` is `true` in
  that frame: ask between `begin` and `end`, and leave the screen or not.
- **Sounds.** The kit plays none. `uikit.focusMoved()`, asked right after
  `uikit.end()`, is `true` when the focus moved.
- **Touch.** Make the controls taller for a finger: see
  [sizes](#colours-font-and-sizes).

## Pop-ups and questions

`uikit.popup` gives your function the rectangle inside the box, and the controls in
it are called there, as in the pause menu above. While it is open the controls
under it get nothing.

- Call pop-ups after everything else on the screen, and a question after the pop-up
  it lies over.
- The screen behind is dimmed. `{ shade: false }` leaves it alone, for a game that
  dims only a part itself.
- The first answer of a question is the safe one. It has the focus as the question
  opens, and Back gives it. When none is safe, `{ unsafe: true }` leaves the focus on
  none until a direction is pressed.

## Colours, font and sizes

**Colours.** Call `uikit.setTheme` once, in `_init`, with numbers of your palette.
Six must be given:

| Role      | What it colours                   |
| --------- | --------------------------------- |
| `back`    | Fields and lists, and the shadows |
| `panel`   | Pop-ups                           |
| `raised`  | Buttons                           |
| `text`    | Text, and what is chosen          |
| `textDim` | Labels, hints and edges           |
| `focus`   | The edge of what has the focus    |

The others take the nearest of the six, and any of them can be given too. The most
useful:

- `error`, for `'danger'` buttons and a field that isn't allowed. It is `focus` when
  left out.
- `ok`, for the `'accent'` button and the squares of a slider.
- `over` and `held`, for a button under the pointer and one held down.
- `on` and `onText`, for what is chosen and the text on it.

**Font.** The kit draws in the font in use, so call `gfx.font` before `begin`. For a
font of your own, tell it where the capitals sit in a line, to centre the text:
`uikit.setCaps({ top: 1, h: 7 })`. `uikit.setCaps(null)` goes back to the engine's.

**Sizes.** `uikit.setSizes` changes the ones you give. They suit a screen of 320×180
as they are.

```ts
// Taller for a finger, and for a larger font
uikit.setSizes({ ctrl: 20, line: 16 });
```

`ctrl` is how tall a control is meant to be, `line` a line of text, `gap` the space
between two controls, and `pad` the space beside a button's text. `uikit.size` has
them all, for placing your own.

## Typing

A text field needs the engine to take text, which also opens a phone's keyboard. Turn
it on while a field is typed into:

```ts
let name = "";
let typing = false;

function drawName(): void {
    uikit.begin({ nav: true });
    const field = uikit.textField("name", { x: 100, y: 80, w: 120, h: 14 }, name, {
        hint: "your name",
        max: 12,
    });
    name = field.text;
    uikit.end();

    if (uikit.typing() !== typing) {
        typing = uikit.typing();
        sys.textInput(typing);
    }
}
```

- `numeric: true` takes digits only, and `allow` the characters you give it.
- `entered` is `true` when Enter was pressed, and `cancelled` when Esc was, which puts
  back the text from before.
- While `uikit.typing()` is true, leave your game's own keys alone: M is a letter then.
- There is no on-screen keyboard for a gamepad. Don't make a player type to go on.

## Lists

A list draws only the rows that show. You draw each row in the rectangle it is given:

```ts
const ITEMS = ["Rope", "Lamp", "Key", "Bread", "Map"];
let chosen = 0;

function drawItems(): void {
    uikit.begin({ nav: true });
    const box = { x: 100, y: 40, w: 120, h: 56 };
    const res = uikit.list("items", box, ITEMS.length, chosen, (row, rect) => {
        uikit.label({ ...rect, x: rect.x + 4 }, ITEMS[row]);
    });
    chosen = res.chosen;
    if (res.opened) sys.log(`use ${ITEMS[chosen]}`);
    uikit.end();
}
```

- `opened` is `true` on Confirm, and on a double press of a row.
- `{ rowH: 18 }` makes the rows taller.
- The mouse wheel and the bar scroll it, but a finger dragged over the rows doesn't.
  `uikit.scrollPos(id)` and `uikit.scrollTo(id, pos)` let your game do that:
  `examples/cinderdeep/src/pack.ts` does.
