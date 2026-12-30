# Examples and templates

What an agent needs before it changes a cart in `examples/`, its art or sound, or
an SDK template. The rules for every task are in [AGENTS.md](../../AGENTS.md).

## Example carts and TypeScript

- Each example has its own `package.json`, ESLint + Prettier + `tsconfig.json`.
  After editing an example, in that directory run:
  `npm ci --ignore-scripts && npm run lint && npm run typecheck`.
- Follow `docs/ts-code-style.md`. Engine globals are typed by
  `packages/sdk/types/dithr.d.ts`.
- New examples must also be listed in `examples/CMakeLists.txt` (install list),
  the Pages export loop in `.github/workflows/pages.yml`, and the README table. They need
  a 16:9 cover for the list on that site, named as `label` in `cart.json`.
  `puppy_capers` is left out of the Pages loop on purpose: it is not on the web.
- `examples/lamplighter` is the flagship. Its `sprites.hex`, `flags.hex`,
  `map.json`, `sfx.json` and `music.json` are the editor's own files, and
  `test_editor_ui` checks that the editor saves them back unchanged: change
  them through the editor (or in its exact format), never by reformatting.
- SDK templates in `packages/sdk/templates/` mirror the public API — keep them
  compiling when the API changes. After a change to `templates/shell.html`, run
  `node packages/sdk/scripts/build-shell-text.js`: the editor holds a copy of the
  page (`packages/editor/src/shell_text.ts`), and an SDK test checks it.

## Licenses of the examples

Code is MIT everywhere. The art, maps and sound listed in `examples/LICENSE.md` are
CC BY-NC 4.0; all others, and everything in
`packages/sdk/templates/`, are MIT.

- When a listed game gets a new art, map or sound file, or its cover, add the file to its row
  and to its `assets/LICENSE.txt`.
- When a game that is not listed gets redrawn art, add its row (only the files that are new, and
  the version they ship in) and an `assets/LICENSE.txt` like Ritekeeper's, in the same PR. An
  export leaves out a license file beside `cart.json`, but ships what is in `assets/`.
- `hello_world`, `touch_demo`, `synth_demo` and `spritemark` stay MIT.
- Never copy a listed file into a template, a test fixture or another example.
