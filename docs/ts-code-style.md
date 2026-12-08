# TypeScript Code Style

This document describes the coding conventions for dithr cart source files
(`src/**/*.ts`). The style is enforced by **ESLint** (`@eslint/js` and
`typescript-eslint` recommended), **Prettier** and the TypeScript compiler,
all of which `npm create @dithrkit` (or `npx dithrkit create`) sets up.

## Table of Contents

- [TypeScript Code Style](#typescript-code-style)
    - [Table of Contents](#table-of-contents)
    - [Quick Start](#quick-start)
    - [TypeScript](#typescript)
    - [Prettier](#prettier)
    - [EditorConfig](#editorconfig)
    - [ESLint](#eslint)
        - [Base configuration](#base-configuration)
        - [Engine globals](#engine-globals)
        - [Rules](#rules)
    - [General Rules](#general-rules)
    - [Variables](#variables)
    - [Functions](#functions)
    - [Types](#types)
    - [Strings](#strings)
    - [Naming](#naming)
    - [Common Patterns](#common-patterns)
    - [Running the Tools](#running-the-tools)

## Quick Start

Every cart scaffolded with `npm create @dithrkit` ships with a ready-to-use
type checking, linting and formatting setup. Install dev-dependencies then run:

```bash
npm install
npm run typecheck   # check types
npm run lint        # check for errors
npm run lint:fix    # auto-fix what ESLint can
npm run format      # format with Prettier
```

## TypeScript

The cart's `tsconfig.json` extends the SDK's shared config,
`@dithrkit/sdk/configs/tsconfig.base.json`, which turns on `strict` mode and
targets **ES2020**, matching the QuickJS-NG runtime. The SDK's type
definitions (`types/dithr.d.ts`) describe every engine namespace, so calls
such as `gfx.spr(...)` are checked and completed by your editor.

TypeScript only checks types: `dithrkit build` bundles `src/main.ts` to
`dist/main.js` with esbuild, which strips the types without checking them.
Run `npm run typecheck` to catch type errors.

## Prettier

Formatting is handled entirely by Prettier so that ESLint only reports logical
errors, never whitespace or style issues. The `.prettierrc` shipped with every
cart:

```json
{
    "printWidth": 100,
    "tabWidth": 4,
    "useTabs": false,
    "semi": true,
    "singleQuote": true,
    "trailingComma": "all",
    "bracketSpacing": true,
    "overrides": [{ "files": "*.json", "options": { "tabWidth": 2 } }]
}
```

| Option          | Value  | Rationale                                        |
| --------------- | ------ | ------------------------------------------------ |
| `printWidth`    | `100`  | Matches the C code-style column limit            |
| `tabWidth`      | `4`    | Matches the C code-style indent width            |
| `singleQuote`   | `true` | Shorter, consistent with engine identifier style |
| `trailingComma` | `all`  | Cleaner diffs when adding items to lists         |
| `semi`          | `true` | Explicit statement terminators                   |

## EditorConfig

Each cart includes an `.editorconfig` that mirrors the Prettier settings so
editors without Prettier integration still produce consistent files:

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 4

[*.json]
indent_size = 2

[*.md]
trim_trailing_whitespace = false
```

## ESLint

### Base configuration

Carts use an ESLint **flat config** (`eslint.config.js`) that spreads the SDK's
shared config:

```js
const dithrConfig = require("@dithrkit/sdk/configs/eslint");

module.exports = [...dithrConfig.ts];
```

It is built from three layers:

1. `@eslint/js` recommended rules
2. `typescript-eslint` recommended rules
3. `eslint-config-prettier` (disables formatting rules that conflict with
   Prettier)

It applies to `src/**/*.ts`, parsed as ES2020 modules.

### Engine globals

All 18 dithr API namespaces are declared as `"readonly"` globals:

```
cam  cart  col  evt  gfx  input  key  map  math  mouse
mus  pad  sfx  synth  sys  touch  tween  ui
```

### Rules

On top of the recommended sets, the shared config enables:

| Rule                                | Setting                                                       | Why                                                |
| ----------------------------------- | ------------------------------------------------------------- | -------------------------------------------------- |
| `no-var`                            | `error`                                                       | Use `let` or `const`                               |
| `prefer-const`                      | `error`                                                       | Use `const` when the binding is never reassigned   |
| `prefer-template`                   | `warn`                                                        | Use template literals instead of concatenation     |
| `camelcase`                         | `error`, `properties: "never"`                                | camelCase for variables, functions and parameters  |
| `eqeqeq`                            | `error`, `"always"`                                           | Always use `===` / `!==`                           |
| `@typescript-eslint/no-unused-vars` | `error`, `varsIgnorePattern: "^_"`, `argsIgnorePattern: "^_"` | A leading `_` marks something intentionally unused |

These are switched off for game code:

| Rule                   | Why                                                    |
| ---------------------- | ------------------------------------------------------ |
| `no-underscore-dangle` | Engine callbacks are `_init`, `_update`, `_draw`, etc. |
| `no-plusplus`          | `++`/`--` are idiomatic in loops and counters          |
| `no-bitwise`           | Bitwise ops are fundamental in graphics/palette code   |

## General Rules

- Use **4 spaces** per indent level — never tabs.
- Keep lines to **100 characters** or fewer.
- End every file with a newline.
- Use **LF** line endings.

## Variables

- Use `const` for bindings that are never reassigned:

```ts
const TILE_SIZE = 8;
const enemies: Enemy[] = [];
```

- Use `let` for bindings that change:

```ts
let score = 0;
let frame = 0;
```

- **Never** use `var`.
- Declare variables close to where they are first used.

## Functions

- Export the engine callbacks from the entry file, as **function
  declarations**:

```ts
export function _init(): void {
    resetLevel();
}

export function _update(dt: number): void {
    movePlayer(dt);
    updateEnemies(dt);
}

export function _draw(): void {
    drawBackground();
    drawPlayer();
}
```

- Use arrow functions for short callbacks and inline helpers:

```ts
const sorted = items.sort((a, b) => a.y - b.y);
```

- Split larger carts into modules under `src/` and `import` them; esbuild
  bundles them into one file.

## Types

- Annotate exported functions' parameters and return types. Let TypeScript
  infer the types of locals.
- Describe game objects with an `interface`:

```ts
interface Enemy {
    x: number;
    y: number;
    hp: number;
}
```

- Avoid `any`. Use `unknown` and narrow it, for example after `JSON.parse`.

## Strings

- Use **single quotes** for string literals:

```ts
const name = "dithr";
```

- Use **template literals** when embedding expressions:

```ts
gfx.print(`Score: ${score}`, 4, 4, 7);
```

## Naming

- `camelCase` for variables, functions, and parameters:

```ts
let playerSpeed = 2;
function updatePlayer(dt: number): void {
    // ...
}
```

- `PascalCase` for interfaces, types and classes.
- `UPPER_SNAKE_CASE` for module-level constants:

```ts
const MAX_ENEMIES = 16;
const TILE_SIZE = 8;
```

- Prefix intentionally unused variables or parameters with `_`:

```ts
export function _update(_dt: number): void {
    // time-independent logic
}
```

## Common Patterns

**Game loop callbacks** — the engine calls these if the entry file exports
them:

| Callback           | Purpose                                    |
| ------------------ | ------------------------------------------ |
| `_init()`          | Called once on cart load                   |
| `_fixedUpdate(dt)` | Called at a fixed tick rate                |
| `_update(dt)`      | Called every frame before `_draw`          |
| `_draw()`          | Called every frame for rendering           |
| `_save()`          | Return state to preserve across hot reload |
| `_restore(state)`  | Receive saved state after hot reload       |

**Delta time** — always use the `dt` parameter for time-dependent logic:

```ts
export function _update(dt: number): void {
    x += speed * dt;
}
```

**Bitwise palette tricks** — bitwise operators are enabled:

```ts
const r = (color >> 16) & 0xff;
const g = (color >> 8) & 0xff;
const b = color & 0xff;
```

## Running the Tools

Each cart's `package.json` includes convenience scripts:

| Script                 | Command              | Description                      |
| ---------------------- | -------------------- | -------------------------------- |
| `npm run typecheck`    | `tsc --noEmit`       | Report type errors               |
| `npm run lint`         | `eslint src/`        | Report all ESLint errors         |
| `npm run lint:fix`     | `eslint src/ --fix`  | Auto-fix what ESLint can handle  |
| `npm run format`       | `prettier --write .` | Format all files                 |
| `npm run format:check` | `prettier --check .` | Check formatting without writing |
