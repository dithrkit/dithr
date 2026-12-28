# Games in More Than One Language

A game keeps its text in one TypeScript module for each language, picks the
player's language when it starts, and lets the player choose another. This page
has a small game that does it, to copy, and what to know about letters and room.

- [A game in English and French](#a-game-in-english-and-french)
- [The player's languages](#the-players-languages)
- [The names of keys](#the-names-of-keys)
- [Letters](#letters)
- [Room for longer text](#room-for-longer-text)
- [Try another language](#try-another-language)
- [What dithr does not do](#what-dithr-does-not-do)

## A game in English and French

For a whole game that does it, see [Lamplighter](../examples/lamplighter), which is in
English, French, German, Spanish and Portuguese: its texts are in `src/text`, and its fonts
are dithr's own with accents added. [Ritekeeper](../examples/ritekeeper) does it with letters of its own and
far more text, on cards and buttons of a fixed size. [Gravebell](../examples/gravebell) does it with signs,
notes and villagers on its maps. [Cinderdeep](../examples/cinderdeep) does it with sentences made as it is played,
such as "The goblin misses your ogre." Each is a function that is told which creature or thing it is
about, and each language adds its own articles, genders and cases. [Knavefall](../examples/knavefall) is the
shortest of them to read: a card game with all its texts in one file for each language.

The small game here has four files. The first has every text of the game in English. A text with a
number in it is a function, so that each language can put its words in its own order
and has its own plural:

```ts
// src/text/en.ts
export const en = {
    title: "The Lost Bell",
    play: "Press Space to play",
    language: "L: English",
    coins: (n: number) => (n === 1 ? "1 coin" : `${n} coins`),
};
```

The French one has the type of the English one. If you add a text to `en` and forget
it here, or misspell its name, the type check says so:

```ts
// src/text/fr.ts
import { en } from "./en";

export const fr: typeof en = {
    title: "La cloche perdue",
    play: "Espace pour commencer à jouer",
    language: "L : français",
    coins: (n: number) => (n < 2 ? `${n} pièce` : `${n} pièces`),
};
```

The third picks one of them. `text` is always the language in use:

```ts
// src/lang.ts
import { en } from "./text/en";
import { fr } from "./text/fr";

const TEXTS = { en, fr };
type Lang = keyof typeof TEXTS;
const LANGS = Object.keys(TEXTS) as Lang[];

let current: Lang = "en";
export let text = en;

function use(lang: Lang): void {
    current = lang;
    text = TEXTS[lang];
}

/** The language the player chose before, or the first of the system's that the game has. */
export function startLang(): void {
    const wanted = [cart.load("lang") ?? "", ...sys.locales()];
    for (const tag of wanted) {
        const lang = LANGS.find((name) => name === tag.split("-")[0]);
        if (lang) return use(lang);
    }
    use("en");
}

/** Go to the next language, and keep it for the next time the game is played. */
export function nextLang(): void {
    use(LANGS[(LANGS.indexOf(current) + 1) % LANGS.length]);
    cart.save("lang", current);
}
```

The game takes its words from `text`:

```ts
// src/main.ts
import { nextLang, startLang, text } from "./lang";

let coins = 0;

export function _init(): void {
    startLang();
}

export function _update(): void {
    if (key.btnp(key.L)) nextLang();
    if (key.btnp(key.SPACE)) coins += 1;
}

export function _draw(): void {
    gfx.cls(0);
    centred(text.title, 40);
    centred(text.play, 70);
    centred(text.coins(coins), 90);
    centred(text.language, 160);
}

function centred(line: string, y: number): void {
    gfx.print(line, math.flr((sys.width() - gfx.textWidth(line)) / 2), y, 7);
}
```

- **Read `text` where you draw.** A `const TITLE = text.title` at the top of a file
  keeps the words of the language the game started with.
- **Save the language only when the player chooses it.** Until then the game follows
  the system.
- **Give a sign on a map the name of its text, not the words**, such as `millStone` in the
  object's properties. The game looks the name up in `text`, and the map is the same in
  every language.
- **Write each language's name in that language**, so that a player who chose the wrong
  one can find the way back.

This game prints `à`, `ç` and `è` as boxes until it has a font with those letters: see
[Letters](#letters).

## The player's languages

`sys.locales()` gives the languages the system or the browser is set to, the preferred
one first, as in `["fr-CA", "en-US"]`.

- **Go through the whole list.** A player set to German and then French should get
  French from a game that has no German.
- **Compare the part before the first `-`.** What follows depends on the platform: the
  same setting can be `zh-Hans-CN` on a Mac and `zh-CN` in a browser. Look at the region
  only if the game has two versions of one language, such as `pt-BR` and `pt-PT`.
- **The list can be empty**, so have a language to fall back on.
- **Call it when the game starts**, not in every frame: it asks the system each time.

## The names of keys

**A key is a place on the keyboard, not the letter on it.** `key.Z` is the key at the left of
the bottom row, which has a W on a French keyboard and a Y on a German one. "Press Z" is
wrong there. Name a key that every keyboard has, such as Space, Enter or an arrow, and give
the action that key too. WASD is ZQSD on a French keyboard.

## Letters

**dithr's own fonts have ASCII letters only.** Any other character, `é` too, is a box
with an X in it. Print other letters with a font of the cart's own:

1. In the editor's FONT tab, make a font. It can start as a copy of one of dithr's own.
2. Press `+ ADD…` in LETTERS. The button beside Your game lists the letters in your code's
   texts that the font does not have, and ADD puts them in the font. They are in gray then,
   for you to [draw](editor.md#fonts).
3. Use the font in the game with `gfx.font("talk")`, by the `name` that FONT shows.

A script can write letters too. In the font's file each is one line: the key is the letter,
and `rows` is one hex number for each row of pixels, as many as the font's `height`.
[Fonts](cart-format.md#fonts) has the whole format.

```json
"é": { "width": 4, "rows": "20 40 00 60 90 f0 80 70 00 00" }
```

- **A font can have 4096 letters past ASCII**, which is enough for Japanese. `rows` are
  written as in a BDF file, so a script can take letters from a BDF font. Read the
  font's licence first.
- **Capitals are enough to begin with.** A small letter that the font does not have uses
  its capital, in Latin, Greek and Cyrillic.
- **A letter counts as one character** in `gfx.textWidth` and `gfx.printWrapped`, however
  many bytes it has.
- **Write `é` as one character.** Some programs write an `e` and then an accent, which is
  two characters and shows a box. `"…".normalize("NFC")` puts them together.

## Room for longer text

A text is often a third longer in German or French than in English, and a single word
can be twice as long.

- **Measure, do not count.** `gfx.textWidth(line)` gives the width in the font in use.
  Make a button as wide as its text, or centre the text as the game above does.
- **Wrap what is longer than a line.** `gfx.printWrapped` breaks lines at spaces, and
  `gfx.textWrapHeight` gives the height first. A word wider than the line is cut where
  the line is full, without a hyphen.
- **Japanese and Chinese have no spaces**, so each line is filled and a full stop can end
  up at the start of the next. Put a `\n` where you want a line to end instead.
- **Do not build a sentence from pieces.** `"You found " + n + " coins"` cannot be put in
  another order. Make the whole sentence a function, as `coins` is.
- **Keep words out of the art.** A title drawn on the sprite sheet needs a drawing for
  each language.

## Try another language

Set `SDL_PREFERRED_LOCALES` when you start the game, with the languages in the order you
want and an underscore before the region:

```bash
SDL_PREFERRED_LOCALES=fr_CA,en_US npx dithrkit dev
```

In Windows PowerShell:

```powershell
$env:SDL_PREFERRED_LOCALES = "fr_CA,en_US"; npx dithrkit dev
```

That holds until you close the window, or run `Remove-Item Env:SDL_PREFERRED_LOCALES`.

On the web, change the order of the languages in the browser's settings. If you have
chosen a language in the game, it stays with that one: it reads the choice it saved.

## What dithr does not do

- **Text from right to left, and letters that join or stack**: Arabic, Hebrew, Hindi and
  Thai do not print as they should.
- **Dates and numbers in the form of a language.** There is no `Intl`: write a function
  for it in each language's module.
