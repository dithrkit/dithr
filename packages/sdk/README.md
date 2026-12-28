# @dithrkit/sdk

SDK and CLI for [dithr](https://github.com/dithrkit/dithr), a pixel-art game engine for TypeScript.

## Installation

```bash
npm install @dithrkit/sdk
```

Or scaffold a new project (installs the SDK automatically):

```bash
npm create @dithrkit my-game
```

## CLI Commands

| Command           | Description                                               |
| ----------------- | --------------------------------------------------------- |
| `dithrkit create` | Scaffold a new project                                    |
| `dithrkit run`    | Build and run natively                                    |
| `dithrkit dev`    | Open the editor; play with hot reload                     |
| `dithrkit build`  | Bundle TypeScript source via esbuild                      |
| `dithrkit serve`  | Serve a web export in the browser                         |
| `dithrkit export` | Export as a cart file or picture, for web, or for desktop |
| `dithrkit unpack` | Make a project folder from a cart with its source         |

## TypeScript Support

Carts are written in TypeScript. The SDK ships type definitions for the dithr
API, and scaffolded projects extend the shared tsconfig and include the type
definitions, which declare the engine globals (`gfx`, `key`, `sys` and the
rest):

```json
{
    "extends": "@dithrkit/sdk/configs/tsconfig.base.json",
    "include": ["src/**/*.ts", "node_modules/@dithrkit/sdk/types/**/*.d.ts"]
}
```

Without the `types` entry, the engine globals are undeclared and the compiler
reports them as errors.

## ESLint Config

A shared ESLint config for TypeScript projects (it needs `typescript-eslint`):

```js
const dithrConfig = require("@dithrkit/sdk/configs/eslint");

module.exports = [...dithrConfig.ts];
```

## Documentation

- [Getting Started](https://github.com/dithrkit/dithr/blob/main/docs/getting-started.md)
- [API Reference](https://github.com/dithrkit/dithr/blob/main/docs/api-reference.md)
- [Menus and Controls](https://github.com/dithrkit/dithr/blob/main/docs/uikit.md)
- [Games in More Than One Language](https://github.com/dithrkit/dithr/blob/main/docs/localization.md)
- [Cart Format](https://github.com/dithrkit/dithr/blob/main/docs/cart-format.md)
- [Architecture](https://github.com/dithrkit/dithr/blob/main/docs/architecture.md)
- [Building](https://github.com/dithrkit/dithr/blob/main/docs/building.md)

## License

MIT
