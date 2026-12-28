# Games in more than one language: design and order of work

Status: **built** in December 2026, all three steps of
[the order of work](#6-order-of-work). The guide for a game is
[Games in More Than One Language](localization.md).

A game can already keep its text in one TypeScript module per language, but it can
only print English: text is drawn a byte at a time, from fonts of ASCII letters. This
lets a cart's own fonts have any letter, and lets a game ask which languages the
player reads:

```js
gfx.font("talk");
gfx.print("La nuit tombe à Évreux", 8, 8, 7);

sys.locales(); // ["fr-CA", "en-US"]
```

Not part of it: accented letters in dithr's own fonts, and drawing letters past ASCII
in the FONT tab. Both build on this, and [come after it](#7-what-could-follow).

## 1. What happens today

- **`gfx.print("é")` draws nothing and moves on by two letters.** The two UTF-8 bytes
  of `é` each count as a character no font has. `か` takes the room of three.
  `textWidth` and `printWrapped` count the same way.
- **`uikit` measures it differently.** In a font with even widths it counts
  characters, so it gives `é` the room of one.
- **A cart font may hold an `é`, and the engine skips it.** The editor keeps it when it
  saves the font. [Fonts in a cart](fonts-design.md#2-the-font-file) left this room on
  purpose.
- **Typing already works.** `ui.textField` and the `text:input` event handle whole
  characters. Only the drawing is wrong.
- **A game cannot ask for the player's language.** QuickJS has no `Intl`, and `sys` has
  nothing for it.

## 2. Text is read by character

Everything that draws or measures text reads UTF-8 one character at a time: `print`,
`printWrapped`, `textWidth`, `textWrapHeight` and the text of `ui`. No call changes its
arguments.

| Character                                       | What is drawn                                 |
| ----------------------------------------------- | --------------------------------------------- |
| One the font has                                | The letter                                    |
| A small letter the font lacks, with its capital | The capital, as for `a` to `z` today          |
| A no-break space (U+00A0) the font lacks        | A space, where a line does not break          |
| Any other the font lacks                        | A box with an X in it, one for each character |
| A control character                             | Nothing, with the room of a space, as today   |
| A byte that is not valid UTF-8                  | The box, one for each byte                    |

- **dithr's own fonts get the box too.** They draw nothing for `é` now. A missing letter
  should be seen while the game is made, which is the rule cart fonts have for ASCII.
- **`é` does not fall back to `e`.** It would hide the missing letter, and the editor's
  code would show `é` as `e`.
- **Small letters find their capital** in Latin, Greek and Cyrillic, so a font with only
  capitals works for French and Russian.
- **An accent stored as a character of its own** (`e` followed by U+0301) draws as `e` and
  a box. `text.normalize("NFC")` joins the two, and QuickJS has it.

A font on the sprite sheet reads characters too, and `first` may be any code point:
`gfx.font(0, 64, 8, 8, 0x410, 64)` is a grid of the Russian letters `А` to `я`.
Characters outside the grid stay empty, one cell each.

### Lines of Japanese and Chinese

`printWrapped` already breaks a run without spaces where the line is full, so this text
wraps once characters are whole. It may put `。` or `、` at the start of a line, which
readers notice. That rule is left for later.

## 3. Letters in a cart's font

The file does not change shape. A letter past ASCII is one more line in `letters` or
`bold`:

```json
"é": { "width": 4, "rows": "20 40 00 60 90 f0 80 70 00" }
```

- **A key is one character**, U+00A0 or later. A key of two or more is skipped, as now.
- **A letter past ASCII with a mistake in it is skipped, with a message.** For an ASCII
  letter the whole font is refused. The difference is for old carts: 0.17 loads a font
  with a broken `é`, because it never looks at it, and that font must keep loading.
- **At most 4096 letters past ASCII in a font.** That holds the 2136 everyday kanji of
  Japanese, both kana and punctuation. The font loads without those over the limit, and a
  message says so. `sys.limit("maxFontLetters")` gives the number.

A font for Japanese would normally hold only the characters the game uses. As a guide to
size, a 12×12 letter is about 95 bytes of JSON, so 2200 of them are about 210 KB before
compression, against the 4 MiB a cart file may have.

### The cart format

This raises `cartFormat` from 3 to 4. By [the promise](cart-format.md#the-promise) the
number rises when an older version would skip part of a file, and 0.17 skips these
letters: a game in Japanese would open there with no text. The cost is that 0.17
refuses every project and export of the new version, with a message, even one that uses
only ASCII. If another change in the same release raises the format, they share the one
step.

## 4. The player's languages

`sys.locales()` returns the languages the system or browser is set to, the preferred one
first, as in `["fr-CA", "en-US"]`. It wraps `SDL_GetPreferredLocales`, which covers every
platform dithr ships for.

- **It is a list, not one language.** A player set to German, then French, should get
  French from a game that has only English and French.
- **The list is empty** when the system does not say.
- **It reads the setting each time**, so it is a call for when the game starts, not for
  every frame.
- **The form is `language` or `language-REGION`.** On macOS a script may come with it
  (`zh-Hans-CN`), while the web player gives `zh-CN` for the same setting. A game should
  compare the part before the first `-`, and look at the region only when it has two
  versions of one language.

The guide shows the few lines a game needs. They are not part of the API, as games differ
in what they do next:

```ts
import { en } from "./text/en";
import { fr } from "./text/fr"; // const fr: typeof en, so a missing line is a type error

const texts = { en, fr };
type Lang = keyof typeof texts;

function firstLanguage(): Lang {
    for (const tag of sys.locales()) {
        const lang = tag.split("-")[0];
        if (lang in texts) return lang as Lang;
    }
    return "en";
}
```

The player should be able to choose another language in the game, and the game should save
that choice. To try one without changing the system, set SDL's own variable when starting
the player: `SDL_PREFERRED_LOCALES=fr_CA dithr cart.json`.

## 5. In the engine

- **One UTF-8 reader**, free of SDL as `graphics.c` is, used by everything that draws or
  measures text.
- **ASCII keeps its tables and its path.** A byte below 128 finds its letter by index, as
  now. Only other characters are looked up, by binary search in a sorted list.
- **The benchmark decides.** The print cases in `tests/perf` are run before and after,
  with a new one for accented text. A change nearby has made `xs` slower before.
- **Letters past ASCII get memory of their own.** `dtr_cart_font_t` is a flat struct of
  about 25 KB that is copied with `memcpy` in several places. With a pointer in it, those
  copies need a copy and a free function. This is the riskiest part, so the `asan` preset
  is run and `reviewer` reads the diff.
- **That memory is at most 1 MB a font**: 4096 letters, 32 rows, regular and bold. A
  12-row Japanese font of 2200 letters, without bold, takes about 105 KB.
- **`printWrapped` prints one byte at a time** through a two-byte buffer. It has to pass
  whole characters.
- **The fuzz targets** for fonts and graphics get text and letters past ASCII, with broken
  UTF-8 among them.

The editor needs little: it already keeps the letters it does not know, and its code tab
would show a box for `é` in place of a gap. `uikit` keeps drawing `…` and `·` itself.

## 6. Order of work

Each step is a pull request.

1. **Text by character** (section 2): the reader, the box in dithr's own fonts, wrapping,
   and `first` past ASCII for a font on the sheet. The CHANGELOG names what changes on
   screen: text with such letters takes less room, and shows boxes.
2. **Letters past ASCII in a cart's font** (section 3): loading, memory, the limit, format
   4 with its fixed project in `tests/carts/format-4/`, and the fuzz targets.
3. **`sys.locales()` and a guide**, `docs/localization.md`: a module per language,
   choosing one, saving the choice, and leaving room for longer text with `textWidth` and
   `ui.layout`.

After step 2 a font written by hand, or converted from a BDF file by a script, is enough
for a game in French, Russian or Japanese.

## 7. What could follow

Each is a decision of its own.

- **Letters past ASCII in the FONT tab.** Built since: `+ ADD…` in LETTERS gives a font
  letters from any text or alphabet, to be drawn there. The tab counts those that the
  game's code uses and the font lacks.
- **Accented letters in `mavee` and `mavee mono`.** For Western Europe that is roughly 100
  letters in each of 17 files, drawn by hand. Capitals with accents may not fit `xs`,
  which is 6 rows high.
- **Line breaks for Japanese and Chinese**, so that no line starts with a full stop.

## 8. Left out

- **Right-to-left text, and letters that change shape or stack**: Arabic, Hebrew, Hindi,
  Thai. They need a layout engine, which is far more than the rest of this together.
- **A built-in table of translations**, or a file format for one. TypeScript modules do it,
  and the type check finds what is missing.
- **Dates, numbers and plurals by language.** That is `Intl`, which is large.
- **The editor in other languages.**

## 9. Decided

Both on 2026-12-27:

1. **The cart format rises to 4**, as the promise asks for it.
2. **dithr's own fonts draw the box for a letter they lack.** A released game that prints
   such letters shows gaps now, and will show boxes once exported again.
