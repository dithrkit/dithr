# @dithrkit/create

Scaffold a new [dithr](https://github.com/dithrkit/dithr) project.

## Usage

```bash
npm create @dithrkit my-game
```

### Options

```
--template, -t <name>  Template to use (blank, platformer)
```

### Examples

```bash
# The blank template
npm create @dithrkit my-game

# The platformer template (options go after --)
npm create @dithrkit my-game -- --template platformer
```

Projects are TypeScript: `src/main.ts` is bundled to `dist/main.js`, which the
runtime loads.

## What gets created

```
my-game/
├── cart.json
├── palette.hex
├── package.json
├── tsconfig.json
├── eslint.config.js
├── .prettierrc
├── .editorconfig
├── .gitignore
├── README.md
├── src/
│   └── main.ts
└── assets/
    ├── sprites/
    └── maps/
```

## License

MIT
