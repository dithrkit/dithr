"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { CART_FORMAT } = require("./cart-files.js");
const { formatJson } = require("./json-format.js");
const { TEMPLATE_ALLOW_SCRIPTS, TEMPLATE_SCRIPTS } = require("./package-rewrite.js");
const { version: SDK_VERSION } = require("../package.json");

const TEMPLATES_DIR = path.join(__dirname, "..", "templates");

/** Where a project's cart.json finds the schema of cart.json: in the SDK it depends on. */
const CART_SCHEMA = "./node_modules/@dithrkit/sdk/schema/cart.schema.json";

/** Template name to its source file in the SDK's templates folder. */
const TEMPLATES = {
    blank: "blank.ts",
    platformer: "platformer.ts",
};

/**
 * Write a new project's files: the folder must not exist yet.
 *
 * @param {object} options
 * @param {string} options.dir  Absolute path of the new project folder
 * @param {string} options.name  The project's title
 * @param {string} options.safeName  Folder-safe name (the npm package name)
 * @param {string} options.template  A key of TEMPLATES
 */
function scaffoldProject({ dir, name, safeName, template }) {
    // Create directory structure
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });

    // cart.json
    const cart = {
        // Lets an editor such as VS Code complete and check the file
        $schema: CART_SCHEMA,
        title: name,
        author: "",
        version: "1.0.0",
        description: "",
        display: {
            width: 320,
            height: 180,
            windowWidth: 960,
            windowHeight: 540,
            // Grow the game's screen to the window's shape, so it fills phones held either way
            scaleMode: "expand",
            palette: "palette.hex",
        },
        timing: { fps: 60 },
        sprites: { tileW: 8, tileH: 8 },
        audio: { enabled: true },
        input: {
            mappings: {
                left: ["KEY_LEFT", "KEY_A", "PAD_LEFT"],
                right: ["KEY_RIGHT", "KEY_D", "PAD_RIGHT"],
                up: ["KEY_UP", "KEY_W", "PAD_UP"],
                down: ["KEY_DOWN", "KEY_S", "PAD_DOWN"],
                jump: ["KEY_Z", "KEY_SPACE", "PAD_A"],
                action: ["KEY_X", "PAD_B"],
            },
        },
        code: "dist/main.js",
        maps: [],
        cartFormat: CART_FORMAT,
    };
    fs.writeFileSync(path.join(dir, "cart.json"), formatJson(cart));

    // palette.hex — a 16-colour starter palette, the same colours as Pico-8's
    fs.copyFileSync(path.join(TEMPLATES_DIR, "palette.hex"), path.join(dir, "palette.hex"));

    // src/main.ts from template
    const tplSrc = fs.readFileSync(path.join(TEMPLATES_DIR, TEMPLATES[template]), "utf-8");
    fs.writeFileSync(path.join(dir, "src", "main.ts"), tplSrc);

    // tsconfig.json — extends the shared SDK config
    const tsconfig = {
        extends: "@dithrkit/sdk/configs/tsconfig.base.json",
        include: ["src/**/*.ts", "node_modules/@dithrkit/sdk/types/**/*.d.ts"],
    };
    fs.writeFileSync(path.join(dir, "tsconfig.json"), formatJson(tsconfig));

    // .gitignore
    fs.writeFileSync(
        path.join(dir, ".gitignore"),
        // .dithr/ holds the editor's personal settings for the project
        ["node_modules/", "build/", ".DS_Store", "dist/", ".dithr/", ""].join("\n"),
    );

    // .prettierignore
    fs.writeFileSync(
        path.join(dir, ".prettierignore"),
        [
            "# The editor lays out the maps, sounds, music and fonts it saves",
            "/*.json",
            "!/cart.json",
            "!/package.json",
            "!/tsconfig.json",
            "/assets/",
            "/fonts/",
            "",
        ].join("\n"),
    );

    // README.md
    fs.writeFileSync(
        path.join(dir, "README.md"),
        [
            `# ${name}`,
            "",
            "A game made with [dithr](https://dithrkit.com/).",
            "",
            "## Getting Started",
            "",
            "```bash",
            "npm install",
            "npm start  # opens the editor, rebuilding your code on save",
            "```",
            "",
            "The guides and the API reference are at [dithrkit.com/docs](https://dithrkit.com/docs/).",
            "",
        ].join("\n"),
    );

    // package.json
    const pkg = {
        name: safeName,
        version: "1.0.0",
        private: true,
        description: `${name} — dithr cart`,
        scripts: { ...TEMPLATE_SCRIPTS },
        devDependencies: {
            "@dithrkit/sdk": `^${SDK_VERSION}`,
            // The SDK's shared ESLint config loads @eslint/js, which ESLint 10 no
            // longer installs itself
            "@eslint/js": "^10.0.0",
            eslint: "^10.0.0",
            prettier: "^3.0.0",
            typescript: "^5.0.0",
            "typescript-eslint": "^8.0.0",
            "eslint-config-prettier": "^10.0.0",
        },
        // npm 11 blocks dependency install scripts unless approved. esbuild (used by
        // the SDK) needs its postinstall step to verify its platform binary.
        allowScripts: { ...TEMPLATE_ALLOW_SCRIPTS },
    };
    fs.writeFileSync(path.join(dir, "package.json"), formatJson(pkg));

    // eslint.config.js — imports shared config from SDK
    fs.writeFileSync(
        path.join(dir, "eslint.config.js"),
        [
            "const dithrConfig = require('@dithrkit/sdk/configs/eslint');",
            "",
            "module.exports = [...dithrConfig.ts];",
            "",
        ].join("\n"),
    );

    // .editorconfig
    fs.writeFileSync(
        path.join(dir, ".editorconfig"),
        [
            "root = true",
            "",
            "[*]",
            "charset = utf-8",
            "end_of_line = lf",
            "insert_final_newline = true",
            "trim_trailing_whitespace = true",
            "indent_style = space",
            "indent_size = 4",
            "",
            "[*.json]",
            "indent_size = 2",
            "",
            "[*.md]",
            "trim_trailing_whitespace = false",
            "",
        ].join("\n"),
    );

    // .prettierrc
    const prettierrc = {
        printWidth: 100,
        tabWidth: 4,
        useTabs: false,
        semi: true,
        singleQuote: true,
        trailingComma: "all",
        bracketSpacing: true,
        overrides: [{ files: "*.json", options: { tabWidth: 2 } }],
    };
    fs.writeFileSync(path.join(dir, ".prettierrc"), formatJson(prettierrc, { indent: 4 }));
}

module.exports = { CART_SCHEMA, TEMPLATES, scaffoldProject };
